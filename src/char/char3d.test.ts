// 3D のキャラ（試作 ?char3d=1）: 動きの えらび方・向き・根の 移動を 消す・読みこみと 切りかえ。
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createChar3d, pinRoot, pickClip, wantsChar3d, yawFor, type Char3dInput } from './char3d';
import { CHAR_HEIGHT } from './loader';
import { Lighting } from '../sky/lighting';

const input = (o: Partial<Char3dInput> = {}): Char3dInput => ({
  velocity: { x: 0, y: 0, z: 0 }, onGround: true, running: false, facingDeg: 0, yawDeg: 0, tech: null, techFrame: 0, ...o,
});

const NAMES = ['Idle_5', 'Walking', 'Running', 'Regular_Jump', 'Weapon_Combo_1'];
const fakeGltf = (): { scene: THREE.Group; animations: THREE.AnimationClip[] } => {
  const scene = new THREE.Group();
  const hips = new THREE.Object3D();
  hips.name = 'mixamorigHips';
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  scene.add(hips, mesh);
  const animations = NAMES.map((n) => new THREE.AnimationClip(n, 2, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 1, 2], [0, 1, 0, 1, 2, 3, 2, 0.5, 6])]));
  return { scene, animations };
};
const make = async (parent = new THREE.Group()) => {
  const c = createChar3d({ parent, lighting: new Lighting(), load: () => Promise.resolve(fakeGltf()) });
  await c.ready;
  return c;
};

describe('char3d', () => {
  it('?char3d=1 の ときだけ', () => {
    expect(wantsChar3d('?char3d=1')).toBe(true);
    expect(wantsChar3d('?char3d=0')).toBe(false);
    expect(wantsChar3d('')).toBe(false);
  });

  it('動きの えらび方: とまる・歩く・走る・空中・刀の 技', () => {
    expect(pickClip(input(), 0)).toBe('Idle_5');
    expect(pickClip(input({ velocity: { x: 4, y: 0, z: 0 } }), 0)).toBe('Walking');
    expect(pickClip(input({ velocity: { x: 0, y: 0, z: 5.6 }, running: true }), 0)).toBe('Running');
    expect(pickClip(input({ onGround: false, velocity: { x: 0, y: 8, z: 0 } }), 1)).toBe('Regular_Jump');
    expect(pickClip(input({ onGround: false, tech: 'kesa' }), 30)).toBe('Weapon_Combo_1');
  });

  it('段差で 少し 浮いた だけでは ジャンプに しない', () => {
    expect(pickClip(input({ onGround: false, velocity: { x: 4, y: -1, z: 0 } }), 3)).toBe('Walking');
    expect(pickClip(input({ onGround: false, velocity: { x: 4, y: -5, z: 0 } }), 20)).toBe('Regular_Jump');
  });

  it('向き: モデルの 正面（+Z）が facingDeg の 方（0 = −Z、90 = +X）を 向く。親の 回り（−yaw）は 打ち消す', () => {
    for (const [facing, yaw] of [[0, 0], [90, 0], [180, 45], [270, -130]] as const) {
      const parent = new THREE.Group();
      parent.rotation.y = -yaw * THREE.MathUtils.DEG2RAD;
      const child = new THREE.Group();
      parent.add(child);
      child.rotation.y = yawFor(facing, yaw);
      parent.updateMatrixWorld(true);
      const f = new THREE.Vector3(0, 0, 1).transformDirection(child.matrixWorld);
      expect(f.x).toBeCloseTo(Math.sin((facing * Math.PI) / 180), 5);
      expect(f.z).toBeCloseTo(-Math.cos((facing * Math.PI) / 180), 5);
    }
  });

  it('根の 移動: 前後左右は はじめの 値に 止め、上へは はじめより 上がらない（しゃがみは 残す）', () => {
    const clip = fakeGltf().animations[0]!;
    pinRoot(clip, true);
    expect(Array.from(clip.tracks[0]!.values)).toEqual([0, 1, 0, 0, 1, 0, 0, 0.5, 0]);
  });

  it('読みこむと 足もとが 0・背の 高さが 板キャラと 同じ。まるい 窓口が 数を 返す', async () => {
    const parent = new THREE.Group();
    const c = await make(parent);
    const box = new THREE.Box3().setFromObject(parent, true);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(CHAR_HEIGHT, 5);
    c.step(input());
    expect(c.info()).toEqual({ loaded: true, clip: 'Idle_5', triangles: 12, drawCalls: 1 });
    parent.visible = false;
    expect(c.info().drawCalls).toBe(0);
  });

  it('step で 動きが 切りかわる', async () => {
    const c = await make();
    c.step(input({ velocity: { x: 4, y: 0, z: 0 } }));
    expect(c.info().clip).toBe('Walking');
    c.step(input({ tech: 'kesa', techFrame: 1 }));
    expect(c.info().clip).toBe('Weapon_Combo_1');
    c.step(input());
    expect(c.info().clip).toBe('Idle_5');
  });

  it('たつ の 動きは からだが 横を 向いて いるので 回して 直す（少しずつ）', async () => {
    const parent = new THREE.Group();
    const c = await make(parent);
    const g = parent.getObjectByName('char3d')!;
    c.step(input());
    const first = g.rotation.y - yawFor(0, 0);
    expect(first).toBeGreaterThan(0);
    for (let n = 0; n < 30; n++) c.step(input());
    expect(g.rotation.y - yawFor(0, 0)).toBeCloseTo(30 * THREE.MathUtils.DEG2RAD, 5);
    for (let n = 0; n < 30; n++) c.step(input({ velocity: { x: 4, y: 0, z: 0 } }));
    expect(g.rotation.y).toBeCloseTo(yawFor(0, 0), 5);
  });

  it('読めない ときは 箱人形を 見せる 合図', async () => {
    const c = createChar3d({ parent: new THREE.Group(), lighting: new Lighting(), load: () => Promise.reject(new Error('x')) });
    await c.ready;
    expect(c.failed()).toBe(true);
    c.step(input());
    expect(c.info()).toEqual({ loaded: false, clip: null, triangles: 0, drawCalls: 0 });
  });
});
