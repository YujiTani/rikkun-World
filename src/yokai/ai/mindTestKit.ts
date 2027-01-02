/** #529 段階 1: 心（mind.ts）・わざ（strikes.ts）・ステップ（steps.ts）の テストの 共通の 準備（テストだけが 読む） */
import type { Vec3, YokaiKind } from '../../contracts';
import { CENTER, FEET, flatWorld, rig, type Rig } from './nopperaTestKit';
import type { YokaiManagerOptions } from './managerTypes';
import type { Temper } from './mindTuning';

export { CENTER, FEET, flatWorld };
export const MIND_KIND: YokaiKind = 'karakasa';

export const px = (d: number, side = 0, y = FEET): Vec3 => ({ x: CENTER + d, y, z: CENTER + side });

/** からかさを まん中に 出す。プレイヤーは 東へ d ブロック */
export function mindRig(o: { d?: number; seed?: number; temper?: Temper; strike?: string; world?: ReturnType<typeof flatWorld>; extra?: Partial<YokaiManagerOptions> } = {}): Rig & { id: number } {
  const r = rig({ seed: o.seed, world: o.world, player: px(o.d ?? 5), extra: o.extra });
  const id = r.m.spawn(MIND_KIND, CENTER, FEET, CENTER, { ai: true, yawDeg: 90 });
  if (o.temper) r.m.mind.forceTemper(id, o.temper);
  if (o.strike) r.m.mind.forceStrike(id, o.strike);
  return { ...r, id };
}

/** attackStart・attackHit を ステップ番号つきで 集める */
export interface Beat {
  t: number;
  type: 'attackStart' | 'attackHit';
  hit: boolean;
  strike: string | null;
}

export function run(r: Rig & { id: number }, steps: number, each?: (t: number) => void): Beat[] {
  const out: Beat[] = [];
  for (let t = 1; t <= steps; t++) {
    each?.(t);
    r.step(1);
    for (const ev of r.m.takeHookEvents()) {
      if (ev.type !== 'attackStart' && ev.type !== 'attackHit') continue;
      out.push({ t, type: ev.type, hit: ev.type === 'attackHit' && ev.hitPlayer, strike: r.m.mind.info(r.id)?.strike ?? null });
    }
  }
  return out;
}
