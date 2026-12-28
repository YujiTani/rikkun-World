/**
 * YUKI-1 PR2（#512）の ユニットテストの 共通の 準備（テストだけが 読む）。約束は docs/tickets/YUKI-1-contract.md「PR2」。
 */
import type { Vec3 } from '../../contracts';
import { CENTER, FEET, ONNA, OX, stepUntil, yukiRig } from './yukiTestKit';
import type { YokaiManagerOptions } from './managerTypes';
import type { ArrayVoxelWorld } from '../../world/VoxelWorld';

export { CENTER, FEET, ONNA, OX, flatWorld, stepUntil } from './yukiTestKit';
export type OnnaMove = 'breath' | 'icicle' | 'freeze';
/** テストの 中だけの 呼び口（わざの 名前は PR2 で 型に 入る） */
export interface Shadow {
  owner: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export function onnaRig(o: { dist?: number; seed?: number; world?: ArrayVoxelWorld; extra?: Partial<YokaiManagerOptions> } = {}) {
  const r = yukiRig({ seed: o.seed, world: o.world, player: { x: OX + (o.dist ?? 3), y: FEET, z: CENTER }, extra: o.extra });
  const onna = (ai = false): number => r.spawn({ kind: ONNA, ai });
  const attack = (id: number, move: OnnaMove) => r.m.attackNow(id, move as never);
  const moveName = (id: number): string | null => (r.m.moveInfo(id)?.move ?? null) as string | null;
  const shadows = (): Shadow[] => (r.m as unknown as { icicleShadows(): Shadow[] }).icicleShadows();
  /** わざを 始めて n ステップ 進める。`walk` は from ステップ目から (vx, vz) ブロック/秒で 歩く。当たった ステップを 返す */
  const run = (id: number, move: OnnaMove, n = 260, walk?: { from: number; vx: number; vz: number }): number[] => {
    attack(id, move);
    const at: number[] = [];
    for (let k = 1; k <= n; k++) {
      if (walk && k >= walk.from) {
        r.player.position.x += walk.vx / 60;
        r.player.position.z += walk.vz / 60;
      }
      const before = r.hits.length;
      r.step(1);
      if (r.hits.length > before) at.push(k);
    }
    return at;
  };
  const finish = (id: number) => stepUntil(r, () => r.info(id).state !== 'attack', 600);
  const moveTo = (p: Vec3) => (r.player.position = { ...p });
  return { ...r, onna, attack, moveName, shadows, run, finish, moveTo };
}
export type OnnaRig = ReturnType<typeof onnaRig>;
