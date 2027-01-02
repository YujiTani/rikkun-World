/**
 * 一反木綿の 背中に 乗る・飛ぶ・降りる・ゲージ・2 人乗り（MOMEN-1 §4.5〜§4.9・PR 3）。数は rideTuning.ts。
 * 友だちの 持ち主が 前（操縦）。もう 1 人は うしろ。人の 体は つなぎ込みが `info().hold` に 置く（布の 波は 入れない）。
 * 入力は `input()` で うけとり、つぎの `tick()` だけに きく。毎ステップ 新しい 物は 作らない（安全な 所さがしの 時を 除く）。
 */
import type { Vector3 } from 'three';
import type { Vec3 } from '../../contracts';
import type { IttanMomen } from '../models/ittan_momen';
import { DT, isFriend, type Ent } from './entity';
import { startFarewell, stepFarewell, type Farewell } from './momenRideFarewell';
import { approach, ceiling, fly, norm, slew, spotOptions, type Flight, type RideDeps, type Who } from './momenRideFly';
import type { RideInput } from './rideControls';
import { findRideSpot, rideBodyFree, rideGroundOk } from './rideSpot';
import { RIDE_TUNING as R } from './rideTuning';
import { isDayChild } from './soarCalm';

const WHOS = [1, 2] as const;
const RAD = Math.PI / 180;

export type RideSeat = 'front' | 'back';
export type RideMount = RideSeat | 'sleepy' | 'refuse' | 'wait' | 'none';

export interface RideInfo {
  id: number;
  owner: Who;
  seat: RideSeat;
  /** down = 降りている とちゅう・auto = 時間切れ／乗れないはんい・off = 降りた ステップ（1 ステップだけ） */
  stage: 'fly' | 'down' | 'auto' | 'off';
  /** この 人の 足もと（off では 地面） */
  hold: Vec3;
  /** 布の 向き（度）。前の 人の カメラに 書く */
  yawDeg: number;
  /** 前への 速さ（ブロック/秒。うしろは 負） */
  speed: number;
  /** 持ち主の ゲージ */
  gauge: number;
}


/** 「乗る」手がかりの もと（固定して 待って いる 自分の 友だち） */
export interface RideHintState {
  pinned: boolean;
  aimed: boolean;
  /** ブロック */
  dist: number;
  /** 6 ブロック 以内で ねらって いる（休み中の ゲージ。固定して いなくても） */
  near: boolean;
  /** 友だちの 頭の 上 */
  x: number;
  y: number;
  z: number;
}

/** すわる 絵を 置く 所・向き（度）・かたむき（ラジアン） */
export interface RideSit {
  position: Vector3;
  heading: number;
  bank: number;
}

const newInfo = (): RideInfo => ({ id: 0, owner: 1, seat: 'front', stage: 'fly', hold: { x: 0, y: 0, z: 0 }, yawDeg: 0, speed: 0, gauge: 0 });

export class YokaiMomenRides {
  private readonly flights: Record<Who, Flight | null> = { 1: null, 2: null };
  private readonly seats: Record<Who, Flight | null> = { 1: null, 2: null };
  private readonly inputs: Record<Who, RideInput | null> = { 1: null, 2: null };
  /** 降りた あとの 見せ方の とちゅう（持ち主ごと） */
  private readonly farewells: Record<Who, Farewell | null> = { 1: null, 2: null };
  private readonly infos = { 1: newInfo(), 2: newInfo() };
  private readonly offs = { 1: false, 2: false };
  private readonly flightOut = { 1: { rides: 0, steps: 0 }, 2: { rides: 0, steps: 0 } };
  private readonly cooldown = { 1: 0, 2: 0 };
  private readonly hintOut: RideHintState = { pinned: false, aimed: false, dist: 0, near: false, x: 0, y: 0, z: 0 };

  constructor(private readonly d: RideDeps) {
    // 乗せている 友だちと、ほかの 背中に 乗っている 人の 友だちは ついて こない
    d.friends.held = (who) => this.seats[who] !== null || this.farewells[who] !== null;
  }

  // ---------------------------------------------------------------- 窓口

  info(who: Who): RideInfo | null {
    return this.offs[who] || this.seats[who] ? this.infos[who] : null;
  }

  input(who: Who, input: RideInput): void {
    this.inputs[who] = input;
  }

  gauge(who: Who): number {
    return this.d.friends.record(who)?.gauge ?? 0;
  }

  setGauge(who: Who, n: number): void {
    const r = this.d.friends.record(who);
    if (r) r.gauge = Math.max(0, Math.min(this.d.config.momenGaugeSteps, n));
  }

  saveSpot(who: Who): Vec3 | null {
    const s = this.seats[who]?.safe;
    return s ? { x: s.x, y: s.y, z: s.z } : null;
  }

  target(origin: Vec3, dir: Vec3, who: Who): number | null {
    const p = this.positionOf(who);
    if (!p || this.seats[who]) return null;
    const own = this.flights[who] ? null : this.entOf(who);
    if (own?.bond?.pinned && this.aimed(own, p, origin, dir)) return own.id;
    const other = this.flights[who === 1 ? 2 : 1];
    return other && other.back === null && this.aimed(other.ent, p, origin, dir) ? other.ent.id : null;
  }

  mount(who: Who, origin: Vec3, dir: Vec3): RideMount {
    if (this.seats[who]) return 'none';
    if (this.cooldown[who] > 0) return 'wait';
    const id = this.target(origin, dir, who);
    const p = this.positionOf(who);
    if (id === null || !p) return 'none';
    const res = this.tryMount(who, id, p);
    // 乗れない ときは 友だちが 首を ふる（§4.5）
    if (res === 'refuse' || res === 'sleepy') this.model(id)?.shake();
    return res;
  }

  private model(id: number): IttanMomen | null {
    for (const e of this.d.f.ents) if (e.id === id) return e.model as IttanMomen;
    return null;
  }

  private tryMount(who: Who, id: number, p: Vec3): RideMount {
    const owner: Who = this.flights[1]?.ent.id === id ? 1 : this.flights[2]?.ent.id === id ? 2 : who;
    const flight = this.flights[owner];
    if (this.d.opts.rideAllowed?.(who) === false) return 'refuse';
    if (flight) {
      if (Math.abs(flight.ent.y - p.y) > R.boardDy) return 'refuse';
      flight.back = who;
      flight.dipV = 0.17;
      this.seats[who] = flight;
      this.setRiding(who, true);
      this.write(flight);
      this.d.opts.onMomenMount?.(who, 'back');
      return 'back';
    }
    const e = this.entOf(who)!;
    const rec = this.d.friends.record(who)!;
    if (rec.gauge < this.d.config.momenRideMinSteps) return 'sleepy';
    if (this.inZone(e.x, e.z) || !rideBodyFree(this.d.world, e.x, e.y, e.z)) return 'refuse';
    this.start(who, e, p);
    rec.rides++;
    this.d.opts.onMomenMount?.(who, 'front');
    return 'front';
  }

  /** 手がかりの もと（返す 物は 使いまわす） */
  hintState(who: Who, origin: Vec3, dir: Vec3): RideHintState {
    const h = this.hintOut;
    h.pinned = h.aimed = h.near = false;
    const p = this.positionOf(who);
    const own = p && !this.flights[who] && !this.seats[who] ? this.entOf(who) : null;
    if (!p || !own?.bond) return h;
    h.dist = Math.hypot(own.x - p.x, own.z - p.z);
    h.near = this.aimed(own, p, origin, dir, R.gaugeRange);
    h.x = own.x;
    h.y = own.y + R.restGaugeY;
    h.z = own.z;
    h.pinned = own.bond.pinned;
    h.aimed = h.pinned && h.near && h.dist <= R.boardRange;
    return h;
  }

  /** すわる 絵の 場所（布の 波を ふくむ）を out に 入れる。乗って いなければ false */
  sit(who: Who, out: RideSit): boolean {
    const f = this.seats[who];
    if (!f) return false;
    const info = this.infos[who];
    const back = info.seat === 'front' ? (f.back === null ? R.seatOne : R.seatFront) : R.seatBack;
    (f.ent.model as IttanMomen).rideSeat(back, out.position);
    out.heading = f.yaw;
    out.bank = -0.3 * f.look.turn * 0.7;
    return true;
  }

  /** この 乗りが 持ち主の 何回目か（操作の 絵） */
  rides(who: Who): number {
    const f = this.seats[who];
    return f ? (this.d.friends.record(f.owner)?.rides ?? 0) : 0;
  }

  /** 乗って からの ステップ */
  steps(who: Who): number {
    return this.seats[who]?.steps ?? 0;
  }

  /** 操作の 絵に 使う 2 つ（毎ステップ 呼ぶので 使い回す） */
  flight(who: Who): { rides: number; steps: number } {
    const out = this.flightOut[who];
    out.rides = this.rides(who);
    out.steps = this.steps(who);
    return out;
  }

  /** 読みこみ・全部 消す: 降りた ことに しないで やめる */
  clear(): void {
    for (const owner of WHOS) {
      const f = this.flights[owner];
      if (f) this.release(f);
    }
    this.farewells[1] = this.farewells[2] = null;
    this.offs[1] = this.offs[2] = false;
    this.cooldown[1] = this.cooldown[2] = 0;
    this.flag();
  }

  // ---------------------------------------------------------------- 1 ステップ

  /** 妖怪を 動かす 前に */
  tick(): void {
    this.offs[1] = this.offs[2] = false;
    for (const who of WHOS) if (this.cooldown[who] > 0) this.cooldown[who]--;
    for (const who of WHOS) {
      const bye = this.farewells[who];
      if (bye && (bye.ent.remove || !this.d.f.ents.includes(bye.ent) || !stepFarewell(this.d.world, bye))) this.farewells[who] = null;
    }
    for (const owner of WHOS) {
      const f = this.flights[owner];
      if (f) this.check(f);
    }
    for (const owner of WHOS) {
      const f = this.flights[owner];
      if (f) this.stepFlight(f);
      else this.charge(owner);
    }
    this.inputs[1] = this.inputs[2] = null;
    this.flag();
  }

  private flag(): void {
    this.d.f.riding1 = this.seats[1] !== null;
    this.d.f.riding2 = this.seats[2] !== null;
  }

  private gone(who: Who): boolean {
    return this.positionOf(who) === null || this.d.opts.rideDown?.(who) === true;
  }

  /** 人が やられた・やめた・友だちが いなくなった */
  private check(f: Flight): void {
    if (f.back !== null && this.gone(f.back)) {
      const who = f.back;
      f.back = null;
      this.seats[who] = null;
      this.setRiding(who, false);
    }
    const lost = f.ent.remove || !this.d.f.ents.includes(f.ent);
    if (!lost && !this.gone(f.owner)) return;
    // 残った 人は 地面に 降ろす
    const rest = f.back;
    if (rest !== null) this.off(rest, this.search(f) ?? f.safe);
    if (lost && !this.gone(f.owner)) this.off(f.owner, this.search(f) ?? f.safe);
    this.release(f);
  }

  private charge(who: Who): void {
    const r = this.d.friends.record(who);
    if (!r || this.positionOf(who) === null) return;
    const max = this.d.config.momenGaugeSteps;
    if (r.gauge < max) r.gauge = Math.min(max, r.gauge + (this.d.opts.kiteOf?.(who) ? R.kiteCharge : R.charge));
    if (r.gauge > this.d.config.momenNoticeSteps) r.noticed = false;
  }

  private stepFlight(f: Flight): void {
    const e = f.ent;
    const rec = this.d.friends.record(f.owner)!;
    const i = this.inputs[f.owner];
    f.steps++;
    rec.gauge = Math.max(0, rec.gauge - R.drain);
    this.d.opts.onMomenRideStep?.(f.owner);
    if (!rec.noticed && rec.gauge <= this.d.config.momenNoticeSteps) {
      rec.noticed = true;
      (e.model as IttanMomen).yawn();
      this.d.opts.onMomenNotice?.(f.owner);
    }
    let pressed = false;
    if (f.stage !== 'auto' && (rec.gauge <= 0 || this.inZone(e.x, e.z))) {
      f.stage = 'auto';
      f.goal = this.search(f);
      f.soft = false;
      f.lost = 0;
    } else if (f.stage === 'fly' && i?.getOff) {
      const spot = this.search(f);
      if (!spot) {
        this.d.opts.onMomenRefuse?.(f.owner);
        (e.model as IttanMomen).shake();
      } else {
        f.stage = 'down';
        f.goal = spot;
        f.soft = false;
        pressed = true;
      }
    } else if (f.stage === 'down' && i?.up) {
      f.stage = 'fly';
      f.goal = null;
      f.speed = f.vy = 0;
    }
    const turn = i && f.stage === 'fly' ? Number(i.right) - Number(i.left) : 0;
    // 時間切れで さがして いる 間は 向いて いた 方へ（見まわしても かわらない）
    if (i && !(f.stage === 'auto' && !f.goal)) f.yaw = norm(i.yawDeg + turn * R.turnDegPerSec * DT);
    if (f.stage === 'fly') fly(this.d, f, i);
    else {
      const at = pressed && this.near(f) ? f.goal : approach(this.d, f, this.search);
      if (at) return this.land(f, at);
    }
    if (f.stage === 'fly' && f.steps % R.searchEverySteps === 0) f.safe = this.search(f) ?? f.safe;
    f.turn = slew(f.turn, turn, 1 / 16);
    this.pose(f);
    this.write(f);
  }

  /** 降りる 所が 足もとで、高さ directHeight 以下 */
  private near(f: Flight): boolean {
    const g = f.goal!;
    return Math.hypot(g.x - f.ent.x, g.z - f.ent.z) <= R.directDist && f.ent.y - g.y <= R.directHeight;
  }

  // ---------------------------------------------------------------- 乗る・降りる

  private start(who: Who, e: Ent, p: Vec3): void {
    const view = who === 1 ? (this.d.opts.combat as { viewYawDeg?(): number }).viewYawDeg?.() : this.d.opts.partner?.()?.viewYawDeg?.();
    const f: Flight = {
      owner: who, ent: e, back: null, stage: 'fly', steps: 0, yaw: norm(view ?? e.yaw / RAD), speed: 0, vy: 0,
      bandCap: R.forwardSpeed, bandTarget: R.forwardSpeed, stopCap: Infinity, near: R.aheadMax, ceil: ceiling(this.d, e),
      goal: null, soft: false, lost: 0, stuck: 0, safe: { x: p.x, y: p.y, z: p.z }, turn: 0, dipV: 0, spin: 0,
      look: { go: 0, up: 0, turn: 0, dip: 0 },
    };
    f.spin = Math.atan2(Math.sin(e.yaw - f.yaw * RAD), Math.cos(e.yaw - f.yaw * RAD));
    const b = e.bond!;
    b.pinned = b.settling = false;
    b.rest = null;
    this.flights[who] = f;
    this.seats[who] = f;
    this.setRiding(who, true);
    this.pose(f);
    this.write(f);
  }

  private land(f: Flight, spot: Vec3): void {
    this.off(f.owner, spot);
    if (f.back !== null) this.off(f.back, this.beside(f, spot));
    const two = f.back !== null;
    this.release(f);
    this.farewells[f.owner] = startFarewell(f.ent, f.yaw, spot, two);
  }

  /** うしろの 人の 降りる 所（前の 人の よこ。だめなら 同じ 所） */
  private beside(f: Flight, spot: Vec3): Vec3 {
    const x = spot.x - Math.cos(f.yaw * RAD) * R.mateSide;
    const z = spot.z - Math.sin(f.yaw * RAD) * R.mateSide;
    return rideGroundOk(this.d.world, Math.floor(x), spot.y, Math.floor(z), spotOptions(this.d)) ? { x: Math.floor(x) + 0.5, y: spot.y, z: Math.floor(z) + 0.5 } : spot;
  }

  private off(who: Who, at: Vec3): void {
    const info = this.infos[who];
    info.stage = 'off';
    info.speed = 0;
    info.hold.x = at.x;
    info.hold.y = at.y;
    info.hold.z = at.z;
    this.offs[who] = true;
    this.seats[who] = null;
    this.cooldown[who] = R.landCooldownSteps;
    this.setRiding(who, false);
  }

  /** 飛行を 終える（友だちは また ついてくる） */
  private release(f: Flight): void {
    for (const who of WHOS) {
      if (this.seats[who] !== f) continue;
      this.seats[who] = null;
      this.setRiding(who, false);
    }
    this.flights[f.owner] = null;
    (f.ent.model as IttanMomen).setRide(null);
    const b = f.ent.bond;
    if (b) {
      b.walked = true;
      b.rest = null;
    }
  }

  private setRiding(who: Who, on: boolean): void {
    if (who === 1) (this.d.opts.combat as { setRiding?(on: boolean): void }).setRiding?.(on);
    else this.d.opts.partner?.()?.setRiding?.(on);
  }

  // ---------------------------------------------------------------- 形と 人の 場所

  private pose(f: Flight): void {
    const e = f.ent;
    const s = Math.min(1, f.steps / R.mountSpinSteps);
    e.yaw = f.yaw * RAD + f.spin * (1 - s * s * (3 - 2 * s));
    if (f.steps === R.mountHopFrom + R.mountHopSteps) f.dipV = 0.17; // 乗った 重みで しずむ
    const k = f.look;
    k.go = Math.max(0, Math.min(1, f.speed / R.forwardSpeed));
    k.up = Math.max(-1, Math.min(1, f.vy / R.upSpeed));
    k.turn = f.turn * (0.35 + 0.65 * k.go);
    // 乗った 重みで しずむ → もどる
    f.dipV += -k.dip * 0.05 - f.dipV * 0.16;
    k.dip += f.dipV;
    (e.model as IttanMomen).setRide(k);
  }

  private write(f: Flight): void {
    for (const who of WHOS) {
      if (this.seats[who] !== f) continue;
      const front = who === f.owner;
      const back = front ? (f.back === null ? R.seatOne : R.seatFront) : R.seatBack;
      const info = this.infos[who];
      info.id = f.ent.id;
      info.owner = f.owner;
      info.seat = front ? 'front' : 'back';
      info.stage = f.stage;
      info.hold.x = f.ent.x - Math.sin(f.yaw * RAD) * back;
      info.hold.y = f.ent.y + R.seatY;
      info.hold.z = f.ent.z + Math.cos(f.yaw * RAD) * back;
      info.yawDeg = f.yaw;
      info.speed = f.speed;
      info.gauge = this.gauge(f.owner);
    }
  }

  // ---------------------------------------------------------------- 見る

  /** その 人の 足もと（いなければ null） */
  private positionOf(who: Who): Vec3 | null {
    return who === 1 ? this.d.opts.getPlayer().position : (this.d.opts.partner?.()?.position ?? null);
  }

  /** その 人の 友だちの 体（出て いて、あらわれ中で ない） */
  private entOf(who: Who): Ent | null {
    const id = this.d.friends.idOf(who);
    if (id === null) return null;
    for (const e of this.d.f.ents) if (e.id === id && !e.remove) return e;
    return null;
  }

  /** 人が 4 ブロック 以内から、友だちの 箱（はば 2・高さ 1.5）を ねらって いるか */
  private aimed(e: Ent, p: Vec3, o: Vec3, dir: Vec3, range: number = R.boardRange): boolean {
    if (Math.hypot(e.x - p.x, e.z - p.z) > range) return false;
    const h = R.aimWidth / 2;
    const ax = (e.x - h - o.x) / (dir.x || 1e-9);
    const bx = (e.x + h - o.x) / (dir.x || 1e-9);
    const ay = (e.y - o.y) / (dir.y || 1e-9);
    const by = (e.y + R.aimHeight - o.y) / (dir.y || 1e-9);
    const az = (e.z - h - o.z) / (dir.z || 1e-9);
    const bz = (e.z + h - o.z) / (dir.z || 1e-9);
    const lo = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
    return lo <= Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
  }

  private inZone(x: number, z: number): boolean {
    const zones = this.d.opts.noRideZones?.();
    if (!zones) return false;
    for (const q of zones) if (Math.floor(x) >= q.x0 && Math.floor(x) <= q.x1 && Math.floor(z) >= q.z0 && Math.floor(z) <= q.z1) return true;
    return false;
  }

  /** 降りる 安全な 所（おそう 妖怪 = 友だちと 昼の 子 以外） */
  private readonly search = (f: Flight): Vec3 | null => {
    const phase = this.d.time.phase();
    const threats = this.d.f.ents.filter((e) => !e.remove && !isFriend(e) && !isDayChild(e, phase) && e.state !== 'dying' && e.state !== 'leaving');
    return findRideSpot(this.d.world, f.ent, { range: R.searchRange, threats, ...spotOptions(this.d) });
  };
}
