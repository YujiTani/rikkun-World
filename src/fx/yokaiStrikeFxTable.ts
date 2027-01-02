import type { StrikeFxName } from '../content/yokai/mindTypes';

/**
 * 妖怪の わざの エフェクトの 数（ここ 1 か所）。名前は content の strikes の `fx` で えらぶ。
 * 長さは ブロック・時間は ステップ（1/60 秒）・速さは ブロック/秒・こさは 0〜1。色は 16 進（明るい 草の 上でも 見える ように こい ふち）。
 * 強さの 差: slamLand（大ジャンプ）> spinWind（かさ回し）> hopLand（ふみつけ）。
 */
export interface StrikeFxRecipe {
  /** 土けむり（十字の ドット絵の 板）。from = 出る 丸の 半径・travel = 外へ すすむ 距離・rise = 上がる 高さ */
  puffs?: { count: number; from: number; travel: number; rise: number; size: number; life: number };
  /** 地面の 輪（当たる 半径まで 広がって うすく のこる）。radius = 丸い 当たりの ない わざの 半径 */
  ring?: { radius: number; width: number; life: number; alpha: number };
  /** 地面を 広がる 衝撃の 白い 輪（当たる 半径で 止まる） */
  shock?: { width: number; life: number };
  /** 土くれ。speed = 外へ・up = 上へ の はじめの 速さ */
  clods?: { count: number; speed: number; up: number; size: number; life: number };
  /** 上へ のびる 風の 線 */
  lines?: { count: number; radius: number; height: number; width: number; life: number };
  /** まわる 風の 帯（つづく 物）。1 本ごとの 半径の わりあい（当たる 半径に かける）と 高さ */
  bands?: { radii: readonly number[]; heights: readonly number[]; arcDeg: number; turnsPerSecond: number; width: number };
  /** つづく 物の 足もとの 砂ぼこり: every ステップに 1 つ */
  dust?: { every: number; size: number; life: number };
}

export const STRIKE_FX = {
  /** ふみつけの 飛び上がり: 小さな 土けむり */
  hopOff: { puffs: { count: 5, from: 0.35, travel: 0.4, rise: 0.15, size: 0.4, life: 18 } },
  /** ふみつけの 着地: 土けむり ＋ 短い 輪 */
  hopLand: {
    // かさ（半径 約 0.75）の 下から 外へ 見える 大きさ
    puffs: { count: 7, from: 0.75, travel: 0.4, rise: 0.2, size: 0.46, life: 22 },
    ring: { radius: 1, width: 0.14, life: 18, alpha: 0.9 },
  },
  /** 大ジャンプの 飛び上がり: 大きめの 土けむり ＋ 上へ のびる 風の 線 */
  jumpOff: {
    puffs: { count: 9, from: 0.4, travel: 0.8, rise: 0.3, size: 0.55, life: 30 },
    lines: { count: 8, radius: 0.85, height: 2.8, width: 0.09, life: 24 },
  },
  /** 大ジャンプの 着地: 土けむりの 大きな 輪 ＋ 衝撃の 輪 ＋ 土くれ */
  slamLand: {
    puffs: { count: 18, from: 0.8, travel: 0.85, rise: 0.4, size: 0.8, life: 36 },
    ring: { radius: 1.6, width: 0.28, life: 36, alpha: 1 },
    shock: { width: 0.5, life: 16 },
    clods: { count: 14, speed: 3.6, up: 7.5, size: 0.26, life: 38 },
  },
  /** かさ回し: まわる 風の 帯 3 本 ＋ 足もとの 砂ぼこり */
  spinWind: {
    // 開いた かさ（半径 約 1.2〜1.6）の 外側を まわる（内だと かさに かくれる）
    bands: { radii: [0.8, 0.9, 1], heights: [0.75, 0.48, 0.2], arcDeg: 160, turnsPerSecond: 2.6, width: 0.32 },
    dust: { every: 2, size: 0.65, life: 22 },
  },
} as const satisfies Record<StrikeFxName, StrikeFxRecipe>;

/** 色（16 進）。土 = 明るい ベージュ（ふちは 絵の 灰色が かかって こい 茶）・風 = 白と こい 水色の ふち */
export const STRIKE_FX_COLORS = {
  dust: '#f6e3b4',
  ringCore: '#fff6d8',
  ringEdge: '#8a5a2a',
  clod: '#8f5a2c',
  windCore: '#ffffff',
  windEdge: '#2f8fd8',
} as const;

/** 同時に 出る 数の 上限（こえたら ふるい 物から 入れかえる） */
export const STRIKE_FX_MAX = { puffs: 64, clods: 32, rings: 8, lines: 24, bands: 4 } as const;
