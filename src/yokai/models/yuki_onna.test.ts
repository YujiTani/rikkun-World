import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { YokaiId } from '../index';
import { createYokai } from '../index';
import { ONNA, onnaRig, type OnnaMove } from '../ai/yukiOnnaTestKit';

/** YUKI-1 AC36・AC37（§3.3）: ゆきおんなの 三角形と 描画回数。数え方は yuki_jijii.test.ts と 同じ */
function stats(root: THREE.Object3D) {
  let tris = 0;
  let draws = 0;
  root.traverseVisible((o) => {
    if (o instanceof THREE.Mesh && !o.userData.focusHull) {
      const g = o.geometry;
      const n = o instanceof THREE.InstancedMesh ? o.count : 1;
      tris += ((g.index ? g.index.count : g.attributes.position!.count) / 3) * n;
      draws += Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
    }
  });
  return { tris, draws };
}

describe('ゆきおんなの 形（印・ひとだま込み）', () => {
  for (const [title, maxTris, maxDraws] of [
    ['none', 900, 20],
    ['oyabun', 900, 20],
    ['taisho', 956, 28],
    ['nushi', 1004, 32],
  ] as const) {
    it(`${title}: 三角形 ${maxTris} 以下・描画 ${maxDraws} 回 以下`, () => {
      const m = createYokai(ONNA as YokaiId);
      m.setNickMarks(title);
      m.update(1 / 60);
      const s = stats(m.root);
      expect(s.tris).toBeGreaterThan(0);
      expect(s.tris).toBeLessThanOrEqual(maxTris);
      expect(s.draws).toBeLessThanOrEqual(maxDraws);
      m.dispose();
    });
  }
});

describe('わざの ふえ（氷の 光・あせ込み）', () => {
  for (const [move, maxTris, maxDraws] of [
    ['breath', 600, 2],
    ['icicle', 600, 6],
    ['freeze', 900, 4],
  ] as [OnnaMove, number, number][]) {
    it(`${move}: 三角形 ＋${maxTris}・描画 ＋${maxDraws} 以下。見た目が 出て、終わると ＋0`, () => {
      const r = onnaRig({ dist: 2 });
      const id = r.onna();
      r.step(2);
      const rest = stats(r.m.group);
      r.attack(id, move);
      let tris = 0;
      let draws = 0;
      for (let k = 0; k < 400; k++) {
        r.step(1);
        const s = stats(r.m.group);
        tris = Math.max(tris, s.tris);
        draws = Math.max(draws, s.draws);
      }
      expect(tris - rest.tris).toBeGreaterThan(0);
      expect(tris - rest.tris).toBeLessThanOrEqual(maxTris);
      expect(draws - rest.draws).toBeLessThanOrEqual(maxDraws);
      expect(stats(r.m.group)).toEqual(rest);
    });
  }
});
