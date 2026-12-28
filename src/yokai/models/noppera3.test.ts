import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createYokai, type YokaiId } from '../index';

/** NOPPERA-1 PR3（仕様 §3.2・§3.1）: AC32・33（かぜきり・大わらじ）・AC39（たいしょう・ヌシの ひとだま）。見た目は オーナー確認（見本 v2） */

const KAZE = 'noppera_kazekiri' as YokaiId;
const OOWA = 'noppera_oowaraji' as YokaiId;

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

/** かぜきりの 区間（係が 毎ステップ 渡す 物。約束「PR3b」）。parts = [区間, ステップ数, 何回目] */
type Part = readonly ['cue' | 'dash' | 'gap' | 'roll' | 'recover' | 'stop', number, number];
const DODGED3: readonly Part[] = [['cue', 21, 1], ['dash', 45, 1], ['gap', 30, 1], ['dash', 45, 2], ['gap', 30, 2], ['dash', 45, 3], ['roll', 27, 3], ['recover', 180, 3]]; // 423
const HIT1: readonly Part[] = [['cue', 21, 1], ['dash', 45, 1], ['stop', 60, 1]]; // 126

/** 1 ステップ進める 関数。かぜきりは 区間を 渡してから update（ほかの 妖怪は update だけ） */
function driver(m: ReturnType<typeof createYokai>, id: YokaiId, parts: readonly Part[] = DODGED3) {
  const total = parts.reduce((a, p) => a + p[1], 0);
  const dashes = Math.max(...parts.map((p) => p[2]));
  const table = id === KAZE ? parts.flatMap(([part, n, dash]) => Array.from({ length: n }, (_, i) => ({ part, step: i + 1, dash, total: dashes, end: total }))) : [];
  let tick = 0;
  return () => {
    if (id === KAZE) (m as unknown as { setDash?(x: unknown): void }).setDash?.(table[tick] ?? null);
    tick++;
    m.update(1 / 60);
  };
}

for (const [id, seconds] of [
  [KAZE, 423 / 60],
  [OOWA, 3.5],
] as const) {
  describe(`${id} の 三角形・描画回数`, () => {
    for (const [title, maxTris, maxDraws] of [
      ['none', 300, 25],
      ['oyabun', 300, 25],
      ['taisho', 356, 33],
      ['nushi', 404, 37],
    ] as const) {
      it(`${title}: ${maxTris}・${maxDraws} 以下`, () => {
        const m = createYokai(id);
        m.setNickMarks(title);
        m.update(1 / 60);
        const s = stats(m.root);
        expect(s.tris).toBeGreaterThan(0);
        expect(s.tris).toBeLessThanOrEqual(maxTris);
        expect(s.draws).toBeLessThanOrEqual(maxDraws);
        m.dispose();
      });
    }

    it('攻撃の あいだの ふえは ＋144・＋9 以下。おわると ＋0', () => {
      const m = createYokai(id);
      m.update(1 / 60);
      const rest = stats(m.root);
      m.attack();
      let tris = 0;
      let draws = 0;
      let frames = 0;
      const step = driver(m, id);
      while (m.motion === 'attack' && frames < 600) {
        frames++;
        step();
        const s = stats(m.root);
        tris = Math.max(tris, s.tris);
        draws = Math.max(draws, s.draws);
      }
      expect(tris - rest.tris).toBeLessThanOrEqual(144);
      expect(draws - rest.draws).toBeLessThanOrEqual(9);
      expect(frames).toBeGreaterThanOrEqual(Math.round(seconds * 60) - 1);
      m.update(1 / 60);
      expect(stats(m.root)).toEqual(rest);
      m.dispose();
    });
  });
}

describe('AC39: 隙の あいだ ひとだまを うすくする', () => {
  // [id, 隙が 始まる コマ, 攻撃が おわる コマ]
  for (const [id, rest, end] of [
    ['noppera_tsurutsuru' as YokaiId, 48, 168],
    [KAZE, 243, 423],
    [OOWA, 60, 210],
  ] as const) {
    for (const title of ['taisho', 'nushi'] as const) {
      it(`${id} ${title}: 隙に 入って 12 コマで 0.35（描いた まま）、おわって 12 コマで 1`, () => {
        const m = createYokai(id);
        m.setNickMarks(title);
        const mats = () => m.nickInfo().glow!.children.map((f) => f.userData.mat as THREE.MeshBasicMaterial);
        const step = driver(m, id);
        let tick = 0;
        const to = (t: number) => {
          for (; tick < t; tick++) step();
        };
        const check = (opacity: number, label: string) => {
          expect(mats().length).toBeGreaterThan(0);
          for (const mat of mats()) {
            expect(mat.opacity, label).toBeCloseTo(opacity, 2);
            expect(mat.alphaTest, `${label}: 消えない`).toBeLessThan(mat.opacity);
          }
          expect(m.nickInfo().glow!.visible, label).toBe(true);
        };
        m.attack();
        to(20);
        check(1, '合図');
        to(rest - 3);
        check(1, '隙の 前');
        to(rest + 15);
        check(0.35, '隙');
        to(end - 5);
        check(0.35, '隙の おわりぎわ');
        to(end + 15);
        check(1, 'おわった あと');
        m.dispose();
      });
    }
  }

  it('かぜきりが 当てた あとの 60 ステップでは ひとだまを うすくしない', () => {
    const m = createYokai(KAZE);
    m.setNickMarks('nushi');
    const mat = () => m.nickInfo().glow!.children[0]!.userData.mat as THREE.MeshBasicMaterial;
    m.attack();
    const step = driver(m, KAZE, HIT1);
    for (let i = 1; i <= 125; i++) {
      step();
      expect(mat().opacity, `${i}`).toBe(1);
    }
    expect(m.motion).toBe('attack');
    step();
    step();
    expect(m.motion).not.toBe('attack');
    m.dispose();
  });

  it.each(['noppera_tsurutsuru' as YokaiId, KAZE, OOWA])('%s: よろけ（合図が とりけされる）の あいだは 1 の まま', (id) => {
    const m = createYokai(id);
    m.setNickMarks('nushi');
    const mat = () => m.nickInfo().glow!.children[0]!.userData.mat as THREE.MeshBasicMaterial;
    m.attack();
    for (let i = 0; i < 20; i++) m.update(1 / 60);
    m.setMotion('wait'); // パリィの よろけは 攻撃を とりけす
    for (let i = 0; i < 90; i++) {
      m.update(1 / 60);
      expect(mat().opacity, `${i}`).toBe(1);
    }
    m.dispose();
  });

  it('ほかの 妖怪の ひとだまは 前と 同じ（攻撃の あとも 1）。のっぺら小僧は うすく なる', () => {
    const opacityAfter = (id: YokaiId, ticks: number) => {
      const m = createYokai(id);
      m.setNickMarks('nushi');
      m.attack();
      for (let i = 0; i < ticks; i++) m.update(1 / 60);
      return (m.nickInfo().glow!.children[0]!.userData.mat as THREE.MeshBasicMaterial).opacity;
    };
    for (let t = 6; t <= 90; t += 6) expect(opacityAfter('karakasa', t), `${t}`).toBe(1);
    expect(opacityAfter('noppera_tsurutsuru' as YokaiId, 90)).toBeCloseTo(0.35, 2);
  });
});
