/**
 * 降りる 安全な 所（MOMEN-1 §4.7・AC38・AC48）の 純粋な 部品。返すのは 足もとの 座標。
 * 近い 列から 順に 見て、はじめに 合った 所を 返す（1 列の 仕事は 一定。広さ 2 倍で 仕事は 4 倍）。
 */
import type { Vec3, VoxelWorld } from '../../contracts';
import { isLeafId } from '../../world/blocks/blockTypes';
import { isMagma } from '../../world/blocks/magma';
import { isDeepWater } from '../../world/blocks/water';
import { surfaceTop } from './geometry';
import { RIDE_TUNING as R } from './rideTuning';

export interface RideSpotOptions {
  range: number;
  /** おそう 妖怪の 足もと */
  threats?: readonly Vec3[];
  /** 乗れない はんい（中には 降りない） */
  zones?: readonly { x0: number; z0: number; x1: number; z1: number }[];
  /** がしゃどくろ・アスレチック */
  noLandAt?: (x: number, y: number, z: number) => boolean;
}

/** 乗って いる 体（はば bodyWidth・高さ bodyHeight）が (x, y, z) に 入るか。固い ブロック・水・マグマは 入らない */
export function rideBodyFree(world: VoxelWorld, x: number, y: number, z: number): boolean {
  const r = R.bodyWidth / 2;
  const e = 1e-6;
  for (let iy = Math.floor(y + e); iy <= Math.floor(y + R.bodyHeight - e); iy++) {
    for (let ix = Math.floor(x - r + e); ix <= Math.floor(x + r - e); ix++) {
      for (let iz = Math.floor(z - r + e); iz <= Math.floor(z + r - e); iz++) {
        if (world.isSolid(ix, iy, iz)) return false;
        const b = world.getBlock(ix, iy, iz);
        if (b !== 'air' && b !== 'outside' && (isDeepWater(b) || isMagma(b))) return false;
      }
    }
  }
  return true;
}

/** 列 (ix, iz) の startY から 下の いちばん 上の 面（ブロック・水・マグマ）。なければ null */
function columnTop(world: VoxelWorld, ix: number, iz: number, startY: number): number | null {
  const topY = (world as { topY?: (x: number, z: number) => number }).topY;
  const from = typeof topY === 'function' ? Math.min(startY, topY.call(world, ix, iz)) : startY;
  return from < 0 ? null : surfaceTop(world, ix, iz, from, from + 1);
}

/** 列の 面の 高さ g に 立てるか（妖怪の きょりは 見ない） */
export function rideGroundOk(world: VoxelWorld, ix: number, g: number, iz: number, opts: Pick<RideSpotOptions, 'zones' | 'noLandAt'>): boolean {
  const under = world.getBlock(ix, g - 1, iz);
  if (under === 'outside' || !world.isSolid(ix, g - 1, iz) || isLeafId(under) || isDeepWater(under) || isMagma(under)) return false;
  for (const z of opts.zones ?? []) if (ix >= z.x0 && ix <= z.x1 && iz >= z.z0 && iz <= z.z1) return false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let y = g - 1; y <= g; y++) {
        const b = world.getBlock(ix + dx, y, iz + dz);
        if (b !== 'air' && b !== 'outside' && isMagma(b)) return false;
      }
      // はじから 1 ブロック以内に dropDepth より 深い 落差が ない
      if ((dx !== 0 || dz !== 0) && surfaceTop(world, ix + dx, iz + dz, g, R.dropDepth + 2) === null) return false;
    }
  }
  return rideBodyFree(world, ix + 0.5, g, iz + 0.5) && !opts.noLandAt?.(ix + 0.5, g, iz + 0.5);
}

/** 面 g から 飛んで いる 高さ top まで 体が 通れる（上から まっすぐ 下りて こられる。屋根や 木の 下は えらばない） */
function openAbove(world: VoxelWorld, x: number, g: number, z: number, top: number): boolean {
  for (let y = g + R.bodyHeight; y < top; y += R.bodyHeight) if (!rideBodyFree(world, x, y, z)) return false;
  return rideBodyFree(world, x, Math.max(g, top), z);
}

/** 近い 順の ずれ（広さごとに 1 回だけ 作る） */
const rings = new Map<number, Int16Array>();
function offsets(range: number): Int16Array {
  let out = rings.get(range);
  if (out) return out;
  const list: [number, number, number][] = [];
  const n = Math.ceil(range);
  for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) if (dx * dx + dz * dz <= range * range) list.push([dx, dz, dx * dx + dz * dz]);
  list.sort((a, b) => a[2] - b[2]);
  out = Int16Array.from(list.flatMap((c) => [c[0], c[1]]));
  rings.set(range, out);
  return out;
}

export function findRideSpot(world: VoxelWorld, from: Vec3, opts: RideSpotOptions): Vec3 | null {
  const list = offsets(opts.range);
  const bx = Math.floor(from.x);
  const bz = Math.floor(from.z);
  const startY = Math.min(world.size.y - 1, Math.floor(from.y) + 1);
  const threats = opts.threats ?? [];
  let far: Vec3 | null = null;
  let farDist = -1;
  for (let i = 0; i < list.length; i += 2) {
    const ix = bx + list[i]!;
    const iz = bz + list[i + 1]!;
    if (!world.isLoaded(ix, iz)) continue;
    const g = columnTop(world, ix, iz, startY);
    if (g === null || !rideGroundOk(world, ix, g, iz, opts) || !openAbove(world, ix + 0.5, g, iz + 0.5, from.y)) continue;
    let near = Infinity;
    for (const t of threats) if (Math.abs(g - t.y) <= R.threatDy) near = Math.min(near, Math.hypot(ix + 0.5 - t.x, iz + 0.5 - t.z));
    if (near >= R.threatRange) return { x: ix + 0.5, y: g, z: iz + 0.5 };
    if (near > farDist) {
      farDist = near;
      far = { x: ix + 0.5, y: g, z: iz + 0.5 };
    }
  }
  return far; // 妖怪の きょりだけで ぜんぶ だめなら、いちばん 遠い 所
}

/** 安全な 所の ない 時（広い 海など）: 近い 水面、なければ マグマで ない いちばん 低い 体の 入る 所（葉の 上でも よい） */
export function findSoftSpot(world: VoxelWorld, from: Vec3): Vec3 | null {
  const list = offsets(R.waterSearch);
  const bx = Math.floor(from.x);
  const bz = Math.floor(from.z);
  const startY = Math.min(world.size.y - 1, Math.floor(from.y) + 1);
  let low: Vec3 | null = null;
  for (let i = 0; i < list.length; i += 2) {
    const ix = bx + list[i]!;
    const iz = bz + list[i + 1]!;
    if (!world.isLoaded(ix, iz)) continue;
    const g = columnTop(world, ix, iz, startY);
    if (g === null) continue;
    const under = world.getBlock(ix, g - 1, iz);
    if (under === 'outside' || isMagma(under) || !rideBodyFree(world, ix + 0.5, g, iz + 0.5)) continue;
    if (isDeepWater(under)) return { x: ix + 0.5, y: g, z: iz + 0.5 };
    if (!low || g < low.y) low = { x: ix + 0.5, y: g, z: iz + 0.5 };
  }
  return low;
}
