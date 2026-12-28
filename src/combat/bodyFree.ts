import type { VoxelWorld, YokaiWorld } from '../contracts';
import { BODY_HALF, BODY_HEIGHT } from './config';

/** 体の箱が固いブロック・氷の 壁と重ならないか */
export function bodyFree(world: VoxelWorld, yokai: YokaiWorld, x: number, y: number, z: number): boolean {
  const eps = 1e-4;
  const x0 = Math.floor(x - BODY_HALF + eps);
  const x1 = Math.floor(x + BODY_HALF - eps);
  const z0 = Math.floor(z - BODY_HALF + eps);
  const z1 = Math.floor(z + BODY_HALF - eps);
  const y0 = Math.floor(y + eps);
  const y1 = Math.floor(y + BODY_HEIGHT - eps);
  for (let yy = y0; yy <= y1; yy++)
    for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (world.isSolid(xx, yy, zz) || yokai.iceWallAt?.(xx, yy, zz)) return false;
  return true;
}
