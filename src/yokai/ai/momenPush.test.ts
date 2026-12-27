/** MOMEN-1: 低い 所の 一反木綿を 押しても ブロックに うまらない */
import { describe, expect, it } from 'vitest';
import { CENTER, FEET, KIND, flatWorld, rig } from './momenTestKit';
import { KIND_AI } from './config';

describe('一反木綿を 押す', () => {
  it('床 ＋0.8 の 高さで、高さ 1 の 壁の となりから 壁へ 押しても うまらない', () => {
    const world = flatWorld();
    const wallX = Math.floor(CENTER) + 1;
    world.fill(wallX, FEET, 0, wallX, FEET, 95, 'stone');
    const r = rig({ world });
    const x = wallX - KIND_AI[KIND].radius - 0.05;
    const id = r.m.spawn(KIND, x, FEET + 0.8, CENTER, { ai: false, yawDeg: 0 });
    r.m.damage(id, 1, { x: x - 3, y: FEET + 0.8, z: CENTER }, { dist: 2, up: 0 });
    r.step(60);
    const p = r.info(id).position;
    expect(p.y).toBeCloseTo(FEET + 0.8, 6);
    expect(p.x + KIND_AI[KIND].radius).toBeLessThanOrEqual(wallX + 1e-6);
  });

  it('壁が なければ 押される', () => {
    const r = rig();
    const id = r.m.spawn(KIND, CENTER, FEET + 0.8, CENTER, { ai: false, yawDeg: 0 });
    r.m.damage(id, 1, { x: CENTER - 3, y: FEET + 0.8, z: CENTER }, { dist: 2, up: 0 });
    r.step(60);
    expect(r.info(id).position.x).toBeGreaterThan(CENTER + 1);
  });
});
