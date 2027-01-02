import type { YokaiDef } from './types';

/**
 * ゆきおんな（ふわふわの 短い 髪・雪うさぎ・ケープ・赤い リボンの 雪ん子むすめ。こおりの いき・つらら おとし・まわりを こおらせる）。
 * 値は ここ 1 か所（ルール #304）。仕様 docs/design/YUKI-1.md §4。形は yokai/models/yuki_onna.ts（見本 yuki/v2 の B の 写し）。
 * 国の表には 出さない（country.base 0）。自動の 出現は yokai/everywhere.ts の yuki の くじ。
 * 時間は ステップ（60 = 1 秒）、距離は ブロック。
 */
export const YUKI_ONNA: YokaiDef = {
  name: 'ゆきおんな',
  basis: { target: 6, attack: 3, xp: 18, ranged: true }, // target = 強さ（からかさ = 1）。ranged = こわさの 式だけ ×2
  motion: {
    hitSeconds: 0.9, // 秒: 息の 合図（おわりに 当たり はじめる）
    attackSeconds: 3.9, // 秒: 息の 合図 0.9 ＋ 攻撃 1.0 ＋ 隙 2.0
    reach: 5, // ブロック: 息が とどく 距離
    speed: 1.6, // ブロック/秒
    cooldownSeconds: 0.8, // 秒: 次の 攻撃まで の へいきん（強さの 式と よろけだけが 使う。ふだんは cooldownSteps）
    avoidsWater: true,
  },
  ai: {
    stepUp: 1, // 段
    radius: 0.35, // ブロック
    height: 1.5, // ブロック
    eyeHeight: 1.2, // ブロック
    turnDegPerSec: 240, // 度/秒
    marksHeight: 1.95, // ブロック: 髪の 先（1.6）より 上
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  approach: {
    hold: 5, // ブロック
    retreat: { below: 4, until: 5, fightsWhenCornered: true }, // ブロック（下がる 間は 輪だけ 使う）
  },
  drops: [], // PR4 で 足す
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  // 色ちがいは 髪と リボン・おびだけ（きものは かえない = 雪女と すぐ 分かる）
  colors: {
    2: { 0x6cd0f2: 0xc8a4f4, 0xf0665c: 0x4a8cf0 },
    3: { 0x6cd0f2: 0xf6c84c, 0xf0665c: 0x8a3fb0 },
  },
  head: { bandY: 0.42, bandW: 0.64, bandD: 0.54, crownY: 0.57, crownW: 0.24, crownD: 0.24, z: 0.02 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'ゆきおんな' },
  attackCap: { normal: 6, nushi: 8 }, // 体力。1 = ハート半分
  cooldownSteps: { min: 36, max: 60 },
  moves: {
    breath: { windup: 54, active: 60, recover: 120, attack: 3, range: { min: 0, max: 5 }, hitStep: 55, length: 5, halfAngleDeg: 20, extendSteps: 18 },
    icicle: { windup: 66, active: 18, recover: 120, attack: 3, range: { min: 0, max: 10 }, hitStep: 76, shadowStep: 6, fallSteps: [76, 80, 84], radius: 0.6, spread: 2, headroom: 4 },
    freeze: { windup: 94, active: 38, recover: 120, attack: 3, range: { min: 0, max: 3 }, hitStep: 94, radius: 3, maxDy: 2, againSteps: 480 },
  },
};
