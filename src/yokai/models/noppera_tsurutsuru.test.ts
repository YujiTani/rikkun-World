import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createYokai } from '../index';

/** NOPPERA-1 AC32・33（PR1）: つるつるこぞう の 三角形と 描画回数。見た目は オーナー確認 */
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

describe('NopperaTsurutsuru の 形', () => {
  it('ふだんは 三角形 300 以下・描画 25 回 以下', () => {
    const m = createYokai('noppera_tsurutsuru');
    m.update(1 / 60);
    const s = stats(m.root);
    expect(s.tris).toBeGreaterThan(0);
    expect(s.tris).toBeLessThanOrEqual(300);
    expect(s.draws).toBeLessThanOrEqual(25);
    m.dispose();
  });

  // 仕様 §3.2（印・ひとだま込み）
  for (const [title, mark, maxTris, maxDraws] of [
    ['oyabun', 'none', 300, 25],
    ['taisho', 'hachimaki', 356, 33],
    ['nushi', 'crown', 404, 37],
  ] as const) {
    it(`${title}: 三角形 ${maxTris} 以下・描画 ${maxDraws} 回 以下`, () => {
      const m = createYokai('noppera_tsurutsuru');
      m.setNickMarks(title);
      m.update(1 / 60);
      expect(m.nickInfo().kind).toBe(mark);
      if (mark !== 'none') expect(m.nickInfo().glow, 'ひとだま').not.toBeNull();
      const s = stats(m.root);
      expect(s.tris).toBeLessThanOrEqual(maxTris);
      expect(s.draws).toBeLessThanOrEqual(maxDraws);
      m.dispose();
    });
  }

  it('攻撃の あいだの ふえ（光・星・あせが 同時でも）は 三角形 ＋144・描画 ＋9 以下。おわると ＋0', () => {
    const m = createYokai('noppera_tsurutsuru');
    m.update(1 / 60);
    const rest = stats(m.root);
    m.attack();
    let tris = 0;
    let draws = 0;
    let frames = 0;
    while (m.motion === 'attack' && frames < 600) {
      frames++;
      m.update(1 / 60);
      const s = stats(m.root);
      tris = Math.max(tris, s.tris);
      draws = Math.max(draws, s.draws);
    }
    expect(tris - rest.tris).toBeLessThanOrEqual(144);
    expect(draws - rest.draws).toBeLessThanOrEqual(9);
    expect(frames, '攻撃の 2.8 秒を ぜんぶ 見た').toBeGreaterThanOrEqual(167);
    m.update(1 / 60);
    expect(stats(m.root)).toEqual(rest);
    m.dispose();
  });
});
