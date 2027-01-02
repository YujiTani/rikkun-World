/** #529: からかさの 動きの 数 */
import { describe, expect, it } from 'vitest';
import type { MindView } from '../ai/mind';
import { STRIKE_POSES, mindPose, newKarakasaPose, resetPose } from './karakasaPose';

describe('かさ回しの ため', () => {
  it('まわり始めるまで ひねりつづけ、かさは 細く なりつづけ、ふるえる', () => {
    const o = newKarakasaPose();
    const times = { cue: 0.5, hit: 0.5, total: 1.4 };
    let yaw = -1;
    let open = 2;
    let shakes = 0;
    let prevX = 0;
    for (let step = 0; step <= 25; step++) {
      resetPose(o);
      STRIKE_POSES.spin(step / 60, times, o);
      expect(o.open, `open ${step}`).toBeLessThan(open);
      expect(o.yaw, `yaw ${step}`).toBeGreaterThan(yaw - 0.08);
      open = o.open;
      yaw = o.yaw;
      if (o.x * prevX < 0) shakes++;
      if (o.x !== 0) prevX = o.x;
    }
    expect(yaw).toBeGreaterThan(2);
    expect(open).toBeLessThan(0.5);
    expect(shakes).toBeGreaterThan(5);
  });
});

describe('いたずらっこの しぐさ・フェイント', () => {
  const view = (pose: MindView['pose']): MindView => ({ temper: 'trickster', pose, poseSteps: 0, hop: -1, crouch: 0, landed: 999, leanF: 0, leanR: 0, live: 2 });
  const sweep = (pose: MindView['pose'], steps: number) => {
    const v = view(pose);
    const o = newKarakasaPose();
    const out = { tongue: 0, yaw: 0, left: 0, right: 0 };
    for (v.poseSteps = 0; v.poseSteps < steps; v.poseSteps++) {
      resetPose(o);
      mindPose(v, o);
      out.tongue = Math.max(out.tongue, o.tongue);
      out.yaw = Math.max(out.yaw, o.yaw);
      out.left = Math.min(out.left, o.x);
      out.right = Math.max(out.right, o.x);
    }
    return out;
  };

  it('しぐさ: べろを 長く 出して くるっと 1 回転', () => {
    const o = sweep('gesture', 60);
    expect(o.tongue).toBeGreaterThan(2.4);
    expect(o.yaw).toBeGreaterThan(5.5);
  });

  it('フェイント: べろを 出して 左右に ぴょこぴょこ', () => {
    const o = sweep('feint', 60);
    expect(o.tongue).toBeGreaterThan(2);
    expect(o.left).toBeLessThan(-0.25);
    expect(o.right).toBeGreaterThan(0.25);
  });

  it('フェイントの はじめは 攻撃と 見せかけて その場で 跳ぶ（べろは まだ）', () => {
    const o = newKarakasaPose();
    mindPose({ ...view('feint'), poseSteps: 7 }, o);
    expect(o.y).toBeGreaterThan(0.5);
    expect(o.tongue).toBe(1);
    expect(o.x).toBe(0);
  });
});
