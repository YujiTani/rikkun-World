import type { VoxelWorld } from '../../contracts';
import { bodyInWall } from '../../world/wall';
import { boxFreeAt } from './body';
import { AI_CONST } from './config';
import { DT, type Ent, type SoarState, type YokaiField } from './entity';
import { angleDiff, surfaceTop, yawToward } from './geometry';
import { SOAR_DETAIL as D, SOAR_TUNING as T } from './soarTuning';

/**
 * 空を 飛ぶ 妖怪の「飛び方」の 係（MOMEN-1 §4.3）: ブロックに 重ならないで 動く・地面の 高さ・輪を まわる・山を よける。
 * どれも 1 体ぶんを 受けとって 動かすだけ（段の うつりかわりは soar.ts）。
 */

/** 体の 箱が (x, y, z) に 入るか（見えない 壁・読みこんでいない 列も だめ） */
export function canBe(world: VoxelWorld, e: Ent, x: number, y: number, z: number): boolean {
  const r = e.dims.radius;
  if (!bodyInWall(x, z, r, AI_CONST.edgeMargin) || !world.isLoaded(Math.floor(x), Math.floor(z))) return false;
  return boxFreeAt(world, x - r, y, z - r, x + r, y + e.dims.height, z + r);
}

/** 体の はば（まん中と 4 すみ）の 真下の、いちばん 高い 面（ブロック・水）。fromY より 下を 見る。なければ NaN */
export function surfaceUnder(world: VoxelWorld, x: number, z: number, r: number, fromY: number): number {
  let top = NaN;
  for (let i = 0; i < 5; i++) {
    const sx = i === 0 ? x : x + (i & 1 ? r : -r) * 0.999;
    const sz = i === 0 ? z : z + ((i - 1) & 2 ? r : -r) * 0.999;
    const y = Math.floor(fromY);
    const g = surfaceTop(world, Math.floor(sx), Math.floor(sz), y, y + 1);
    if (g !== null && !(g <= top)) top = g;
  }
  return top;
}

/** 向きを 少しずつ (dx, dz) の ほうへ */
export function faceToward(e: Ent, dx: number, dz: number, turnDegPerSec: number): void {
  if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return;
  const max = ((turnDegPerSec * Math.PI) / 180) * DT;
  const d = angleDiff(e.yaw, yawToward(dx, dz));
  e.yaw += Math.abs(d) <= max ? d : Math.sign(d) * max;
}

/** 高さを want へ（速さ riseSpeed）。ブロックに ぶつかる ときは 動かない */
export function climb(world: VoxelWorld, e: Ent, want: number): void {
  const step = T.riseSpeed * DT;
  const d = want - e.y;
  const ny = Math.abs(d) <= step ? want : e.y + Math.sign(d) * step;
  if (canBe(world, e, e.x, ny, e.z)) e.y = ny;
}

/** よこに (dx, dz) 動く。ふさがっていたら 軸ごとに ずらす。動けたら true */
export function drift(world: VoxelWorld, e: Ent, dx: number, dz: number): boolean {
  if (canBe(world, e, e.x + dx, e.y, e.z + dz)) {
    e.x += dx;
    e.z += dz;
    return true;
  }
  if (canBe(world, e, e.x + dx, e.y, e.z)) {
    e.x += dx;
    return true;
  }
  if (canBe(world, e, e.x, e.y, e.z + dz)) {
    e.z += dz;
    return true;
  }
  return false;
}

/** 輪を まわる 向き（単位ベクトル）。入れ物は 使いまわす */
const way = { x: 0, z: 0 };
function steer(f: YokaiField, x: number, z: number, side: 1 | -1, speed: number): void {
  const dx = x - f.px;
  const dz = z - f.pz;
  const dist = Math.hypot(dx, dz);
  const rx = dist > 1e-6 ? dx / dist : 1;
  const rz = dist > 1e-6 ? dz / dist : 0;
  const vr = Math.max(-speed, Math.min(speed, (T.circleRadius - dist) * D.ringPull)); // そと向きが ＋
  const vt = Math.sqrt(speed * speed - vr * vr);
  way.x = (rx * vr - rz * side * vt) / speed;
  way.z = (rz * vr + rx * side * vt) / speed;
}

/**
 * まわる ときの 目ざす 高さ: プレイヤーの 足 ＋ 12。行く 先の 真下が 高ければ、あき 4 を 守って 足 ＋ 16 まで 上がる。
 * それでも たりない 山が 先に あれば blocked = true。
 */
const goal = { y: 0, blocked: false };
function heightAhead(world: VoxelWorld, f: YokaiField, e: Ent, side: 1 | -1, speed: number): void {
  const base = f.py + T.circleHeight;
  const ceil = base + T.climbMax;
  goal.y = base;
  goal.blocked = false;
  let x = e.x;
  let z = e.z;
  for (let i = 0; i <= D.lookAhead; i++) {
    const ground = surfaceUnder(world, x, z, e.dims.radius, Math.max(e.y, ceil));
    if (!Number.isNaN(ground)) {
      const need = ground + T.minGroundGap;
      // 上がれる 高さ（または 今の 高さ）で こえられる
      if (need <= Math.max(ceil, e.y) + 1e-6) goal.y = Math.max(goal.y, need);
      else if (i === 0) goal.y = ceil;
      else goal.blocked = true;
    }
    steer(f, x, z, side, speed);
    x += way.x;
    z += way.z;
  }
}

/** 輪を 1 ステップ まわる（プレイヤーが まん中）。山は 上へ よけ、たりなければ 反対まわり */
export function orbit(world: VoxelWorld, f: YokaiField, e: Ent, s: SoarState, speed: number, turnDegPerSec: number): void {
  if (s.flipCool > 0) s.flipCool--;
  heightAhead(world, f, e, s.side, speed);
  if (goal.blocked && s.flipCool === 0) {
    s.side = s.side === 1 ? -1 : 1;
    s.flipCool = D.flipCool;
    heightAhead(world, f, e, s.side, speed);
  }
  climb(world, e, goal.y);
  steer(f, e.x, e.z, s.side, speed);
  if (drift(world, e, way.x * speed * DT, way.z * speed * DT)) faceToward(e, way.x, way.z, turnDegPerSec);
}

/** 上がる 1 ステップ: 目ざす 高さへ 上がりながら 輪へ 出ていく（屋根の 下なら 先に 外へ）。着いたら true */
export function ascend(world: VoxelWorld, f: YokaiField, e: Ent, s: SoarState, speed: number, turnDegPerSec: number): boolean {
  heightAhead(world, f, e, s.side, speed);
  const want = goal.y;
  climb(world, e, want);
  steer(f, e.x, e.z, s.side, speed);
  if (drift(world, e, way.x * speed * DT, way.z * speed * DT)) faceToward(e, way.x, way.z, turnDegPerSec);
  return Math.abs(want - e.y) < 1e-6;
}
