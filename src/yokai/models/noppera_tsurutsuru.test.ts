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

  it('攻撃の あいだの ふえ（ひっかきの 光）は 三角形 ＋144・描画 ＋6 以下。おわると ＋0', () => {
    const m = createYokai('noppera_tsurutsuru');
    m.update(1 / 60);
    const rest = stats(m.root);
    m.attack();
    let tris = 0;
    let draws = 0;
    while (m.motion === 'attack') {
      m.update(1 / 60);
      const s = stats(m.root);
      tris = Math.max(tris, s.tris);
      draws = Math.max(draws, s.draws);
    }
    expect(tris - rest.tris).toBeLessThanOrEqual(144);
    expect(draws - rest.draws).toBeLessThanOrEqual(6);
    m.update(1 / 60);
    expect(stats(m.root)).toEqual(rest);
    m.dispose();
  });
});
