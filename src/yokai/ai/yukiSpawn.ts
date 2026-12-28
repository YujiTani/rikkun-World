/**
 * 雪の 2 人の ペアの 出現（YUKI-1 §4.2）: 雪じじいの 場所が 決まった あと、ゆきおんなの 場所を さがす。
 * 雪じじいから 2〜3 ブロック・床の 高さの 差 1 以下で、ほかの 出現と 同じ きまりを 通る 所。数は yukiTuning.ts。
 */
import type { Vec3, VoxelWorld } from '../../contracts';
import type { Rng } from '../../world/gen/random';
import { bodyInWall } from '../../world/wall';
import type { YokaiConfig } from './config';
import type { YokaiManagerOptions } from './managerTypes';
import { collectFloors } from './terrain';
import { YUKI_TUNING as Y } from './yukiTuning';

export interface PairSearch {
  world: VoxelWorld;
  opts: Pick<YokaiManagerOptions, 'canSpawnAt'>;
  config: Pick<YokaiConfig, 'yokaiSpawnNearExclude'>;
  rng: Rng;
  /** 出現の 中心と、そこからの 横の きょりの はんい（ほかの 出現と 同じ） */
  center: { x: number; z: number };
  minDist: number;
  maxDist: number;
  /** 1P（2P の まわりに 出す ときも すぐ そばには 出さない） */
  p1: { x: number; z: number };
  /** 雪じじいの 足もと */
  jijii: Vec3;
  /** 床を さがす 高さの はんい（足の 高さ。マス） */
  lo: number;
  hi: number;
  /** (x, z) の 床 top に ゆきおんなが 出られるなら 足の 高さ、だめなら NaN */
  standAt: (x: number, z: number, top: number) => number;
}

const floors: number[] = [];

/** 見つからなければ null（そのときは もとの 妖怪） */
export function findOnnaSpot(s: PairSearch): Vec3 | null {
  const { world, rng, jijii } = s;
  for (let t = 0; t < Y.pairTries; t++) {
    const a = rng() * Math.PI * 2;
    const d = Y.pairGap.min + rng() * (Y.pairGap.max - Y.pairGap.min);
    const x = jijii.x + Math.sin(a) * d;
    const z = jijii.z - Math.cos(a) * d;
    if (!bodyInWall(x, z, 2) || !world.isLoaded(Math.floor(x), Math.floor(z))) continue;
    if (s.opts.canSpawnAt && !s.opts.canSpawnAt(x, z)) continue;
    const r = Math.hypot(x - s.center.x, z - s.center.z);
    if (r < s.minDist || r > s.maxDist || Math.hypot(x - s.p1.x, z - s.p1.z) < s.config.yokaiSpawnNearExclude) continue;
    if (collectFloors(world, Math.floor(x), Math.floor(z), s.lo, s.hi, floors)) continue; // 水の 列には 出ない
    for (const top of floors) {
      const feet = s.standAt(x, z, top);
      if (!Number.isNaN(feet) && Math.abs(feet - jijii.y) <= Y.pairDy) return { x, y: feet, z };
    }
  }
  return null;
}
