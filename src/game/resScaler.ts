// PERF-DUO-1 B（#498）: 重い ときだけ 画面の こまかさ（pixelRatio に かける 倍率）を 下げる 決め方。
// three にも DOM にも 依らない。入力は 実時間の コマの 間隔（ms）、出力は 今の 倍率。毎コマ 新しい 物は 作らない。

/** 数は ここだけに 書く */
export const RES_SCALER = {
  /** 倍率の 段（上から）〔pixelRatio に かける 倍率〕 */
  steps: [1, 0.85, 0.75],
  /** 直近の 平均が これより 長いと 重い〔ms / コマ〕 */
  slowMs: 22,
  /** 重い 状態が これだけ つづくと 1 段 下げる〔ms〕 */
  slowHoldMs: 2000,
  /** 直近の 平均が これ 以下だと 軽い（50Hz の 画面の 20 ms でも もどれる 値）〔ms / コマ〕 */
  fastMs: 20.5,
  /** 軽い 状態が これだけ つづくと 1 段 もどす〔ms〕 */
  fastHoldMs: 15000,
  /** 軽くない コマは、軽い 状態の 数えを その コマの 長さの 何倍 へらすか〔倍〕 */
  fastPenalty: 4,
  /** もどした 後 これ 以内に また 下げたら、その 遊びの 間は もう もどさない〔ms〕 */
  relapseMs: 10000,
  /** 段を 変えた 直後、数えない 長さ〔ms〕 */
  settleMs: 1000,
  /** これを こえる コマは 数えない（タブの 切りかえ・読みこみ）〔ms / コマ〕 */
  ignoreMs: 250,
  /** 直近の 平均の 時定数（指数移動平均。長いほど 1 コマの はねに にぶい）〔ms〕 */
  averageMs: 500,
  /** 平均に 入れる 1 コマの 上限（これより 長い コマは この 長さと して 入れる）〔ms / コマ〕 */
  averageCapMs: 50,
  /** 用意が できた あと、数えない 長さ〔ms〕 */
  warmupMs: 5000,
  /** いちばん 下の 段に 下げて これだけ たったら、速く なったかを 見る〔ms〕 */
  trialMs: 5000,
  /** 下げる 前の 平均より この 割合 速く なって いなければ、1 に もどして 上げ下げを 止める〔割合〕 */
  trialGain: 0.05,
} as const;

export type ResScale = (typeof RES_SCALER.steps)[number];

export interface ResScaler {
  /** 今の 倍率 */
  readonly scale: ResScale;
  /** 実時間の コマの 間隔を 1 つ 入れる。今の 倍率を 返す */
  push(frameMs: number): ResScale;
  /** 数えて よいかを 聞く 口を 渡す。false の 間と、true に なった あと warmupMs は 数えない */
  setGate(ready: () => boolean): void;
  /** 自動の 上げ下げを 入れる・切る。いつも 倍率 1 に もどして 数えなおす */
  setEnabled(on: boolean): void;
}

/** fixed: 固定の 倍率（URL `?resScale=`。なければ null）。固定の ときは 自動の 上げ下げを しない */
export function createResScaler(fixed: ResScale | null): ResScaler {
  let enabled = false;
  let step = 0;
  let average = 0;
  let slowFor = 0;
  let fastFor = 0;
  let settleLeft = 0;
  let sinceUp = Infinity;
  let locked = false;
  let gate: (() => boolean) | null = null;
  let warmLeft = 0;
  /** 下げはじめる 前の 平均〔ms / コマ〕 */
  let beforeAverage = 0;
  /** いちばん 下の 段に 下げてから 見るまでの のこり〔ms〕。0 は 見ない */
  let trialLeft = 0;
  /** 下げても 速く ならなかった（上げ下げを 止めた） */
  let stopped = false;

  const change = (next: number): void => {
    step = next;
    average = 0;
    slowFor = 0;
    fastFor = 0;
    settleLeft = RES_SCALER.settleMs;
    trialLeft = next === RES_SCALER.steps.length - 1 ? RES_SCALER.trialMs : 0;
  };
  const current = (): ResScale => fixed ?? RES_SCALER.steps[step]!;

  return {
    get scale(): ResScale {
      return current();
    },
    push(ms) {
      if (fixed !== null || !enabled || stopped || !(ms > 0) || ms > RES_SCALER.ignoreMs) return current();
      if (gate && !gate()) {
        warmLeft = RES_SCALER.warmupMs;
        average = slowFor = fastFor = 0;
        return current();
      }
      if (warmLeft > 0) {
        warmLeft -= ms;
        return current();
      }
      sinceUp += ms;
      const trying = trialLeft > 0;
      if (trying) trialLeft -= ms;
      if (settleLeft > 0) {
        settleLeft -= ms;
        return current();
      }
      const counted = Math.min(ms, RES_SCALER.averageCapMs);
      average = average === 0 ? counted : average + (counted - average) * Math.min(1, counted / RES_SCALER.averageMs);
      slowFor = average > RES_SCALER.slowMs ? slowFor + ms : 0;
      fastFor = average <= RES_SCALER.fastMs ? fastFor + ms : Math.max(0, fastFor - ms * RES_SCALER.fastPenalty);
      if (trying && trialLeft <= 0 && average > beforeAverage * (1 - RES_SCALER.trialGain)) {
        change(0);
        stopped = true;
      } else if (slowFor >= RES_SCALER.slowHoldMs && step < RES_SCALER.steps.length - 1) {
        if (sinceUp <= RES_SCALER.relapseMs) locked = true;
        if (step === 0) beforeAverage = average;
        change(step + 1);
      } else if (fastFor >= RES_SCALER.fastHoldMs && step > 0 && !locked) {
        change(step - 1);
        sinceUp = 0;
      }
      return current();
    },
    setGate(ready) {
      gate = ready;
      warmLeft = RES_SCALER.warmupMs;
    },
    setEnabled(on) {
      enabled = on;
      change(0);
      settleLeft = 0;
      sinceUp = Infinity;
      locked = false;
      stopped = false;
    },
  };
}
