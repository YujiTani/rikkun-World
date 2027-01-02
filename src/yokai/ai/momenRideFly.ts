/**
 * 乗って いる 間の 動き（MOMEN-1 §4.6・§4.7）: 前の 残り距離・上下と 上限・かべ・降りる 所への 飛び方。数は rideTuning.ts。
 * どれも 1 回の 飛行（Flight）を 受けとって 動かすだけ。乗る・降りるは momenRide.ts。
 */
import type { TimeOfDay, Vec3, VoxelWorld } from '../../contracts';
import { bodyInWall } from '../../world/wall';
import type { RideLook } from '../models/ittan_momen';
import { AI_CONST, type YokaiConfig } from './config';
import { DT, type Ent, type YokaiField } from './entity';
import type { YokaiManagerOptions } from './managerTypes';
import type { YokaiMomenFriends } from './momenFriend';
import { rideSpeedCap } from './rideAhead';
import type { RideInput } from './rideControls';
import { findSoftSpot, rideBodyFree, rideGroundOk, type RideSpotOptions } from './rideSpot';
import { RIDE_TUNING as R } from './rideTuning';
import { surfaceUnder } from './soarFlight';
import { isUnderground } from './terrain';

export type Who = 1 | 2;
const RAD = Math.PI / 180;

/** 1 回の 飛行 */
export interface Flight {
  owner: Who;
  ent: Ent;
  back: Who | null;
  stage: 'fly' | 'down' | 'auto';
  steps: number;
  yaw: number;
  speed: number;
  vy: number;
  /** 帯の 残りで 決まる 上限・体の 列が ない ときの 止まる 上限（ブロック/秒） */
  bandCap: number;
  bandTarget: number;
  stopCap: number;
  near: number;
  ceil: number;
  goal: Vec3 | null;
  /** goal が 水面などの「そっと 降ろす 所」 */
  soft: boolean;
  /** 時間切れで 安全な 所を さがして いる ステップ */
  lost: number;
  stuck: number;
  /** セーブに 書く 足もと */
  safe: Vec3;
  turn: number;
  /** 前・うしろ・左右の 入力が 入った（それまで 布は 乗った ときの 向きの まま） */
  steering: boolean;
  /** 布が カメラの 向きに 追いついた（あとは いっしょに 向く） */
  aligned: boolean;
  /** この ステップに 前の 人の カメラも 回す 分（度。A・D の 分だけ） */
  camTurn: number;
  dipV: number;
  look: RideLook;
}

export interface RideDeps {
  world: VoxelWorld;
  time: Pick<TimeOfDay, 'phase'>;
  f: YokaiField;
  config: YokaiConfig;
  opts: YokaiManagerOptions;
  friends: YokaiMomenFriends;
}

export const slew = (v: number, to: number, by: number): number => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
export const norm = (deg: number): number => ((deg % 360) + 360) % 360;
export const spotOptions = (d: RideDeps): Pick<RideSpotOptions, 'zones' | 'noLandAt'> => ({ zones: d.opts.noRideZones?.(), noLandAt: d.opts.noLandAt });

/** 降りる 所を さがす 口（momenRide.ts） */
type Search = (f: Flight) => Vec3 | null;
/** 残り距離の 入れ物（使いまわす） */
const remain = { band: 0, near: 0 };

/** 前の 残り距離で 速さの 上限を 決める（moveYaw = 進む 向き） */
function limit(d: RideDeps, f: Flight, moveYaw: number): number {
  if (f.steps % R.aheadEverySteps === 1) {
    const got = d.opts.rideRemaining?.(f.ent.x, f.ent.z, moveYaw);
    remain.band = got?.band ?? R.aheadMax;
    remain.near = got?.near ?? R.aheadMax;
    f.near = remain.near;
    f.bandTarget = rideSpeedCap(remain.band, R.aheadMax);
  }
  f.bandCap = slew(f.bandCap, f.bandTarget, R.speedSlew * DT);
  // すぐ前が まだなら 同じ 割合で 止まる。できたら すぐ 30 ステップで 動き出す
  f.stopCap = f.near <= R.nearStop ? Math.max(0, Math.min(f.stopCap, Math.abs(f.speed)) - R.speedSlew * DT) : Infinity;
  return Math.min(f.bandCap, f.stopCap);
}

/**
 * 布の 向き（§4.5）。乗っただけでは 変えない。移動の 入力が 入ってから、カメラの 向き（＋ A・D）へ
 * なめらかに 向き直り、追いついたら いっしょに 向く。
 */
export function steer(f: Flight, i: RideInput, turn: number): void {
  f.steering ||= i.forward || i.back || i.left || i.right;
  if (!f.steering) return;
  f.camTurn = turn * R.turnDegPerSec * DT;
  const want = norm(i.yawDeg + f.camTurn);
  const gap = ((want - f.yaw + 540) % 360) - 180;
  const most = R.alignDegPerSec * DT;
  f.aligned ||= Math.abs(gap) <= most;
  f.yaw = f.aligned ? want : norm(f.yaw + Math.sign(gap) * most);
}

export function fly(d: RideDeps, f: Flight, i: RideInput | null): void {
  const e = f.ent;
  const want = i?.forward && !i.back ? R.forwardSpeed : i?.back && !i.forward ? -R.backSpeed : 0;
  const backward = want < 0 || (want === 0 && f.speed < 0);
  const max = limit(d, f, backward ? norm(f.yaw + 180) : f.yaw);
  f.speed = slew(f.speed, Math.max(-max, Math.min(max, want)), R.forwardSpeed / R.easeSteps);
  f.speed = Math.max(-max, Math.min(max, f.speed));
  const up = i?.up && !i.down ? R.upSpeed : i?.down && !i.up ? -R.downSpeed : 0;
  f.vy = slew(f.vy, up, R.upSpeed / R.easeSteps);

  if (f.steps % R.ceilingEvery === 1) f.ceil = ceiling(d, e);
  let y = e.y + f.vy * DT;
  if (f.vy > 0) y = e.y >= f.ceil ? e.y : Math.min(f.ceil, y);
  if (e.y > f.ceil) y = Math.min(y, Math.max(f.ceil, e.y - R.ceilingDropSpeed * DT));
  const ground = surfaceUnder(d.world, e.x, e.z, R.bodyWidth / 2, e.y + R.floorGap);
  if (!Number.isNaN(ground)) y = Math.max(y, Math.min(ground + R.floorGap, e.y + R.upSpeed * DT));
  if (y !== e.y && fits(d, e.x, y, e.z)) e.y = y;

  const dx = Math.sin(f.yaw * RAD) * f.speed * DT;
  const dz = -Math.cos(f.yaw * RAD) * f.speed * DT;
  if (dx === 0 && dz === 0) return;
  // ふさがって いれば 軸ごとに（かべに そって すべる）
  if (canMove(d, e, e.x + dx, e.z + dz)) {
    e.x += dx;
    e.z += dz;
  } else if (canMove(d, e, e.x + dx, e.z)) e.x += dx;
  else if (canMove(d, e, e.x, e.z + dz)) e.z += dz;
}

function fits(d: RideDeps, x: number, y: number, z: number): boolean {
  const w = d.world;
  const r = R.bodyWidth / 2;
  if (!bodyInWall(x, z, r, AI_CONST.edgeMargin) || !w.isLoaded(Math.floor(x - r), Math.floor(z - r)) || !w.isLoaded(Math.floor(x + r), Math.floor(z + r))) return false;
  return rideBodyFree(w, x, y, z) && d.opts.solidBody?.(x, y, z) !== true;
}

/** よこへ 進めるか（地下に なる ほうへは 進まない） */
function canMove(d: RideDeps, e: Ent, x: number, z: number): boolean {
  if (!fits(d, x, e.y, z)) return false;
  const h = d.opts.groundY;
  return !h || !isUnderground(e.y, h(x, z)) || isUnderground(e.y, h(e.x, e.z));
}

/** 今いる 所と 8 方向の 生成の 地形の いちばん 高い 所 ＋ ceiling（世界の 天井から worldTopGap） */
export function ceiling(d: RideDeps, e: Ent): number {
  const top = d.world.size.y - R.worldTopGap;
  const h = d.opts.terrainHeight;
  if (!h) return top;
  let max = h(e.x, e.z);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (dx || dz) max = Math.max(max, h(e.x + dx * R.ceilingSample, e.z + dz * R.ceilingSample));
  return Math.min(top, max + R.ceiling);
}

/** 降りる 所へ 行って 下がる。着いたら その 所（まだなら null） */
export function approach(d: RideDeps, f: Flight, search: Search): Vec3 | null {
  const e = f.ent;
  // 着く所が ふさがった ときだけ さがし直す
  if (f.goal && !f.soft && !rideGroundOk(d.world, Math.floor(f.goal.x), f.goal.y, Math.floor(f.goal.z), spotOptions(d))) f.goal = search(f);
  const g = f.goal;
  if (!g) {
    wander(d, f, search);
    return null;
  }
  const x0 = e.x;
  const y0 = e.y;
  const z0 = e.z;
  const dx = g.x - e.x;
  const dz = g.z - e.z;
  const dist = Math.hypot(dx, dz);
  const max = limit(d, f, norm(Math.atan2(dx, -dz) / RAD));
  if (dist > 1e-6) {
    const step = Math.min(dist, max * DT);
    const x = e.x + (dx / dist) * step;
    const z = e.z + (dz / dist) * step;
    if (fits(d, x, e.y, z)) {
      e.x = x;
      e.z = z;
    } else if (fits(d, e.x, e.y + R.upSpeed * DT, e.z)) e.y += R.upSpeed * DT; // 山・壁は 上へ
  }
  const floor = g.y + R.floorGap;
  let y = e.y;
  if (e.y < floor) y = Math.min(floor, e.y + R.upSpeed * DT);
  else if (dist <= R.directDist) y = Math.max(floor, e.y - R.descendSpeed * DT);
  if (y !== e.y && fits(d, e.x, y, e.z)) e.y = y;
  f.speed = dist > R.directDist ? max : 0;
  f.vy = (e.y - y0) / DT;
  f.stuck = Math.hypot(e.x - x0, e.y - y0, e.z - z0) < 1e-4 ? f.stuck + 1 : 0;
  const arrived = Math.hypot(g.x - e.x, g.z - e.z) <= 0.05 && e.y <= floor + 1e-6;
  return arrived || f.stuck >= R.stuckSteps ? g : null;
}

/** 時間切れで 安全な 所が ない: 向いて いた 方へ 飛びながら さがす。長く なければ 水面へ そっと */
function wander(d: RideDeps, f: Flight, search: Search): void {
  const e = f.ent;
  f.lost++;
  f.speed = slew(f.speed, limit(d, f, f.yaw), R.forwardSpeed / R.easeSteps);
  const x = e.x + Math.sin(f.yaw * RAD) * f.speed * DT;
  const z = e.z - Math.cos(f.yaw * RAD) * f.speed * DT;
  if (canMove(d, e, x, z)) {
    e.x = x;
    e.z = z;
  }
  if (f.lost >= R.seaGiveUpSteps) {
    f.goal = findSoftSpot(d.world, e);
    f.soft = true;
  } else if (f.lost % R.searchEverySteps === 0) f.goal = search(f);
}
