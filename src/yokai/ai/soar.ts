import type { PlayerCombat, TimeOfDay, VoxelWorld } from '../../contracts';
import type { Rng } from '../../world/gen/random';
import { isDeepWater } from '../../world/blocks/water';
import type { IttanMomen } from '../models/ittan_momen';
import { YOKAI_STATS } from '../stats';
import type { YokaiChaser } from './chase';
import { AI_CONST, KIND_AI, type YokaiConfig } from './config';
import { DT, isFriend, soarPinned, type Ent, type SoarPhase, type SoarState, type YokaiField } from './entity';
import type { YokaiEvents } from './events';
import { yawToward } from './geometry';
import { nextMove, type SoarMove } from './grab';
import type { YokaiGrabber } from './grabber';
import type { YokaiManagerOptions } from './managerTypes';
import { askParry } from './parry';
import type { YokaiReeler } from './reeler';
import { SENSE } from './senseTuning';
import { canSee, lineClear } from './sight';
import { fleeFrom, isDayChild, leaveCalm, tickCalm } from './soarCalm';
import { ascend, canBe, drift, faceToward, orbit, surfaceUnder } from './soarFlight';
import { GRAB_DETAIL as GD, GRAB_TUNING as G, SOAR_DETAIL as D, SOAR_TUNING as T } from './soarTuning';

/** テストの 窓口 `yokai.soar(id)` の 形（docs/tickets/MOMEN-1-contract.md） */
export interface SoarInfo {
  phase: SoarPhase;
  step: number;
  who: 1 | 2;
  aim: { x: number; y: number; z: number } | null;
  shadow: { x: number; z: number; yawDeg: number; length: number; width: number; kind: 'band' | 'dots' } | null;
  /** 今の 攻撃（phase が idle の ときは 'dive'） */
  move: SoarMove;
  /** まきつきの 合図の はじめの 青い フラッシュ */
  blueFlash: boolean;
}

interface SoarDeps {
  world: VoxelWorld;
  time: Pick<TimeOfDay, 'phase'>;
  /** 昼の ふわふわの 向きの 乱数（ほかの 列を ずらさない） */
  rng: Rng;
  config: Pick<YokaiConfig, 'yokaiWander'>;
  f: YokaiField;
  combat: Pick<PlayerCombat, 'damage' | 'dead'>;
  events: Pick<YokaiEvents, 'emit' | 'tick' | 'cues'>;
  /** parry を 呼ぶときに 読む */
  opts: Pick<YokaiManagerOptions, 'parry'>;
  reeler: Pick<YokaiReeler, 'applyStagger'>;
  chaser: Pick<YokaiChaser, 'notices' | 'setMotion'>;
  /** 攻撃を 始められない まま の 子を 去らせる */
  leave: (e: Ent) => void;
  /** まきつきの くじ（シード付き） */
  grabRng: Rng;
  grabber: Pick<YokaiGrabber, 'canStart' | 'tryCatch'>;
  /** 友だち・よろこび中の 子の 動き（momenFriend.ts） */
  momen: { drive: (e: Ent, s: SoarState) => boolean };
}

/** 攻撃の 段（state は 'attack'） */
const ATTACKING: ReadonlySet<SoarPhase> = new Set<SoarPhase>(['windup', 'dive', 'overshoot', 'hold', 'fall', 'recover']);

const blueFlashOf = (s: SoarState): boolean => s.move === 'grab' && s.phase === 'windup' && s.step < G.flashSteps;

const newState = (): SoarState => ({
  phase: 'idle', move: null, step: 0, wait: 0, ring: 0, side: 1, flipCool: 0,
  aimX: 0, aimY: 0, aimZ: 0, dirX: 0, dirY: 0, dirZ: -1, remain: 0,
  shadowX: 0, shadowY: 0, shadowZ: 0, shadowYaw: 0, shadowLength: 0, shadowWidth: 0,
  struck: false, parried: false, fallSpeed: 0, pitch: 0,
  calm: null, changeFrom: 0, changeStep: 0, fleeX: 0, fleeZ: 0, fleeLeft: 0, lonely: 0, driftYaw: 0, driftStep: 0,
});

/**
 * 空を 飛ぶ 妖怪（traits.soars = 一反木綿）の 係: 気づく → まわる → 合図 → 突進 → 行きすぎ → 隙 → 上がる。
 * 壁・屋根・パリィは「落ちる」。飛び方は soarFlight.ts、影は soarShadow.ts。当たりは model では なく ここが 見る。
 */
export class YokaiSoarer {
  private readonly isSolid = (x: number, y: number, z: number): boolean => this.d.world.isSolid(x, y, z);

  constructor(private readonly d: SoarDeps) {}

  info(e: Ent): SoarInfo {
    const s = e.soar;
    if (!s) return { phase: 'idle', step: 0, who: e.target, aim: null, shadow: null, move: 'dive', blueFlash: false };
    const locked = (s.phase === 'windup' || s.phase === 'dive' || s.phase === 'overshoot') && s.shadowLength > 0;
    return {
      phase: s.phase,
      step: s.step,
      who: e.target,
      move: s.phase === 'idle' ? 'dive' : (s.move ?? 'dive'),
      blueFlash: blueFlashOf(s),
      aim: locked ? { x: s.aimX, y: s.aimY, z: s.aimZ } : null,
      shadow: locked ? { x: s.shadowX, z: s.shadowZ, yawDeg: (((s.shadowYaw * 180) / Math.PI) % 360 + 360) % 360, length: s.shadowLength, width: s.shadowWidth, kind: s.move === 'grab' ? 'dots' : 'band' } : null,
    };
  }

  /** テスト窓口 attackNow: すぐ 合図を 始める。線が 通らなければ null。hitInSteps = 合図 ＋ 道のり */
  attackNow(e: Ent, move: SoarMove = 'dive'): { hitInSteps: number } | null {
    const s = (e.soar ??= newState());
    if (e.stag || isFriend(e) || isDayChild(e, this.d.time.phase()) || !this.clearToPlayer(e) || (move === 'grab' && !this.d.grabber.canStart())) return null;
    const { f } = this.d;
    e.yaw = yawToward(f.px - e.x, f.pz - e.z);
    const dist = Math.hypot(f.px - e.x, f.py + T.aimHeight - e.y, f.pz - e.z);
    this.startWindup(e, s, move);
    const windup = move === 'grab' ? G.windupSteps : T.windupSteps;
    return { hitInSteps: windup + Math.round(dist / ((move === 'grab' ? G.speed : T.diveSpeed) * DT)) };
  }

  /** まきつきを はなした: 隙なしで 空へ */
  release(e: Ent): void {
    if (e.soar) this.enterRise(e, e.soar);
  }

  /** まきつきを とちゅうで やめた: 隙 */
  giveUpGrab(e: Ent): void {
    if (!e.soar) return;
    this.startFall(e.soar);
  }

  /** 昼の 子が たたかれた（体力は へらない）。昼の 子で なければ false */
  calmHit(e: Ent, from: { x: number; z: number }): boolean {
    if (isFriend(e)) return true; // 友だちは はなれも しない
    if (!isDayChild(e, this.d.time.phase())) return false;
    fleeFrom(e, (e.soar ??= newState()), from);
    return true;
  }

  /** 1 体の 1 ステップ（f.px… は この 子が ねらう 人） */
  tick(e: Ent): void {
    const s = (e.soar ??= newState());
    e.age++;
    if (e.state !== 'attack' && e.cool > 0) e.cool--;
    if (e.stag) {
      this.staggered(e, s);
    } else if (s.parried) {
      this.enterRise(e, s);
    } else if (this.d.momen.drive(e, s)) {
      // 友だち・よろこび中（momenFriend.ts が 動かした）
    } else if (isDayChild(e, this.d.time.phase())) {
      tickCalm(this.d, e, s, this.d.time.phase() === 'dusk');
    } else if (e.ai || (s.phase !== 'idle' && s.phase !== 'circle')) {
      leaveCalm(e, s);
      s.step++;
      this.run(e, s);
    }
    // 突進の 間は 押されない（影 = 当たる 所が ずれないように）
    if (soarPinned(e)) {
      e.knockLeft = 0;
      e.knockUpV = 0;
    }
    (e.model as IttanMomen).setSoar(s.phase, s.step, s.pitch, s.side, s.move ?? 'dive', blueFlashOf(s));
  }

  private run(e: Ent, s: SoarState): void {
    switch (s.phase) {
      case 'idle':
        this.idle(e, s);
        break;
      case 'circle':
        this.circle(e, s);
        break;
      case 'windup':
        this.windup(e, s);
        break;
      case 'dive':
        this.dive(e, s);
        break;
      case 'overshoot':
        this.overshoot(e, s);
        break;
      case 'hold':
        break; // 動かすのは grabber.ts
      case 'fall':
        this.fall(e, s);
        break;
      case 'recover':
        this.recover(e, s);
        break;
      case 'rise':
        this.rise(e, s);
        break;
      default: {
        const unreachable: never = s.phase;
        throw new Error(`soar: 知らない段 ${String(unreachable)}`);
      }
    }
  }

  private enter(s: SoarState, phase: SoarPhase): void {
    s.phase = phase;
    s.step = 0;
  }

  /** 攻撃を 始められない ステップを 数える。600 で 去る（ヌシは 去らない） */
  private waitTick(e: Ent, s: SoarState): void {
    if (++s.wait >= T.giveUpSteps && e.title !== 'nushi') this.d.leave(e);
  }

  private notices(e: Ent): boolean {
    const { f } = this.d;
    return this.d.chaser.notices(e, SENSE.kinds[e.kind], !this.d.combat.dead(), f.py - e.y, Math.hypot(f.px - e.x, f.pz - e.z), T.noticeDy);
  }

  private remember(e: Ent): void {
    e.lastSeenX = this.d.f.px;
    e.lastSeenZ = this.d.f.pz;
  }

  private startCircle(e: Ent, s: SoarState): void {
    e.state = 'chase';
    s.wait = 0;
    s.ring = 0;
    s.pitch = 0;
    // 今の 進む 向きに 近い ほうへ まわる
    const { f } = this.d;
    s.side = Math.cos(e.yaw) * -(e.z - f.pz) + Math.sin(e.yaw) * (e.x - f.px) < 0 ? -1 : 1;
    this.remember(e);
    this.enter(s, 'circle');
    this.d.chaser.setMotion(e, 'move');
  }

  /** 忘れる: 今の 忘れ方（search → 休む） */
  private lose(e: Ent, s: SoarState): void {
    e.state = 'search';
    e.searchSteps = 0;
    s.wait = 0;
    s.move = null; // つぎに 出会った 1 回目は 突進
    this.enter(s, 'idle');
    this.d.chaser.setMotion(e, 'wait');
  }

  /** ねらえない・はなれすぎ（見えない だけ では 忘れない） */
  private lost(e: Ent): boolean {
    const { f, combat } = this.d;
    return combat.dead() || (f.who === 2 ? f.riding2 : f.riding1) === true || Math.hypot(f.px - e.x, f.pz - e.z) > SENSE.kinds[e.kind].giveUp || Math.abs(f.py - e.y) > T.chaseDy;
  }

  private idle(e: Ent, s: SoarState): void {
    if (this.notices(e)) {
      this.startCircle(e, s);
      return;
    }
    if (e.state === 'search') {
      e.searchSteps++;
      const dx = e.lastSeenX - e.x;
      const dz = e.lastSeenZ - e.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.7 || e.searchSteps >= AI_CONST.searchTicks) e.state = 'idle';
      else {
        const v = YOKAI_STATS[e.kind].speed * DT;
        drift(this.d.world, e, (dx / d) * v, (dz / d) * v);
        faceToward(e, dx, dz, KIND_AI[e.kind].turnDegPerSec);
      }
    }
    this.waitTick(e, s);
  }

  private circle(e: Ent, s: SoarState): void {
    if (this.lost(e)) {
      this.lose(e, s);
      return;
    }
    const { world, f } = this.d;
    if (canSee(this.isSolid, e.x, e.y, e.z, e.dims.height, f.px, f.py, f.pz)) this.remember(e);
    orbit(world, f, e, s, YOKAI_STATS[e.kind].speed, KIND_AI[e.kind].turnDegPerSec);
    const dist = Math.hypot(f.px - e.x, f.pz - e.z);
    const onRing = Math.abs(dist - T.circleRadius) <= T.circleSlack && e.y >= f.py + T.circleHeight - 0.5;
    s.ring = onRing ? s.ring + 1 : 0;
    if (s.ring > T.circleMinSteps && e.cool <= 0 && e.age >= AI_CONST.noAttackTicks && f.steps >= e.graceUntil && this.clearToPlayer(e)) {
      e.yaw = yawToward(f.px - e.x, f.pz - e.z);
      const move = nextMove(s.move, this.d.grabRng());
      this.startWindup(e, s, move === 'grab' && !this.d.grabber.canStart() ? 'dive' : move);
      return;
    }
    this.waitTick(e, s);
  }

  /** 体から ねらう 人の むねまで 何も ないか */
  private clearToPlayer(e: Ent): boolean {
    const { f } = this.d;
    return lineClear(this.isSolid, e.x, e.y, e.z, f.px, f.py + T.aimHeight, f.pz);
  }

  private startWindup(e: Ent, s: SoarState, move: SoarMove): void {
    s.move = move;
    s.wait = 0;
    s.struck = false;
    s.parried = false;
    s.shadowLength = 0;
    s.pitch = 0;
    this.enter(s, 'windup');
    this.d.chaser.setMotion(e, 'wait');
    e.state = 'attack';
    e.attackSteps = 0;
    this.d.events.emit({ type: 'attackStart', tick: this.d.events.tick(), id: e.id, kind: e.kind });
  }

  private windup(e: Ent, s: SoarState): void {
    const { f } = this.d;
    const grab = s.move === 'grab';
    const lock = grab ? G.aimLockStep : T.aimLockStep;
    if (grab && s.step <= G.downSteps) {
      // はじめに プレイヤーの 足 ＋ 3 まで 降りる
      const y = e.y + (f.py + GD.windupHeight - e.y) / (G.downSteps - s.step + 1);
      if (canBe(this.d.world, e, e.x, y, e.z)) e.y = y;
    }
    if (s.step < lock) {
      faceToward(e, f.px - e.x, f.pz - e.z, 360);
    } else if (s.step === lock) {
      this.lockAim(e, s);
    }
    if (s.step >= (grab ? G.windupSteps : T.windupSteps)) this.enter(s, 'dive');
  }

  /** ねらいを 決める: 向き・道のり・地面の 影（= 当たる 所） */
  private lockAim(e: Ent, s: SoarState): void {
    const { f, world } = this.d;
    s.aimX = f.px;
    s.aimY = f.py + T.aimHeight;
    s.aimZ = f.pz;
    // ねらいが 水の 中なら 水面の 上へ
    if (isDeepWater(world.getBlock(Math.floor(s.aimX), Math.floor(s.aimY), Math.floor(s.aimZ)))) {
      s.aimY = surfaceUnder(world, s.aimX, s.aimZ, 0, s.aimY + T.circleHeight) + T.lowHeight;
    }
    const dx = s.aimX - e.x;
    const dy = s.aimY - e.y;
    const dz = s.aimZ - e.z;
    const flat = Math.hypot(dx, dz);
    if (flat > 1e-6) e.yaw = yawToward(dx, dz);
    s.remain = Math.hypot(flat, dy);
    const n = s.remain > 1e-6 ? 1 / s.remain : 0;
    s.dirX = dx * n;
    s.dirY = dy * n;
    s.dirZ = dz * n;
    s.pitch = Math.atan2(dy, flat);
    // 当たる 所: 体が プレイヤーの 頭より 低く なる 所（ねらいの 手前 back）から、体の 半分 ＋ ゆとり を 前後に
    const half = e.dims.radius + T.hitMargin;
    const over = AI_CONST.playerHeight - T.aimHeight;
    // まきつきの 点の道は 今の 場所から ねらいまで
    const back = s.move === 'grab' ? flat : dy < -1e-6 ? Math.min(flat, (over * flat) / -dy) : 0;
    s.shadowYaw = e.yaw;
    s.shadowLength = back + 2 * half;
    s.shadowWidth = 2 * half;
    s.shadowX = s.aimX - Math.sin(e.yaw) * (back / 2);
    s.shadowZ = s.aimZ + Math.cos(e.yaw) * (back / 2);
    const ground = surfaceUnder(world, s.shadowX, s.shadowZ, 0, f.py + 2);
    s.shadowY = Number.isNaN(ground) ? f.py : ground;
  }

  private dive(e: Ent, s: SoarState): void {
    const grab = s.move === 'grab';
    const move = Math.min((grab ? G.speed : T.diveSpeed) * DT, s.remain);
    const nx = e.x + s.dirX * move;
    const ny = e.y + s.dirY * move;
    const nz = e.z + s.dirZ * move;
    if (!canBe(this.d.world, e, nx, ny, nz)) {
      this.startFall(s);
      return;
    }
    e.x = nx;
    e.y = ny;
    e.z = nz;
    s.remain -= move;
    if (grab) this.reach(e, s);
    else this.strike(e, s);
    if (s.phase !== 'dive') return; // パリィされた・つかまえた
    if (s.remain <= 1e-9) {
      if (!s.struck) this.emitHit(e, false);
      s.pitch = 0;
      this.enter(s, 'overshoot');
    }
  }

  /** つかみが 届くか（顔の 前。1 回だけ・ねらった 人だけ）。パリィは 聞かない */
  private reach(e: Ent, s: SoarState): void {
    const { f, combat } = this.d;
    if (s.struck || combat.dead()) return;
    const fx = Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const rx = f.px - e.x;
    const rz = f.pz - e.z;
    const side = e.dims.radius + T.hitMargin + AI_CONST.playerWidth / 2;
    const forward = rx * fx + rz * fz;
    if (forward > G.reach || forward <= -side || Math.abs(rz * fx - rx * fz) >= side) return;
    if (e.y >= f.py + AI_CONST.playerHeight || e.y + e.dims.height <= f.py) return;
    s.struck = true;
    if (!this.d.grabber.tryCatch(e)) return; // むてきは すりぬける
    s.pitch = 0;
    s.shadowLength = 0;
    this.enter(s, 'hold');
    this.emitHit(e, true);
  }

  /** 突進の 当たり（1 回だけ。ねらった 人だけ） */
  private strike(e: Ent, s: SoarState): void {
    const { f, combat, events, opts, reeler } = this.d;
    if (s.struck || combat.dead()) return;
    const fx = Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const rx = f.px - e.x;
    const rz = f.pz - e.z;
    const reach = e.dims.radius + T.hitMargin + AI_CONST.playerWidth / 2;
    if (Math.abs(rx * fx + rz * fz) >= reach || Math.abs(rz * fx - rx * fz) >= reach) return;
    if (e.y >= f.py + AI_CONST.playerHeight || e.y + e.dims.height <= f.py) return;
    s.struck = true;
    let damage = e.attack;
    const v = askParry(opts.parry, f, 'attack', e.id, { x: e.x, y: e.y, z: e.z }, damage);
    if (v?.result === 'success') {
      reeler.applyStagger(e.id, 'parry', f.who);
      this.startFall(s);
      s.parried = true;
      return;
    }
    if (v?.result === 'early') damage = v.amount;
    this.emitHit(e, true);
    if (combat.damage(damage, e.kind, { x: e.x, y: e.y, z: e.z })) events.cues.hurt.push(e.id);
  }

  private emitHit(e: Ent, hitPlayer: boolean): void {
    const { events } = this.d;
    events.emit({ type: 'attackHit', tick: events.tick(), id: e.id, kind: e.kind, hitPlayer, position: { x: e.x, y: e.y, z: e.z } });
  }

  /** 真下の 面の 上の 低い 高さ（面が なければ 今の 高さ） */
  private lowY(e: Ent): number {
    const g = surfaceUnder(this.d.world, e.x, e.z, e.dims.radius, e.y + T.lowHeight);
    return Number.isNaN(g) ? e.y : g + T.lowHeight;
  }

  private overshoot(e: Ent, s: SoarState): void {
    const steps = s.move === 'grab' ? G.overshootSteps : T.overshootSteps;
    const v = (s.move === 'grab' ? G.overshootDistance : T.overshootDistance) / steps;
    drift(this.d.world, e, Math.sin(e.yaw) * v, -Math.cos(e.yaw) * v);
    const y = e.y + (this.lowY(e) - e.y) / Math.max(1, steps - s.step + 1);
    if (canBe(this.d.world, e, e.x, y, e.z)) e.y = y;
    if (s.step >= steps) this.enter(s, 'recover');
  }

  private startFall(s: SoarState): void {
    s.fallSpeed = 0;
    s.pitch = 0;
    s.shadowLength = 0;
    this.enter(s, 'fall');
  }

  /** 下へ 落ちる。着いたら true */
  private drop(e: Ent, s: SoarState): boolean {
    s.fallSpeed = Math.min(D.fallSpeed, s.fallSpeed + D.gravity * DT);
    const low = this.lowY(e);
    if (e.y - s.fallSpeed * DT > low) {
      e.y -= s.fallSpeed * DT;
      return false;
    }
    e.y = low;
    return true;
  }

  private fall(e: Ent, s: SoarState): void {
    if (this.drop(e, s)) this.enter(s, 'recover');
  }

  /** よろけて いる 間: 攻撃の とちゅう だったら 下へ 落ちる */
  private staggered(e: Ent, s: SoarState): void {
    if (!s.parried && ATTACKING.has(s.phase)) {
      this.startFall(s);
      s.parried = true;
    }
    if (s.parried) {
      s.step++;
      this.drop(e, s);
    }
  }

  private recover(e: Ent, s: SoarState): void {
    // よこに ふらふら（前の ステップからの ずれの 分だけ 動く = 押されても そのまま）
    const sway = (n: number): number => T.recoverSway * Math.sin((Math.PI * 2 * n) / D.swayPeriod);
    const d = sway(s.step) - sway(s.step - 1);
    drift(this.d.world, e, Math.cos(e.yaw) * d, Math.sin(e.yaw) * d);
    const low = this.lowY(e);
    const v = T.riseSpeed * DT;
    const y = e.y + Math.max(-v, Math.min(v, low - e.y));
    if (canBe(this.d.world, e, e.x, y, e.z)) e.y = y;
    if (s.step >= (s.move === 'grab' ? G.missRecoverSteps : T.recoverSteps)) this.enterRise(e, s);
  }

  private enterRise(e: Ent, s: SoarState): void {
    e.state = 'chase';
    e.attackSteps = 0;
    e.cool = Math.round(YOKAI_STATS[e.kind].cooldownSeconds * 60);
    s.parried = false;
    s.wait = 0;
    s.pitch = 0;
    this.enter(s, 'rise');
    this.d.chaser.setMotion(e, 'move');
  }

  private rise(e: Ent, s: SoarState): void {
    if (this.lost(e)) {
      this.lose(e, s);
      return;
    }
    const done = ascend(this.d.world, this.d.f, e, s, YOKAI_STATS[e.kind].speed, KIND_AI[e.kind].turnDegPerSec);
    if (done || s.step >= D.riseMaxSteps) {
      s.ring = 0;
      this.enter(s, 'circle');
    }
    this.waitTick(e, s);
  }
}
