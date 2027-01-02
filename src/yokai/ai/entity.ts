import type * as THREE from 'three';
import type { DashState } from './dash';
import type { ProjectileShot, YokaiKind, YokaiState, YokaiTitle } from '../../contracts';
import type { YokaiBase } from '../common';
import type { KindAi } from './config';
import type { HpBar } from './hpBar';
import type { MoveState } from './moves';

/** MOMEN-1 PR 2: 一反木綿の 仲良し（ai/momenFriend.ts が 持ち主） */
export interface MomenBond {
  progress: number;
  /** その人が たこを あげて 進めた ステップ */
  share1: number;
  share2: number;
  /** 進みが 止まって からの ステップ */
  idle: number;
  /** この ステップに 進んだ（よろこんで いる） */
  joying: boolean;
  /** よろこびの 動きを して いた（終わったら 低い 所へ） */
  joyed: boolean;
  /** たこを あげて いる 人（段 2・3 の まわる 中心） */
  kiteWho: 1 | 2;
  friendOf: 1 | 2 | null;
  pinned: boolean;
  /** 固定へ おりて いる 途中 */
  settling: boolean;
  outSteps: number;
  /** 人が 歩いた（次に 止まった ときに 休む 場所を 決める） */
  walked: boolean;
  rest: { x: number; z: number } | null;
  blocked: number;
  /** 仲良くなった 直後: ワープせず 飛んで 降りて くる */
  landing: boolean;
}

/** MOMEN-1: 友だちの 一反木綿（こうげき・ねらい・数に 入れない） */
export const isFriend = (e: { bond?: MomenBond | null }): boolean => e.bond?.friendOf != null;

/** 1 ステップの長さ（秒） */
export const DT = 1 / 60;
export const DEG = Math.PI / 180;
/** 虹の はじき中だけの 重力（g=2h/t²: 高さ 6・0.4 秒 → 75） */
export const HEAVY_G = 75;

/**
 * およぐ 妖怪（traits.swims）の 1 体ぶんの 状態（TAKO-1。ai/swim.ts が 読み書きする）。数は content/yokai/<kind>.ts の swim。
 * 時間は ぜんぶ ステップ（1/60 秒）で 数える。
 */
export interface SwimState {
  /** 'cycle' = はやく → とまる のくり返し / 'charge' = すみの ため / 'flee' = すみの あと にげる */
  mode: 'cycle' | 'charge' | 'flee';
  /** cycle の 何ステップ目か（0〜go+rest-1。go ステップ 未満が はやく すすむ） */
  cycleStep: number;
  /** 次に すすむ 向き（ラジアン。とまっている 間に ここへ 向きを かえる） */
  heading: number;
  /** charge / flee ののこり ステップ */
  modeLeft: number;
  /** すみを また はけるように なるまで（ステップ） */
  inkCool: number;
  /** ぺちんまで のこり（-1 = 予定なし）・ぺちんの まち時間のこり */
  slapLeft: number;
  slapCool: number;
  /** 前のステップの 体力（たたかれたかを 見る） */
  lastHp: number;
  /** 体が 水の 外に いる ステップ数 */
  dry: number;
  /** flee の 向き（単位ベクトル。りっくんから はなれる 向き） */
  fleeX: number;
  fleeZ: number;
}

/** 空を 飛ぶ 妖怪の 合図〜行きすぎ（体を 押されない。影 = 当たる 所が ずれないように） */
export function soarPinned(e: { soar: SoarState | null }): boolean {
  const p = e.soar?.phase;
  return p === 'windup' || p === 'dive' || p === 'overshoot' || p === 'hold';
}

/** 回りこみの 段: 近づく・まわる・とびこむ・はなれる・まっすぐ（まわれない とき） */
export type CirclePhase = 'approach' | 'circle' | 'pounce' | 'leave' | 'straight';

/**
 * 回りこむ 妖怪（traits.circles）の 1 体ぶんの 状態（NOPPERA-1。ai/circle.ts が 読み書きする）。
 * 時間は ステップ（1/60 秒）。数は ai/circleTuning.ts。
 */
interface CircleState {
  phase: CirclePhase;
  /** まわる 向き: +1 = atan2(z, x) が ふえる 向き・-1 = へる 向き */
  side: 1 | -1;
  /** 今の「まわる」で まわった 角度（度）と 目標 */
  swept: number;
  goal: number;
  /** 今の 段に 入ってからの ステップ */
  steps: number;
  /** 今の「まわる」で 反対まわりに 変えたか */
  flipped: boolean;
  /** ふさがりを 見る 区間: ステップ数・進む はずの 長さ・進んだ 長さ（ブロック） */
  winSteps: number;
  winWant: number;
  winGot: number;
  /** 攻撃を 始めた（次に 動くときは はなれる） */
  attacked: boolean;
  /** あきらめる 数え始めと、最後に 動いた ステップ（YokaiField.steps） */
  giveFrom: number;
  lastStep: number;
  /** 近すぎて はなれようと して、はなれられなかった 長さ（ステップ） */
  backStuck: number;
  /** この ステップまで プレイヤーに 気づかない */
  ignoreUntil: number;
}

/** 空を 飛ぶ 妖怪の 段（MOMEN-1）。idle = 気づく 前と 忘れた あと。fall = 壁・屋根・パリィで 落ちる */
export type SoarPhase = 'idle' | 'circle' | 'windup' | 'dive' | 'overshoot' | 'hold' | 'fall' | 'recover' | 'rise';

/**
 * 空を 飛ぶ 妖怪（traits.soars）の 1 体ぶんの 状態（ai/soar.ts が 読み書きする）。時間は ステップ、数は ai/soarTuning.ts。
 */
export interface SoarState {
  phase: SoarPhase;
  /** 今の（最後の）攻撃。まだ なければ null（1 回目は かならず 突進） */
  move: 'dive' | 'grab' | null;
  /** その 段の 何ステップ目か（段に 入った ステップが 0） */
  step: number;
  /** 攻撃を 始められない まま の ステップ（giveUpSteps で 去る） */
  wait: number;
  /** 輪の 上に つづけて いる ステップ */
  ring: number;
  /** まわる 向き（circle.ts と 同じ）と、つぎに 反対に できるまで */
  side: 1 | -1;
  flipCool: number;
  /** 決まった ねらい（むね） */
  aimX: number;
  aimY: number;
  aimZ: number;
  /** 突進の 向き（単位ベクトル）と のこりの 長さ */
  dirX: number;
  dirY: number;
  dirZ: number;
  remain: number;
  /** 地面の 影（= 当たる 所）。中心・高さ・向き（ラジアン）・長さ・はば */
  shadowX: number;
  shadowY: number;
  shadowZ: number;
  shadowYaw: number;
  shadowLength: number;
  shadowWidth: number;
  /** この 突進で もう 当たったか・出来事を 配ったか */
  struck: boolean;
  /** パリィ・よろけで 落ちて いる（隙は 足さない） */
  parried: boolean;
  /** 落ちる 速さ（ブロック/秒） */
  fallSpeed: number;
  /** 見た目の 上下の かたむき（ラジアン。突進の とき 頭を 下げる） */
  pitch: number;
  /** 昼の 子（soarCalm.ts）の 高さ: low = 昼・朝の 低い 所、high = 夕方の 高い 所。null = 夜の 動き */
  calm: 'low' | 'high' | null;
  /** 高さを うつす とちゅう: はじめの 高さと たった ステップ */
  changeFrom: number;
  changeStep: number;
  /** たたかれて はなれる 1 ステップの ずれと のこり */
  fleeX: number;
  fleeZ: number;
  fleeLeft: number;
  /** 近くに だれも いない ステップ */
  lonely: number;
  /** ふわふわの 進む 向き（ラジアン）と たった ステップ */
  driftYaw: number;
  driftStep: number;
}

/**
 * 妖怪 1 体ぶんの 状態（YokaiManager が 持ち、各「係」の 部品が 1 体ずつ 受けとって 読み書きする）。
 */
export interface Ent {
  id: number;
  kind: YokaiKind;
  model: YokaiBase;
  x: number;
  y: number;
  z: number;
  /** ラジアン。0 = 北（-Z）、時計回り */
  yaw: number;
  hp: number;
  maxHp: number;
  state: YokaiState;
  ai: boolean;
  age: number;
  /** 次の攻撃までのこり */
  cool: number;
  attackSteps: number;
  /** ダッシュの わざ（ai/dash.ts）の 今の 区間。攻撃の はじめに 入る。ほかの 妖怪は null */
  dash: DashState | null;
  vy: number;
  /** AI を 止めた ちょうちんが 置かれた 高さ（これより 下へは おりない。WEAPON-5 のテスト用） */
  homeY: number;
  wanderLeft: number;
  wandering: boolean;
  wanderYaw: number;
  bestDist: number;
  lastProgress: number;
  /** いま かけている明るさ（光があるとき。変わったときだけ色を塗りなおす） */
  bright: number;
  searchSteps: number;
  lastSeenX: number;
  lastSeenZ: number;
  /** SIGHT-1: 追いかけ中に 見えない 状態が 続いた ステップ数（見えたら 0） */
  unseenSteps: number;
  knockLeft: number;
  /** ノックバックの 1 ステップ あたりの 水平の 距離 */
  knockStep: number;
  /** 上へ の 初速（ブロック/秒）。0 より 大きい あいだ は うきあがっている */
  knockUpV: number;
  /** 虹の はじきで とんでいる あいだ true（おりても 落下ダメージを 受けない。いたそうに しない） */
  airSafe: boolean;
  knockDx: number;
  knockDz: number;
  /** WEAPON-9: 長い はじきの 全部の 距離・全部の ステップ(0 = 一定の 速さ) */
  knockTotal: number;
  knockT: number;
  motion: 'wait' | 'move';
  leaveAt: number;
  marks: HpBar | null;
  marksLeft: number;
  /** 二つ名（出たときに決める） */
  title: YokaiTitle;
  /** 出た場所の倍率 M */
  m: number;
  /** 1 回の攻撃力・たおしたときの経験値・はやさの倍率・ドロップを引く回数・からだの大きさ（M と二つ名から） */
  attack: number;
  xp: number;
  speedMul: number;
  dropRolls: number;
  /** TOWN-1 1A: 1P・2P が 1 回でも 当てたか（たおした とき ようかいダマを わたす 人） */
  hit1: boolean;
  hit2: boolean;
  bodyScale: number;
  /** 体の大きさを入れた 動きの数（半径・高さ。のぼれる段などは そのまま） */
  dims: KindAi;
  /** 色の段階の うすい色の上乗せ（0 = なし） */
  stage: 1 | 2 | 3;
  appearScale: number;
  remove: boolean;
  /** 落ち始めた高さ（落ちていなければ NaN） */
  fallFrom: number;
  /** からかさ: ゆらゆら落ちている最中か、その経過ステップ */
  floating: boolean;
  swayStep: number;
  /** ぬりかべ: みず でかたまった度合い 0〜1 */
  stone: number;
  /** WEAPON-5: このステップは よろけている（ステップのはじめに 決める） */
  stag: boolean;
  /** WEAPON-5: よろけの ふらつきの 位相 */
  stagPhase: number;
  /** TAKO-1: およぐ 妖怪（traits.swims）だけ。ほかは null */
  swim: SwimState | null;
  /** YUKI-1: ペアで 出た 相手（1 人ずつ 出た 子は null）・たおされた・ひるみの のこり（ステップ）・相手を なくした */
  mate: Ent | null;
  felled: boolean;
  daze: number;
  widow: boolean;
  /** YUKI-1: わざの 表の ある 妖怪（content の moves）が はじめて 使う ときに 入る。ほかは null */
  moves: MoveState | null;
  /** さいごに 体力を へらした 人（氷の 壁の 向き）。まだ なければ 0 */
  hurtBy: 0 | 1 | 2;
  /** NOPPERA-1: 回りこむ 妖怪（traits.circles）が 追いかけ始めたら 入る。ほかは null */
  circle: CircleState | null;
  /** MOMEN-1: 空を 飛ぶ 妖怪（traits.soars）だけ 動き始めたら 入る。ほかは null */
  soar: SoarState | null;
  /** MOMEN-1: 仲良し（一反木綿だけ。なければ null） */
  bond: MomenBond | null;
  /** MINE-1A §4.3: 自動で 出た 妖怪か（手で 出した 物は false。見つけられなくても 消えない） */
  auto: boolean;
  /** MINE-1A §4.3: 出た とき、または 最後に プレイヤーを 見つけて いた ステップ（YokaiField.steps）。ここから yokaiForgetSteps たつと 去る */
  foundAt: number;
  /** COOP-1: ねらっている 相手（1 = 1P・2 = 2P。ステップの はじめに 近い方から 決める） */
  target: 1 | 2;
  /** MINE-1F §4.5: やかたの 二つ名〔ふつうの きまりの 外: 地下の 上限・横 64・夜明け・見つけられない で 消えない〕 */
  free: boolean;
  /** MINE-1F §4.5: この ステップ（YokaiField.steps）まで 攻撃しない・体当たりしない〔あらわれた ゆとり〕。0 ＝ なし */
  graceUntil: number;
}

/** 飛んで いる 玉の 形と 動き（火の玉 = models/chochin.ts・雪玉 = models/yukiFx.ts） */
interface Projectile {
  readonly group: THREE.Group;
  readonly position: THREE.Vector3;
  readonly dir: THREE.Vector3;
  speed: number;
  alive: boolean;
  start(pos: THREE.Vector3, dir: THREE.Vector3): void;
  update(dt: number): void;
  reflect(dir: THREE.Vector3, speed: number, range: number): void;
}

export interface LiveFireball {
  /** 雪玉: はじめの 壁の 確かめで 後ろへ のばす 長さ（ブロック） */
  back?: number;
  id: number;
  fb: Projectile;
  shot: ProjectileShot;
  /** 出した 妖怪の 種類（当たった ときの by） */
  kind: YokaiKind;
  /** 当たりを 見る 箱の 半分（ブロック） */
  half: number;
  owner: number;
  /** 出した妖怪の攻撃力（出した時点の数） */
  damage: number;
  /** WEAPON-5: はね返した（プレイヤーには もう 当たらない） */
  reflected: boolean;
  /** COOP-1: 出した 妖怪が ねらっていた 相手（この 人の 箱で 当たりを 見る） */
  who: 1 | 2;
}


/**
 * 係どうしで 共有する 「いまの ステップ」の 入れ物（妖怪の 列・ステップの 数・プレイヤーの 足もと）。
 * YokaiManager が 1 つだけ 作り、update のはじめに 書きかえる。部品は これだけを 受けとる（YokaiManager 全体は 渡さない）。
 */
export interface YokaiField {
  ents: Ent[];
  /** update を 呼んだ 回数 */
  steps: number;
  /** いま 見ている ねらい相手（f.who）の 足もとの中央。部品は ここを 読む（妖怪ごとに aimAt で 書きかえる） */
  px: number;
  py: number;
  pz: number;
  /** px/py/pz は だれか（1 = 1P・2 = 2P） */
  who: 1 | 2;
  /** 1P の 足もと（ステップの はじめに 書く） */
  p1: { x: number; y: number; z: number };
  /** ねらえる 2P の 足もと（on = いる） */
  p2: { on: boolean; x: number; y: number; z: number };
  /** MOMEN-1: 一反木綿に 乗って いる 人は どの 妖怪にも ねらわれない */
  riding1?: boolean;
  riding2?: boolean;
}
