/**
 * 近接の 武器と 氷の 壁（YUKI-1 §4.5）: 線の 上の 壁を 見つける・たたく。純粋な 計算だけ。
 * 壁は ブロックでは ないので、ブロックの 線（raycastBlocks）とは べつに ここで 見る。
 */
import type { IceWallHitBy, ItemId, Vec3, YokaiWorld } from '../contracts';

/** from から to への 線が 当たる 氷の 壁の id（なければ null） */
export function iceWallBetween(y: YokaiWorld, from: Vec3, to: Vec3): number | null {
  if (y.hasIceWall?.() === false) return null;
  const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  return y.iceWallRay?.(from, dir, Math.hypot(dir.x, dir.y, dir.z))?.id ?? null;
}

/**
 * ＋マークの 線で 届く 氷の 壁の id。origin = 届く きょりを はかる 所（なければ eye）。
 * blockDistance より 奥の 壁は 数えない
 */
export function iceWallAimed(y: YokaiWorld, eye: Vec3, dir: Vec3, blockDistance: number | null, origin: Vec3 | null, reach: number): number | null {
  if (!y.iceWallRay) return null;
  const span = origin ? Math.hypot(eye.x - origin.x, eye.y - origin.y, eye.z - origin.z) : 0;
  const max = blockDistance === null ? reach + span : Math.min(blockDistance, reach + span);
  const hit = y.iceWallRay(eye, dir, max);
  if (!hit) return null;
  if (!origin) return hit.id;
  const d = hit.distance;
  return Math.hypot(eye.x + dir.x * d - origin.x, eye.y + dir.y * d - origin.y, eye.z + dir.z * d - origin.z) <= reach ? hit.id : null;
}

/** 手に 持った 物で 壁を たたく: つるはしは 1 回で われる。ほかは 1 回と 数える */
export function strikeIceWall(y: YokaiWorld, id: number, item: ItemId | null): void {
  const by: IceWallHitBy = item?.endsWith('_pickaxe') ? 'pickaxe' : 'hand';
  y.hitIceWall?.(id, by);
}

/** 扇に ふる 武器が とどく 氷の 壁（B から 前・左右へ 水平の 線で 見る）。なければ null */
export function iceWallInFan(y: YokaiWorld, from: Vec3, dirDeg: number, halfAngleDeg: number, reach: number): number | null {
  if (!y.iceWallRay || y.hasIceWall?.() === false) return null;
  const dir = { x: 0, y: 0, z: 0 };
  let best: { id: number; distance: number } | null = null;
  for (const k of FAN_RAYS) {
    const a = ((dirDeg + k * halfAngleDeg) * Math.PI) / 180;
    dir.x = Math.sin(a);
    dir.z = -Math.cos(a);
    const hit = y.iceWallRay(from, dir, reach);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best?.id ?? null;
}
/** 扇の 中の 線の 向き（半分の 角度に かける 数） */
const FAN_RAYS = [0, -0.5, 0.5, -1, 1] as const;
