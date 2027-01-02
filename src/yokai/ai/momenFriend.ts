/**
 * 一反木綿の 仲良しの 係（MOMEN-1 §4.4・§4.9・PR 2）: たこの 進み・ハート・友だち（1 人 1 体）・保存。
 * 動きは momenMove.ts。友だちの 記録は 人ごと（体が なくても のこる）。1P・2P 同じ。
 */
import type { TimeOfDay, Vec3, VoxelWorld } from '../../contracts';
import { IttanMomen } from '../models/ittan_momen';
import { KIND_TRAITS } from '../traits';
import { AI_CONST, type YokaiConfig } from './config';
import { isFriend, type Ent, type MomenBond, type SoarState, type YokaiField } from './entity';
import type { YokaiManagerOptions } from './managerTypes';
import { followMove, joyMove, warpBehind, type Walker } from './momenMove';
import { isDayChild } from './soarCalm';
import { canBe } from './soarFlight';
import { MOMEN_FRIEND as M } from './soarTuning';
import { isRoofed, isUnderground } from './terrain';

type Who = 1 | 2;
const WHOS = [1, 2] as const;
/** 歩いたと 数える 1 ステップの きょり（ブロック） */
const MOVED = 1e-4;

/** 友だちの 記録（id = いま 出て いる 体。出て いなければ null） */
export interface FriendRecord {
  x: number;
  y: number;
  z: number;
  id: number | null;
  /** 乗れる のこり（ステップ）・のこり 1 分を 知らせた・乗った 回数（PR 3） */
  gauge: number;
  noticed: boolean;
  rides: number;
}

/** セーブに 書く 1 人ぶん */
type FriendSave = Vec3 & Partial<Pick<FriendRecord, 'gauge' | 'noticed' | 'rides'>>;

/** テスト窓口 `yokai.momen(id)` の 形 */
export interface MomenBondInfo {
  progress: number;
  hearts: 0 | 1 | 2 | 3;
  stage: 0 | 1 | 2 | 3;
  friendOf: Who | null;
  pinned: boolean;
  heartsShown: boolean;
}

export interface MomenSave {
  p1: FriendSave | null;
  p2: FriendSave | null;
}

/** 画面の ハート・手がかり用（入れ物は 使いまわす） */
export interface MomenMark {
  /** 昼の 子の 頭の 上 */
  x: number;
  y: number;
  z: number;
  heartsShown: boolean;
  hearts: number;
  /** 進みの わりあい 0〜1 */
  fill: number;
}

interface FriendDeps {
  world: VoxelWorld;
  time: Pick<TimeOfDay, 'phase'>;
  f: YokaiField;
  config: YokaiConfig;
  opts: Pick<YokaiManagerOptions, 'kiteOf' | 'onMomenFriend' | 'partner' | 'combat' | 'groundY'>;
  /** 体を 1 つ 出す */
  spawn: (x: number, y: number, z: number) => Ent;
}

const newBond = (): MomenBond => ({
  progress: 0, share1: 0, share2: 0, idle: 0, joying: false, joyed: false, kiteWho: 1, friendOf: null,
  pinned: false, settling: false, outSteps: 0, walked: false, rest: null, blocked: 0, landing: false,
});

const newWalker = (): Walker & { seen: boolean } => ({ x: 0, y: 0, z: 0, dirX: 0, dirZ: -1, still: 1, viewDeg: NaN, under: false, seen: false });

const finiteVec = (v: unknown): Vec3 | null => {
  const p = v as Partial<Vec3> | null;
  return p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) ? { x: p.x!, y: p.y!, z: p.z! } : null;
};

export class YokaiMomenFriends {
  private readonly records: Record<Who, FriendRecord | null> = { 1: null, 2: null };
  private readonly walkers = { 1: newWalker(), 2: newWalker() };
  private readonly markOut: MomenMark = { x: 0, y: 0, z: 0, heartsShown: false, hearts: 0, fill: 0 };
  /** その 人が 背中に 乗って いるか（momenRide.ts が 入れる。その 人の 友だちは ついて こない） */
  held: (who: Who) => boolean = () => false;

  constructor(private readonly d: FriendDeps) {}

  has(who: Who): boolean {
    return this.records[who] !== null;
  }

  record(who: Who): FriendRecord | null {
    return this.records[who];
  }

  idOf(who: Who): number | null {
    return this.records[who]?.id ?? null;
  }

  private present(who: Who): boolean {
    return who === 1 || this.d.opts.partner?.() != null;
  }

  /** 毎ステップ、体を 動かす 前に */
  tick(): void {
    for (const who of WHOS) if (this.present(who)) this.watch(who);
    for (const who of WHOS) this.syncRecord(who);
    for (const e of this.d.f.ents) this.advance(e);
  }

  private watch(who: Who): void {
    const { f, opts } = this.d;
    const w = this.walkers[who];
    const p = who === 1 ? f.p1 : f.p2;
    const dx = p.x - w.x;
    const dz = p.z - w.z;
    const d = Math.hypot(dx, dz);
    if (w.seen && d > MOVED) {
      w.still = 0;
      w.dirX = dx / d;
      w.dirZ = dz / d;
    } else w.still++;
    w.seen = true;
    w.x = p.x;
    w.y = p.y;
    w.z = p.z;
    const view = who === 1 ? (opts.combat as { viewYawDeg?(): number }).viewYawDeg?.() : opts.partner?.()?.viewYawDeg?.();
    w.viewDeg = view ?? NaN;
    w.under = opts.groundY !== undefined && isUnderground(p.y, opts.groundY(p.x, p.z));
  }

  private find(id: number): Ent | undefined {
    for (const e of this.d.f.ents) if (e.id === id && !e.remove) return e;
    return undefined;
  }

  private syncRecord(who: Who): void {
    const r = this.records[who];
    if (!r) return;
    const e = r.id === null ? undefined : this.find(r.id);
    if (!this.present(who)) {
      if (e) e.remove = true; // 2P と いっしょに 消える（記録は のこる）
      r.id = null;
      return;
    }
    if (e) {
      r.x = e.x;
      r.y = e.y;
      r.z = e.z;
      return;
    }
    r.id = this.appear(who, r).id;
  }

  /** 記録の 場所（遠ければ そば）に 友だちを 出す */
  private appear(who: Who, r: FriendRecord): Ent {
    const p = this.walkers[who];
    const e = this.d.spawn(r.x, r.y, r.z);
    if (Math.hypot(r.x - p.x, r.z - p.z) > M.restoreNear || !canBe(this.d.world, e, r.x, r.y, r.z)) {
      if (!warpBehind(this.d, e, p)) {
        e.x = p.x;
        e.y = p.y + M.followHeight;
        e.z = p.z;
      }
    }
    e.bond = newBond();
    e.bond.friendOf = who;
    (e.model as IttanMomen).setFriend(true);
    return e;
  }

  /** たこを あげて いて、この 子の 進みに 数える 人か */
  private counts(who: Who, e: Ent): boolean {
    if (!this.present(who) || this.has(who)) return false;
    const kite = this.d.opts.kiteOf?.(who);
    if (!kite) return false;
    const p = this.walkers[who];
    if (Math.hypot(p.x - e.x, p.z - e.z) > M.range && Math.hypot(kite.x - e.x, kite.z - e.z) > M.range) return false;
    return !isRoofed(this.d.world, p.x, p.y, p.z, AI_CONST.playerHeight);
  }

  private advance(e: Ent): void {
    if (!KIND_TRAITS[e.kind].soars || isFriend(e) || e.remove || e.state === 'dying' || e.state === 'leaving') return;
    const b = e.bond;
    if (!isDayChild(e, this.d.time.phase())) {
      if (b) b.joying = false; // 夜は ふえも へりも しない
      return;
    }
    const one = this.counts(1, e);
    const two = this.counts(2, e);
    if (!one && !two) {
      if (b) this.decay(b);
      return;
    }
    const bond = (e.bond ??= newBond());
    const total = this.d.config.momenFriendSteps;
    bond.progress = Math.min(total, bond.progress + 1);
    bond.idle = 0;
    bond.joying = true;
    if (one) bond.share1++;
    if (two) bond.share2++;
    bond.kiteWho = one && (!two || bond.share1 >= bond.share2) ? 1 : 2;
    if (bond.progress >= total) this.befriend(e, bond);
  }

  private decay(b: MomenBond): void {
    b.joying = false;
    b.idle++;
    if (b.idle <= M.holdSteps || (b.idle - M.holdSteps) % M.decayEvery !== 0) return;
    const total = this.d.config.momenFriendSteps;
    const floor = (Math.floor((b.progress * 3) / total) * total) / 3;
    b.progress = Math.max(floor, b.progress - 1);
  }

  /** 友だちに なる 人 = 友だちの いない 人の うち 長く あげた 人（同じなら 1P） */
  private befriend(e: Ent, b: MomenBond): void {
    const s1 = this.present(1) && !this.has(1) ? b.share1 : 0;
    const s2 = this.present(2) && !this.has(2) ? b.share2 : 0;
    if (s1 <= 0 && s2 <= 0) return;
    const who: Who = s2 > s1 ? 2 : 1;
    b.friendOf = who;
    b.joying = b.joyed = false;
    b.walked = true;
    b.landing = true;
    this.records[who] = { x: e.x, y: e.y, z: e.z, id: e.id, gauge: this.d.config.momenGaugeSteps, noticed: false, rides: 0 };
    e.hp = e.maxHp;
    e.free = false;
    e.auto = false;
    e.state = 'idle';
    e.marksLeft = 0;
    e.marks?.hide();
    (e.model as IttanMomen).setFriend(true);
    this.d.opts.onMomenFriend?.(who);
  }

  private stageOf(b: MomenBond): 0 | 1 | 2 | 3 {
    if (!b.joying) return 0;
    return Math.min(3, 1 + Math.floor((b.progress * 3) / this.d.config.momenFriendSteps)) as 1 | 2 | 3;
  }

  private heartsOf(b: MomenBond): 0 | 1 | 2 | 3 {
    if (b.friendOf !== null) return 3;
    return Math.max(0, Math.min(3, Math.floor((b.progress * 3) / this.d.config.momenFriendSteps))) as 0 | 1 | 2 | 3;
  }

  /** soar.ts から: 友だち・よろこび中なら ここで 動かして true */
  drive(e: Ent, s: SoarState): boolean {
    const b = e.bond;
    if (!b) return false;
    if (b.friendOf !== null) {
      s.calm = null;
      s.phase = 'idle';
      if (this.held(b.friendOf)) return true; // 乗せて いる・持ち主が ほかの 背中の 上
      followMove(this.d, e, b, this.walkers[b.friendOf]);
      (e.model as IttanMomen).friendStep();
      return true;
    }
    const kite = b.joying ? this.d.opts.kiteOf?.(b.kiteWho) : null;
    const stage = this.stageOf(b);
    if (kite && stage !== 0) {
      b.joyed = true;
      s.calm = 'low';
      s.phase = 'idle';
      s.fleeLeft = 0;
      s.lonely = 0;
      joyMove(this.d, e, b, stage, this.d.config.momenFriendSteps, this.walkers[b.kiteWho], kite);
      return true;
    }
    if (b.joyed) {
      // やめた: 今の 高さから ゆっくり もどる
      b.joyed = false;
      s.pitch = 0;
      s.changeFrom = e.y;
      s.changeStep = 0;
    }
    return false;
  }

  bondInfo(e: Ent): MomenBondInfo {
    const b = e.bond;
    if (!b) return { progress: 0, hearts: 0, stage: 0, friendOf: null, pinned: false, heartsShown: false };
    return {
      progress: b.progress,
      hearts: this.heartsOf(b),
      stage: b.friendOf === null ? this.stageOf(b) : 0,
      friendOf: b.friendOf,
      pinned: b.pinned,
      heartsShown: this.heartsShown(e, b),
    };
  }

  private heartsShown(e: Ent, b: MomenBond): boolean {
    return b.friendOf === null && (b.joying || b.progress > 0) && isDayChild(e, this.d.time.phase());
  }

  /** 画面に 出す 昼の 子（友だちで ない 子）。いなければ null */
  mark(): MomenMark | null {
    for (const e of this.d.f.ents) {
      if (!KIND_TRAITS[e.kind].soars || isFriend(e) || e.remove || e.state === 'dying' || e.state === 'leaving') continue;
      if (!isDayChild(e, this.d.time.phase())) continue;
      const m = this.markOut;
      m.x = e.x;
      m.y = e.y + e.dims.height + 0.6;
      m.z = e.z;
      m.heartsShown = e.bond !== null && this.heartsShown(e, e.bond);
      m.hearts = e.bond ? this.heartsOf(e.bond) : 0;
      m.fill = e.bond ? e.bond.progress / this.d.config.momenFriendSteps : 0;
      return m;
    }
    return null;
  }

  serialize(): MomenSave | null {
    const at = (r: FriendRecord | null): FriendSave | null => (r ? { x: r.x, y: r.y, z: r.z, gauge: r.gauge, noticed: r.noticed, rides: r.rides } : null);
    const p1 = at(this.records[1]);
    const p2 = at(this.records[2]);
    return p1 || p2 ? { p1, p2 } : null;
  }

  /** 無い・数で ない ゲージは 満タン。はんいの 外は おさめる */
  private rideValues(s: FriendSave): Pick<FriendRecord, 'gauge' | 'noticed' | 'rides'> {
    const max = this.d.config.momenGaugeSteps;
    return {
      gauge: Number.isFinite(s.gauge) ? Math.max(0, Math.min(max, s.gauge!)) : max,
      noticed: s.noticed === true,
      rides: Number.isFinite(s.rides) ? Math.max(0, s.rides!) : 0,
    };
  }

  /** 読めない 中身は 友だちなし。今いる 友だちは いったん 消して 入れかえる（次の ステップに 出る） */
  restore(data: unknown): void {
    const o = (data && typeof data === 'object' ? data : {}) as { p1?: unknown; p2?: unknown };
    for (const who of WHOS) {
      const old = this.records[who];
      const e = old?.id == null ? undefined : this.find(old.id);
      if (e) e.remove = true;
      const saved = who === 1 ? o.p1 : o.p2;
      const at = finiteVec(saved);
      this.records[who] = at ? { ...at, id: null, ...this.rideValues(saved as FriendSave) } : null;
    }
  }
}
