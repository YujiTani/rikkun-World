import type { StrikeFxName } from '../content/yokai/mindTypes';

/** 小さい ほう〜大きい ほう（1 つずつ この 間の くじ） */
type Range = readonly [number, number];

/**
 * 妖怪の わざの エフェクトの 数（ここ 1 か所）。名前は content の strikes の `fx` で えらぶ。
 * 長さは ブロック・時間は ステップ（1/60 秒）・速さは ブロック/秒・こさは 0〜1。色は 16 進（明るい 草の 上でも 見える ように こい ふち）。
 * 強さの 差: slamLand（大ジャンプ）> spinWind（かさ回し）> hopLand（ふみつけ）。
 * 組み立て: 予備（落ちる 風）→ 当たりの 瞬間（星の 光）→ 主役の 形（ひび・輪）→ 残る 土けむり。
 */
export interface PuffGroup {
  /** 数・出る 丸の 半径・外へ すすむ 距離・上がる 高さ */
  count: number;
  from: number;
  travel: Range;
  rise: Range;
  size: Range;
  life: Range;
  /** 出る のを おくらせる 長さの 上限（ステップ。1 つずつ ちがう） */
  delay: number;
  /** ブレーキの 強さ（1/秒。大きい ほど 一気に 出て 急に 止まる） */
  drag: number;
}

export interface StrikeFxRecipe {
  /** 土けむり（十字の ドット絵の 板）。大小の 組に 分けて 書く */
  puffs?: readonly PuffGroup[];
  /** 地面の 輪（当たる 半径まで 広がって、きれぎれに 消える）。radius = 丸い 当たりの ない わざの 半径 */
  ring?: { radius: number; width: number; life: number; alpha: number };
  /** 地面を 広がる 衝撃の 白い 輪（当たる 半径で 止まる） */
  shock?: { width: number; life: number };
  /** 当たりの 瞬間の 地面の 星形の 光。size = さしわたし */
  star?: { size: number; life: number };
  /** 地面の ひび（当たる 半径の 中。ブロックは こわさない）。alpha = はじめの こさ */
  crack?: { life: number; alpha: number };
  /** 土くれ。speed = 外へ・up = 上へ の はじめの 速さ */
  clods?: { count: number; speed: number; up: number; size: number; life: number };
  /** 上へ のびる 風の 線 */
  lines?: { count: number; radius: number; height: number; width: number; life: number };
  /** 上から 落ちて くる 風の 線。life の さいごの ステップに 地面に つく。radius = 当たる 半径に かける わりあい */
  fall?: { count: number; radius: Range; height: number; length: number; width: number; life: number };
  /**
   * まわる 風の 筋（つづく 物）。radii・heights = 1 本ごとの 半径の わりあい（当たる 半径に かける）・先の 高さ。
   * slope = 先から うしろまでに 下がる 高さ・climb = まわる 間に 上がる 高さ（らせん）・unravel = さいごに ほどける 長さ（ステップ）・spread = ほどける ときに 広がる わりあい
   */
  swirl?: { radii: readonly number[]; heights: readonly number[]; arcDeg: number; turnsPerSecond: number; width: number; slope: number; climb: number; unravel: number; spread: number };
  /** つづく 物の はじめの 細い 光（ひと回り）。height = 高さ */
  glint?: { life: number; width: number; height: number };
  /** つづく 物の 足もとの 砂ぼこり: every ステップに 1 つ */
  dust?: { every: number; size: Range; life: number; travel: number; drag: number };
}

export const STRIKE_FX = {
  /** ふみつけの 飛び上がり: 小さな 土けむり */
  hopOff: { puffs: [{ count: 6, from: 0.3, travel: [0.25, 0.6], rise: [0.05, 0.2], size: [0.24, 0.46], life: [14, 22], delay: 2, drag: 14 }] },
  /** ふみつけの 着地: 小さな 光 ＋ 輪 ＋ かさ（半径 約 0.8）の 外へ 速く 出る 土けむり */
  hopLand: {
    star: { size: 2.9, life: 3 },
    ring: { radius: 1.25, width: 0.16, life: 20, alpha: 1 },
    puffs: [
      { count: 6, from: 0.5, travel: [0.5, 0.8], rise: [0.08, 0.2], size: [0.4, 0.56], life: [20, 30], delay: 1, drag: 17 },
      { count: 6, from: 0.5, travel: [0.7, 0.95], rise: [0.02, 0.25], size: [0.18, 0.3], life: [12, 24], delay: 3, drag: 17 },
    ],
  },
  /** 大ジャンプの 飛び上がり: 大きめの 土けむり ＋ 上へ のびる 風の 線 */
  jumpOff: {
    puffs: [
      { count: 6, from: 0.3, travel: [0.5, 0.95], rise: [0.15, 0.35], size: [0.5, 0.72], life: [26, 36], delay: 2, drag: 14 },
      { count: 7, from: 0.3, travel: [0.7, 1.3], rise: [0.05, 0.5], size: [0.2, 0.34], life: [16, 28], delay: 4, drag: 14 },
    ],
    lines: { count: 8, radius: 0.85, height: 2.8, width: 0.09, life: 24 },
  },
  /** 大ジャンプの 着地の 直前: 落ちる 所へ 上から 風の 線（着地の ステップで 地面に つく） */
  slamFall: { fall: { count: 14, radius: [0.5, 0.95], height: 3.6, length: 1.7, width: 0.1, life: 5 } },
  /** 大ジャンプの 着地: 星の 光 → ひび ＋ 輪 ＋ 衝撃 → 大小の 土けむり ＋ 土くれ */
  slamLand: {
    star: { size: 4.4, life: 4 },
    crack: { life: 66, alpha: 0.95 },
    ring: { radius: 1.6, width: 0.24, life: 26, alpha: 1 },
    shock: { width: 0.5, life: 12 },
    puffs: [
      { count: 9, from: 0.9, travel: [0.6, 0.85], rise: [0.08, 0.3], size: [0.6, 0.9], life: [28, 46], delay: 2, drag: 16 },
      { count: 13, from: 0.9, travel: [0.5, 1], rise: [0.05, 0.7], size: [0.22, 0.44], life: [18, 50], delay: 5, drag: 16 },
    ],
    clods: { count: 14, speed: 3.2, up: 7.5, size: 0.24, life: 46 },
  },
  /** かさ回し: 細い 光 → らせんの 風の 筋 3 本 ＋ 足もとの 砂ぼこり → 外へ ほどける */
  spinWind: {
    // 開いた かさ（半径 約 1.2〜1.6）の 外側を まわる（内だと かさに かくれる）
    swirl: { radii: [0.98, 0.9, 0.84], heights: [0.4, 0.85, 1.35], arcDeg: 210, turnsPerSecond: 2.4, width: 0.46, slope: 0.4, climb: 0.3, unravel: 14, spread: 0.22 },
    glint: { life: 6, width: 0.09, height: 0.8 },
    dust: { every: 2, size: [0.26, 0.68], life: 24, travel: 0.6, drag: 11 },
  },
} as const satisfies Record<StrikeFxName, StrikeFxRecipe>;

/** 色（16 進）。土 = 明るい ベージュ（ふちは 絵の 灰色が かかって こい 茶）・風 = 白と こい 水色の ふち・ひび = こい 茶と 明るい ふち・星 = 白 → 黄 → だいだい */
export const STRIKE_FX_COLORS = {
  dust: '#f6e3b4',
  ringCore: '#fff6d8',
  ringEdge: '#8a5a2a',
  clod: '#8f5a2c',
  windCore: '#ffffff',
  windTail: '#9fdcf7',
  windEdge: '#2f8fd8',
  glint: '#fff3a6',
  crack: '#3a2312',
  crackLip: '#b98a4c',
  starCore: '#ffffff',
  starMid: '#ffe98a',
  starEdge: '#f59a2e',
} as const;

/** 同時に 出る 数の 上限（こえたら ふるい 物から 入れかえる） */
export const STRIKE_FX_MAX = { puffs: 96, clods: 32, rings: 8, lines: 32, decals: 8, bands: 4 } as const;
