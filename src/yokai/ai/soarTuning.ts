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

/**
 * 昼の 一反木綿（二つ名なし・よる 以外）の 調整表（MOMEN-1 §4.2・段階 1）。使う 時に 読む（テストが 一時的に 書きかえる）。
 * 長さは ブロック、時間は ステップ（60 = 1 秒）、速さは ブロック/秒。
 */
export const MOMEN_DAY = {
  intervalSteps: 600, // ステップ: 昼の くじの 間かく（10 秒）
  chance: 0.01, // 1 回の くじの 当たる 確率（0〜1）
  minDist: 12, // ブロック: プレイヤーから よこに 出る いちばん 近い きょり
  maxDist: 28, // ブロック: 同じ いちばん 遠い きょり
  height: 3, // ブロック: 地面からの 高さ
  bob: 0.5, // ブロック: 高さの ゆれ（±）
  speed: 1.5, // ブロック/秒: ふわふわの 速さ
  fleeDistance: 5, // ブロック: たたかれたら はなれる きょり
  changeSteps: 180, // ステップ: 夕方に 上がる・朝に 降りる 長さ
  lonelyRange: 24, // ブロック: この きょりに だれも いないまま …
  lonelySteps: 18_000, // ステップ: … これだけ たつと いなくなる
};

/**
 * 一反木綿の 友だち（MOMEN-1 §4.4・§4.9・PR 2）の 調整表。合計の ステップは `YokaiConfig.momenFriendSteps`。
 * 長さは ブロック、時間は ステップ（60 = 1 秒）、速さは ブロック/秒、角度は 度。
 */
export const MOMEN_FRIEND = {
  range: 12, // ブロック: 一反木綿から プレイヤーか たこの 近い方まで よこ これ以内なら 進む
  holdSteps: 300, // ステップ: やめてから へらない 長さ
  decayEvery: 4, // ステップ: そのあと これに 1 へる（ついた ハートより 下には へらない）
  joyStopDist: 6, // ブロック: 段 1 は ここまで プレイヤーに 近づく
  joySpeed: 2, // ブロック/秒: 段 1 の 近づく 速さ
  joySway: 0.6, // ブロック: 段 1 の ゆらゆら（±）
  joySwaySteps: 150, // ステップ: ゆらゆら 1 往復
  spinRadius: 3, // ブロック: 段 2 の まわる 半径
  spinSteps: 180, // ステップ: 段 2 の 1 まわり
  spinSpeed: 8, // ブロック/秒: 段 2 の 飛ぶ 速さ
  loopRadius: 3, // ブロック: 段 3 の 宙返りの はじめの 半径
  loopGrow: 2, // ブロック: 同じ だんだん 大きく なる 分
  loopSteps: 150, // ステップ: 宙返り 1 回
  loopSpeed: 14, // ブロック/秒: 段 3 の 飛ぶ 速さ
  followBack: 3, // ブロック: ついてくる うしろ
  followHeight: 1.5, // ブロック: ついてくる 高さ（プレイヤーの 足から）
  followSpeed: 8, // ブロック/秒: ついてくる 速さ
  warpDist: 24, // ブロック: よこ これより 遠いと うしろへ ワープ
  warpDy: 16, // ブロック: 高さが これより ちがうと ワープ
  blockedSteps: 120, // ステップ: 道が ふさがった まま これだけで ワープ
  restDist: 2, // ブロック: 休む 場所（ななめ前）までの きょり
  restAngle: 20, // 度: 同じ 画面の まん中からの 角度
  restHeight: 0.5, // ブロック: 休む・固定の 高さ（地面から）
  stillSteps: 15, // ステップ: プレイヤーが 止まって 固定するまで
  pinDist: 6, // ブロック: 固定する きょり
  pinMinDist: 1, // ブロック: これより 近い（真下・真上）と 固定しない
  pinAngle: 30, // 度: 固定する 画面の 中の はば（±）
  unpinAngle: 60, // 度: これより 外に …
  unpinSteps: 60, // ステップ: … これだけ 続けて いると また ついてくる
  restoreNear: 12, // ブロック: 読みこんだ 場所が これより 遠いと そばへ 出す
  heartEvery: 240, // ステップ: 友だちの 小さい ハート（3 つ）を 出す 間かく（4 秒）
  heartLife: 72, // ステップ: 出てから 消えるまで（1.2 秒）
  heartFrom: 2.4, // ブロック: 出はじめの 高さ（体の 足もとから）
  heartRise: 0.8, // ブロック: 消えるまでに 上がる 高さ
  heartGap: 0.45, // ブロック: ハートの よこの 間かく
  heartSize: 0.45, // ブロック: ハート 1 つの 大きさ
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
  /** ステップ: 昼の 子が たたかれて はなれる 長さ */
  dayFleeSteps: 60,
  /** ステップ: 昼の ふわふわの 向きを かえる 間かく */
  dayTurnSteps: 240,
  /** ラジアン: 向きを かえる はば（±） */
  dayTurn: 2,
  /** ステップ: 昼の 高さの ゆれ 1 往復 */
  dayBobSteps: 300,
  /** ステップ: 上がりきれなくても まわり始める */
  riseMaxSteps: 240,
} as const;

/**
 * プレイヤーの 刀・すで・矢（はね返した 火の玉）を 受ける 箱の うち、体の 箱（はば・高さは ai の 数）に 足す 分。
 * 大きな 顔の 布と 胴を おおう（手と 細い しっぽは ふくまない）。体の 箱と 合わせて 3 個。
 * 単位は ブロック。足もとから 妖怪の 向きで 見た 中心（c…、前 = -Z）と 半分の 大きさ（h…）。二つ名の 体の 大きさが かかる。
 * ぶつかる・置けない 範囲と、妖怪が プレイヤーに 当てる 範囲には 使わない。
 */
export const SOAR_HURT_BOXES = {
  ittan_momen: [
    { cx: 0, cy: 1.1, cz: -0.35, hx: 0.92, hy: 0.8, hz: 0.4 }, // 大きな 顔の 布: はば 1.84・高さ 0.3〜1.9
    { cx: 0, cy: 0.45, cz: 1.1, hx: 0.6, hy: 0.3, hz: 0.8 }, // 胴: うしろへ 0.3〜1.9（その 先の 細い しっぽは 当たらない）
  ],
} as const satisfies Record<(typeof SOARING_YOKAI_IDS)[number], readonly Readonly<OBox>[]>;

/**
 * まきつき落とし（MOMEN-1 §4.12）の 数。時間は ステップ（60 = 1 秒）、長さは ブロック、速さは ブロック/秒。
 * テストが `chance` を 一時的に 書きかえるので `as const` に しない（使う ときに 読む）。
 */
export const GRAB_TUNING = {
  chance: 0.4, // 0〜1: 突進の 次が まきつきに なる 割合
  windupSteps: 90, // ステップ: 合図
  downSteps: 60, // ステップ: 合図の はじめに 高さ 3 へ 降りる
  aimLockStep: 60, // ステップ: 向きが 決まって 点の道が 出る
  speed: 7, // ブロック/秒: つかみに 来る
  reach: 1.5, // ブロック: 体が 人の よこ これだけ 手前で 届く
  flashSteps: 18, // ステップ: 合図の はじめの 青い フラッシュ
  overshootSteps: 17, // ステップ: よけられた あとの 行きすぎ
  overshootDistance: 2, // ブロック: 行きすぎ
  missRecoverSteps: 150, // ステップ: よけられた・ぶつかった あとの 隙
  wrapSteps: 27, // ステップ: まきつく
  liftSteps: 120, // ステップ: 空へ 上がる
  liftHeight: 8, // ブロック: つかまった 地面からの 高さ
  topSteps: 30, // ステップ: てっぺんで ふわふわ
  mashCount: 4, // 回: これだけ 押すと ほどける
  mashGapSteps: 6, // ステップ: これより 短い 間の 2 回は 1 回
  cooldownSteps: 1200, // ステップ: 同じ 人は もう つかまらない
  headroom: 10, // ブロック: 頭の 上に いる 空き
  releaseSearch: 8, // ブロック: はなす所を さがす 横の 広さ
};

/** 約束の 表の 外の まきつきの 細かい 数 */
export const GRAB_DETAIL = {
  /** ブロック: 合図で 降りる 高さ（プレイヤーの 足から） */
  windupHeight: 3,
  /** ステップ: 突進の あと・まきつきの 間に 妖怪が 人の 所へ 寄る */
  wrapMoveSteps: 14,
  /** ステップ: 着地の あと ジャンプ・たたく・ほる・右クリックが 出ない */
  inputLockSteps: 30,
  /** ブロック・ステップ: カメラを ひく 量と かける 時間 */
  cameraExtra: 2,
  cameraSteps: 30,
  /** ブロック: はなす所の 高さの 差の 上限・はじの 落差の 上限 */
  releaseDy: 3,
  /** ブロック/秒: すべり降ろす 速さ。ステップ: すべり降ろしの 短い・長い 限り */
  glideSpeed: 5,
  glideMinSteps: 20,
  glideMaxSteps: 85,
  /** ブロック: これより 大きく 動いたら（おふだ など で 移った）まきつきを やめる */
  teleport: 4,
  /** ブロック: プレイヤーの 体の はばの 半分（はなす所・天井を 見る） */
  bodyHalf: 0.3,
} as const;

/** 高さ（はなれた 足の 高さ。つかまった 地面から）ごとの いたみ（体力の 単位）。上から 見る */
export const GRAB_DAMAGE = [
  { from: 8, damage: 3 },
  { from: 6, damage: 2 },
  { from: 4, damage: 1 },
] as const;
