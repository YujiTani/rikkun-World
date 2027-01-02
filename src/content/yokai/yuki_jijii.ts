import type { YokaiDef } from './types';

/**
 * ゆきじじい（雪の かさと みの・氷の 杖の 大きな おじいさん。杖で なぐる・大きな 雪玉・氷の 壁）。値は ここ 1 か所（ルール #304）。
 * 仕様 docs/design/YUKI-1.md §4。形は yokai/models/yuki_jijii.ts（見本 yuki/v2 の 写し）。
 * PR1 では 自動で 出さない（country.base 0・どこの国でも の 表にも 入れない）。
 * 時間は ステップ（60 = 1 秒）、距離は ブロック。
 */
export const YUKI_JIJII: YokaiDef = {
  name: 'ゆきじじい',
  basis: { target: 9, attack: 3, xp: 27, ranged: true }, // target = 強さ（からかさ = 1）。ranged = こわさの 式だけ ×2
  motion: {
    hitSeconds: 1.0, // 秒: 杖の 合図（おわりに 当たる）
    attackSeconds: 3.2, // 秒: 杖の 合図 1.0 ＋ 攻撃 0.2 ＋ 隙 2.0
    reach: 2.2, // ブロック: 杖で なぐり 始める 距離
    speed: 1.2, // ブロック/秒
    cooldownSeconds: 0.8, // 秒: 次の 攻撃まで の へいきん（強さの 式と よろけだけが 使う。ふだんは cooldownSteps）
    avoidsWater: true,
  },
  ai: {
    stepUp: 1, // 段
    radius: 0.6, // ブロック
    height: 1.8, // ブロック
    eyeHeight: 1.5, // ブロック
    turnDegPerSec: 240, // 度/秒
    marksHeight: 2.75, // ブロック: 杖（2.48）より 上
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  approach: {
    hold: 1.5, // ブロック（攻撃の えらび方は moves）
  },
  drops: [], // PR4 で 足す
  dama: { min: 3, max: 7 }, // こ: 二つ名なし
  // 色ちがいは しめなわと こんの 布だけ（わら・ひげ・氷は かえない = 雪の 上でも わら色で 見える）
  colors: {
    2: { 0xf3e6c4: 0x8fc4f4, 0xcdb27e: 0x5a8fd0, 0x2f4a8c: 0x6a3f98 },
    3: { 0xf3e6c4: 0xffd24a, 0xcdb27e: 0xd98a1a, 0x2f4a8c: 0xa0303a },
  },
  head: { bandY: 0.67, bandW: 0.84, bandD: 0.82, crownY: 1.14, crownW: 0.3, crownD: 0.3, z: 0.07 },
  country: { base: 0 }, // 国の表には 出さない
  achievement: { name: 'ゆきじじい' },
  attackCap: { normal: 6, nushi: 8 }, // 体力。1 = ハート半分
  cooldownSteps: { min: 36, max: 60 },
  moves: {
    staff: { windup: 60, active: 12, recover: 120, attack: 4, range: { min: 0, max: 2.2 }, hitStep: 60, forward: 2.4, width: 1.2 },
    snowball: {
      windup: 63, active: 9, recover: 120, attack: 3, range: { min: 3, max: 10 }, hitStep: 63,
      aimLockStep: 42, // この ステップから あとは 向きを かえない
      speed: 7, // ブロック/秒
      distance: 10, // 飛ぶ きょり
      size: 1.0, // 玉の 大きさ
      releaseHeight: 1.2, // 玉の 中心が 出る 高さ（足もとから。二つ名の 大きさは かけない）
      releaseForward: 0.6, // 体の 中心から 前
    },
    wall: { windup: 30, active: 12, recover: 60, hitStep: 30 },
  },
};
