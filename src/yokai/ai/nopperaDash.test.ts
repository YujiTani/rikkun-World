import { describe, expect, it } from 'vitest';
import type { Vec3, YokaiKind, YokaiTitle } from '../../contracts';
import { CENTER, FEET, KAZEKIRI, OOWARAJI, flatWorld, rig, stepUntil, type Rig } from './nopperaTestKit';

/**
 * NOPPERA-1 PR3（docs/design/NOPPERA-1.md §4.3・§4.4）の ユニット: かぜきりの ダッシュ（AC10・11・12・14）と
 * 大わらじ（AC10・11・13）、せまい 坑道（AC7）。コマの 数は §3.1: かぜきり 合図 48 ＋ ダッシュ 39 ＋ ころがる 27 ＋ 隙 120、大わらじ 48 ＋ 12 ＋ 150。
 */

const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const CUE = 48;
const DASH_END = CUE - 1 + 39; // 86
const ROLL_END = DASH_END + 27; // 113
const RADIUS = 0.4;

const attacking = (r: Rig, id: number) => r.info(id).state === 'attack';
const tickOf = (r: Rig, id: number) => r.info(id).attackTick;
const flatDist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);

function start(kind: YokaiKind, o: { seed?: number; title?: YokaiTitle; world?: ReturnType<typeof flatWorld>; extra?: Parameters<typeof rig>[0] } = {}) {
  const r = rig({ seed: o.seed ?? 1, world: o.world, ...o.extra });
  const id = r.m.spawn(kind, CENTER + 12, FEET, CENTER, { ai: true, yawDeg: 270, title: o.title ?? 'none' });
  return { r, id };
}

/** 攻撃を 始めた ステップで 止め、プレイヤーを 妖怪から いちばん 近い 軸の 向きに d はなして 置きなおす */
function attackAt(kind: YokaiKind, d: number, o: Parameters<typeof start>[1] = {}) {
  const { r, id } = start(kind, o);
  expect(stepUntil(r, () => attacking(r, id), 900), '攻撃を 始める').toBeGreaterThan(0);
  const from = { ...r.info(id).position };
  const dx = r.player.position.x - from.x;
  const dz = r.player.position.z - from.z;
  const axis = Math.abs(dx) >= Math.abs(dz) ? { x: Math.sign(dx), z: 0 } : { x: 0, z: Math.sign(dz) };
  r.player.position = { x: from.x + axis.x * d, y: FEET, z: from.z + axis.z * d };
  /** 始めた 場所から 向き（axis）へ 進んだ 長さと、横への ずれ */
  const along = (p: Vec3) => (p.x - from.x) * axis.x + (p.z - from.z) * axis.z;
  const side = (p: Vec3) => (p.x - from.x) * -axis.z + (p.z - from.z) * axis.x;
  return { r, id, from, axis, along, side };
}

/** 攻撃の おわりまで 進め、コマ（attackTick）ごとの 場所と 向きを 集める */
function record(r: Rig, id: number, each?: (tick: number) => void) {
  const pos = new Map<number, Vec3>([[tickOf(r, id), { ...r.info(id).position }]]);
  const yaw = new Map<number, number>();
  let last = 0;
  stepUntil(r, () => !attacking(r, id), 400, () => {
    if (!attacking(r, id)) return;
    last = tickOf(r, id);
    pos.set(last, { ...r.info(id).position });
    yaw.set(last, r.info(id).yawDeg);
    each?.(last);
  });
  return { pos, yaw, last };
}

describe('AC10: かぜきりは 47 コマ目まで 動かず、48 コマ目から ダッシュ', () => {
  it('合図 → ダッシュ。攻撃の 合計 3.9 秒（234）', () => {
    const a = attackAt(KAZEKIRI, 4);
    const rec = record(a.r, a.id);
    for (let t = 2; t <= CUE - 1; t++) expect(flatDist(rec.pos.get(t)!, a.from), `${t}`).toBeLessThan(1e-6);
    expect(a.along(rec.pos.get(CUE)!)).toBeGreaterThan(0.1);
    expect(rec.last).toBeGreaterThanOrEqual(233);
    expect(rec.last).toBeLessThanOrEqual(234);
  });
});

describe('AC12: かぜきりの ダッシュ', () => {
  it('二つ名 4 つとも: 39 コマで 6.5 ブロック（±0.2）・まっすぐ・すりぬけて 1 回だけ 当たる → 27 コマ ころがる（1 ブロック 以内）', () => {
    for (const title of TITLES) {
      const a = attackAt(KAZEKIRI, 4, { title });
      const rec = record(a.r, a.id);
      const end = rec.pos.get(DASH_END)!;
      expect(Math.abs(a.along(end) - 6.5), `${title}: ${a.along(end)}`).toBeLessThanOrEqual(0.2);
      expect(Math.abs(a.side(end)), title).toBeLessThan(0.1);
      expect(a.r.hits.length, `${title}: 当たるのは 1 回`).toBe(1);
      if (title === 'none') expect(a.r.hits[0]!.amount).toBe(4);
      const roll = a.along(rec.pos.get(ROLL_END)!) - a.along(end);
      expect(roll, `${title}: ころがる`).toBeGreaterThan(0.5);
      expect(roll, `${title}: ころがる`).toBeLessThanOrEqual(1.2);
      for (let t = ROLL_END + 2; t <= rec.last; t++) expect(flatDist(rec.pos.get(t)!, rec.pos.get(ROLL_END + 1)!), `${title} ${t}`).toBeLessThan(1e-6);
    }
  });

  it('合図の 24 コマ目（ヌシは 18）の あとは、プレイヤーが 動いても 向きが かわらない', () => {
    for (const title of ['none', 'nushi'] as const) {
      const lock = title === 'nushi' ? 18 : 24;
      const a = attackAt(KAZEKIRI, 4, { title });
      const rec = record(a.r, a.id, (t) => {
        if (t === lock + 1) a.r.player.position = { x: a.from.x - a.axis.z * 4, y: FEET, z: a.from.z + a.axis.x * 4 }; // 真横へ
      });
      for (let t = lock + 2; t <= DASH_END; t++) expect(rec.yaw.get(t)!, `${title} ${t}`).toBeCloseTo(rec.yaw.get(lock + 1)!, 6);
      expect(Math.abs(a.side(rec.pos.get(DASH_END)!)), title).toBeLessThan(0.1);
      expect(a.along(rec.pos.get(DASH_END)!), title).toBeGreaterThan(6);
    }
  });

  it('向きが 決まるまでは プレイヤーの ほうを 追う', () => {
    const a = attackAt(KAZEKIRI, 4);
    const rec = record(a.r, a.id, (t) => {
      if (t === 2) a.r.player.position = { x: a.from.x + a.axis.x * 4 - a.axis.z * 1.5, y: FEET, z: a.from.z + a.axis.z * 4 + a.axis.x * 1.5 }; // 約 20 度 よこ
    });
    const end = rec.pos.get(DASH_END)!;
    expect(a.side(end) / a.along(end)).toBeCloseTo(1.5 / 4, 1);
  });

  for (const title of TITLES) {
    it(`${title}: 距離 3 と 5 の どちらでも、向きが 決まってから 横へ 歩く（4.0）と 当たらない（右も 左も）`, () => {
      const lock = title === 'nushi' ? 18 : 24;
      for (const d of [3, 5]) {
        for (const s of [1, -1]) {
          const a = attackAt(KAZEKIRI, d, { title });
          record(a.r, a.id, (t) => {
            if (t < lock) return;
            a.r.player.position.x += (-a.axis.z * s * 4) / 60;
            a.r.player.position.z += (a.axis.x * s * 4) / 60;
          });
          expect(a.r.hits, `d=${d} s=${s}`).toEqual([]);
        }
      }
    });
  }

  it('合図は 3〜6 から。まわっている とちゅうで 距離 2 に 来られても、3 以上 はなれるまで 合図を 始めない（広い 所）', () => {
    for (let seed = 1; seed <= 8; seed++) {
      // そのまま
      const s = start(KAZEKIRI, { seed });
      expect(stepUntil(s.r, () => attacking(s.r, s.id), 900), `seed ${seed}`).toBeGreaterThan(0);
      const d = flatDist(s.r.info(s.id).position, s.r.player.position);
      expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(2.95);
      expect(d, `seed ${seed}`).toBeLessThanOrEqual(6.05);
      // 途中で 2 の 所へ
      const { r, id } = start(KAZEKIRI, { seed });
      expect(stepUntil(r, () => r.m.circleInfo(id)?.phase === 'circle' && r.m.circleInfo(id)!.swept > 80, 900), `seed ${seed}`).toBeGreaterThan(0);
      if (attacking(r, id)) continue;
      const p = r.info(id).position;
      const q = r.player.position;
      const len = flatDist(p, q);
      r.player.position = { x: p.x + ((q.x - p.x) / len) * 2, y: FEET, z: p.z + ((q.z - p.z) / len) * 2 };
      expect(stepUntil(r, () => attacking(r, id), 900), `seed ${seed}: 2 から`).toBeGreaterThan(0);
      expect(flatDist(r.info(id).position, r.player.position), `seed ${seed}: 2 から`).toBeGreaterThanOrEqual(2.95);
    }
  });

  for (const kind of ['wall', 'water', 'cliff'] as const) {
    it(`${kind} の 手前で 止まる（体は 入らない・落ちない・ブロックを こわさない）`, () => {
      const w = flatWorld();
      const a = attackAt(KAZEKIRI, 3, { world: w });
      const s = a.axis.x + a.axis.z;
      const c0 = a.axis.x !== 0 ? a.from.x : a.from.z;
      const face = s > 0 ? Math.ceil(c0 + 4.5) : Math.floor(c0 - 4.5);
      const [n0, n1] = s > 0 ? [face, face + 5] : [face - 6, face - 1];
      const [y0, y1, id] = kind === 'wall' ? ([FEET, FEET + 1, 'stone'] as const) : ([FEET - 4, FEET - 1, kind === 'water' ? 'water' : 'air'] as const);
      let built: string[] = [];
      const blocks = () => {
        const out: string[] = [];
        for (let n = n0; n <= n1; n++)
          for (let k = -6; k <= 6; k++)
            for (let y = y0; y <= y1; y++) {
              const x = a.axis.x !== 0 ? n : Math.floor(a.from.x) + k;
              const z = a.axis.x !== 0 ? Math.floor(a.from.z) + k : n;
              out.push(w.getBlock(x, y, z) as string);
            }
        return out;
      };
      const rec = record(a.r, a.id, (t) => {
        if (t !== 30) return;
        if (a.axis.x !== 0) w.fill(n0, y0, Math.floor(a.from.z) - 6, n1, y1, Math.floor(a.from.z) + 6, id);
        else w.fill(Math.floor(a.from.x) - 6, y0, n0, Math.floor(a.from.x) + 6, y1, n1, id);
        built = blocks();
      });
      const limit = Math.abs(face - c0);
      let max = 0;
      for (const [t, p] of rec.pos) {
        max = Math.max(max, a.along(p));
        expect(a.along(p) + RADIUS * 0.99, `${t}`).toBeLessThanOrEqual(limit + 1e-6);
        expect(p.y, `${t}`).toBeGreaterThanOrEqual(FEET - 1e-6);
      }
      expect(max, 'ダッシュは した').toBeGreaterThan(3);
      expect(rec.last, '止まっても わざの 長さは 同じ').toBeGreaterThanOrEqual(233);
      expect(blocks()).toEqual(built);
    });
  }

  it('ころがる あいだは ふれても 体力が へらない', () => {
    const a = attackAt(KAZEKIRI, 4);
    let before = -1;
    record(a.r, a.id, (t) => {
      if (t === DASH_END + 1) before = a.r.hits.length;
      if (t > DASH_END + 1 && t < ROLL_END) a.r.player.position = { ...a.r.info(a.id).position };
    });
    expect(before).toBeGreaterThanOrEqual(0);
    expect(a.r.hits.length).toBe(before);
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
  it.each([
    [KAZEKIRI, ROLL_END + 1, 234],
    [OOWARAJI, 61, 210],
  ] as const)('%s: 歩かない・向きが 同じ・ふれても 体力が へらない・たたくと へる', (kind, from, total) => {
    const { r, id } = start(kind);
    expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
    expect(stepUntil(r, () => tickOf(r, id) >= from, 300)).toBeGreaterThan(0);
    const at = { ...r.info(id).position };
    const yaw = r.info(id).yawDeg;
    const hits = r.hits.length;
    r.player.position = { x: at.x + 3, y: FEET, z: at.z + 3 }; // 横へ 回っても 向かない
    let still = 0;
    const rec = record(r, id, (t) => {
      still++;
      expect(flatDist(r.info(id).position, at), `${t}`).toBeLessThan(1e-9);
      expect(r.info(id).yawDeg).toBeCloseTo(yaw, 9);
    });
    expect(still).toBeGreaterThanOrEqual(total - from - 1);
    expect(rec.last).toBeGreaterThanOrEqual(total - 1);
    expect(rec.last).toBeLessThanOrEqual(total);

    // もう 1 回: ふれる・たたく
    const b = start(kind);
    stepUntil(b.r, () => attacking(b.r, b.id), 900);
    stepUntil(b.r, () => tickOf(b.r, b.id) >= from + 2, 300);
    const p = b.r.info(b.id).position;
    b.r.player.position = { x: p.x, y: FEET, z: p.z };
    const n = b.r.hits.length;
    b.r.step(30);
    expect(attacking(b.r, b.id)).toBe(true);
    expect(b.r.hits.length).toBe(n);
    const hp = b.r.info(b.id).hp;
    expect(b.r.m.damage(b.id, 1, { x: p.x + 1, y: FEET, z: p.z })).toBe(1);
    expect(b.r.info(b.id).hp).toBe(hp - 1);
    expect(r.hits.length, '隙の はじめから おわりまで 当たりは ふえない').toBe(hits);
  });
});

describe('AC14: かぜきりの パリィ', () => {
  it('ダッシュ中に 成功すると その場で 止まる。よろけ 90・次の 1 回が 2 倍', () => {
    const { r, id } = start(KAZEKIRI, { extra: { extra: { parry: { hit: () => ({ result: 'success' as const, amount: 0 }) } } } });
    expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
    expect(stepUntil(r, () => !attacking(r, id), 200)).toBeGreaterThan(0);
    expect(r.hits).toEqual([]);
    expect(r.m.stagger(id)).toMatchObject({ double: true });
    expect(r.m.stagger(id)!.ticksLeft).toBeGreaterThanOrEqual(89);
    const at = { ...r.info(id).position };
    r.player.position = { x: at.x + 6, y: FEET, z: at.z };
    r.step(45);
    expect(flatDist(r.info(id).position, at)).toBeLessThan(0.6);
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
  it.each([KAZEKIRI, OOWARAJI])('%s', (kind) => {
    const length = (hitAt: readonly number[]) => {
      const { r, id } = start(kind);
      expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
      return record(r, id, (t) => {
        if (hitAt.includes(t)) expect(r.m.damage(id, 1, { ...r.player.position }), `${t}`).toBe(1);
      }).last;
    };
    expect(length([20, 150])).toBe(length([])); // 20 = 合図・150 = 隙
  });
});
