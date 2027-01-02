/**
 * 妖怪の 心の 数（#529 段階 1。妖怪 共通。ここ 1 か所）。妖怪ごとの 数（様子見の 距離・わざ）は content/yokai/<kind>.ts。
 */
export const TEMPERS = ['bold', 'trickster', 'timid', 'fickle'] as const;
/** 性格: 強気・いたずらっこ・おくびょう・気まぐれ */
export type Temper = (typeof TEMPERS)[number];
/** 心が えらぶ 行動: 攻撃・様子見・近づく・にげる */
export const INTENTS = ['attack', 'watch', 'approach', 'flee'] as const;
export type Intent = (typeof INTENTS)[number];

type Range = readonly [number, number];

/** 1 体の 性格の 数（倍率。1 = ふつう） */
export interface Nature {
  /** 攻撃・様子見・にげる の えらびやすさ */
  attack: number;
  watch: number;
  flee: number;
  /** 様子見で たもつ 距離 */
  distance: number;
  /** わざの 届く 距離の どこまでで 始めるか（1 = ぎりぎりでも） */
  edge: number;
  /** 相手が 動いて いる ときの 攻撃の えらびやすさ（小さい = 止まるのを 待つ） */
  onMoving: number;
}

interface TemperRow extends Record<keyof Nature, Range> {
  /** 出る わりあい（%。4 つで 100） */
  share: number;
  /** たいしょう・ヌシにも 出るか */
  boss: boolean;
  /** true: 決まった 性格（1 体ずつ ±NATURE_JITTER）。false: はばの 中から 1 つずつ 引く */
  fixed: boolean;
  /** 様子見の うち、ふまずに しぐさを 見せる わりあい */
  gesture: number;
  /** 様子見と 近づくで、相手の 背中がわへ 横に 回りこむか */
  flank: boolean;
  /** 攻撃の うち、フェイント（合図だけで やめる）の わりあい（0〜0.5。続けて 2 回は しない） */
  feint: number;
}

const same = (n: number): Range => [n, n];

export const TEMPER_TUNING = {
  /** 強気: 動いて いても・届く ぎりぎりでも 始める（だから 空振りも 多い。わざと 外す 確率は 入れない） */
  bold: { share: 30, boss: true, fixed: true, attack: same(1.5), watch: same(0.5), flee: same(0), distance: same(0.85), edge: same(1), onMoving: same(1), gesture: 0.5, flank: false, feint: 0 },
  /** いたずらっこ: 背中がわへ 回りこむ・ときどき フェイント（にげるのは めったに ない） */
  trickster: { share: 30, boss: true, fixed: true, attack: same(1), watch: same(0.8), flee: same(0.15), distance: same(1), edge: same(0.95), onMoving: same(1), gesture: 0.3, flank: true, feint: 0.35 },
  /** おくびょう: よく にげる */
  timid: { share: 20, boss: false, fixed: true, attack: same(0.6), watch: same(1), flee: same(2.5), distance: same(1.4), edge: same(0.9), onMoving: same(0.5), gesture: 0.5, flank: false, feint: 0 },
  /** 気まぐれ: 1 体ごとに ばらばら */
  fickle: { share: 20, boss: true, fixed: false, attack: [0.5, 1.5], watch: [0.5, 2], flee: [0, 2], distance: [0.85, 1.4], edge: [0.8, 1], onMoving: [0.2, 1], gesture: 0.5, flank: false, feint: 0 },
} as const satisfies Record<Temper, TemperRow>;

/** 1 体ずつの ちがい（±わりあい。0〜1 の 数 = edge・onMoving には かけない） */
export const NATURE_JITTER = 0.1;

export const MIND_TUNING = {
  /** この 間かくで まわりを 見て、行動を くじで えらぶ（ステップ。えらんだ 行動の とちゅうは 攻撃の すきが できた ときだけ えらびなおす） */
  thinkSteps: 12,
  /** 同じ 行動が つづいて よい 回数 */
  maxRepeat: 2,
  /** 1 回 えらんだ 行動の 長さ（ステップ。この 間の くじ） */
  hold: { approach: [48, 72], watch: [60, 96] },
  /** 様子見で まわる 向きを 変える わりあい */
  turnSideChance: 0.35,

  // ---- 点（性格の 倍率を かける 前）
  score: {
    /** 攻撃できる とき。1 秒 待つごとに perWaitSecond ふえる（maxWaitSeconds まで） */
    attack: 3,
    perWaitSecond: 1,
    maxWaitSeconds: 3,
    /** 相手が 背中を 向けて いる とき 攻撃・近づくに かける */
    backAttack: 1.3,
    backApproach: 3,
    /** 様子見。次の 攻撃まで 待って いる 間は watchCooling */
    watch: 1,
    watchCooling: 2,
    /** 近づく: たもつ 距離より 遠い 1 ブロックごとに perBlock ふえる（max まで） */
    approach: 0.8,
    approachPerBlock: 0.5,
    approachMax: 4,
    /** たもつ 距離の 中まで 入る とき（攻撃を 待って いる 間）に かける */
    approachInside: 0.4,
    /** にげる: nearDistance より 近い・体力が lowHp より 少ない */
    fleeNear: 1,
    fleeLowHp: 0.8,
    /** くじに かならず のこす 小さな 点（3 回 つづけない ための 逃げ道） */
    floor: 0.02,
  },
  /** にげたく なる 近さ（ブロック） */
  nearDistance: 4,
  /** 体力が これより 少ないと にげやすい（わりあい） */
  lowHp: 0.5,

  // ---- 相手を 見る
  /** 1 ステップに これより 動いたら「動いて いる」（ブロック。0.02 = 1.2 ブロック/秒） */
  movingPerStep: 0.02,
  /** この 長さ 動かなければ「止まった」（ステップ） */
  stillSteps: 10,
  /** 1 ステップに これより 大きく とんだら 動いたと みなさない（ブロック） */
  jumpCut: 1,
  /** 相手の 向きと、相手から 妖怪への 向きの 開きが これより 大きい = 背中（度） */
  backDeg: 105,
  /** 背中の 間に この 長さ たったら だるまさんが ころんだ の 用意（ステップ） */
  sneakSteps: 30,

  // ---- フェイント
  /** 合図の どこで やめるか（わりあい。わざの feintStep が あれば そちら） */
  feintAt: 0.7,
  /** やめた あと、べろを 出して ぴょこぴょこする 長さ（ステップ = 反撃の チャンス） */
  feintSteps: 60,

  // ---- 回りこみ
  /** 相手の まうしろから この 角度の 内なら 回りこみ おわり（度） */
  flankDoneDeg: 30,
  /** 回りこむ ときの 前後の 向きの 上限（わりあい。小さい ほど 横へ ふむ） */
  flankRadial: 0.45,

  // ---- にげる
  /** 1 回の 長さの 上限（ステップ） */
  fleeMaxSteps: 180,
  /** ここまで はなれたら やめる（ブロック） */
  fleeFarDistance: 10,
  /** そのあと ふるえて 止まる 長さ（ステップ。この 間の くじ） */
  trembleMinSteps: 60,
  trembleMaxSteps: 96,

  // ---- 動き
  /** まっすぐ 近づかないで ななめに ふむ 角度の 上限（度） */
  zigzagDeg: 28,
  /** 様子見の 1 歩の 長さ（上限に かける わりあい。この 間の くじ） */
  watchStride: [0.5, 0.85],
  /** たもつ 距離から この ぶん ずれたら まっすぐ もどる（ブロック） */
  keepSlack: 2,
  /** 近づきたいのに 1 歩も 進めない 長さが これに なったら あきらめる（ステップ） */
  stuckSteps: 180,
} as const;
