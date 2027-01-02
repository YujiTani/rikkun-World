import type { ItemId } from '../../contracts';
import type { YokaiMindDef, YokaiStepDef, YokaiStrikeDef } from './mindTypes';

/**
 * 妖怪 1 種の「全部の値」を 1 か所に書くための型（#307・ルール #304）。
 * 型だけを import する（実行時の import は 作らない = import の輪を 作らない。Three.js や AI の コードも 読まない）。
 * 書くのは 1 種 1 ファイル（karakasa.ts など）。古い表（YOKAI_NAME・YOKAI_STATS・KIND_AI・SENSE・YOKAI_DROPS …）は
 * registry.ts の「見せ方」から 作る。
 */

/** ドロップ表の 1 行。1 回たおすと 各行を chance で 判定し、数は 1〜max。高 0.7・中 0.4・低 0.15・とても低 0.05（オーナー決定） */
export interface DropRow {
  item: ItemId;
  chance: number;
  max: number;
  /** ヌシを プレイヤーが たおし、表を ひいた 回（4 回）で この 行が 1 つも 出なかったら 1 こ 足す（NOPPERA-1 §4.7） */
  nushiSure?: boolean;
}

/** 妖怪ごとの元の数。体力・攻撃力・経験値は、ここと stats.ts の式から 計算する（手で書かない） */
export interface YokaiBasis {
  /** 目標の強さ（オーナーのことば。からかさ = 1） */
  target: number;
  /** 1 回の攻撃力（体力。1 = ハート半分） */
  attack: number;
  /** 経験値（M = 1・二つ名なし） */
  xp: number;
  /** 飛び道具か（書かない = false）。こわさの式で ×2 になり、攻撃の当たる瞬間に model が出した火の玉を 引き取って 飛ばす（yokai/ai/fireballs.ts） */
  projectile?: boolean;
  /** 前にしか攻撃しないか（書かない = false） */
  frontOnly?: boolean;
  /** こわさの式だけで ×2 の とびどうぐ（書かない = false）。projectile と ちがい、当たりは 火の玉に ならない（ゆきじじい） */
  ranged?: boolean;
  /** 遠くから 飛んできて 当てるか（書かない = false）。こわさの式で ×2（MOMEN-1。projectile の たまは 飛ばさない） */
  fromFar?: boolean;
  /** ふだんは 刀が とどかないか（書かない = false）。こわさの式で ×2（MOMEN-1） */
  outOfReach?: boolean;
}

/** わざの 3 つの 区間（ステップ。60 = 1 秒）と 当たり・投げる・壁が 出る ステップ */
interface YokaiMoveTime {
  windup: number;
  active: number;
  recover: number;
  /** 始めてから 当たる・投げる・壁が 出る まで */
  hitStep: number;
}

/** 攻撃の わざ（attack = 攻撃力。range = えらぶ 距離。ブロック） */
interface YokaiAttackMove extends YokaiMoveTime {
  attack: number;
  range: { min: number; max: number };
}

/** わざの 表（YUKI-1）。書かない 妖怪は 今の 1 つの 攻撃の まま */
interface YokaiMoves {
  // どの わざも ある 物だけ 書く（書かない わざは えらばない。壁は wall の ある 妖怪だけが 出す）
  /** 前を なぐる: forward = 前への 長さ・width = はば（ブロック） */
  staff?: YokaiAttackMove & { forward: number; width: number };
  /** 雪玉を 水平に 投げる。aimLockStep = 向きが 決まる・speed = ブロック/秒・distance = 飛ぶ きょり・size = 大きさ・release* = 出る 所 */
  snowball?: YokaiAttackMove & { aimLockStep: number; speed: number; distance: number; size: number; releaseHeight: number; releaseForward: number };
  /** 氷の 壁（攻撃ではない。数は ai/iceWallTuning.ts） */
  wall?: YokaiMoveTime;
  /** 前の おうぎ形に 息を ふく: length = 先（ブロック）・halfAngleDeg = 左右の 開き（度）・extendSteps = 先が のびきるまで（ステップ） */
  breath?: YokaiAttackMove & { length: number; halfAngleDeg: number; extendSteps: number };
  /**
   * つらら おとし: shadowStep = 影が 決まる ステップ・fallSteps = 1 本ずつ 落ちる ステップ・radius = 影の 半径・
   * spread = 足もとから 2・3 つ目の 影まで（ブロック）・headroom = ねらう 人の 足もとから 上に いる 空き（マス）
   */
  icicle?: YokaiAttackMove & { shadowStep: number; fallSteps: readonly number[]; radius: number; spread: number; headroom: number };
  /** まわりを こおらせる: radius = 輪の 半径・maxDy = 当たる 高さの 差（これ 未満）・againSteps = 次に 使えるまで（ステップ） */
  freeze?: YokaiAttackMove & { radius: number; maxDy: number; againSteps: number };
}

/** 動きの数（体力 hp は 強さの式で 計算して YokaiStats に 入れる） */
export interface YokaiMotion {
  /** 攻撃を始めてから当たるまで（秒） */
  hitSeconds: number;
  /** 攻撃の合計の長さ（秒。起き上がり・首のもどりまで） */
  attackSeconds: number;
  /** とどく距離（ブロック） */
  reach: number;
  /** 移動の速さ（ブロック/秒） */
  speed: number;
  /** 次の攻撃まで（秒） */
  cooldownSeconds: number;
  /** みず が苦手（入らない・落ちる先が みず なら降りない）。false は みず の中まで追いかける */
  avoidsWater: boolean;
}

/** 妖怪ごとの AI の数（仕様 §4.3、§2.5）。見つける距離・あきらめる距離は sense */
export interface YokaiAi {
  /** のぼれる段 */
  stepUp: number;
  /** 動くときの体の半分のはば（ぶつかり用） */
  radius: number;
  /** 体の高さ（くうきがあるか調べる用。ちょうちんは地面からの高さ） */
  height: number;
  /** 目の高さ（見つける線の始まり） */
  eyeHeight: number;
  /** 向きを変える速さ（度/秒） */
  turnDegPerSec: number;
  /** 頭の上の「まる」の高さ */
  marksHeight: number;
  /** 浮いて水の上も行けるか */
  flies: boolean;
}

/** 妖怪の 感知（気づく・あきらめる）の 数（NINJA-1 §4.4）。単位: ブロック */
export interface YokaiSense {
  /** これ 以内（よこ の 距離）に 来たら 気づく（うろうろ・さがす とき） */
  sight: number;
  /** 追って いる とき、これ より はなれたら あきらめる（よこ の 距離） */
  giveUp: number;
  /** 忍び装束が 「気づく 距離」を 半分に できる 妖怪か（がしゃどくろ など 大妖怪は この AI を 使わない ので 効かない。あとで 足す ときは false） */
  shinobi: boolean;
}

/**
 * 追いかけ方の 表（ai/approach.ts が 読む。#529）。まっすぐ 来る 妖怪（泳ぐ・飛ぶ・回りこむ いがい）は かならず 書く。
 * 形は どれも「近すぎたら 下がる → 始められるなら 攻撃 → 遠ければ 近づく、近ければ 向くだけ」。距離は よこの 距離（ブロック）。
 */
export interface YokaiApproach {
  /** これより 遠ければ 近づく・これ以内なら 向くだけ（ブロック） */
  hold: number;
  /** 下がる（書かない = 下がらない） */
  retreat?: {
    /** これより 近いと 下がり始める（ブロック） */
    below: number;
    /** 下がり始めたら これより 近い あいだ 下がる（ブロック。below 以上） */
    until: number;
    /**
     * true: 下がれない ときは その場で 攻撃を えらぶ（下がった ステップも「近づけなければ あきらめる」の 数えを 通る）。
     * false: 下がる ステップは 下がるだけで 終わる（動けなくても 攻撃しない・あきらめの 数えも しない）
     */
    fightsWhenCornered: boolean;
  };
  /**
   * 攻撃を 始める 条件（上限の 距離は motion.reach）。わざの 表（moves・strikes）を 持つ 妖怪は 書かない（表の 距離で えらぶ）。
   * 首の のびる 妖怪（traits.longNeck）は さらに 首の 道すじが 要る
   */
  attack?: {
    /** 距離の 下限（ブロック。書かない = なし） */
    min?: number;
    /** true: 上限の 距離に 当たりの ゆとり（AI_CONST.attackPad）を 足す */
    reachPad?: boolean;
    /** 高さの 差の 上限（ブロック。当たりの ゆとり AI_CONST.attackPadY を 足して 見る。書かない = 見ない） */
    maxDy?: number;
    /**
     * 前にしか 攻撃しない: 距離は 前の 向きに 測り、よこは halfWidth（ブロック。attackPad を 足す）の 中だけ。
     * 始める ときに 向きを そろえない（書かない = まわり どこでも。向きを そろえてから 始める）
     */
    front?: { halfWidth: number };
  };
}

/**
 * 動きの「分かれ道」の印（#308 段階 4-4）。コードに `kind === 'nurikabe'` と書く代わりに、ここに印を書く。
 * 書かなかった印は「なし」（false・1・空）。国の妖怪を足すときは、同じ動きをしたい妖怪に 同じ印を書けば 使える。
 * 形を作る class（models/<kind>.ts）や 追いかけ方の switch は コードのまま（never で 全種類を 強制）。
 */
export interface YokaiTraits {
  /** ゆらゆら落ちる: 2 ブロック以上の段差から 落ち葉のように 横にゆれて落ち、落下ダメージなし。追いかけるときは 落ちて倒れる深さでも 降りる（からかさ） */
  floatsDown?: boolean;
  /** 重い攻撃（虹のはじき）でしか のけぞらない: ふつうの攻撃では 押されない・うきあがらない（ぬりかべ） */
  knockOnlyHeavy?: boolean;
  /** 向いている方へしか 進まない: 行きたい向きと 30 度以上 ずれていると その場で 向きだけ かえる（ぬりかべ） */
  walksFacing?: boolean;
  /** みず の中で かたまって 石になる: かたまるほど おそくなり・攻撃しなくなり、全部かたまると まわりを石にして たおれる（ぬりかべ） */
  turnsToStone?: boolean;
  /** 体当たり（ふれる）ダメージの倍率。書かなければ 1 倍（ぬりかべ = 4） */
  contactMul?: number;
  /** 攻撃が 出るたびに、たおれた体が 重なる ブロックを こわす（ぬりかべのたおれこみ） */
  crushesBlocks?: boolean;
  /** 同時に出られる数に 上限がある: 上限は 設定 `nurikabeMax`。いっぱいのあいだは 出現のくじで 重み 0 になる（ぬりかべ） */
  limitedCount?: boolean;
  /** 首をのばして攻撃する: 攻撃の前に 首の とどく道すじを 調べ（とどかなければ 攻撃しない）、パリィは 首の先（頭）からの向きで 見る（ろくろくび） */
  longNeck?: boolean;
  /** 水の中を およぐ（TAKO-1）: 陸に 上がらない・落ちない・水の 列にだけ わく・体当たりも 自分からの 攻撃も しない。動きの 数は YokaiDef の swim（タコはちまき） */
  swims?: boolean;
  /** まっすぐ 来ないで まわりを 大きく まわってから とびこむ（NOPPERA-1。ai/circle.ts。数は circleTuning.ts と YokaiDef の circle） */
  circles?: boolean;
  /** 高い 所を まわって、空から 突進する（MOMEN-1。ai/soar.ts。数は ai/soarTuning.ts） */
  soars?: boolean;
  /** 夜でも 暗くしない「光る」体の色（もとの色。色ちがいの段階の色は 自動でそろう）（ちょうちんの 胴） */
  glowColors?: readonly number[];
}

/**
 * およぐ 妖怪の 数（TAKO-1 §4.2。traits.swims の 妖怪だけ 書く）。時間は 秒・距離は ブロック・速さは ブロック/秒。
 * 1 コマ = 1/60 秒（60 コマ = 1 秒）。ぜんぶ ここ 1 か所。
 */
export interface YokaiSwim {
  /** はやく すすむ 時間（秒） */
  goSeconds: number;
  /** とまる（ふわふわ）時間（秒）。この間に 向きを かえる */
  restSeconds: number;
  /** はやく すすむ 速さ */
  goSpeed: number;
  /** ふわふわ の 上下の 幅（±ブロック。見た目だけ）と 1 周の 長さ（秒） */
  bobAmp: number;
  bobSeconds: number;
  /** 体の いちばん 上が 水面から 何ブロック 下か: 下限・上限・出る ときの 深さ */
  depthMin: number;
  depthMax: number;
  depthSpawn: number;
  /** わく ためには 水の 深さ（ブロック）が これ 以上 いる */
  minWaterDepth: number;
  /** 向きを かえる 速さ（度/秒） */
  turnDegPerSec: number;
  /** りっくんが この きょり（ブロック）以内 なら すみを はく */
  inkRange: number;
  /** すみを はく 前の ため（秒） */
  inkChargeSeconds: number;
  /** すみの あと にげる 時間（秒）と 速さ */
  fleeSeconds: number;
  fleeSpeed: number;
  /** すみの まち時間（秒。この間は 近づいても はかない） */
  inkCooldownSeconds: number;
  /** けむりの 半径（ブロック）・のこる 時間（秒）・さいごに うすく なる 時間（秒） */
  inkRadius: number;
  inkLifeSeconds: number;
  inkFadeSeconds: number;
  /** 目が けむりの 中の とき 画面を 暗くする 黒い 板の こさ（0〜1）。外に 出てから 0 に もどる 時間（秒） */
  dimAlpha: number;
  dimFadeOutSeconds: number;
  /** たたかれて から ぺちん まで（秒）・ぺちんが とどく きょり（ブロック）・ダメージ（体力。1 = ハート半分）・まち時間（秒） */
  slapDelaySeconds: number;
  slapReach: number;
  slapDamage: number;
  slapCooldownSeconds: number;
  /** 体が 水の 外に なって から 消えるまで（秒） */
  dryLeaveSeconds: number;
}

/** swipe = 前を ひっかく。width = 当たる はば（二つ名の 体の 大きさも かかる） */
interface SwipeStrike {
  kind: 'swipe';
  width: number;
}
/**
 * dash = 走りながら 合図 → 曲がって 追う ダッシュを 1〜countMax 回（かぜきり。NOPPERA-1 §4.4）。距離は ブロック・長さは ステップ（1/60 秒）。
 * 合図の 長さは motion.hitSeconds。速さ・距離は 二つ名で かわらない。
 */
interface DashStrike {
  kind: 'dash';
  /** 当たる 所: 妖怪の 向きで 見た プレイヤーの 中心まで（左右・前後） */
  halfWidth: number;
  halfDepth: number;
  /** 1 回の ダッシュで 進む 距離と 長さ */
  distance: number;
  dashSteps: number;
  /** ダッシュの 回数の 上限（1〜これ の くじ） */
  countMax: number;
  /** ダッシュと ダッシュの 間（はじめの hopSteps で ふりむき・hopDistance まで とびのく。のこりは 止まって ねらう） */
  gapSteps: number;
  hopSteps: number;
  hopDistance: number;
  /** ダッシュ中に プレイヤーへ 曲がる 速さ（度/秒） */
  curveDegPerSec: number;
  /** ぜんぶ よけられた あと: ころがる 距離と 長さ → 隙 */
  rollDistance: number;
  rollSteps: number;
  recoverSteps: number;
  /** 当てた あと 止まる 長さ */
  hitStopSteps: number;
  /** 当てた 人を ふっとばす 距離 */
  knockbackDistance: number;
}

/**
 * 回りこむ 妖怪（traits.circles）の わざの 数。距離は ブロック。
 * 攻撃を 始める 距離と 当たる 前の 長さは motion.reach の 1 か所（ここには 書かない）。
 * かぜきり・大わらじ・ヌシの わざは、strike の しゅるい（kind）を 足して 書く。
 */
interface YokaiCircle {
  strike: SwipeStrike | DashStrike;
  /** 攻撃を 始める 距離の 下限（ブロック。上限は motion.reach）。近すぎる ときは はなれて から 始める（かぜきり） */
  attackRangeMin?: number;
  /** 体の 当たりの 箱（ブロック）。halfWidth = よこと 前後の 半分・height = 足もとからの 高さ（二つ名の 体の 大きさも かかる） */
  hitBox: { halfWidth: number; height: number };
}

/** 色ちがい 3 段階の 色（段階 2・3。{ もとの色: 新しい色 }。段階 1 = 今の色なので 書かない。DESIGN 13.1、BALANCE §2.4） */
export type VariantColors = Record<2 | 3, Record<number, number>>;

/** 二つ名の 頭の印の 位置の めやす（頭の グループの中での 箱の大きさ・高さ） */
export interface HeadSpec {
  /** はちまき: 帯の中心の高さ・横と奥行き */
  bandY: number;
  bandW: number;
  bandD: number;
  /** かんむり: 台の下の高さ・横と奥行き */
  crownY: number;
  crownW: number;
  crownD: number;
  /** 印の中心の ずれ（頭の グループの 原点が 体の中心でないとき）。なければ 0 */
  z?: number;
  /** 印ぜんたいの 大きさの 倍率（大きな体に 合わせる）。なければ 1。ここの 数は 倍率で 割った 値で 書く */
  k?: number;
}

/** 妖怪 1 種の 全部の値 */
export interface YokaiDef {
  /** 画面・ログ・ドロップ表の文に出す名前（ひらがな） */
  name: string;
  basis: YokaiBasis;
  motion: YokaiMotion;
  ai: YokaiAi;
  sense: YokaiSense;
  /** ドロップ表（上から 順に 判定） */
  drops: readonly DropRow[];
  colors: VariantColors;
  head: HeadSpec;
  /** 国の 重みの 土台（はらっぱの 行。国ごとの「多め +15・ほか −5」は countryTable.ts の emphasis） */
  country: { base: number };
  /** 「たおした」実績の 名前（名前の 部分。文は achievements/defs.ts） */
  achievement: { name: string };
  /** 追いかけ方（泳ぐ・飛ぶ・回りこむ いがいは かならず。書き忘れは ai/approach.test.ts が 落とす） */
  approach?: YokaiApproach;
  /** 動きの分かれ道の印（書かない = どれも なし） */
  traits?: YokaiTraits;
  /** およぐ 数（traits.swims の 妖怪だけ） */
  swim?: YokaiSwim;
  /** 回りこみの あとの わざの 数（traits.circles の 妖怪だけ） */
  circle?: YokaiCircle;
  /** 二つ名の 速さの 倍率を 1 に する（書かない = 二つ名の 表の とおり） */
  titleSpeedFixed?: boolean;
  /** 攻撃力の 上限（体力。M・二つ名・つよさを ぜんぶ かけた あとで 見る）。normal = ふつう〜たいしょう。書かない = stats.ts の ATTACK_CAP */
  attackCap?: { normal: number; nushi: number };
  /** 次の 攻撃まで（ステップ。毎回 この 間の 乱数）。書かない = motion.cooldownSeconds */
  cooldownSteps?: { min: number; max: number };
  /** わざの 表（ai/moves.ts） */
  moves?: YokaiMoves;
  /** 心（性格と 行動の くじ。ai/mind.ts）。書いたら strikes と cooldownSteps も 書く */
  mind?: YokaiMindDef;
  /** 心の ある 妖怪の わざの 表（わざの 名前 → 数。ai/strikes.ts）。はじめの 1 つが ふつうの 攻撃（attackNow が 使う） */
  strikes?: Readonly<Record<string, YokaiStrikeDef>>;
  /** ステップで 動く（書かない = 歩く） */
  steps?: YokaiStepDef;
  /** 二つ名なしの ときに 落とす ようかいダマ（こ。min〜max を 同じ わりあいで）。書かない = dama/damaTuning.ts の DAMA.normal */
  dama?: { min: number; max: number };
}
