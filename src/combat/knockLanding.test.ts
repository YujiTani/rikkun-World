import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KnockFx, knockPose, type KnockPose } from '../fx/knockFx';
import { rig } from './knockbackTestKit';

/** NOPPERA-1 PR3b の 見直し: 本物の controller.set（onGround を false に する）での 着地と、抜けた ときの 後片付け */
describe('ふっとばし: 本物の set での 着地', () => {
  it('fly → (fall は 多くて 1 ステップ) → down の あいだ、寝かせる 度合いは 下がらない', () => {
    const r = rig({ realSet: true });
    r.hit();
    const pose: KnockPose = { roll: 0, lie: 0, lift: 0 };
    const phases: string[] = [];
    let lie = 0;
    for (let i = 0; i < 45; i++) {
      r.step();
      const s = r.state();
      phases.push(s.phase);
      const next = knockPose(s.phase, s.left, false, pose)!.lie;
      expect(next).toBeGreaterThanOrEqual(lie - 1e-9);
      lie = next;
    }
    expect(phases.filter((p) => p === 'fall').length).toBeLessThanOrEqual(1);
    expect(phases).toContain('down');
  });

  it('落ちて いる あいだも 寝た まま（段を おりて fall に なっても 絵が 跳ねない）', () => {
    expect(knockPose('fall', 10, false, { roll: 0, lie: 0, lift: 0 })!.lie).toBe(1);
  });
});

describe('ふっとばし: 抜けた ときの 後片付け', () => {
  it('reset で ダウン中の 星が 消える', () => {
    const scene = new THREE.Group();
    const fx = new KnockFx(scene, { playTones: () => {} }, () => false);
    fx.step({ phase: 'down', left: 30 }, { x: 0, y: 0, z: 0 }, 0);
    const stars = scene.children[0]!;
    const shown = () => stars.visible && stars.children.some((c) => c.visible);
    expect(shown()).toBe(true);
    fx.reset();
    expect(shown()).toBe(false);
  });
});
