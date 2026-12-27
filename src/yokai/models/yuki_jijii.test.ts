import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createYokai } from '../index';
import { CENTER, FEET, OX, yukiRig } from '../ai/yukiTestKit';

/**
 * YUKI-1 AC36・AC37（§3.3）: ゆきじじいの 三角形と 描画回数。
 * わざの ふえは YokaiManager.group（体・雪玉・壁の 見た目を 全部 ここに 入れる）で 数える。
 */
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

describe('ゆきじじいの 形（印・ひとだま込み）', () => {
  for (const [title, mark, maxTris, maxDraws] of [
    ['none', 'none', 900, 20],
    ['oyabun', 'none', 900, 20],
    ['taisho', 'hachimaki', 956, 28],
    ['nushi', 'crown', 1004, 32],
  ] as const) {
    it(`${title}: 三角形 ${maxTris} 以下・描画 ${maxDraws} 回 以下`, () => {
      const m = createYokai('yuki_jijii');
      m.setNickMarks(title);
      m.update(1 / 60);
      expect(m.nickInfo().kind).toBe(mark);
      if (mark !== 'none') expect(m.nickInfo().glow, 'ひとだま').not.toBeNull();
      const s = stats(m.root);
      expect(s.tris).toBeGreaterThan(0);
      expect(s.tris).toBeLessThanOrEqual(maxTris);
      expect(s.draws).toBeLessThanOrEqual(maxDraws);
      m.dispose();
    });
  }
});

describe('わざの ふえ', () => {
  for (const [move, maxTris, maxDraws, visible] of [
    ['staff', 230, 4, false],
    ['snowball', 300, 6, true],
    ['wall', 160, 4, true],
  ] as const) {
    it(`${move}: 三角形 ＋${maxTris}・描画 ＋${maxDraws} 以下。終わって 消えたら ＋0`, () => {
      const r = yukiRig({ player: { x: OX + 9, y: FEET, z: CENTER } });
      const id = r.spawn();
      r.step(2);
      const rest = stats(r.m.group);
      r.m.attackNow(id, move);
      let tris = 0;
      let draws = 0;
      for (let k = 0; k < 500; k++) {
        r.step(1);
        const s = stats(r.m.group);
        tris = Math.max(tris, s.tris);
        draws = Math.max(draws, s.draws);
      }
      expect(tris - rest.tris).toBeLessThanOrEqual(maxTris);
      expect(draws - rest.draws).toBeLessThanOrEqual(maxDraws);
      if (visible) expect(tris - rest.tris, '玉・壁の 見た目が 出る').toBeGreaterThan(0);
      expect(r.m.iceWalls()).toHaveLength(0);
      expect(stats(r.m.group)).toEqual(rest);
    });
  }
});
