/**
 * MOMEN-1 PR 3: 一反木綿に 乗る しくみが 妖怪の 外から 読む 物（`YokaiManagerOptions` の 口）。
 */
import { groundHeightAt } from '../../world/gen/terrain';
import { currentTown } from '../../town/townState';
import { remainingAhead } from '../../yokai/ai/rideAhead';
import type { MomenRidePorts } from '../../yokai/ai/managerTypes';
import type { Shared } from './shared';

/** その 人が 今 一反木綿の 背中に いるか（ひろう・つかまる・にわとりの 決まりが 読む） */
export function ridingNow(manager: { momenRide(who: 1 | 2): { stage: string } | null } | null | undefined, who: 1 | 2): boolean {
  const info = manager?.momenRide(who);
  return !!info && info.stage !== 'off';
}

export function momenRidePorts(shared: Pick<Shared, 'rideWho' | 'onMomenRideAch' | 'streamHost' | 'gashaBodyBlocks'>, seed: number): MomenRidePorts {
  const drawn = (x: number, z: number): boolean => shared.streamHost?.stream.isDrawn(Math.floor(x) >> 4, Math.floor(z) >> 4) ?? true;
  const remaining = { band: 0, near: 0 };
  const body = (x: number, y: number, z: number): boolean => shared.gashaBodyBlocks?.solid(x, y, z) ?? false;
  return {
    rideAllowed: (who) => shared.rideWho[who].allowed(),
    rideDown: (who) => shared.rideWho[who].down(),
    terrainHeight: (x, z) => groundHeightAt(seed, x, z),
    rideRemaining: (x, z, yawDeg) => remainingAhead(drawn, x, z, yawDeg, remaining),
    noLandAt: (x, y, z) => {
      const a = currentTown()?.info().athletic;
      return (!!a && x >= a.min.x && x <= a.max.x && z >= a.min.z && z <= a.max.z) || body(Math.floor(x), Math.floor(y), Math.floor(z));
    },
    solidBody: body,
    onMomenRideStep: (who) => shared.onMomenRideAch(who),
  };
}
