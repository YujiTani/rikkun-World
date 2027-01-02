/**
 * 妖怪の 心・わざ・ステップの 表の 型（#529 段階 1）。値は <kind>.ts に 書く。
 * 長さは ステップ（1/60 秒）・距離は ブロック・速さは ブロック/秒。
 */

/** わざの 当たる 形 */
type YokaiStrikeShape =
  /** 形（model）の 当たりの 箱（attackHitBox） */
  | { kind: 'model' }
  /** 妖怪の 足もとを まん中に した 丸。相手の 中心までの 距離で 見る（ゆとりは 足さない = 地面に 見せる 丸と 同じ 大きさ）。height = 足もとからの 高さ */
  | { kind: 'circle'; radius: number; height: number };

/** わざ 1 つ */
export interface YokaiStrikeDef {
  /** この 距離の ときに えらぶ（ブロック） */
  range: { min: number; max: number };
  /** 高さの 差の 上限（ブロック） */
  maxDy: number;
  /** えらぶ 重み（ほかの わざとの わりあい） */
  weight: number;
  /** 始めてから、また 同じ わざを 使えるまで（ステップ。書かない = すぐ） */
  againSteps?: number;
  /** 合図の 長さ（ステップ）。体の 移動（leap）は このあとに 始まる */
  cueSteps: number;
  /** 始めてから 当たりを 見るまで・全体の 長さ（ステップ） */
  hitStep: number;
  totalSteps: number;
  /** 攻撃力の 倍率（妖怪の 攻撃力に かける） */
  attackMul: number;
  shape: YokaiStrikeShape;
  /** ふっとばし ＋ ダウン（書かない = ふつうの 怯み）。distance = とばす 距離（ブロック） */
  knock?: { distance: number };
  /**
   * 跳んで 体ごと うつる: 合図の おわりの 相手の 足もと（range.max まで）へ、合図の おわり〜hitStep で 着く。
   * height = いちばん 高い 所（ブロック）。short = 相手の 手前 どれだけで 着くか（ブロック。体が 重ならない ため。当たる 半径より 小さく）。落ちる 所に 影が 出る。道が あぶない（壁・穴・水・天井）ときは 始めない
   */
  leap?: { height: number; short: number };
}

/** 心（ai/mind.ts）。書いた 妖怪だけ 性格を 持ち、くじで 動きを えらぶ。性格ごとの 数は ai/mindTuning.ts（妖怪 共通） */
export interface YokaiMindDef {
  /** 様子見で たもつ 距離（ブロック。性格の「距離」を かける） */
  keep: number;
  /** だるまさんが ころんだ（書かない = しない）: 背中を 見せて いる 間に 近づき、ふりむかれたら 固まる */
  freeze?: {
    /** ふりむかれてから 固まるまで（ステップ） */
    delaySteps: number;
    /** 固まる 長さ（ステップ。この 間の くじ） */
    minSteps: number;
    maxSteps: number;
    /** これより 近ければ 固まらない（ブロック） */
    minDistance: number;
  };
}

/** ステップで 動く（ai/steps.ts。書かない = ふつうの 歩き）。心の ある 妖怪だけが 使う */
export interface YokaiStepDef {
  /** 1 回の リズム（ステップ）。ふむ ＋ 止まって ためる */
  periodSteps: number;
  /** ふみ切りから 着地まで（ステップ） */
  hopSteps: number;
  /** ふむ 前に ためる 長さ（ステップ。見た目の 合図） */
  crouchSteps: number;
  /** 1 回で 進む 距離の 上限（ブロック） */
  distance: number;
}
