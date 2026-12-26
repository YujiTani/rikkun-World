import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BlockId, BowPose, PlayerState, VoxelWorld } from '../contracts';
import { ActionState } from '../input/actions';
import { CameraRig } from './CameraRig';

/**
 * KIDCTRL-1（#507）段 B: 弓は 目の 高さで ねらう。BC1・BC2・BC3。
 * つなぎ目: `CameraRig.controls = { bowFirstPerson }`（既定 false）。弓を 引いて いる = weaponSource.bowPose() の stage>0 か pull>0。
 */

const world = {
  size: { x: 64, y: 64, z: 64 },
  isLoaded: () => true,
  loadedBounds: () => ({ x0: 0, z0: 0, x1: 64, z1: 64 }),
  getBlock: (_x: number, y: number): BlockId => (y <= 8 ? 'stone' : 'air'),
  setBlock: () => false,
  isSolid: (_x: number, y: number) => y <= 8,
} as unknown as VoxelWorld;

function setup() {
  const state: PlayerState = {
    position: { x: 10.5, y: 9, z: 6.5 }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 30, pitchDeg: -10,
    onGround: true, inWater: false, moving: false, facingDeg: 30, running: false,
  };
  const rig = new CameraRig(new THREE.PerspectiveCamera(75, 1, 0.1, 500), new THREE.Scene(), world, () => state, new ActionState());
  const bow: BowPose = { stage: 0, pull: 0, bendDeg: 0 };
  rig.setWeaponSource({ blade: () => null as never, bowPose: () => bow });
  rig.setHeldProvider(() => 'yumi');
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) rig.update(1 / 60);
  };
  const draw = (stage: 0 | 1 | 2 | 3, pull: number) => Object.assign(bow, { stage, pull });
  const eye = () => new THREE.Vector3(state.position.x, state.position.y + rig.config.eyeHeight, state.position.z);
  const camToEye = () => new THREE.Vector3().copy(rig.getInfo().position).distanceTo(eye());
  step(5);
  return { rig, state, step, draw, eye, camToEye };
}

describe('BC1: 既定 OFF', () => {
  it('弓を 引いても 三人称の まま', () => {
    const t = setup();
    expect(t.rig.controls.bowFirstPerson).toBe(false);
    const before = t.camToEye();
    t.draw(1, 0.5);
    t.step(30);
    expect(t.camToEye()).toBeCloseTo(before, 6);
    expect(t.rig.doll.visible).toBe(true);
  });
});

describe('BC2: ON の とき 引いて いる 間だけ 目の 位置', () => {
  it('pull>0 だけでも 目の 位置（0.05 以内）で 人形は 見えない', () => {
    const t = setup();
    t.rig.controls = { bowFirstPerson: true };
    t.step(5);
    expect(t.camToEye(), '引いて いなければ 三人称').toBeGreaterThan(3);
    t.draw(0, 0.1);
    t.step(18); // 段 D: 18 ステップで 寄る
    expect(t.camToEye()).toBeLessThan(0.05);
    expect(t.rig.doll.visible).toBe(false);
    expect(t.rig.getInfo().hideChar).toBe(true);
  });

  it('はなすと 1 秒 以内に 三人称に もどり、人形が 見える', () => {
    const t = setup();
    const third = t.camToEye();
    t.rig.controls = { bowFirstPerson: true };
    t.draw(3, 1);
    t.step(30);
    expect(t.camToEye()).toBeLessThan(0.05);
    t.draw(0, 0);
    t.step(60);
    expect(t.camToEye()).toBeCloseTo(third, 2);
    expect(t.rig.doll.visible).toBe(true);
  });
});

describe('BC3: ねらいの 線は 目から 出る', () => {
  it('引いて いる 間 aimOrigin は 目。カメラの まん中の 線と 向きが 同じ', () => {
    const t = setup();
    t.rig.controls = { bowFirstPerson: true };
    t.draw(2, 0.8);
    t.step(18);
    const o = t.rig.aimOrigin({ x: 0, y: 0, z: 0 });
    expect(new THREE.Vector3(o.x, o.y, o.z).distanceTo(t.eye())).toBeLessThan(0.05);
    t.draw(0, 0);
    t.step(33); // 段 D: 9 ステップ 待って 24 ステップで もどる
    const back = t.rig.aimOrigin({ x: 0, y: 0, z: 0 });
    expect(new THREE.Vector3(back.x, back.y, back.z).distanceTo(t.eye()), 'はなすと 肩に もどる').toBeGreaterThan(0.3);
  });
});
