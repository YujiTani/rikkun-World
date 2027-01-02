/** PlayerCombat（戦い・体力）の 窓口の 型。PlayerCombat.ts から 分けた（1 ファイル 800 行まで） */
import type { AttackDecision } from './attackFacing';
import type { ArmorSlot, CombatEvent, DamageKind, Inventory, ItemId, ItemStack, PlayerState, SpawnPoint, Vec3, VoxelWorld, W2Settings, YokaiWorld } from '../contracts';
import type { DropField, DropView } from '../drops';
import type { Rng } from '../world/gen/random';
import type { CombatConfig } from './config';

/** 防具の窓口（M4。`ArmorSystemImpl` が合う） */
export interface CombatArmorPort {
  /** 妖怪の攻撃を受けた。カットする量（体力の単位）を返す */
  cut(kind?: DamageKind, amount?: number): number;
  equipped(slot: ArmorSlot): ItemId | null;
  /** WEAPON-2: へった 量つき（やられて ふくろへ 入れる とき） */
  equippedStack?(slot: ArmorSlot): ItemStack | null;
  /** そうびのマスを空にして中身を返す */
  take(slot: ArmorSlot): ItemId | null;
  resetHits(): void;
}

/** `playerHit` に `blocked`（防具でふせいだ）を足した形。contracts の型より広い */
export type PlayerHitEvent = Extract<CombatEvent, { type: 'playerHit' }> & { blocked?: boolean };

/** 落ちたアイテム 1 つ（マス 1 つ分。slots は 1 つだけ） */
export type DropBag = DropView;

/** `DigSystem` が `primary` の入口で呼ぶ窓口（M3 §2.6） */
export interface PunchGate {
  /** やられているあいだ true（遊びの入力を無視する） */
  blocksInput(): boolean;
  /** HURT-1: 怯み中（やられたのではなく）。ためわざを消さないために DigSystem が見る */
  flinching?(): boolean;
  /** ふっとび〜起き上がりの あいだ true（レジェンダリーの ためも 消す） */
  knockedDown?(): boolean;
  /**
   * 毎ステップ呼ぶ。パンチを進める。このステップが「パンチ」なら true（ほらない）。
   * blockDistance: 線がブロックにふれる距離（なければ null）
   */
  primaryStep(primary: boolean, eye: Vec3, dir: Vec3, blockDistance: number | null, attack?: AttackDecision | null): boolean;
  /** 左クリックしたら 妖怪をたたくか（とどく距離内で いちばん手前が妖怪。ヒント用。primaryStep と同じ判定） */
  aimsYokai?(eye: Vec3, dir: Vec3, blockDistance: number | null): boolean;
  /** 同じ判定で、ねらっている妖怪の id（いなければ null。ふちどり用） */
  aimedYokai?(eye: Vec3, dir: Vec3, blockDistance: number | null): number | null;
  /** WEAPON-3: パンチの 間は その向き u（始めた ステップで 固定）。そうでなければ（古い 線で 当てる ときも）null */
  punchDirDeg?(): number | null;
  /** そのマスに妖怪の当たりの箱があるか（ブロックを置けない） */
  placeBlocked(x: number, y: number, z: number): boolean;
}

/** 持っている武器のパンチの値（M4。`ToolSystemImpl` が合う。なければ config の値） */
export interface PunchTool {
  punchParams(): { damage: number; reach: number; ticks: number };
  /** パンチを始めた（人形の振り用） */
  onPunchStart(): void;
}

export interface CombatPlayerPort {
  get(): PlayerState;
  set(v: { position?: Vec3; velocity?: Vec3; yawDeg?: number; pitchDeg?: number }): void;
}

export interface CombatDeps {
  world: VoxelWorld;
  player: CombatPlayerPort;
  inventory: Inventory;
  /** 妖怪（担当 B）。作る順番の都合で、あとから渡せるように関数にする */
  yokai: () => YokaiWorld;
  /** スタート地点（そのとき計算し直す） */
  spawn: () => SpawnPoint;
  /** 持っている武器の強さ・距離・当たるまで（M4） */
  tool?: PunchTool;
  /** もちもの画面が開いていれば閉じる */
  closeInventory?: () => void;
  /** やられたとき・ふくろを拾ったとき・ふくろが消えたとき 保存してほしい */
  requestSave?: () => void;
  config?: CombatConfig;
  /** 落とすマスをきめる乱数（シード付き） */
  rng?: Rng;
  /** 落ちたアイテムの置き場（妖怪のドロップと共通）。なければ自分で作る */
  drops?: DropField;
  /** COOP-1 3a: false なら 渡された drops を 毎ステップ 進めない（2P 用。世界の 落とし物は 1P 側が 1 回だけ 進める）。なければ true */
  tickDrops?: boolean;
  /** M4: 防具（ふせぐ・やられたとき落とす） */
  armor?: CombatArmorPort;
  /** WEAPON-2: 設定の入れ物（刀の 照準の 距離・たいきゅうの へりかた）。なければ 初期値 */
  settings?: W2Settings;
  /** M4: 拾って入った（自分で作る DropField 用。拾ったログ） */
  onPickup?: (item: ItemId, count: number) => void;
  /** CHAR-1 第 5.2 版 §4.5: 届く距離の はかり始め P を `out` に入れる（なければ 線の出どころ（S）から はかる） */
  reachOrigin?: (out: Vec3) => Vec3;
  /** WEAPON-3: 体の点 B を `out` に入れる（かべごしの 線の 出どころ。なければ 足もと + 1.40） */
  bodyPoint?: (out: Vec3) => Vec3;
  /** CHAR-1 第 5.2 版 §4.5: S からの線が 妖怪に当たらないときの「やさしい ねらい補助」。えらんだ妖怪の id か null */
  assist?: (eye: Vec3, dir: Vec3, reach: number) => number | null;
  /** WEAPON-9: 受ける ダメージの 倍率（シャイニング中 1/3。防具の あとに かけて 切り上げ）。なければ 1 */
  takenMul?: () => number;
  /** TOWN-1 1C（1.3）: true の あいだ こうげきで 押されない・はねない（よろずやの 画面を 開いて いる 人は その場に 止まる。ダメージは 外と 同じ） */
  holdStill?: () => boolean;
  /** NOPPERA-1: true の あいだ ふっとばない（ダメージと 今の 怯みだけ。位置も 変えない。中身は knockStop.noKnockdownOf） */
  noKnockdown?: () => boolean;
  /** WEAPON-9: true の あいだ 落下ダメージを 出さない（シャイニング中・おわって 着地するまで） */
  noFall?: () => boolean;
  /** WATERFALL-1 版 2: こげた ブロックに ふれて いるか（足もと・体の となり。なければ ふれない） */
  scorched?: () => boolean;
}

export interface CombatHookState {
  hp: number;
  maxHp: number;
  dead: boolean;
  invincibleTicks: number;
  /** HURT-1: 怯みののこりステップ */
  flinchTicks: number;
  punching: boolean;
  punchTick: number;
  lastDamageTick: number;
}
