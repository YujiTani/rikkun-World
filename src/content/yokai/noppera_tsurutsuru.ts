import type { YokaiDef } from './types';

/**
 * つるつるこぞう（顔の ない こぞう。まわりを 大きく 走ってから、両手で ばってんに ひっかく）。値は ここ 1 か所（ルール #304）。
 * 仕様 docs/design/NOPPERA-1.md §4。形は yokai/models/noppera_tsurutsuru.ts（見本 v2 の 写し）。
 * 国の表には 足さない（country.base 0）。どこの国でも の 表 yokai/everywhere.ts から 出る。
 */
export const NOPPERA_TSURUTSURU: YokaiDef = {
  name: 'つるつるこぞう',
  basis: { target: 1, attack: 2, xp: 3 }, // target = 強さ（からかさ = 1）・attack = 体力（ハート半分）・xp = 経験値
  motion: {
    hitSeconds: 0.6, // 秒: 合図。おわりに 当たる
    attackSeconds: 2.8, // 秒: 合図 0.6 ＋ ふりぬき 0.2 ＋ 隙 2.0
    reach: 1.8, // ブロック: 攻撃を 始める 距離 ＝ 当たる 前の 長さ（係も 形も ここを 読む）
    speed: 4.4, // ブロック/秒: 追う 速さ（まわる・とびこむ も 同じ）
    cooldownSeconds: 1.5, // 秒: 隙の あと 次の 攻撃まで
    avoidsWater: true,
  },
  ai: {
    stepUp: 1, // 段
    radius: 0.35, // ブロック
    height: 1.08, // ブロック
    eyeHeight: 0.8, // ブロック
    turnDegPerSec: 360, // 度/秒
    marksHeight: 1.55, // ブロック
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  drops: [
    { item: 'waraji', chance: 1, max: 1 }, // かならず 1 足
    { item: 'hayate_waraji', chance: 0.05, max: 1, nushiSure: true }, // 5%。ヌシは かならず 1 足 以上
  ],
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  // 色ちがいは 服（あさぎ・こい あさぎ・からし）だけ。はだと 爪は かえない（爪が 血の 色に ならない ように）
  colors: {
    2: { 0x24a5a0: 0x6a82e0, 0x167c80: 0x4658b4, 0xf6c445: 0xe8eeff },
    3: { 0x24a5a0: 0x8d5cb8, 0x167c80: 0x653c8e, 0xf6c445: 0xffd84a },
  },
  head: { bandY: 0.53, bandW: 0.84, bandD: 0.74, crownY: 0.72, crownW: 0.42, crownD: 0.42 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'つるつるこぞう' },
  traits: {
    circles: true,
  },
  circle: {
    strike: { kind: 'swipe', width: 1.6 }, // ブロック
    hitBox: { halfWidth: 0.4, height: 1.1 }, // ブロック: よこ・前後 0.8、高さ 1.1
  },
};
