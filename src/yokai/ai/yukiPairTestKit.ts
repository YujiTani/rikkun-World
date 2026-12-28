/**
 * YUKI-1 PR3（#512）の ペアの テストの 共通の 準備（テストだけが 読む）。約束は docs/tickets/YUKI-1-contract.md「PR3」。
 */
import type { Vec3 } from '../../contracts';
import type { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { YokaiManager } from './YokaiManager';
import type { YokaiManagerOptions } from './managerTypes';
import { CENTER, FEET, OX, yukiRig } from './yukiTestKit';

export { CENTER, FEET, ONNA, OX, flatWorld, stepUntil } from './yukiTestKit';

export interface PairOptions {
  aiJijii?: boolean;
  aiOnna?: boolean;
  title?: 'none' | 'oyabun';
}
type WithPair = {
  spawnPair(jijii: Vec3, onna: Vec3, opts?: PairOptions): { jijii: number; onna: number };
  placeIceWall(owner: number, protect: Vec3, toward: Vec3): boolean;
};
export const pairApi = (m: YokaiManager): WithPair => m as unknown as WithPair;

export function pairRig(o: { seed?: number; world?: ArrayVoxelWorld; player?: Vec3; extra?: Partial<YokaiManagerOptions> } = {}) {
  const r = yukiRig({ seed: o.seed, world: o.world, player: o.player ?? { x: OX + 5, y: FEET, z: CENTER }, extra: o.extra });
  const at = (x: number, z = CENTER): Vec3 => ({ x, y: FEET, z });
  /** 雪じじいは (OX, CENTER)、雪女は その 2.5 ブロック 横 */
  const pair = (opts: PairOptions = {}, jijii: Vec3 = at(OX), onna: Vec3 = at(OX, CENTER + 2.5)) => pairApi(r.m).spawnPair(jijii, onna, opts);
  const attacking = (id: number): boolean => r.m.list().find((e) => e.id === id)?.state === 'attack';
  const kill = (id: number): void => void r.m.damage(id, 9999, { ...r.player.position });
  return { ...r, at, pair, attacking, kill };
}
export type PairRig = ReturnType<typeof pairRig>;
