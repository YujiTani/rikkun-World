import type { YokaiDef } from './types';

/**
 * いったんもめん（MOMEN-1 #513。高い 所を まわって、空から 突進してくる 長い 布）。値は ここ 1 か所（ルール #304）。
 * 仕様 docs/design/MOMEN-1.md §4。形は yokai/models/ittan_momen.ts（見本 6 版の 写し）。飛ぶ 動きの 数は yokai/ai/soarTuning.ts。
 * 国の表には 足さない（country.base 0）。どこの国でも の 表 yokai/everywhere.ts の bands から 出る。PR1 は 夜の 顔だけ。
 */
export const ITTAN_MOMEN: YokaiDef = {
  name: 'いったんもめん',
  // target = 強さ（からかさ = 1）・attack = 体力（ハート半分）・fromFar = 遠くから 飛んできて 当てる・outOfReach = ふだんは 刀が とどかない
  basis: { target: 4, attack: 4, xp: 12, fromFar: true, outOfReach: true },
  // 強さの 式が 読む 数（本当の 動きの 時間は SOAR_TUNING と 道のりで 決まる）
  motion: {
    hitSeconds: 1.9, // 秒: 合図 ＋ 突進
    attackSeconds: 6, // 秒: 1 回の 攻撃の 全体
    reach: 10, // ブロック: 合図を 始める よこの 距離
    speed: 5, // ブロック/秒: 追う・まわる 速さ
    cooldownSeconds: 1, // 秒
    avoidsWater: false,
  },
  ai: {
    stepUp: 0,
    radius: 0.5, // ブロック
    height: 1.0, // ブロック
    eyeHeight: 0.8, // ブロック
    turnDegPerSec: 180, // 度/秒
    marksHeight: 1.9, // ブロック: 体力の バー（頭の 上）
    flies: true,
  },
  sense: { sight: 24, giveUp: 32, shinobi: true }, // ブロック
  drops: [{ item: 'cloth', chance: 0.7, max: 3 }],
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  // 色ちがいは 布（0xa9b5f8）と ふち・手の 先（0x3d4596）。黄色い 目は かえない。夜に 見える よう 暗い 色に しない
  colors: {
    2: { 0xa9b5f8: 0x8fdcd6, 0x3d4596: 0x24707e },
    3: { 0xa9b5f8: 0xc9a4f2, 0x3d4596: 0x5f3590 },
  },
  head: { bandY: 0.18, bandW: 1.2, bandD: 0.44, crownY: 0.34, crownW: 0.5, crownD: 0.24, z: 0.06 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'いったんもめん' },
  traits: {
    soars: true,
    contactMul: 0,
    // 夜の 布と 目は 暗くしない（高さ 12 で 見えなく なるため）。0xffffff = 絵を はった 面（色は 絵の 中）
    glowColors: [0xffffff, 0xa9b5f8, 0x3d4596],
  },
  titleSpeedFixed: true, // 二つ名でも 速さは 同じ（ダッシュより おそい まま）
  attackCap: { normal: 6, nushi: 8 }, // 体力（ハート半分）
};
