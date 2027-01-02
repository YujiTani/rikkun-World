import type { YokaiStepDef } from '../../content/yokai/mindTypes';
import type { Ent } from './entity';
import type { YokaiMover } from './mover';

/** ステップ 1 体ぶんの 状態（長さは ステップ） */
export interface StepState {
  /** 前の ふみ切りから */
  beat: number;
  /** 跳んで いる 何ステップ目か（0 = 止まって いる） */
  hop: number;
  dirX: number;
  dirZ: number;
  /** 今の 1 歩の 長さ（ブロック） */
  length: number;
}

export const newStepState = (def: YokaiStepDef): StepState => ({ beat: def.periodSteps, hop: 0, dirX: 0, dirZ: 0, length: 0 });

/** 次の 1 歩の 行き先（長さ 0 = ふまない） */
export interface StepWish {
  x: number;
  z: number;
  length: number;
}

/** 進んだ わりあい（ふみ切りは 速く、着地の 手前で ゆるむ） */
const ease = (u: number): number => 1 - (1 - u) * (1 - u);

/**
 * ステップの 1 ステップ。一定の リズムで、とまる → 一気に 進む を くり返す。進んだ 距離を 返す。
 * 向きは ふみ切りの ときに 決まる。
 */
export function stepTick(e: Ent, def: YokaiStepDef, s: StepState, wish: StepWish, mover: Pick<YokaiMover, 'walk'>): number {
  s.beat++;
  if (s.hop === 0) {
    if (s.beat < def.periodSteps || wish.length <= 0) return 0;
    s.beat = 0;
    s.dirX = wish.x;
    s.dirZ = wish.z;
    s.length = Math.min(def.distance, wish.length);
  }
  s.hop++;
  const go = s.length * (ease(s.hop / def.hopSteps) - ease((s.hop - 1) / def.hopSteps));
  if (s.hop >= def.hopSteps) s.hop = 0;
  return mover.walk(e, s.dirX, s.dirZ, go);
}

/** 跳んで いる わりあい（0〜1。止まって いれば -1） */
export const hopProgress = (def: YokaiStepDef, s: StepState): number => (s.hop === 0 ? -1 : s.hop / def.hopSteps);

/** ふむ 前の ための わりあい（0〜1）。ready = 次に ふむ つもりか */
export function crouchProgress(def: YokaiStepDef, s: StepState, ready: boolean): number {
  if (!ready || s.hop > 0) return 0;
  return Math.max(0, Math.min(1, 1 - (def.periodSteps - s.beat) / def.crouchSteps));
}
