/**
 * 一反木綿の 背中に 乗る（MOMEN-1 §4.5〜§4.9・PR 3）の 調整表。約束は docs/tickets/MOMEN-1-contract.md「PR 3」。
 * 長さは ブロック、時間は ステップ（60 = 1 秒）、速さは ブロック/秒、角度は 度。テストが 書きかえるので `as const` に しない（使う時に 読む）。
 * ゲージの 満タン・乗れる のこり・知らせる のこりは `YokaiConfig`（E2E が 短くする）。
 */
export const RIDE_TUNING = {
  forwardSpeed: 7, // ブロック/秒: 前へ
  slowSpeed: 3, // ブロック/秒: 前の 地面が 少ない ときの 下
  backSpeed: 2, // ブロック/秒: うしろへ
  upSpeed: 4, // ブロック/秒: 上がる
  downSpeed: 4, // ブロック/秒: 下がる
  turnDegPerSec: 90, // 度/秒: A・D で 向く
  easeSteps: 30, // ステップ: 最高の 速さに なる まで・手を はなして 止まる まで
  speedSlew: 4, // ブロック/秒 を 1 秒で: 速さの 上限が 変わる 割合
  aheadEverySteps: 10, // ステップ: 前の 残り距離を 見る 間かく
  nearStop: 4, // ブロック: 体の 通る 列の 残りが これ以下なら 止まる
  fullBand: 32, // ブロック: 帯の 残りが これ以上なら 最高の 速さ
  slowBand: 16, // ブロック: 帯の 残りが これ以下なら slowSpeed
  aheadMax: 64, // ブロック: 残り距離を 見る 先
  aheadSide: 48, // ブロック: 帯の 左右
  aheadSideStep: 4, // ブロック: 帯を 見る 左右の 間かく
  bodySide: 2, // ブロック: 体の 通る 列の 左右
  ceiling: 24, // ブロック: 地形の いちばん 高い 所から の 上の 上限
  ceilingSample: 16, // ブロック: 地形を 見る 8 方向の きょり
  ceilingEvery: 10, // ステップ: 地形を 見る 間かく
  worldTopGap: 8, // ブロック: 世界の 天井から あける
  ceilingDropSpeed: 3, // ブロック/秒: 上限が 下がった とき 降ろす
  floorGap: 0.5, // ブロック: 地面・水面から の 下の 下限
  bodyWidth: 1.2, // ブロック: 乗って いる ときの 当たりの はば
  bodyHeight: 2.4, // ブロック: 同じ 高さ
  boardRange: 4, // ブロック: 乗れる きょり（よこ）
  boardDy: 3, // ブロック: うしろに 乗れる 高さの 差
  aimWidth: 2.0, // ブロック: ねらいの 箱の はば
  aimHeight: 1.5, // ブロック: 同じ 高さ
  directHeight: 3, // ブロック: これ以下の 高さなら すぐ 降ろす
  directDist: 1.5, // ブロック: 降りる 所が よこ これ以内なら 動きながら 下がる
  descendSpeed: 4, // ブロック/秒: 降りる とき 下がる
  stuckSteps: 180, // ステップ: 降りる とちゅうで 動けない まま なら その 所に 降ろす
  landCooldownSteps: 30, // ステップ: 降りた あと 右クリックが きかない
  searchRange: 48, // ブロック: 安全な 所を さがす 広さ
  searchEverySteps: 30, // ステップ: さがす 間かく
  threatRange: 10, // ブロック: おそう 妖怪から はなれる きょり（よこ）
  threatDy: 6, // ブロック: 高さの 差が これより 大きい 妖怪は 数えない
  dropDepth: 3, // ブロック: はじの 落差が これより 深い 所には 降りない
  seaGiveUpSteps: 3600, // ステップ: 時間切れで 安全な 所が ないまま なら 水面へ
  waterSearch: 16, // ブロック: 水面を さがす 広さ
  drain: 1, // ゲージ: 乗って いる 1 ステップに へる
  charge: 3, // ゲージ: 降りて いる 1 ステップに たまる
  kiteCharge: 9, // ゲージ: たこを あげて いる 1 ステップに たまる
  camDistance: 7, // ブロック: 乗って いる ときの カメラの きょり
  camSteps: 30, // ステップ: カメラの きょりを かえる 長さ
  camKeep: 3.5, // ブロック: 乗り降りの 間は これより 近く しない（後ろが ふさがれば 上から 見る）
  seatOne: 0.75, // ブロック: 1 人の 席（首から うしろ）
  seatFront: 0.55, // ブロック: 2 人の 前の 席
  seatBack: 1.42, // ブロック: 2 人の うしろの 席
  seatY: 0.35, // ブロック: 足もと（体の 下から）
  mateSide: 1, // ブロック: 2 人で 降りる ときの うしろの 人の ずれ
  hintSteps: 300, // ステップ: 操作の 絵を 出す 長さ
  hintRides: 3, // 回: 操作の 絵を 出す はじめの 回数
  alignDegPerSec: 360, // 度/秒: 乗った あと 動き 始めた とき、布が カメラの 向きへ 向き直る 速さ
  mountHopFrom: 18, // ステップ: 乗る を 押して から 人が ぴょんと とび はじめる まで
  mountHopSteps: 26, // ステップ: とんで いる 長さ
  mountHopHeight: 0.95, // ブロック: とぶ 山の 高さ
  farewellWait: 8, // ステップ: 着いて から 人が とび おりる まで（その 間に 布は 動かない）
  farewellSlide: 26, // ステップ: 人が とぶ 間。布は よこへ どく
  farewellSlideDist: 1.9, // ブロック: 布が よこへ どく 分
  farewellBackDelay: 18, // ステップ: うしろの 人が おくれて とぶ 分
  farewellTurn: 34, // ステップ: 布が 前へ まわって くるっと こちらを 向く 長さ
  farewellAhead: 3.6, // ブロック: 着いた 所から 前へ
  farewellSide: 0.5, // ブロック: 着いた 所から 右へ
  farewellRise: 0.6, // ブロック: 向き直る とちゅうで 上がる 分（山は 0.5 足す）
  hopOffHeight: 0.6, // ブロック: 降りる とびの 山の 高さ
  gaugeRange: 6, // ブロック: 休み中の ゲージを 出す きょり
  restGaugeY: 2.4, // ブロック: 休み中の ゲージを 出す 高さ（友だちの 足もとから。顔の 上）
};
