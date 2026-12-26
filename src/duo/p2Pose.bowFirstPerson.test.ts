import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMERA_CONFIG } from '../camera/config';
import { p2CameraPose } from './p2Pose';

/** KIDCTRL-1（#507）BC4: 2P の カメラ。つなぎ目: p2CameraPose(…, eyeDrop, firstPerson = 0（寄りの 進み 0〜1）) */

const air = () => false;
const feet = { x: 10.5, y: 9, z: 6.5 };
const pose = () => ({ x: 0, y: 0, z: 0, yawDeg: 0, pitchDeg: 0 });

describe('BC4: 2P の 一人称', () => {
  it('firstPerson = 1 なら 目の 位置（向きは そのまま）。なければ 今どおり 三人称', () => {
    const fp = p2CameraPose(feet, 40, -15, 4, air, pose(), 0, 1);
    expect(fp.x).toBeCloseTo(feet.x, 6);
    expect(fp.y).toBeCloseTo(feet.y + DEFAULT_CAMERA_CONFIG.eyeHeight, 6);
    expect(fp.z).toBeCloseTo(feet.z, 6);
    expect([fp.yawDeg, fp.pitchDeg]).toEqual([40, -15]);
    const third = p2CameraPose(feet, 40, -15, 4, air, pose(), 0);
    expect(Math.hypot(third.x - fp.x, third.y - fp.y, third.z - fp.z)).toBeGreaterThan(3);
  });
  it('すわって いる 間（eyeDrop）は 目も 下がる', () => {
    expect(p2CameraPose(feet, 0, 0, 4, air, pose(), 0.5, 1).y).toBeCloseTo(feet.y + DEFAULT_CAMERA_CONFIG.eyeHeight - 0.5, 6);
  });
});
