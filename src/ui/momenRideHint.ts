import type { RideSeat } from '../yokai/ai/momenRide';
import { RIDE_TUNING } from '../yokai/ai/rideTuning';

/** MOMEN-1 §3.4: 乗る 手がかりと 操作の 絵を いつ 出すかの 決まり（出すだけ。絵は momenMarks・momenRideHud） */

export interface MomenRideHintView {
  show: boolean;
  /** ねらって 乗れる 時だけ はっきり */
  strong: boolean;
  /** 'sleepy' = ゲージが 足りない（ねむい 目） */
  icon: 'ride' | 'sleepy';
  button: 'mouse' | 'l2';
}

interface MomenRideHintInput {
  pinned: boolean;
  aimed: boolean;
  /** ブロック */
  dist: number;
  gauge: number;
  minGauge: number;
  pad: boolean;
}

/** `out` を 渡すと そこに 書く（毎ステップ 作らない） */
export function momenRideHint(i: MomenRideHintInput, out: MomenRideHintView = { show: false, strong: false, icon: 'ride', button: 'mouse' }): MomenRideHintView {
  const enough = i.gauge >= i.minGauge;
  out.show = i.pinned;
  out.strong = i.pinned && enough && i.aimed && i.dist <= RIDE_TUNING.boardRange;
  out.icon = enough ? 'ride' : 'sleepy';
  out.button = i.pad ? 'l2' : 'mouse';
  return out;
}

export interface MomenFlyHintView {
  items: readonly ['up', 'down', 'off'];
  device: 'key' | 'pad';
}

const ITEMS = ['up', 'down', 'off'] as const;
const FLY_KEY: MomenFlyHintView = Object.freeze({ items: ITEMS, device: 'key' });
const FLY_PAD: MomenFlyHintView = Object.freeze({ items: ITEMS, device: 'pad' });

export function momenFlyHint(i: { seat: RideSeat; rides: number; step: number; pad: boolean }): MomenFlyHintView | null {
  if (i.seat !== 'front' || i.rides > RIDE_TUNING.hintRides || i.step >= RIDE_TUNING.hintSteps) return null;
  return i.pad ? FLY_PAD : FLY_KEY;
}
