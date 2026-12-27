import type { SOARING_YOKAI_IDS } from '../../content/yokai/ids';
import type { OBox } from './geometry';

/**
 * 空を 飛ぶ 妖怪（traits.soars。一反木綿）の 動きの 調整表（MOMEN-1 §4.3）。数は ここ 1 か所。
 * 長さは ブロック、時間は ステップ（60 = 1 秒）、速さは ブロック/秒。まわる 速さは 妖怪の motion.speed。
 */
export const SOAR_TUNING = {
  circleHeight: 12, // ブロック: プレイヤーの 足からの 高さ
  circleRadius: 8, // ブロック: まわる 輪の 半径
  circleSlack: 2, // ブロック: 輪の ゆるみ（よこ 6〜10）
  minGroundGap: 4, // ブロック: まわる とき、真下の ブロックとの あき
  climbMax: 4, // ブロック: 山を よける とき、circleHeight より 上がって よい 高さ
  noticeDy: 16, // ブロック: 気づく 高さの 差
  chaseDy: 24, // ブロック: 追って いる 間の 高さの 差
  circleMinSteps: 60, // ステップ: 気づいた・上がった あと、合図まで まわる
  windupSteps: 60, // ステップ: 合図
  aimLockStep: 30, // ステップ: 向きが 決まって 影が 出る
  diveSpeed: 14, // ブロック/秒: 突進
  aimHeight: 0.9, // ブロック: ねらう むねの 高さ（足から）
  hitMargin: 0.4, // ブロック: 当たりの 半分の はば = 体の 半分 ＋ これ
  overshootSteps: 12, // ステップ: 行きすぎ
  overshootDistance: 2, // ブロック: 行きすぎ
  lowHeight: 0.5, // ブロック: 行きすぎ・隙・よろけの 高さ（地面・水面から）
  recoverSteps: 120, // ステップ: 隙
  recoverSway: 0.5, // ブロック: 隙の よこの ゆれ（±）
  riseSpeed: 6, // ブロック/秒: 上がる
  giveUpSteps: 600, // ステップ: 攻撃を 始められない まま これだけ たつと 去る（ヌシは 去らない）
};

/** 約束の 表の 外の 細かい 数 */
export const SOAR_DETAIL = {
  /** 輪から ずれた とき、もどる 速さ（ずれ 1 ブロックに つき ブロック/秒） */
  ringPull: 2,
  /** ステップ: 隙の ゆれ 1 往復 */
  swayPeriod: 60,
  /** ブロック: 山を 先に 見つける 長さ（1 ブロックごとに 調べる） */
  lookAhead: 4,
  /** ステップ: 反対まわりに した あと、つぎに 変えない 間 */
  flipCool: 60,
  /** ブロック/秒・ブロック/秒²: 落ちる 速さの 上限と 重力 */
  fallSpeed: 14,
  gravity: 25,
  /** ブロック: 地面の 影を 浮かせる 高さ（地面の 小ブロックの でこぼこに うもれない） */
  shadowLift: 0.15,
  /** ステップ: 上がりきれなくても まわり始める */
  riseMaxSteps: 240,
} as const;

/**
 * プレイヤーの 刀・すで・矢（はね返した 火の玉）を 受ける 箱の うち、体の 箱（はば・高さは ai の 数）に 足す 分。
 * 見えて いる 長い 布の 約 7 割を おおう（しっぽの 先は ふくまない）。体の 箱と 合わせて 3 個。
 * 単位は ブロック。足もとから 妖怪の 向きで 見た 中心（c…、前 = -Z）と 半分の 大きさ（h…）。二つ名の 体の 大きさが かかる。
 * ぶつかる・置けない 範囲と、妖怪が プレイヤーに 当てる 範囲には 使わない。
 */
export const SOAR_HURT_BOXES = {
  ittan_momen: [
    { cx: 0, cy: 1.15, cz: -0.2, hx: 0.42, hy: 0.4, hz: 0.2 }, // 頭: 高さ 0.75〜1.55
    { cx: 0, cy: 0.4, cz: 1.7, hx: 0.48, hy: 0.25, hz: 1.2 }, // 胴: うしろへ 0.5〜2.9
  ],
} as const satisfies Record<(typeof SOARING_YOKAI_IDS)[number], readonly Readonly<OBox>[]>;
