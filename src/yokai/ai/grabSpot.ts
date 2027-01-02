/**
 * まきつき落としの「はなす所」（MOMEN-1 §4.7・§4.12。妖怪との 距離は 見ない）: 安全な 地面か を 見る・近い 順に さがす。
 */
import type { VoxelWorld } from '../../contracts';
import { isLeafId } from '../../world/blocks/blockTypes';
import { isMagma } from '../../world/blocks/magma';
import { isWater } from '../../world/blocks/water';
import { AI_CONST } from './config';
import { GRAB_DETAIL as D, GRAB_TUNING as T } from './soarTuning';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

const liquid = (id: string): boolean => isWater(id) || isMagma(id);

/** (x, y, z) の 足の 高さから 上へ height の 体の 箱に 固い ブロックも 水も ないか */
export function clearAt(world: VoxelWorld, x: number, y: number, z: number, height: number): boolean {
  const r = D.bodyHalf;
  const top = Math.floor(y + height - 1e-6);
  for (let iy = Math.floor(y + 1e-6); iy <= top; iy++) {
    for (let ix = Math.floor(x - r); ix <= Math.floor(x + r - 1e-6); ix++) {
      for (let iz = Math.floor(z - r); iz <= Math.floor(z + r - 1e-6); iz++) {
        if (world.isSolid(ix, iy, iz) || liquid(world.getBlock(ix, iy, iz))) return false;
      }
    }
  }
  return true;
}

/** fromY より 下の いちばん 高い 面（固い ブロックか 水・マグマの 上の 高さ）。なければ NaN */
export function groundUnder(world: VoxelWorld, x: number, z: number, fromY: number, depth = 32): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const start = Math.floor(fromY + 1e-6) - 1;
  for (let y = start; y >= Math.max(0, start - depth); y--) {
    const id = world.getBlock(ix, y, iz);
    if (world.isSolid(ix, y, iz) || liquid(id)) return y + 1;
  }
  return NaN;
}

/** 足の 高さ y で 立てて 安全か（固い 地面・葉の 上で ない・水と マグマで ない・よこに マグマも 深い 落差も ない） */
export function safeSpot(world: VoxelWorld, x: number, y: number, z: number, originY: number): boolean {
  if (!(Math.abs(y - originY) <= D.releaseDy + 1e-6)) return false;
  const ix = Math.floor(x);
  const iy = Math.floor(y + 1e-6);
  const iz = Math.floor(z);
  const below = world.getBlock(ix, iy - 1, iz);
  if (!world.isSolid(ix, iy - 1, iz) || liquid(below) || isLeafId(below)) return false;
  if (!clearAt(world, x, y, z, AI_CONST.playerHeight)) return false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (isMagma(world.getBlock(ix + dx, iy - 1, iz + dz)) || isMagma(world.getBlock(ix + dx, iy, iz + dz))) return false;
      const g = groundUnder(world, ix + dx + 0.5, iz + dz + 0.5, iy + 1, D.releaseDy + 1);
      if (!(g >= iy - D.releaseDy)) return false;
    }
  }
  return true;
}

/** まん中からの ずれを 近い 順に（1 回だけ 作る） */
let offsets: readonly (readonly [number, number])[] | null = null;
function nearOffsets(): readonly (readonly [number, number])[] {
  if (offsets) return offsets;
  const list: [number, number][] = [];
  const n = T.releaseSearch;
  for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) if (dx * dx + dz * dz <= n * n) list.push([dx, dz]);
  return (offsets = list.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1])));
}

/** (x, originY, z) の まわりの はなす所を out に 書く。今の 所が 安全なら そのまま。なければ false */
export function findSpot(world: VoxelWorld, x: number, z: number, originY: number, out: Spot): boolean {
  if (safeSpot(world, x, originY, z, originY)) {
    out.x = x;
    out.y = originY;
    out.z = z;
    return true;
  }
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const top = Math.floor(originY) + D.releaseDy;
  for (const [dx, dz] of nearOffsets()) {
    const cx = bx + dx + 0.5;
    const cz = bz + dz + 0.5;
    for (let y = top; y >= top - D.releaseDy * 2; y--) {
      if (!safeSpot(world, cx, y, cz, originY)) continue;
      out.x = cx;
      out.y = y;
      out.z = cz;
      return true;
    }
  }
  return false;
}
