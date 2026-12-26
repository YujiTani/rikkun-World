import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BlockId, BowPose, PlayerState, VoxelWorld } from '../contracts';
import { p2CameraPose } from '../duo/p2Pose';
import { ActionState } from '../input/actions';
import { BOW_ZOOM, BowZoom } from './bowZoom';
import { CameraRig } from './CameraRig';

/** KIDCTRL-1（#507）段 D1: 弓の 視点は なめらかに 寄る・もどる（DC1〜DC4） */

const world = {
  size: { x: 64, y: 64, z: 64 },
  isLoaded: () => true,
  loadedBounds: () => ({ x0: 0, z0: 0, x1: 64, z1: 64 }),
  getBlock: (_x: number, y: number): BlockId => (y <= 8 ? 'stone' : 'air'),
  setBlock: () => false,
  isSolid: (_x: number, y: number) => y <= 8,
} as unknown as VoxelWorld;

const feet = { x: 10.5, y: 9, z: 6.5 };

function setup(on = true) {
  const state: PlayerState = {
    position: { ...feet }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 30, pitchDeg: -10,
    onGround: true, inWater: false, moving: false, facingDeg: 30, running: false,
  };
  const rig = new CameraRig(new THREE.PerspectiveCamera(75, 1, 0.1, 500), new THREE.Scene(), world, () => state, new ActionState());
  const bow: BowPose = { stage: 0, pull: 0, bendDeg: 0 };
  rig.setWeaponSource({ blade: () => null as never, bowPose: () => bow });
  rig.setHeldProvider(() => 'yumi');
  rig.controls = { bowFirstPerson: on };
  const pos = () => new THREE.Vector3().copy(rig.getInfo().position);
  let maxMove = 0;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      const before = pos();
      rig.update(1 / 60);
      maxMove = Math.max(maxMove, pos().distanceTo(before));
    }
  };
  const draw = (drawn: boolean) => Object.assign(bow, drawn ? { stage: 1, pull: 0.5 } : { stage: 0, pull: 0 });
  const eye = new THREE.Vector3(feet.x, feet.y + rig.config.eyeHeight, feet.z);
  const toEye = () => pos().distanceTo(eye);
  step(5);
  maxMove = 0;
  return { rig, step, draw, pos, toEye, maxMove: () => maxMove };
}

describe('BowZoom（寄り 18・待ち 9・もどり 24 ステップ）', () => {
  it('寄りは 18 ステップで 1、はなすと 9 ステップ 待って 24 ステップで 0。まん中は 半分', () => {
    const z = new BowZoom();
    for (let i = 0; i < BOW_ZOOM.inSteps / 2; i++) z.step(true);
    expect(z.ease).toBeCloseTo(0.5, 6);
    for (let i = 0; i < BOW_ZOOM.inSteps / 2; i++) z.step(true);
    expect(z.ease).toBe(1);
    for (let i = 0; i < BOW_ZOOM.holdSteps; i++) expect(z.step(false)).toBe(1);
    for (let i = 0; i < BOW_ZOOM.outSteps - 1; i++) expect(z.step(false)).toBeGreaterThan(0);
    expect(z.step(false)).toBe(0);
  });
});

describe('DC1・DC2・DC3: 1P の カメラ', () => {
  it('1 ステップの 動きは 0.5 マス 以下。30 ステップで 目、はなして 60 ステップで 三人称', () => {
    const t = setup();
    const third = t.toEye();
    t.draw(true);
    t.step(1);
    expect(t.toEye(), '1 ステップでは 目まで とばない').toBeGreaterThan(2);
    t.step(29);
    expect(t.toEye()).toBeLessThan(0.05);
    expect(t.rig.doll.visible).toBe(false);
    t.draw(false);
    t.step(60);
    expect(t.toEye()).toBeCloseTo(third, 4);
    expect(t.rig.doll.visible).toBe(true);
    expect(t.maxMove()).toBeLessThanOrEqual(0.5);
    expect(t.maxMove()).toBeGreaterThan(0);
  });

  it('寄りと もどりの とちゅうで 引き直しても とばない', () => {
    const t = setup();
    for (const [drawn, n] of [[true, 7], [false, 4], [true, 5], [false, 20], [true, 3], [false, 60]] as const) {
      t.draw(drawn);
      t.step(n);
    }
    expect(t.maxMove()).toBeLessThanOrEqual(0.5);
  });

  it('とちゅうは ねらいの 線の 出どころ（肩）が 目へ 近づき、カメラは その うしろ', () => {
    const t = setup();
    const o0 = { ...t.rig.aimOrigin({ x: 0, y: 0, z: 0 }) };
    t.draw(true);
    t.step(9);
    const o = t.rig.aimOrigin({ x: 0, y: 0, z: 0 });
    const info = t.rig.getInfo();
    expect(info.shoulderOffset).toBeGreaterThan(0.2);
    expect(info.shoulderOffset).toBeLessThan(0.5);
    expect(Math.hypot(o.x - o0.x, o.y - o0.y, o.z - o0.z)).toBeGreaterThan(0.1);
    const cam = t.pos();
    expect(cam.distanceTo(new THREE.Vector3(o.x, o.y, o.z))).toBeCloseTo(2, 4);
  });

  it('設定 OFF は 今と 同じ', () => {
    const t = setup(false);
    const before = t.pos();
    t.draw(true);
    t.step(40);
    expect(t.pos().distanceTo(before)).toBeLessThan(1e-9);
  });

  it('体に 近くて かくれる ときは 自分の 区画だけ かくし、相手の 区画では 見える', () => {
    const t = setup();
    t.draw(true);
    t.step(30);
    const g = t.rig.doll.group;
    t.rig.paneDoll(2);
    expect(g.visible).toBe(true);
    expect(t.rig.doll.parts.head, '頭も 出る').toBe(true);
    t.rig.paneDoll(1);
    expect(g.visible).toBe(false);
    t.rig.paneDoll(null);
    expect(g.visible).toBe(false);
    t.rig.hideDoll(true);
    t.rig.paneDoll(2);
    expect(g.visible).toBe(false);
  });
});

describe('DC4: 2P は 同じ 部品', () => {
  const air = () => false;
  const pose = () => ({ x: 0, y: 0, z: 0, yawDeg: 0, pitchDeg: 0 });
  it('ease 0 は 今の 三人称、1 は 目、とちゅうは なめらか', () => {
    const z = new BowZoom();
    const third = p2CameraPose(feet, 40, -15, 4, air, pose());
    let prev = p2CameraPose(feet, 40, -15, 4, air, pose(), 0, z.ease);
    expect(prev).toEqual(third);
    for (const [drawn, n] of [[true, 30], [false, 60]] as const) {
      for (let i = 0; i < n; i++) {
        const now = p2CameraPose(feet, 40, -15, 4, air, pose(), 0, z.step(drawn));
        expect(Math.hypot(now.x - prev.x, now.y - prev.y, now.z - prev.z)).toBeLessThanOrEqual(0.5);
        prev = now;
      }
    }
    expect(prev).toEqual(third);
  });
});
