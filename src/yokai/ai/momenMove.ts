/**
 * 友だち・よろこび中の 一反木綿の 動き（MOMEN-1 §4.4・§4.9・PR 2）。数は soarTuning.ts の MOMEN_FRIEND。
 * 進み・保存は momenFriend.ts。ここは 1 体ぶんを 受けとって 動かすだけ。毎ステップ 新しい 物は 作らない。
 */
import type { Vec3, VoxelWorld } from '../../contracts';
import { isDeepWater } from '../../world/blocks/water';
import { KIND_AI } from './config';
import { DT, type Ent, type MomenBond, type YokaiField } from './entity';
import { angleDiff, yawToward } from './geometry';
import { canBe, faceToward, surfaceUnder } from './soarFlight';
import { MOMEN_DAY, MOMEN_FRIEND as M, SOAR_DETAIL as D } from './soarTuning';

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
/** ワープ先を さがす 向き（度。180 = まうしろ）と きょり・高さ（ブロック） */
const WARP_TURNS = [180, 150, 210, 120, 240, 90, 270] as const;
const WARP_DISTS = [M.followBack, 2, 1] as const;
const WARP_HEIGHTS = [M.followHeight, M.restHeight, 3] as const;
const REST_TURNS = [M.restAngle, -M.restAngle, 0] as const;

/** 人の 足もとと 動き（momenFriend.ts が 毎ステップ 書く） */
export interface Walker {
  x: number;
  y: number;
  z: number;
  /** 歩いて いる 向き（長さ 1） */
  dirX: number;
  dirZ: number;
  still: number;
  /** 画面の 向き（度。0 = 北・90 = 東）。分からなければ NaN */
  viewDeg: number;
  /** 地下に いる */
  under: boolean;
}

export interface MoveDeps {
  world: VoxelWorld;
  f: YokaiField;
}

/** (tx,ty,tz) へ 速さ v で 近づく。ふさがって いれば 上へ よける。進めなければ false */
function steer(d: MoveDeps, e: Ent, tx: number, ty: number, tz: number, v: number): boolean {
  const dx = tx - e.x;
  const dy = ty - e.y;
  const dz = tz - e.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return true;
  const k = Math.min(1, (v * DT) / len);
  if (canBe(d.world, e, e.x + dx * k, e.y + dy * k, e.z + dz * k)) {
    e.x += dx * k;
    e.y += dy * k;
    e.z += dz * k;
    return true;
  }
  if (canBe(d.world, e, e.x, e.y + v * DT, e.z)) e.y += v * DT;
  return false;
}

function groundAt(d: MoveDeps, e: Ent, x: number, z: number, fallback: number): number {
  const g = surfaceUnder(d.world, x, z, e.dims.radius, e.y + 1);
  return Number.isNaN(g) ? fallback : g;
}

const face = (e: Ent, x: number, z: number): void => faceToward(e, x - e.x, z - e.z, KIND_AI[e.kind].turnDegPerSec);

/** よろこび方（段 1〜3）。kite = その 段を 進めて いる 人の たこ */
export function joyMove(d: MoveDeps, e: Ent, b: MomenBond, stage: 1 | 2 | 3, total: number, p: Walker, kite: Vec3): void {
  const s = e.soar!;
  s.pitch = 0;
  const x0 = e.x;
  const z0 = e.z;
  if (stage === 1) {
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const dist = Math.hypot(dx, dz);
    const ty = groundAt(d, e, e.x, e.z, p.y) + MOMEN_DAY.height + MOMEN_DAY.bob * 0.8 * Math.sin((TAU * e.age) / D.dayBobSteps);
    const near = dist > M.joyStopDist ? Math.min(1, (M.joySpeed * DT) / dist) : 0;
    const sway = M.joySway * (Math.sin((TAU * e.age) / M.joySwaySteps) - Math.sin((TAU * (e.age - 1)) / M.joySwaySteps));
    const inv = dist > 1e-6 ? sway / dist : 0;
    steer(d, e, e.x + dx * near - dz * inv, ty, e.z + dz * near + dx * inv, M.spinSpeed);
    face(e, kite.x, kite.z);
    return;
  }
  if (stage === 2) {
    const a = (TAU * e.age) / M.spinSteps;
    steer(d, e, kite.x + Math.cos(a) * M.spinRadius, kite.y, kite.z + Math.sin(a) * M.spinRadius, M.spinSpeed);
  } else {
    const grown = Math.max(0, Math.min(1, (b.progress * 3) / total - 2));
    const r = M.loopRadius + M.loopGrow * grown;
    const a = (TAU * e.age) / M.loopSteps;
    // 輪は プレイヤーから たこへの 線に 直角の 縦の 面
    const kx = kite.x - p.x;
    const kz = kite.z - p.z;
    const len = Math.hypot(kx, kz) || 1;
    steer(d, e, kite.x - (kz / len) * r * Math.sin(a), kite.y - r * Math.cos(a), kite.z + (kx / len) * r * Math.sin(a), M.loopSpeed);
    s.pitch = a % TAU;
  }
  if (Math.hypot(e.x - x0, e.z - z0) > 1e-4) face(e, e.x + (e.x - x0), e.z + (e.z - z0));
}

/** 人の うしろの 空いた 所へ。見つからなければ false（次の ステップで また さがす） */
export function warpBehind(d: MoveDeps, e: Ent, p: Walker): boolean {
  const base = Number.isNaN(p.viewDeg) || p.still === 0 ? Math.atan2(p.dirX, -p.dirZ) : p.viewDeg * RAD;
  for (const h of WARP_HEIGHTS) {
    for (const dist of WARP_DISTS) {
      for (const turn of WARP_TURNS) {
        const a = base + turn * RAD;
        const x = p.x + Math.sin(a) * dist;
        const y = p.y + h;
        const z = p.z - Math.cos(a) * dist;
        if (!canBe(d.world, e, x, y, z) || isDeepWater(d.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)))) continue;
        e.x = x;
        e.y = y;
        e.z = z;
        e.yaw = yawToward(p.x - x, p.z - z);
        return true;
      }
    }
  }
  return false;
}

/** 画面の まん中から 友だちまでの 角度（度。0〜180） */
function viewAngle(e: Ent, p: Walker): number {
  if (Number.isNaN(p.viewDeg)) return 180;
  return Math.abs(angleDiff(p.viewDeg * RAD, yawToward(e.x - p.x, e.z - p.z))) / RAD;
}

function chooseRest(d: MoveDeps, e: Ent, p: Walker): { x: number; z: number } {
  const view = Number.isNaN(p.viewDeg) ? Math.atan2(p.dirX, -p.dirZ) : p.viewDeg * RAD;
  for (const turn of REST_TURNS) {
    const a = view + turn * RAD;
    const x = p.x + Math.sin(a) * M.restDist;
    const z = p.z - Math.cos(a) * M.restDist;
    if (canBe(d.world, e, x, p.y + M.restHeight, z)) return { x, z };
  }
  return { x: e.x, z: e.z };
}

/** 固定へ: ゆっくり 高さ 0.5 に おりて、そこで 止まる */
function settle(d: MoveDeps, e: Ent, b: MomenBond, p: Walker): void {
  const y = groundAt(d, e, e.x, e.z, p.y) + M.restHeight;
  face(e, p.x, p.z);
  if (Math.abs(e.y - y) > 1e-3 && steer(d, e, e.x, y, e.z, M.followSpeed)) return;
  b.settling = false;
  b.pinned = true;
  b.outSteps = 0;
  b.rest = null;
  b.landing = false;
}

/** 友だちの 1 ステップ */
export function followMove(d: MoveDeps, e: Ent, b: MomenBond, p: Walker): void {
  if (e.soar) e.soar.pitch = 0;
  if (p.under) {
    // 地下・やかたの 中: 入口で 待つ
    b.settling = false;
    b.rest = null;
    return;
  }
  if (p.still === 0) b.walked = true;
  const h = Math.hypot(p.x - e.x, p.z - e.z);
  const dy = Math.abs(e.y - (p.y + M.followHeight));
  if (b.landing && h <= M.pinDist && dy <= M.warpDy / 4) b.landing = false;
  if ((!b.landing && (h > M.warpDist || dy > M.warpDy)) || b.blocked >= M.blockedSteps) {
    if (warpBehind(d, e, p)) {
      b.pinned = b.settling = false;
      b.rest = null;
      b.blocked = 0;
    }
    return;
  }
  if (b.pinned) {
    b.outSteps = viewAngle(e, p) > M.unpinAngle ? b.outSteps + 1 : 0;
    if (h <= M.pinDist && b.outSteps < M.unpinSteps) {
      face(e, p.x, p.z);
      return;
    }
    b.pinned = false;
    b.rest = null;
  }
  if (b.settling) {
    if (h <= M.pinDist && viewAngle(e, p) <= M.unpinAngle) {
      settle(d, e, b, p);
      return;
    }
    b.settling = false;
  }
  // 真下・真上（降りた すぐ）は「見て いる」に しない（ななめ前へ 出てから 固定する）
  const seen = h >= M.pinMinDist && h <= M.pinDist && viewAngle(e, p) <= M.pinAngle;
  if (p.still === 0) {
    b.rest = null;
  } else if (b.walked) {
    // 止まった ときに 1 回だけ: 見えて いなければ ななめ前へ 休みに 行く
    b.walked = false;
    b.rest = seen ? null : chooseRest(d, e, p);
  }
  let moved = true;
  let tx = e.x;
  let tz = e.z;
  if (b.rest) {
    tx = b.rest.x;
    tz = b.rest.z;
    const ty = groundAt(d, e, tx, tz, p.y) + M.restHeight;
    if (Math.hypot(tx - e.x, ty - e.y, tz - e.z) > 1e-3) moved = steer(d, e, tx, ty, tz, M.followSpeed);
    else if (p.still >= M.stillSteps && seen) b.settling = true;
    else face(e, p.x, p.z);
  } else if (p.still >= M.stillSteps && seen) {
    b.settling = true;
  } else if (p.still < M.stillSteps || h > M.pinDist) {
    // 歩いて いる（止まった ばかり）か 遠い: うしろへ ついていく
    tx = p.x - p.dirX * M.followBack;
    tz = p.z - p.dirZ * M.followBack;
    moved = steer(d, e, tx, p.y + M.followHeight, tz, M.followSpeed);
  }
  if (Math.hypot(tx - e.x, tz - e.z) > 0.3) face(e, tx, tz);
  b.blocked = moved ? 0 : b.blocked + 1;
}
