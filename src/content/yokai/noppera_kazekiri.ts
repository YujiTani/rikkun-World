import type { YokaiDef } from './types';

/**
 * かぜきりこぞう（長い 足と マフラー・刀の ような 長い 爪。まわってから まっすぐ ダッシュして ひっかき、ころんで 目を まわす）。値は ここ 1 か所。
 * 仕様 docs/design/NOPPERA-1.md §4。形は yokai/models/noppera_kazekiri.ts（見本 v2 の 写し）。どこの国でも の 表から 出る。
 */
export const NOPPERA_KAZEKIRI: YokaiDef = {
  name: 'かぜきりこぞう',
  basis: { target: 2.5, attack: 4, xp: 8 }, // target = 強さ（からかさ = 1）・attack = 体力（ハート半分）・xp = 経験値
  motion: {
    hitSeconds: 0.35, // 秒: 走りながらの 合図。おわりから ダッシュ
    attackSeconds: 2.1, // 秒: 1 回目で 当てた ときの 長さ（合図 ＋ ダッシュ ＋ 止まる 1 秒。強さの 式が 使う。じっさいは 2.1〜7.05 秒）
    reach: 8, // ブロック: 合図を 始める 距離の 上限
    speed: 5.2, // ブロック/秒: 追う 速さ
    cooldownSeconds: 0.5, // 秒: 隙の あと 次の 攻撃まで
    avoidsWater: true,
  },
  ai: {
    stepUp: 1, // 段
    radius: 0.4, // ブロック
    height: 1.8, // ブロック
    eyeHeight: 1.4, // ブロック
    turnDegPerSec: 360, // 度/秒
    marksHeight: 2.3, // ブロック
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  drops: [
    { item: 'waraji', chance: 1, max: 1 }, // かならず 1 足
    { item: 'hayate_waraji', chance: 0.1, max: 1, nushiSure: true }, // 10%。ヌシは かならず 1 足 以上
  ],
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  titleSpeedFixed: true, // 二つ名でも 速さは 同じ（ダッシュより おそい まま）
  attackCap: { normal: 6, nushi: 8 }, // 体力（ハート半分）
  // 色ちがいは 服（こん・こい こん）と マフラー。はだと 爪は かえない。色は 仮
  colors: {
    2: { 0x34407e: 0x2f6f86, 0x232b5a: 0x1f4c5e, 0xffd23f: 0x9fe06a, 0xe9a91f: 0x6fbc44 },
    3: { 0x34407e: 0x5a3a7e, 0x232b5a: 0x3d2758, 0xffd23f: 0xf2f4ff, 0xe9a91f: 0xc3cbe8 },
  },
  head: { bandY: 0.4, bandW: 0.6, bandD: 0.56, crownY: 0.53, crownW: 0.56, crownD: 0.52 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'かぜきりこぞう' },
  traits: {
    circles: true,
  },
  circle: {
    attackRangeMin: 7, // ブロック
    strike: {
      kind: 'dash',
      halfWidth: 1.2, // ブロック: 左右（プレイヤーの 中心まで）
      halfDepth: 1.0, // ブロック: 前後（同じ）
      distance: 9, // ブロック: 1 回の ダッシュ
      dashSteps: 45, // ステップ（12 ブロック/秒）
      countMax: 3, // 回: 1〜これ
      gapSteps: 30, // ステップ: ダッシュの 間
      hopSteps: 18, // ステップ: 間の うち ふりむき・とびのき
      hopDistance: 5, // ブロック: ここまで はなれる
      curveDegPerSec: 30, // 度/秒
      rollDistance: 1, // ブロック
      rollSteps: 27, // ステップ
      recoverSteps: 180, // ステップ: ぜんぶ よけられた あとの 隙
      hitStopSteps: 60, // ステップ: 当てた あと
      knockbackDistance: 6, // ブロック
    },
    hitBox: { halfWidth: 0.4, height: 1.8 }, // ブロック
  },
};
