import type { YokaiDef } from './types';

/**
 * おおわらじこぞう（しかくい 頭・せなかに 大わらじ・かたほうだけ でっかい 爪。ドスンと ふりおろすと 爪が 地面に ささって ぬけない）。値は ここ 1 か所。
 * 仕様 docs/design/NOPPERA-1.md §4。形は yokai/models/noppera_oowaraji.ts（見本 v2 の 写し）。どこの国でも の 表から 出る。
 */
export const NOPPERA_OOWARAJI: YokaiDef = {
  name: 'おおわらじこぞう',
  basis: { target: 2, attack: 2, xp: 6 }, // target = 強さ（からかさ = 1）・attack = 体力（ハート半分）・xp = 経験値
  motion: {
    hitSeconds: 0.8, // 秒: 合図。おわりに 当たる
    attackSeconds: 3.5, // 秒: 合図 0.8 ＋ ふりおろし 0.2 ＋ 隙 2.5
    reach: 2.2, // ブロック: 攻撃を 始める 距離 ＝ 当たる 前の 長さ
    speed: 4.0, // ブロック/秒: 追う 速さ
    cooldownSeconds: 1.0, // 秒: 隙の あと 次の 攻撃まで
    avoidsWater: true,
  },
  ai: {
    stepUp: 1, // 段
    radius: 0.55, // ブロック
    height: 1.6, // ブロック
    eyeHeight: 1.2, // ブロック
    turnDegPerSec: 360, // 度/秒
    marksHeight: 2.1, // ブロック
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  drops: [
    { item: 'waraji', chance: 1, max: 1 }, // かならず 1 足
    { item: 'hayate_waraji', chance: 0.15, max: 1, nushiSure: true }, // 15%。ヌシは かならず 1 足 以上
  ],
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  // 色ちがいは 服（まつ・こい まつ）だけ。はだ・爪・わらじ（帯と はなおの むらさきも）は かえない。色は 仮
  colors: {
    2: { 0x2f7d57: 0x2f6da8, 0x1f5a40: 0x1f4a78 },
    3: { 0x2f7d57: 0x7a5a36, 0x1f5a40: 0x543c22 },
  },
  head: { bandY: 0.42, bandW: 0.68, bandD: 0.58, crownY: 0.55, crownW: 0.6, crownD: 0.52 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'おおわらじこぞう' },
  traits: {
    circles: true,
  },
  circle: {
    strike: { kind: 'swipe', width: 1.6 }, // ブロック
    hitBox: { halfWidth: 0.6, height: 1.6 }, // ブロック
  },
};
