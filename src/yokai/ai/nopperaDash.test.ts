import { describe, expect, it } from 'vitest';
import type { YokaiKind, YokaiTitle } from '../../contracts';
import { CENTER, FEET, KAZEKIRI, OOWARAJI, dashInfo, flatDist, flatWorld, kazeAttack, noHitCombat, partRows, pathOf, recordAttack, rig, stepUntil, type Rig, type Row } from './nopperaTestKit';

/**
 * NOPPERA-1（docs/design/NOPPERA-1.md §4.3・§4.4）の ユニット: かぜきりの ダッシュ（AC10・11・12・14。PR3b で 作り直し）と
 * 大わらじ（AC10・11・13）、せまい 坑道（AC7）。連続・よけ方は nopperaChain.test.ts。
 * コマの 数は §3.1: かぜきり 合図 21 ＋ ダッシュ 45×回数 ＋ 間 30 ＋ ころがる 27 ＋ 隙 180、大わらじ 48 ＋ 12 ＋ 150。
 */

const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const CUE = 48;
const RADIUS = 0.4;

const attacking = (r: Rig, id: number) => r.info(id).state === 'attack';
const tickOf = (r: Rig, id: number) => r.info(id).attackTick;
const angleDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

function start(kind: YokaiKind, o: { seed?: number; world?: ReturnType<typeof flatWorld>; extra?: Parameters<typeof rig>[0] } = {}) {
  const r = rig({ seed: o.seed ?? 1, world: o.world, ...o.extra });
  const id = r.m.spawn(kind, CENTER + 12, FEET, CENTER, { ai: true, yawDeg: 270 });
  return { r, id };
}

/** 大わらじ用: 攻撃の おわりまで 進め、コマごとに each を 呼ぶ */
function record(r: Rig, id: number, each?: (tick: number) => void) {
  let last = 0;
  stepUntil(r, () => !attacking(r, id), 400, () => {
    if (!attacking(r, id)) return;
    last = tickOf(r, id);
    each?.(last);
  });
  return { last };
}

describe('AC10: かぜきりは 走りながら 合図して、止まらずに ダッシュする', () => {
  it('合図（21 ステップ）で 1.8 ブロック 走り、止まる ステップなしで ダッシュに なる', () => {
    const a = kazeAttack({ dashes: 1 });
    const rows = recordAttack(a.r, a.id);
    const cue = partRows(rows, 'cue');
    expect(cue.length).toBeGreaterThanOrEqual(20);
    expect(cue.length).toBeLessThanOrEqual(21);
    expect(Math.abs(flatDist(cue[cue.length - 1]!.pos, a.from) - 1.8)).toBeLessThanOrEqual(0.2);
    const firstDash = rows.findIndex((x) => x.info?.part === 'dash');
    expect(firstDash).toBe(cue.length);
    for (let i = 1; i <= firstDash; i++) expect(flatDist(rows[i]!.pos, rows[i - 1]!.pos), `${i}`).toBeGreaterThan(0.03);
  });
});

describe('AC12: かぜきりの ダッシュ', () => {
  it.each(TITLES)('%s: 45 ステップで 9 ブロック・向きは 1 ステップ 0.5 度まで・すりぬける → 27 ステップ ころがる（1 ブロック 以内）', (title) => {
    const a = kazeAttack({ title, dashes: 1, extra: { combat: noHitCombat().combat } });
    const rows = recordAttack(a.r, a.id);
    const dash = partRows(rows, 'dash');
    expect(dash.length).toBe(45);
    expect(Math.abs(pathOf(rows, 'dash') - 9)).toBeLessThanOrEqual(0.2);
    for (let i = 1; i < dash.length; i++) expect(angleDiff(dash[i]!.yaw, dash[i - 1]!.yaw), `${i}`).toBeLessThanOrEqual(0.5 + 1e-6);
    expect(partRows(rows, 'roll').length).toBeGreaterThanOrEqual(26);
    expect(partRows(rows, 'roll').length).toBeLessThanOrEqual(27);
  });

  it('立ち止まって いると 1 回だけ 当たり、体力 4', () => {
    const a = kazeAttack({ dashes: 1 });
    recordAttack(a.r, a.id);
    expect(a.r.hits.length).toBe(1);
    expect(a.r.hits[0]!.amount).toBe(4);
  });

  it.each([1, -1])('ダッシュ中に 横（%i）へ 動くと そちらへ 少し 曲がる', (s) => {
    const a = kazeAttack({ dashes: 1 });
    let moved = false;
    const rows = recordAttack(a.r, a.id, (x) => {
      if (moved || x.info?.part !== 'dash') return;
      moved = true;
      a.r.player.position = { x: x.pos.x + a.u.x * 6 - a.u.z * 2.5 * s, y: FEET, z: x.pos.z + a.u.z * 6 + a.u.x * 2.5 * s };
    });
    const dash = partRows(rows, 'dash');
    const rad = (dash[20]!.yaw * Math.PI) / 180;
    const side = Math.sin(rad) * -a.u.z + -Math.cos(rad) * a.u.x; // 向きの 横の 成分
    expect(Math.sign(side)).toBe(s);
    expect(Math.abs(side)).toBeGreaterThan(0.05);
    for (let i = 1; i < dash.length; i++) expect(angleDiff(dash[i]!.yaw, dash[i - 1]!.yaw), `${i}`).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it('プレイヤーを 通りすぎた あとは 曲がらない', () => {
    const a = kazeAttack({ dashes: 1 });
    let at = -1;
    const rows = recordAttack(a.r, a.id, (x) => {
      if (at >= 0 || x.info?.part !== 'dash' || x.info.step < 10) return;
      at = x.t;
      // 妖怪の うしろ 右
      a.r.player.position = { x: x.pos.x - a.u.x * 2 - a.u.z * 2, y: FEET, z: x.pos.z - a.u.z * 2 + a.u.x * 2 };
    });
    expect(at).toBeGreaterThan(0);
    const after = partRows(rows, 'dash').filter((x) => x.t > at);
    for (const x of after) expect(angleDiff(x.yaw, after[0]!.yaw), `${x.t}`).toBeLessThan(1e-6);
  });

  for (const kind of ['wall', 'water', 'cliff'] as const) {
    it(`${kind} の 手前で 止まる（体は 入らない・落ちない・ブロックを こわさない・わざの 長さは 同じ）`, () => {
      const w = flatWorld();
      const a = kazeAttack({ world: w, axis: true, dashes: 1 });
      const s = a.u.x + a.u.z;
      const c0 = a.u.x !== 0 ? a.from.x : a.from.z;
      const face = s > 0 ? Math.ceil(c0 + 4) : Math.floor(c0 - 4);
      const [n0, n1] = s > 0 ? [face, face + 2] : [face - 3, face - 1];
      const [y0, y1, id] = kind === 'wall' ? ([FEET, FEET + 1, 'stone'] as const) : ([FEET - 4, FEET - 1, kind === 'water' ? 'water' : 'air'] as const);
      const xz = (n: number, k: number) => (a.u.x !== 0 ? [n, Math.floor(a.from.z) + k] : [Math.floor(a.from.x) + k, n]) as [number, number];
      const blocks = () => {
        const out: string[] = [];
        for (let n = n0; n <= n1; n++)
          for (let k = -8; k <= 8; k++) for (let y = y0; y <= y1; y++) out.push(w.getBlock(xz(n, k)[0], y, xz(n, k)[1]) as string);
        return out;
      };
      let built: string[] = [];
      const rows = recordAttack(a.r, a.id, (x) => {
        if (built.length || x.info?.part !== 'cue' || x.info.step < 8) return;
        for (let n = n0; n <= n1; n++) for (let k = -8; k <= 8; k++) for (let y = y0; y <= y1; y++) w.setBlock(xz(n, k)[0], y, xz(n, k)[1], id);
        built = blocks();
      });
      const limit = Math.abs(face - c0);
      let max = 0;
      for (const x of rows) {
        const along = (x.pos.x - a.from.x) * a.u.x + (x.pos.z - a.from.z) * a.u.z;
        max = Math.max(max, along);
        expect(along + RADIUS * 0.99, `${x.t}`).toBeLessThanOrEqual(limit + 1e-6);
        expect(x.pos.y, `${x.t}`).toBeGreaterThanOrEqual(FEET - 1e-6);
      }
      expect(max, 'ダッシュは した').toBeGreaterThan(2.8);
      expect(partRows(rows, 'dash').length, '止まっても ステップ数は 同じ').toBe(45);
      expect(Math.abs(rows[rows.length - 1]!.t - 273)).toBeLessThanOrEqual(1);
      expect(blocks()).toEqual(built);
    });
  }

  it('ころがる あいだは ふれても 体力が へらない', () => {
    const fake = noHitCombat();
    const a = kazeAttack({ dashes: 1, extra: { combat: fake.combat } });
    let before = -1;
    const rows = recordAttack(a.r, a.id, (x) => {
      if (x.info?.part === 'recover') a.r.player.position = { x: x.pos.x + 6, y: FEET, z: x.pos.z }; // 攻撃の あとの 体当たりは 数えない
      if (x.info?.part !== 'roll') return;
      if (before < 0) before = fake.box.calls;
      a.r.player.position = { ...x.pos };
    });
    expect(before).toBeGreaterThanOrEqual(0);
    expect(fake.box.calls).toBe(before);
    expect(pathOf(rows, 'roll')).toBeGreaterThan(0.5);
    expect(pathOf(rows, 'roll')).toBeLessThanOrEqual(1.05);
  });
});

describe('AC10・AC13: 大わらじ', () => {
  it('合図の おわり（48 コマ目）に 1 回 当たり、体力 2', () => {
    const { r, id } = start(OOWARAJI);
    expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
    let at = -1;
    record(r, id, (t) => {
      if (r.hits.length && at < 0) at = t;
    });
    expect(at).toBe(CUE);
    expect(r.hits).toEqual([{ amount: 2, by: OOWARAJI }]);
  });

  it('合図の あいだに 真後ろへ 歩く（4.0）と 当たらない（シード 6 こ）', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { r, id } = start(OOWARAJI, { seed });
      expect(stepUntil(r, () => attacking(r, id), 900), `seed ${seed}`).toBeGreaterThan(0);
      const e = r.info(id).position;
      const d = flatDist(r.player.position, e);
      const u = { x: (r.player.position.x - e.x) / d, z: (r.player.position.z - e.z) / d };
      record(r, id, (t) => {
        if (t > CUE) return;
        r.player.position.x += (u.x * 4) / 60;
        r.player.position.z += (u.z * 4) / 60;
      });
      expect(r.hits, `seed ${seed}`).toEqual([]);
    }
  });
});

describe('AC11: 隙', () => {
  /** kind の 隙の はじめまで 進める */
  function toRest(kind: typeof KAZEKIRI) {
    if (kind === KAZEKIRI) {
      const fake = noHitCombat();
      const a = kazeAttack({ dashes: 1, extra: { combat: fake.combat } });
      expect(stepUntil(a.r, () => dashInfo(a.r, a.id)?.part === 'recover', 300)).toBeGreaterThan(0);
      return { r: a.r, id: a.id, left: 180, taken: () => fake.box.calls };
    }
    const { r, id } = start(kind);
    expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
    expect(stepUntil(r, () => tickOf(r, id) >= 61, 300)).toBeGreaterThan(0);
    return { r, id, left: 150, taken: () => r.hits.length };
  }

  it.each([KAZEKIRI, OOWARAJI])('%s: 歩かない・向きが 同じ・ふれても 体力が へらない・たたくと へる', (kind) => {
    const a = toRest(kind);
    const at = { ...a.r.info(a.id).position };
    const yaw = a.r.info(a.id).yawDeg;
    const hits = a.taken();
    a.r.player.position = { x: at.x + 3, y: FEET, z: at.z + 3 }; // 横へ 回っても 向かない
    let still = 0;
    record(a.r, a.id, (t) => {
      still++;
      expect(flatDist(a.r.info(a.id).position, at), `${t}`).toBeLessThan(1e-9);
      expect(a.r.info(a.id).yawDeg).toBeCloseTo(yaw, 9);
    });
    expect(Math.abs(still + 1 - a.left), `隙の 長さ ${still + 1}`).toBeLessThanOrEqual(1);
    expect(a.taken()).toBe(hits);

    // もう 1 回: ふれる・たたく
    const b = toRest(kind);
    const p = b.r.info(b.id).position;
    b.r.player.position = { x: p.x, y: FEET, z: p.z };
    const n = b.taken();
    b.r.step(30);
    expect(attacking(b.r, b.id)).toBe(true);
    expect(b.taken()).toBe(n);
    const hp = b.r.info(b.id).hp;
    expect(b.r.m.damage(b.id, 1, { x: p.x + 1, y: FEET, z: p.z })).toBe(1);
    expect(b.r.info(b.id).hp).toBe(hp - 1);
  });
});

describe('AC14: かぜきりの パリィ', () => {
  it('ダッシュ中に 成功すると その場で 止まる。よろけ 90・次の 1 回が 2 倍・つぎの ダッシュは 出ない', () => {
    const a = kazeAttack({ dashes: 3, extra: { parry: { hit: () => ({ result: 'success' as const, amount: 0 }) } } });
    const rows = recordAttack(a.r, a.id);
    expect(partRows(rows, 'dash').length).toBeGreaterThan(0);
    expect(partRows(rows, 'gap')).toEqual([]);
    expect(a.r.hits).toEqual([]);
    expect(a.r.m.stagger(a.id)).toMatchObject({ double: true });
    expect(a.r.m.stagger(a.id)!.ticksLeft).toBeGreaterThanOrEqual(89);
    const at = { ...a.r.info(a.id).position };
    a.r.player.position = { x: at.x + 6, y: FEET, z: at.z };
    a.r.step(45);
    expect(flatDist(a.r.info(a.id).position, at)).toBeLessThan(0.6);
  });

  it('おしい: 半分の ダメージ・ふっとばない・そのダッシュの あと 60 ステップ 止まる', () => {
    const a = kazeAttack({ dashes: 3, extra: { parry: { hit: () => ({ result: 'early' as const, amount: 2 }) } } });
    const rows = recordAttack(a.r, a.id);
    expect(a.r.hits.map((h) => [h.amount, h.knock])).toEqual([[2, undefined]]);
    expect(partRows(rows, 'gap')).toEqual([]);
    expect(partRows(rows, 'roll')).toEqual([]);
    expect(Math.abs(rows[rows.length - 1]!.t - 126)).toBeLessThanOrEqual(1);
  });
});

describe('AC7: せまい 坑道', () => {
  it.each([KAZEKIRI, OOWARAJI])('%s: はば 3・高さ 3 の 長い 坑道でも 600 コマ 以内に 攻撃を 始める', (kind) => {
    const cz = Math.floor(CENTER);
    const w = flatWorld();
    w.fill(16, FEET, cz - 2, 80, FEET + 2, cz - 2, 'stone');
    w.fill(16, FEET, cz + 2, 80, FEET + 2, cz + 2, 'stone');
    w.fill(16, FEET + 3, cz - 2, 80, FEET + 3, cz + 2, 'stone');
    const { r, id } = start(kind, { world: w });
    expect(stepUntil(r, () => attacking(r, id), 600)).toBeGreaterThan(0);
  });
});

describe('AC14: 合図・隙の あいだに たたいても わざの 長さは かわらない', () => {
  it('かぜきり', () => {
    const length = (hit: boolean) => {
      const a = kazeAttack({ dashes: 1, extra: { combat: noHitCombat().combat } });
      let n = 0;
      const rows = recordAttack(a.r, a.id, (x: Row) => {
        if (!hit || !((x.info?.part === 'cue' && x.info.step === 10) || (x.info?.part === 'recover' && x.info.step === 40))) return;
        expect(a.r.m.damage(a.id, 1, { ...a.r.player.position })).toBe(1);
        n++;
      });
      if (hit) expect(n).toBe(2);
      return rows[rows.length - 1]!.t;
    };
    expect(length(true)).toBe(length(false));
  });

  it('大わらじ', () => {
    const length = (hitAt: readonly number[]) => {
      const { r, id } = start(OOWARAJI);
      expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
      return record(r, id, (t) => {
        if (hitAt.includes(t)) expect(r.m.damage(id, 1, { ...r.player.position }), `${t}`).toBe(1);
      }).last;
    };
    expect(length([20, 150])).toBe(length([]));
  });
});
