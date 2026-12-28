import type {
  ArmorSlot,
  ChillEffect,
  CombatEvent,
  DamageKind,
  Inventory,
  ItemId,
  ItemStack,
  KnockSpec,
  PlayerCombat,
  PlayerState,
  SpawnPoint,
  Vec3,
  VoxelWorld,
  W2Settings,
  YokaiKind,
  YokaiWorld,
} from '../contracts';
import { bodyFree } from './bodyFree';
import { Chill, type ChillState } from './chill';
import { MAGMA_TUNING } from '../world/blocks/liquids';
import { createW2Settings } from '../contracts';
import { isBladeItem } from '../tools/blade';
import { takeDropBag } from '../duo/p2Bag';
import { DropField, type DropView } from '../drops';
import { createRng, type Rng } from '../world/gen/random';
import { knockbackMulOf } from '../craft/samuraiPower';
import { bearingDeg, centerOfYokai, inPunchFan, wallBetween, type AttackDecision } from './attackFacing';
import { iceWallAimed, iceWallBetween, strikeIceWall } from './iceWallStrike';
import { GHOST_ID_MIN } from './ghostIds';
import { Knockdown, type KnockPhase } from './knockdown';
import {
  KNOCKBACK_TICKS,
  fallDamage,
  createCombatConfig,
  type CombatConfig,
} from './config';

const MAX_QUEUE = 256;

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

/** プレイヤーの戦い・体力・やられる（M3 §2.6〜§2.8・§4.5・§4.6） */
export class PlayerCombatImpl implements PlayerCombat, PunchGate {
  readonly config: CombatConfig;
  private readonly rng: Rng;
  private tickCount = 0;

  private hpNow: number;
  private isDead = false;
  private deadTicks = 0;
  private deathPos: Vec3 = { x: 0, y: 0, z: 0 };
  private invincible = 0;
  /** HURT-1: 怯みののこりステップ */
  private flinch = 0;
  private sinceDamage = 0;
  private lastDamageTick = -1;
  private kbTicks = 0;
  private kbX = 0;
  private kbZ = 0;
  private readonly knockdown: Knockdown;
  private readonly chillNow: Chill;
  /** 落ちているあいだの いちばん高かった y（地面・水にいるあいだは今の y） */
  private fallPeak = 0;
  private fallPrevY = 0;
  private lastFallDamage = 0;

  private punchTickNow = 0;
  /** いまのパンチを始めたときの値（途中で持ちかえても そのまま） */
  private pDamage = 1;
  private pReach = 3;
  private pTicks = 30;
  /** いまのパンチを始めたときに 持っていた もの（たいきゅうを へらす 先の 見分け用） */
  private pItem: ItemId | null = null;
  /** WEAPON-3: パンチを 始めた ステップの 向き u と えらんだ 妖怪（legacy = 線で 当てる ときは null） */
  private pDir: number | null = null;
  private pTarget: number | null = null;
  private readonly bodyTmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly centerTmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly w2: W2Settings;
  private readonly reachTmp: Vec3 = { x: 0, y: 0, z: 0 };
  /** 直前の妖怪のねらいが 補助で えらばれた妖怪の id（線がそのまま当たったときと いないときは null。テストの窓口用） */
  lastAssist: number | null = null;

  readonly drops: DropField;

  private drainQueue: CombatEvent[] = [];
  private hookQueue: CombatEvent[] = [];

  constructor(private readonly d: CombatDeps) {
    this.config = d.config ?? createCombatConfig();
    this.rng = d.rng ?? createRng(31337);
    this.w2 = d.settings ?? createW2Settings();
    this.hpNow = this.config.playerMaxHp;
    this.knockdown = new Knockdown({ world: d.world, player: d.player, config: this.config });
    this.chillNow = new Chill(this.config);
    this.drops =
      d.drops ??
      new DropField({
        world: d.world,
        inventory: d.inventory,
        player: () => d.player.get().position,
        rng: this.rng,
        ticks: this.config.dropBagTicks,
        pickupRadius: this.config.pickupRadius,
        requestSave: d.requestSave,
        onPickup: d.onPickup,
      });
  }

  // ---------------------------------------------------------- PlayerCombat

  hp(): number {
    return this.hpNow;
  }
  maxHp(): number {
    return this.config.playerMaxHp;
  }
  dead(): boolean {
    return this.isDead;
  }
  invincibleTicks(): number {
    return this.invincible;
  }

  /** HURT-1: 怯みののこりステップ（0 なら怯んでいない）。ふっとび〜起き上がりも 怯みに 数える */
  flinchTicks(): number {
    return this.knockdown.active() ? Math.max(1, this.knockdown.left()) : this.flinch;
  }

  /** HURT-1: 怯み中か（やられたのとはちがう。ためわざは怯みで消さない） */
  flinching(): boolean {
    return (this.flinch > 0 || this.knockdown.active() || this.chillNow.frozen()) && !this.isDead;
  }

  /** NOPPERA-1: ふっとび〜起き上がりの あいだ */
  knockedDown(): boolean {
    return this.knockdown.active() && !this.isDead;
  }

  /** 今の 区間と のこり ステップ（テストと 形の 窓口） */
  knockState(): { phase: KnockPhase; left: number } {
    return { phase: this.knockdown.phase(), left: this.knockdown.left() };
  }

  damage(amount: number, by: YokaiKind, from: Vec3, kind: DamageKind = 'normal', knock?: KnockSpec, effect?: ChillEffect): boolean {
    return this.hurt(amount, by, from, false, kind, knock, effect);
  }

  /** YUKI-1: こおって いるか・のこり・歩き走りの 倍率 */
  frozen(): boolean {
    return this.chillNow.frozen();
  }
  chill(): ChillState {
    return this.chillNow.state();
  }
  moveMul(): number {
    return this.chillNow.moveMul();
  }

  /** M7: 体力を もどす（食べもの）。最大をこえない。やられている間は 0。実際に もどった量を返す */
  heal(amount: number): number {
    if (this.isDead || !(amount > 0)) return 0;
    const before = this.hpNow;
    this.hpNow = Math.min(this.config.playerMaxHp, this.hpNow + amount);
    return this.hpNow - before;
  }

  drainEvents(): CombatEvent[] {
    const out = this.drainQueue;
    this.drainQueue = [];
    return out;
  }

  // ---------------------------------------------------------- テストの窓口用

  takeHookEvents(): CombatEvent[] {
    const out = this.hookQueue;
    this.hookQueue = [];
    return out;
  }

  hookState(): CombatHookState {
    return {
      hp: this.hpNow,
      maxHp: this.config.playerMaxHp,
      dead: this.isDead,
      invincibleTicks: this.invincible,
      flinchTicks: this.flinchTicks(),
      punching: this.punchTickNow > 0,
      punchTick: this.punchTickNow,
      lastDamageTick: this.lastDamageTick,
    };
  }

  /** ハートを全部回復する（レベルアップ）。やられているあいだは何もしない */
  healFull(): void {
    if (this.isDead) return;
    this.hpNow = this.config.playerMaxHp;
    this.emit({ type: 'regen', tick: this.tickCount, hp: this.hpNow });
  }

  /** 体力を n にする（0 ならそのステップでやられる） */
  setHp(n: number): void {
    if (this.isDead) return;
    const v = Math.max(0, Math.min(this.config.playerMaxHp, Math.round(n)));
    this.hpNow = v;
    this.sinceDamage = 0;
    this.lastDamageTick = this.tickCount;
    if (v <= 0) this.die();
  }

  /** n のダメージを受けたのと同じ（むてき・回復の待ちも同じ。押されはしない）。by を渡すと その妖怪の攻撃として防具を通り、playerHit も出る */
  debugDamage(n: number, by: YokaiKind | null = null): boolean {
    return this.hurt(n, by, null);
  }

  bags(): DropBag[] {
    return this.drops.list();
  }

  // ---------------------------------------------------------- パンチ（DigSystem から）

  blocksInput(): boolean {
    return this.isDead || this.flinch > 0 || this.knockdown.active() || this.chillNow.frozen();
  }

  placeBlocked(x: number, y: number, z: number): boolean {
    return this.d.yokai().occupies(x, y, z);
  }

  aimsYokai(eye: Vec3, dir: Vec3, blockDistance: number | null): boolean {
    return this.aimedYokai(eye, dir, blockDistance) !== null;
  }

  aimedYokai(eye: Vec3, dir: Vec3, blockDistance: number | null): number | null {
    if (this.isDead) return null;
    const tp = this.d.tool?.punchParams();
    // 刀は わざの ふりわけ用に 照準の 線 4.5（WEAPON-2 §2.1 の 6）
    const reach = this.holdingBlade() ? this.w2.bladeAimReach : tp ? tp.reach : this.config.punchReach;
    return this.pickYokai(eye, dir, blockDistance, reach);
  }

  /**
   * ねらう妖怪（CHAR-1 第 5.2 版 §4.5）。(1) 出どころ eye（S）からの線が ブロックより手前で 妖怪に当たり、
   * 届く距離を P から はかって 内なら その妖怪。(2) なければ やさしい ねらい補助（ブロックに当たっていても 妖怪を優先）。
   */
  private pickYokai(eye: Vec3, dir: Vec3, blockDistance: number | null, reach: number): number | null {
    const ro = this.d.reachOrigin ? this.d.reachOrigin(this.reachTmp) : null;
    const span = ro ? Math.hypot(eye.x - ro.x, eye.y - ro.y, eye.z - ro.z) : 0;
    const limit = reach + span;
    const maxD = blockDistance === null ? limit : Math.min(blockDistance, limit);
    const hit = this.d.yokai().raycast(eye, dir, maxD);
    this.lastAssist = null;
    if (hit && (blockDistance === null || hit.distance < blockDistance)) {
      const dist = ro ? Math.hypot(eye.x + dir.x * hit.distance - ro.x, eye.y + dir.y * hit.distance - ro.y, eye.z + dir.z * hit.distance - ro.z) : hit.distance;
      if (dist <= reach) return hit.id;
    }
    const a = this.d.assist ? this.d.assist(eye, dir, reach) : null;
    this.lastAssist = a;
    return a;
  }

  primaryStep(primary: boolean, eye: Vec3, dir: Vec3, blockDistance: number | null, attack?: AttackDecision | null): boolean {
    if (this.isDead) {
      this.punchTickNow = 0;
      return false;
    }
    const cfg = this.config;
    // 刀を 持っているときは 今の パンチを 使わない（わざは BladeSystem。ふりわけは つなぎ込み）
    if (this.holdingBlade()) {
      this.punchTickNow = 0;
      return false;
    }
    if (this.punchTickNow > 0) {
      this.punchTickNow++;
      if (this.punchTickNow >= this.pTicks) {
        this.punchTickNow = 0;
        this.resolvePunch(eye, dir, blockDistance);
      }
      return true;
    }
    if (!primary) return false;
    const tp = this.d.tool?.punchParams();
    const reach = tp ? tp.reach : cfg.punchReach;
    // WEAPON-3: 向きの決まり（attack）が わたされたら (1)(2) の とき だけ パンチ。わたされなければ 今までどおり 線で 見る
    if (attack !== undefined) {
      if (attack?.use === 'attack' && attack.dirDeg !== null) {
        this.pDir = attack.dirDeg;
        this.pTarget = attack.targetId;
      } else {
        // YUKI-1: 妖怪が いなくても、＋マークの 先の 氷の 壁は たたける
        if (attack?.use === 'none' || this.aimedWall(eye, dir, blockDistance, reach) === null) return false;
        this.pDir = bearingDeg(dir.x, dir.z);
        this.pTarget = null;
      }
    } else {
      // とどく距離内で いちばん手前が妖怪（か 氷の 壁）ならパンチ（遠い妖怪は無視。ブロックはふつうにほれる）
      if (this.pickYokai(eye, dir, blockDistance, reach) === null && this.aimedWall(eye, dir, blockDistance, reach) === null) return false;
      this.pDir = null;
      this.pTarget = null;
    }
    this.pDamage = tp ? tp.damage : cfg.punchDamage;
    this.pReach = reach;
    this.pTicks = tp ? tp.ticks : cfg.punchTicks;
    this.pItem = this.d.inventory.held()?.item ?? null;
    this.punchTickNow = 1;
    if (this.pDir !== null) this.emit({ type: 'punchStart', tick: this.tickCount, dirDeg: this.pDir, targetId: this.pTarget });
    else this.emit({ type: 'punchStart', tick: this.tickCount });
    this.d.tool?.onPunchStart();
    if (this.pTicks <= 1) {
      this.punchTickNow = 0;
      this.resolvePunch(eye, dir, blockDistance);
    }
    return true;
  }

  /** パンチの 向き u（始めた ステップで 固定）。legacy のときは null */
  punchDirDeg(): number | null {
    return this.punchTickNow > 0 ? this.pDir : null;
  }

  /** YUKI-1: ＋マークの 線で 届く 氷の 壁 */
  private aimedWall(eye: Vec3, dir: Vec3, blockDistance: number | null, reach: number): number | null {
    const ro = this.d.reachOrigin ? this.d.reachOrigin(this.reachTmp) : null;
    return iceWallAimed(this.d.yokai(), eye, dir, blockDistance, ro, reach);
  }

  /** 体の点 B（扇の 当たりと 壁ごしの 見わけに 使う） */
  private bodyNow(): Vec3 {
    if (this.d.bodyPoint) return this.d.bodyPoint(this.bodyTmp);
    const P = this.d.player.get().position;
    this.bodyTmp.x = P.x;
    this.bodyTmp.y = P.y + 1.4;
    this.bodyTmp.z = P.z;
    return this.bodyTmp;
  }

  /** YUKI-1: この 1 振りを 止める 氷の 壁: えらんだ 妖怪 id との あいだ。妖怪が いなければ 振った 先か ＋マークの 先 */
  private wallInPunch(id: number | null, eye: Vec3, dir: Vec3, blockDistance: number | null): number | null {
    const yw = this.d.yokai();
    if (id !== null) {
      const y = yw.list().find((q) => q.id === id);
      return y ? iceWallBetween(yw, this.bodyNow(), centerOfYokai(y, this.centerTmp)) : null;
    }
    if (this.pDir !== null) {
      const u = (this.pDir * Math.PI) / 180;
      const hit = yw.iceWallRay?.(this.bodyNow(), { x: Math.sin(u), y: 0, z: -Math.cos(u) }, this.pReach);
      if (hit) return hit.id;
    }
    return this.aimedWall(eye, dir, blockDistance, this.pReach);
  }

  /** 当たる ステップ: その時の P から 扇の柱（§4.5）で 1 体。T が 扇の中なら T、なければ 扇の中で P に いちばん 近い 1 体 */
  private pickInFan(): number | null {
    const st = this.d.player.get();
    const P = st.position;
    const u = this.pDir!;
    // 仮の id（体の 箱・燃えかす）を ねらって 始めた パンチは そのまま その 相手に（一覧に いないので 扇では 探せない）
    if (this.pTarget !== null && this.pTarget >= GHOST_ID_MIN) return this.pTarget;
    const shape = this.w2.punchShape;
    const body = this.bodyNow();
    let best: number | null = null;
    let bestD = Infinity;
    for (const y of this.d.yokai().list()) {
      if (y.state === 'dying' || y.state === 'leaving') continue;
      if (!inPunchFan(P, u, shape, this.pReach, y)) continue;
      const c = centerOfYokai(y, this.centerTmp);
      if (wallBetween(this.d.world, body, c.x, c.y, c.z)) continue;
      if (y.id === this.pTarget) return y.id;
      const dh = Math.hypot(c.x - P.x, c.z - P.z);
      if (dh < bestD - 1e-9 || (Math.abs(dh - bestD) <= 1e-9 && best !== null && y.id < best)) {
        bestD = dh;
        best = y.id;
      }
    }
    return best;
  }

  private resolvePunch(eye: Vec3, dir: Vec3, blockDistance: number | null): void {
    const yw = this.d.yokai();
    const id = this.pDir !== null ? this.pickInFan() : this.pickYokai(eye, dir, blockDistance, this.pReach);
    const wall = this.wallInPunch(id, eye, dir, blockDistance);
    if (wall !== null) {
      // YUKI-1: 壁を たたく（同じ 1 振りは 壁の うしろの 妖怪に 当たらない）。道具は 妖怪に 1 回 当てた ときと 同じに へる
      strikeIceWall(yw, wall, this.pItem);
      this.wearForPunch();
      this.emit({ type: 'punchMiss', tick: this.tickCount, wall: true });
      return;
    }
    if (id !== null) {
      this.emit({ type: 'punchHit', tick: this.tickCount, yokaiId: id });
      yw.damage(id, this.pDamage, { ...this.d.player.get().position });
      this.wearForPunch();
    } else {
      this.emit({ type: 'punchMiss', tick: this.tickCount });
    }
  }

  private holdingBlade(): boolean {
    return isBladeItem(this.d.inventory.held()?.item);
  }

  /** パンチが 当たった: 先に 効かせた あとで、持っている 道具の たいきゅうを へらす（WEAPON-2 §4.6 (3)） */
  private wearForPunch(): void {
    const it = this.pItem;
    if (!it || this.d.inventory.held()?.item !== it) return;
    const w = this.w2.toolWear;
    let n = 0;
    if (it === 'wood_pickaxe' || it === 'stone_pickaxe' || it === 'iron_pickaxe' || it === 'wood_axe' || it === 'stone_axe' || it === 'iron_axe' || it.endsWith('_pickaxe') || it.endsWith('_axe')) n = w.pickaxe.hit;
    else if (it === 'naginata') n = w.blade.hit;
    else if (it === 'kuwa') n = w.kuwa.hit;
    if (n > 0) this.d.inventory.wearHeld?.(n);
  }

  // ---------------------------------------------------------- 毎ステップ

  /** 1 ステップ進める（プレイヤーの更新のあとで呼ぶ） */
  update(): void {
    const cfg = this.config;
    if (this.invincible > 0) this.invincible--;
    if (this.flinch > 0) this.flinch--;
    this.chillNow.tick();

    if (this.isDead) {
      this.fallPeak = this.d.player.get().position.y;
      this.fallPrevY = this.fallPeak;
      this.deadTicks++;
      if (this.deadTicks >= cfg.respawnDelayTicks) {
        this.respawn();
      } else {
        // やられた画面のあいだは その場でころんと動かない
        this.d.player.set({ position: { ...this.deathPos }, velocity: { x: 0, y: 0, z: 0 } });
      }
    } else {
      // 押される
      if (this.kbTicks > 0) {
        this.kbTicks--;
        this.shove(this.kbX, this.kbZ);
      }
      if (this.knockdown.update()) this.invincible = cfg.knockInvincibleTicks; // 起きた（おわった）あとの むてき
      else if (this.knockdown.active()) this.invincible = Math.max(this.invincible, cfg.knockInvincibleTicks);
      this.fallTick();
      this.magmaTick();
      this.scorchTick();
      // 自然回復
      this.sinceDamage++;
      if (
        this.hpNow < cfg.playerMaxHp * cfg.regenMaxRatio &&
        this.sinceDamage >= cfg.regenDelayTicks + cfg.regenIntervalTicks &&
        (this.sinceDamage - cfg.regenDelayTicks) % cfg.regenIntervalTicks === 0
      ) {
        this.hpNow = Math.min(cfg.playerMaxHp, this.hpNow + 1);
        this.emit({ type: 'regen', tick: this.tickCount, hp: this.hpNow });
      }
    }

    // 2P(tickDrops=false)は 落とし物を 進めない（1P 側の 1 回だけ）
    if (this.d.tickDrops !== false) {
      const picked = this.drops.update(!this.isDead);
      for (const id of picked) this.emit({ type: 'pickup', tick: this.tickCount, bagId: id, ...(this.drops.walletPicked.includes(id) ? { wallet: true as const } : {}) });
    }
    this.tickCount++;
  }

  // ---------------------------------------------------------- 落下ダメージ

  /** 最後に受けた落下ダメージ（テスト用） */
  lastFall(): number {
    return this.lastFallDamage;
  }

  /** 落ちた高さを見て、地面に着いたらダメージ。みず・ジャンプの着地は 0。ノックバックなし・防具でも減らない */
  /**
   * WATERFALL-1 §4.4 ＋ WAKIDOKORO §7: マグマに ふれて いる あいだ hurtEvery ステップごとに hurtAmount（はいった すぐ に 1 回）。
   * 熱の ダメージは むてき（妖怪と 共用）の 間は 受けない（その 回は 持ちこし、むてきが 切れたら すぐ）。受けると むてき heatInvincibleTicks（1 秒）。ノックバックは しない（ゆず: はめられて にげられない）
   */
  private magmaTicks = 0;
  private magmaDue = false;
  private magmaTick(): void {
    if (this.d.player.get().inMagma !== true) {
      this.magmaTicks = 0;
      this.magmaDue = false;
      return;
    }
    if (this.magmaTicks++ % MAGMA_TUNING.hurtEvery === 0) this.magmaDue = true;
    if (this.magmaDue && this.heatHurt(MAGMA_TUNING.hurtAmount)) this.magmaDue = false;
  }

  /** 版 2: こげた ブロックに ふれて いる あいだ scorchHurtEvery ステップごとに 1（はじめて ふれた とき すぐ 1。マグマとは べつに 数える。むてきは 共用） */
  private scorchTicks = 0;
  private scorchDue = false;
  private scorchTick(): void {
    if (this.d.scorched?.() !== true) {
      this.scorchTicks = 0;
      this.scorchDue = false;
      return;
    }
    if (this.scorchTicks++ % MAGMA_TUNING.scorchHurtEvery === 0) this.scorchDue = true;
    if (this.scorchDue && this.heatHurt(MAGMA_TUNING.scorchHurtAmount)) this.scorchDue = false;
  }

  /** WAKIDOKORO §7: 熱の ダメージ（むてき中は 受けない。受けたら むてき 1 秒。ノックバック なし） */
  private heatHurt(amount: number): boolean {
    if (this.invincible > 0) return false;
    if (!this.hurt(amount, null, null, false)) return false;
    this.invincible = MAGMA_TUNING.heatInvincibleTicks;
    this.emit({ type: 'fallHurt', tick: this.tickCount, amount });
    return true;
  }

  private fallTick(): void {
    const st = this.d.player.get();
    const y = st.position.y;
    // 1 ステップで大きく動いたら置き直し（復活・テレポート）。落ちる速さは 1 ステップ 0.5 まで
    if (Math.abs(y - this.fallPrevY) > 1.5) this.fallPeak = y;
    this.fallPrevY = y;
    if (this.knockdown.fallFree(st) || st.inWater || this.d.noFall?.()) {
      this.fallPeak = y;
      return;
    }
    if (!st.onGround) {
      if (y > this.fallPeak) this.fallPeak = y;
      return;
    }
    const h = this.fallPeak - y;
    this.fallPeak = y;
    const dmg = fallDamage(h, this.config.safeFallHeight, this.config.fallDamagePerBlock);
    if (dmg > 0) {
      const before = this.hpNow;
      if (this.hurt(dmg, null, null, true, 'fall')) {
        this.lastFallDamage = before - this.hpNow;
        this.emit({ type: 'fallHurt', tick: this.tickCount, amount: before - this.hpNow });
      }
    }
  }

  // ---------------------------------------------------------- ダメージ・やられる・復活

  private hurt(amount: number, by: YokaiKind | null, from: Vec3 | null, ignoreInvincible = false, kind: DamageKind = 'normal', knock?: KnockSpec, effect?: ChillEffect): boolean {
    // こおって いる 間は 何からも 受けない（落下も）
    if (this.isDead || this.chillNow.frozen() || (this.invincible > 0 && !ignoreInvincible) || !(amount > 0)) return false;
    const cfg = this.config;
    // 防具でふせぐ（M4 §2.7）: 妖怪の攻撃だけ。ふせいだ回も むてき・押されるは ふつうどおり
    // 受けるダメージ = max(体力 1〈ハート半分〉, 元 − カット)。カットが 1 以上ならカキン（blocked）
    const cutBy = by !== null || kind === 'fall' ? (this.d.armor?.cut(kind, amount) ?? 0) : 0;
    const blocked = cutBy >= 1;
    // normal / ball は へらしても最低 1。fall は 0 まで へる（0 ならダメージなし）
    const taken = blocked ? Math.max(kind === 'fall' ? 0 : 1, amount - cutBy) : amount;
    if (!(taken > 0)) return false;
    // WEAPON-9: シャイニング中は × 1/3 を 切り上げ（1 → 1・4 → 2。0 は 0）。落下は もともと なし
    const mul = kind === 'fall' ? 1 : (this.d.takenMul?.() ?? 1);
    const takenFinal = mul < 1 ? Math.ceil(taken * mul - 1e-9) : taken;
    this.hpNow = Math.max(0, this.hpNow - takenFinal);
    this.sinceDamage = 0;
    this.lastDamageTick = this.tickCount;
    this.invincible = cfg.hurtInvincibleTicks;
    this.flinch = cfg.hurtFlinchTicks;
    this.punchTickNow = 0; // HURT-1: パンチの途中ならとぎれる
    if (by !== null) {
      const ev: PlayerHitEvent = { type: 'playerHit', tick: this.tickCount, by, amount: takenFinal };
      if (blocked) ev.blocked = true;
      this.emit(ev);
    }
    const froze = effect !== undefined && this.hpNow > 0 && this.chillNow.apply(effect);
    if (froze) {
      this.invincible = cfg.freezeTicks + cfg.thawInvincibleTicks;
      this.kbTicks = 0; // 氷は すべらない
    }
    const still = froze || (this.d.holdStill?.() ?? false) || (knock !== undefined && (this.d.noKnockdown?.() ?? false));
    if (from && !still && this.hpNow > 0) this.push(from, knock);
    if (this.hpNow <= 0) this.die();
    return true;
  }

  /** こうげきで 押す。knock が あれば ふっとばし（「とばされにくさ」が 大きければ 今の 押し方で みじかく） */
  private push(from: Vec3, knock?: KnockSpec): void {
    const cfg = this.config;
    const st = this.d.player.get();
    let dx = knock?.dir ? knock.dir.x : st.position.x - from.x;
    let dz = knock?.dir ? knock.dir.z : st.position.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) {
      // 真上・真下: プレイヤーの向きと反対へ
      const yaw = (st.yawDeg * Math.PI) / 180;
      dx = -Math.sin(yaw);
      dz = Math.cos(yaw);
    } else {
      dx /= len;
      dz /= len;
    }
    // SAMURAI-1 §4.4: 羽織など 「とばされにくさ」の 防具（横の 距離だけ。上への はねは そのまま）
    const mul = this.d.armor ? knockbackMulOf(this.d.armor) : 1;
    if (knock && mul > cfg.knockResistMul) {
      this.kbTicks = 0;
      this.flinch = 0;
      this.invincible = cfg.knockFlyTicks + cfg.knockDownTicks + cfg.knockGetupTicks + cfg.knockInvincibleTicks;
      this.knockdown.start(dx, dz, (knock.distance ?? cfg.knockDistance) * mul);
      return;
    }
    this.kbTicks = KNOCKBACK_TICKS;
    if (cfg.knockbackUp > 0 && st.velocity.y < cfg.knockbackUp) this.d.player.set({ velocity: { x: st.velocity.x, y: cfg.knockbackUp, z: st.velocity.z } });
    const kb = (knock ? (knock.distance ?? cfg.knockDistance) : cfg.knockback) * mul;
    this.kbX = (dx * kb) / KNOCKBACK_TICKS;
    this.kbZ = (dz * kb) / KNOCKBACK_TICKS;
  }

  private shove(dx: number, dz: number): void {
    const p = this.d.player.get().position;
    let x = p.x;
    let z = p.z;
    if (bodyFree(this.d.world, this.d.yokai(), x + dx, p.y, z)) x += dx;
    if (bodyFree(this.d.world, this.d.yokai(), x, p.y, z + dz)) z += dz;
    if (x !== p.x || z !== p.z) this.d.player.set({ position: { x, y: p.y, z } });
  }

  private die(): void {
    this.isDead = true;
    this.deadTicks = 0;
    this.hpNow = 0;
    this.punchTickNow = 0;
    this.kbTicks = 0;
    this.knockdown.clear();
    this.chillNow.clear();
    this.d.closeInventory?.();
    this.d.inventory.returnCursor();
    const pos = this.d.player.get().position;
    this.deathPos = { x: pos.x, y: pos.y, z: pos.z };

    // おまもり・袋の 中身は 2P と 同じ道（p2Bag）
    const bag = takeDropBag(this.d.inventory, this.d.armor, this.rng, this.config.dropChance);
    if (bag.protectedBy) {
      this.emit({ type: 'death', tick: this.tickCount, dropped: [], protectedBy: bag.protectedBy });
      this.d.requestSave?.();
      return;
    }
    const { stacks, dropped } = bag;
    // マスごとに 1 つの「落ちたアイテム」にして、まわりにばらまく
    this.drops.scatter(this.deathPos, stacks, { kind: 'death' });
    this.emit({ type: 'death', tick: this.tickCount, dropped });
    this.d.requestSave?.();
  }

  private respawn(): void {
    const s = this.d.spawn();
    this.d.player.set({
      position: { x: s.x, y: s.y, z: s.z },
      velocity: { x: 0, y: 0, z: 0 },
      yawDeg: s.yawDeg,
      pitchDeg: s.pitchDeg,
    });
    this.isDead = false;
    this.deadTicks = 0;
    this.d.armor?.resetHits();
    this.hpNow = this.config.playerMaxHp;
    this.invincible = this.config.respawnInvincibleTicks;
    this.flinch = 0;
    this.knockdown.clear();
    this.chillNow.clear();
    this.sinceDamage = 0;
    this.emit({ type: 'respawn', tick: this.tickCount });
  }

  /** 保存用（M3 §2.10）。アイテムごと */
  serializeBags() {
    return this.drops.serialize();
  }

  /** 読みこみ用。おかしい分・古い形は捨てる */
  deserializeBags(data: unknown): void {
    this.drops.deserialize(data);
  }

  private emit(e: CombatEvent): void {
    this.drainQueue.push(e);
    this.hookQueue.push(e);
    if (this.drainQueue.length > MAX_QUEUE) this.drainQueue.shift();
    if (this.hookQueue.length > MAX_QUEUE) this.hookQueue.shift();
  }
}
