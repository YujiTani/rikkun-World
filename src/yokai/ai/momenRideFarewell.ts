/**
 * 一反木綿から 降りた あとの 友だち（MOMEN-1・見本 momen/ride）: 人が とびおりる 間は よこへ どき、そのあと 前へ まわって
 * くるっと こちらを 向く。人の 着く 所と 判定は かえない（友だちの 見せ方だけ。終われば いつもの ついて くる 動き）。
 */
import type { Vec3, VoxelWorld } from '../../contracts';
import type { Ent } from './entity';
import { rideBodyFree } from './rideSpot';
import { RIDE_TUNING as R } from './rideTuning';

const RAD = Math.PI / 180;
const smooth = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};

export interface Farewell {
  ent: Ent;
  step: number;
  /** うしろの 人も いた（とびおりるのを もう 1 人分 まつ） */
  two: boolean;
  /** 降りた ときの 友だちの 場所・向き（ラジアン）と 人の 着いた 所 */
  from: Vec3;
  yaw: number;
  spot: Vec3;
}

export function startFarewell(ent: Ent, yawDeg: number, spot: Vec3, two: boolean): Farewell {
  return { ent, step: 0, two, from: { x: ent.x, y: ent.y, z: ent.z }, yaw: yawDeg * RAD, spot: { x: spot.x, y: spot.y, z: spot.z } };
}

/** 1 ステップ。終わったら false。ふさがって いる 所へは 動かない */
export function stepFarewell(world: VoxelWorld, f: Farewell): boolean {
  const t = ++f.step;
  const e = f.ent;
  const turnFrom = R.farewellWait + R.farewellSlide + (f.two ? R.farewellBackDelay : 0);
  const fx = Math.sin(f.yaw);
  const fz = -Math.cos(f.yaw);
  const rx = -fz;
  const rz = fx;
  const slide = R.farewellSlideDist * smooth((t - R.farewellWait) / R.farewellSlide);
  const k = smooth((t - turnFrom) / R.farewellTurn);
  let x = f.from.x + rx * slide;
  let z = f.from.z + rz * slide;
  let y = f.from.y;
  if (k > 0) {
    x += (f.spot.x + fx * R.farewellAhead + rx * R.farewellSide - x) * k;
    z += (f.spot.z + fz * R.farewellAhead + rz * R.farewellSide - z) * k;
    y += R.farewellRise * k + 0.5 * Math.sin(Math.PI * k);
    // くるっと 人の ほうへ（右まわりで）
    const face = Math.atan2(f.spot.x - x, -(f.spot.z - z));
    let turn = face - f.yaw;
    turn -= Math.floor(turn / (2 * Math.PI)) * 2 * Math.PI;
    e.yaw = f.yaw + turn * k;
  }
  if (rideBodyFree(world, x, y, z)) {
    e.x = x;
    e.y = y;
    e.z = z;
  }
  return t < turnFrom + R.farewellTurn;
}
