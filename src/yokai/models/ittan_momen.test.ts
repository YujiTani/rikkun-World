import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createYokai } from '../index';

/** MOMEN-1 AC46（PR1。夜の 子）: いったんもめん の 三角形と 描画回数。見た目は オーナー確認 */
function stats(root: THREE.Object3D) {
  let tris = 0;
  let draws = 0;
  root.traverseVisible((o) => {
    if (o instanceof THREE.Mesh && !o.userData.focusHull) {
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position!.count) / 3;
      draws += Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
    }
  });
  return { tris, draws };
}

describe('AC46: いったんもめん の 形', () => {
  // たいしょう・ヌシは 頭の印と ひとだま 込み（のっぺら小僧と 同じ 上限）
  for (const [title, mark, maxTris, maxDraws] of [
    ['none', 'none', 252, 21],
    ['oyabun', 'none', 300, 25],
    ['taisho', 'hachimaki', 356, 33],
    ['nushi', 'crown', 404, 37],
  ] as const) {
    it(`${title}: 三角形 ${maxTris} 以下・描画 ${maxDraws} 回 以下（待つ・動く）`, () => {
      const m = createYokai('ittan_momen');
      m.setNickMarks(title);
      expect(m.nickInfo().kind).toBe(mark);
      if (mark !== 'none') expect(m.nickInfo().glow, 'ひとだま').not.toBeNull();
      for (const motion of ['wait', 'move'] as const) {
        m.setMotion(motion);
        for (let i = 0; i < 60; i++) {
          m.update(1 / 60);
          const s = stats(m.root);
          expect(s.tris).toBeGreaterThan(0);
          expect(s.tris).toBeLessThanOrEqual(maxTris);
          expect(s.draws).toBeLessThanOrEqual(maxDraws);
        }
      }
      m.dispose();
    });
  }
});

describe('AC46（PR2）: 友だちの 形（水色の リボン）', () => {
  it('三角形 312 以下・描画 26 回 以下。ふつうより ふえる（待つ・動く・昼の 顔）', () => {
    const m = createYokai('ittan_momen') as unknown as ReturnType<typeof createYokai> & { setDaylight(d: boolean): boolean; setFriend?(on: boolean): void };
    m.setDaylight(true);
    m.update(1 / 60);
    const plain = stats(m.root);
    expect(m.setFriend, 'setFriend が ある').toBeDefined();
    m.setFriend!(true);
    for (const motion of ['wait', 'move'] as const) {
      m.setMotion(motion);
      for (let i = 0; i < 60; i++) {
        m.update(1 / 60);
        const s = stats(m.root);
        expect(s.tris).toBeGreaterThan(plain.tris);
        expect(s.tris).toBeLessThanOrEqual(312);
        expect(s.draws).toBeLessThanOrEqual(26);
      }
    }
    m.setFriend!(false);
    m.update(1 / 60);
    expect(stats(m.root), 'もどすと リボンなし').toEqual(plain);
    m.dispose();
  });
});
