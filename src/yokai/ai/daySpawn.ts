import type { VoxelWorld } from '../../contracts';
import type { Rng } from '../../world/gen/random';
import { bodyInWall } from '../../world/wall';
import { AI_CONST, KIND_AI, type YokaiConfig } from './config';
import type { YokaiField } from './entity';
import type { YokaiManagerOptions } from './managerTypes';
import { MOMEN_DAY as M } from './soarTuning';
import { boxFreeAt } from './body';
import { collectFloors, isRoofed } from './terrain';

/** MOMEN-1 §4.2: 昼の 一反木綿が 出られる 場所を さがす（プレイヤーから よこ 12〜28・空の 下の 陸・床 ＋ 3）。なければ null */
export function findDaySpot(
  world: VoxelWorld,
  f: YokaiField,
  config: Pick<YokaiConfig, 'yokaiSpawnHeight'>,
  opts: Pick<YokaiManagerOptions, 'canSpawnAt' | 'noSpawnAt'>,
  rng: Rng,
  center: { x: number; y: number; z: number },
): { x: number; y: number; z: number } | null {
  const { radius: r, height } = KIND_AI.ittan_momen;
  const lo = Math.ceil(center.y - config.yokaiSpawnHeight - 1e-6);
  const hi = Math.floor(center.y + config.yokaiSpawnHeight + 1e-6);
  const floors: number[] = [];
  const far = (p: { x: number; z: number }, x: number, z: number) => Math.hypot(x - p.x, z - p.z) >= M.minDist;
  for (let t = 0; t < AI_CONST.spawnTries; t++) {
    const a = rng() * Math.PI * 2;
    const d = M.minDist + rng() * (M.maxDist - M.minDist);
    const x = center.x + Math.sin(a) * d;
    const z = center.z - Math.cos(a) * d;
    if (!bodyInWall(x, z, r) || !world.isLoaded(Math.floor(x), Math.floor(z))) continue;
    if (!far(f.p1, x, z) || (f.p2.on && !far(f.p2, x, z))) continue;
    if (opts.canSpawnAt && !opts.canSpawnAt(x, z)) continue;
    // いちばん 上の 床（水の 列は 出さない）
    if (collectFloors(world, Math.floor(x), Math.floor(z), lo, hi, floors) || floors.length === 0) continue;
    const top = floors[0]!;
    if (opts.noSpawnAt?.(Math.floor(x), top, Math.floor(z))) continue;
    if (isRoofed(world, x, top, z, height)) continue;
    const y = top + M.height;
    if (y + height > world.size.y || !boxFreeAt(world, x - r, y, z - r, x + r, y + height, z + r)) continue;
    return { x, y, z };
  }
  return null;
}
