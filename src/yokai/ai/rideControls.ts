/**
 * 一反木綿に 乗る 操作（MOMEN-1 §4.5）の 純粋な 部品: 入力を 読む・乗って いる 間 ゲームに わたさない 行動・カメラの きょり。
 */
import type { Vec3 } from '../../contracts';
import type { Action, ActionState } from '../../input/actions';
import { RIDE_TUNING as R } from './rideTuning';

/** その ステップの 飛ぶ 入力 */
export interface RideInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** 降りるを 押した 瞬間 */
  getOff: boolean;
  /** その 人の カメラの 向き（度。0 = 北・90 = 東） */
  yawDeg: number;
}

/** 乗って いる 間 ゲームに わたさない 行動（持ち物を えらぶ・画面を 開くは わたす） */
export const RIDE_BLOCKED: readonly Action[] = [
  'moveForward', 'moveBack', 'moveLeft', 'moveRight', 'jump', 'run', 'ropeDown', 'primary', 'secondary', 'drop', 'dropStack', 'stanceNext',
];

/** ActionState を 止める（block）前に 読む。「いつも はしる」は 見ない（シフトは いつも 下がる） */
export function readRideInput(actions: Pick<ActionState, 'isDown' | 'wasPressed'>, yawDeg: number, out: RideInput = newRideInput()): RideInput {
  out.forward = actions.isDown('moveForward');
  out.back = actions.isDown('moveBack');
  out.left = actions.isDown('moveLeft');
  out.right = actions.isDown('moveRight');
  out.up = actions.isDown('jump');
  out.down = actions.isDown('run');
  out.getOff = actions.wasPressed('secondary');
  out.yawDeg = yawDeg;
  return out;
}

export const newRideInput = (): RideInput => ({ forward: false, back: false, left: false, right: false, up: false, down: false, getOff: false, yawDeg: 0 });

/** ぴょんと とぶ 道（見た目）: from → to を k（0〜1）だけ すすみ、height の 山を かく。out に 入れる */
export function hopAt(from: Vec3, to: Vec3, k: number, height: number, out: Vec3): Vec3 {
  out.x = from.x + (to.x - from.x) * k;
  out.y = from.y + (to.y - from.y) * k + 4 * height * k * (1 - k);
  out.z = from.z + (to.z - from.z) * k;
  return out;
}

const smooth = (v: number): number => v * v * (3 - 2 * v);

/** カメラの 距離に 足す 分（base ＋ これが 乗ると camSteps で camDistance、降りると base） */
export function createRideCamera(): { step(riding: boolean, base?: number): number } {
  let n = 0;
  return {
    step(riding, base = 4) {
      n = Math.max(0, Math.min(R.camSteps, n + (riding ? 1 : -1)));
      return n === 0 ? 0 : (R.camDistance - base) * smooth(n / R.camSteps);
    },
  };
}
