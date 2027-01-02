/**
 * 前の 地面の 残り距離と 速さの 上限（MOMEN-1 §4.6・AC76）の 純粋な 部品。
 */
import { RIDE_TUNING as R } from './rideTuning';

/** band = 左右の 帯の 残り距離・near = 体の 通る 列の 残り距離（ブロック） → 前への 速さの 上限 */
export function rideSpeedCap(band: number, near: number): number {
  if (near <= R.nearStop) return 0;
  const k = Math.max(0, Math.min(1, (band - R.slowBand) / (R.fullBand - R.slowBand)));
  return R.slowSpeed + (R.forwardSpeed - R.slowSpeed) * k;
}

export interface RideRemaining {
  band: number;
  near: number;
}

/** 進む 向き（yawDeg）の 帯の 中で、まだ 絵の ない 列までの いちばん 近い 距離（なければ aheadMax）。out を わたせば 使いまわす */
export function remainingAhead(drawn: (x: number, z: number) => boolean, x: number, z: number, yawDeg: number, out: RideRemaining = { band: 0, near: 0 }): RideRemaining {
  const a = (yawDeg * Math.PI) / 180;
  const fx = Math.sin(a);
  const fz = -Math.cos(a);
  out.band = out.near = R.aheadMax;
  for (let d = 1; d <= R.aheadMax; d++) {
    for (let side = -R.aheadSide; side <= R.aheadSide; side += R.aheadSideStep) {
      if (!drawn(x + fx * d - fz * side, z + fz * d + fx * side)) {
        out.band = Math.min(out.band, d);
        if (Math.abs(side) <= R.bodySide) out.near = Math.min(out.near, d);
      }
    }
    for (let side = -R.bodySide; side <= R.bodySide; side += R.bodySide) {
      if (!drawn(x + fx * d - fz * side, z + fz * d + fx * side)) {
        out.band = Math.min(out.band, d);
        out.near = Math.min(out.near, d);
      }
    }
    if (out.near < R.aheadMax) break; // これより 先は 近く ならない
  }
  return out;
}
