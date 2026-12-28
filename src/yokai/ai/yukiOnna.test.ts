import { describe, expect, it } from 'vitest';
import type { Vec3, YokaiKind } from '../../contracts';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { COMBAT_DEFAULTS } from '../../combat/config';
import { CENTER, FEET, ONNA, OX, flatWorld, onnaRig, stepUntil, type OnnaMove, type OnnaRig } from './yukiOnnaTestKit';

/**
 * YUKI-1 PR2（docs/design/YUKI-1.md §4.3・§4.4・§4.6）の ゆきおんな: AC2・AC3・AC11〜AC14・AC18・AC19（妖怪の 側）。
 * 足が おそい・こおる の プレイヤーの 側（AC15〜17）は src/combat/chill.test.ts。
 */

const MOVES: OnnaMove[] = ['breath', 'icicle', 'freeze'];
const table = () => (YOKAI_DEFS[ONNA as YokaiKind].moves as unknown as Record<OnnaMove, { windup: number; active: number; recover: number; hitStep: number }>);
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (dist: number): Vec3 => ({ x: OX + dist, y: FEET, z: CENTER });
const amounts = (r: OnnaRig) => r.hits.map((h) => [h.amount, h.by, h.effect ?? null]);

describe('AC2: わざごとの ステップ', () => {
  for (const move of MOVES) {
    it(`${move}: hitInSteps・合図・攻撃・隙の 長さ・火の玉は 0`, () => {
      const t = table()[move];
      const r = onnaRig();
      const id = r.onna();
      expect(r.attack(id, move)).toEqual({ hitInSteps: t.hitStep });
      expect(r.moveName(id)).toBe(move);
      const count = { windup: 0, active: 0, recover: 0 };
      let n = 0;
      while (r.info(id).state === 'attack' && n++ < 600) {
        r.step(1);
        const p = r.m.moveInfo(id)!.phase;
        if (p) count[p]++;
        expect(r.m.fireballList()).toHaveLength(0);
      }
      for (const k of ['windup', 'active', 'recover'] as const) expect(Math.abs(count[k] - t[k]), k).toBeLessThanOrEqual(1);
    });
  }
});

describe('§4.3: わざの えらび方・立つ 場所', () => {
  function firstMoves(dist: number, world?: () => ReturnType<typeof flatWorld>): string[] {
    return Array.from({ length: 30 }, (_, i) => {
      const r = onnaRig({ dist, seed: i + 1, world: world?.() });
      const id = r.onna(true);
      expect(stepUntil(r, () => r.moveName(id) !== null, 600), `seed ${i + 1}`).toBeGreaterThan(0);
      return r.moveName(id)!;
    });
  }
  const count = (list: string[], m: string) => list.filter((x) => x === m).length;
  /** 床の 上の すきまが `gap` マスに なる 天井 */
  const ceiling = (gap: number) => () => {
    const w = flatWorld();
    w.fill(0, FEET + gap, 0, 95, FEET + gap, 95, 'stone');
    return w;
  };
  it('3 以内は 輪、5 以内は 息と つららが 半々、遠いと つらら', () => {
    expect(count(firstMoves(2), 'freeze')).toBe(30);
    const mid = firstMoves(4.5);
    expect(count(mid, 'breath')).toBeGreaterThanOrEqual(5);
    expect(count(mid, 'icicle')).toBeGreaterThanOrEqual(5);
    expect(count(mid, 'breath') + count(mid, 'icicle')).toBe(30);
    expect(count(firstMoves(8), 'icicle')).toBe(30);
  });
  it('AC12: 頭の 上の 空きが 3 マスなら つららを 使わず（息）、4 マスなら 使う', () => {
    expect(count(firstMoves(4.5, ceiling(3)), 'breath')).toBe(30);
    expect(count(firstMoves(4.5, ceiling(4)), 'icicle')).toBeGreaterThan(0);
  });
  it('AC13: 輪の あとは 480 ステップ たつまで 2 回目を 使わない。3.1 では はじめから 使わない', () => {
    const r = onnaRig({ dist: 2 });
    const id = r.onna(true);
    const starts: number[] = [];
    let last: string | null = null;
    for (let k = 1; k <= 1500; k++) {
      r.moveTo({ x: r.info(id).position.x + 2, y: FEET, z: r.info(id).position.z });
      r.step(1);
      const m = r.moveName(id);
      if (m === 'freeze' && last !== 'freeze') starts.push(k);
      last = m;
    }
    expect(starts.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(480);
    for (const seed of [1, 2, 3, 4, 5]) {
      const far = onnaRig({ dist: 3.1, seed });
      const fid = far.onna(true);
      expect(stepUntil(far, () => far.moveName(fid) !== null, 600)).toBeGreaterThan(0);
      expect(far.moveName(fid)).not.toBe('freeze');
    }
  });
  it('4 より 近いと 下がって、4〜5 の 所で 立つ（輪を 使った あと）', () => {
    const r = onnaRig({ dist: 2 });
    const id = r.onna(true);
    r.attack(id, 'freeze');
    r.finish(id);
    const p = { ...r.info(id).position };
    r.moveTo({ x: p.x + 2, y: FEET, z: p.z });
    let max = 0;
    for (let k = 0; k < 240; k++) {
      r.step(1);
      if (r.info(id).state !== 'attack') max = Math.max(max, flat(r.info(id).position, r.player.position));
    }
    expect(max).toBeGreaterThanOrEqual(4);
    expect(max).toBeLessThanOrEqual(5.2);
  });
});

describe('AC3: 隙の あいだ', () => {
  for (const move of MOVES) {
    it(`${move}: 歩かない・向きが 同じ・ふれても 当たらない・たたくと へる`, () => {
      const r = onnaRig();
      const id = r.onna(true);
      r.attack(id, move);
      expect(stepUntil(r, () => r.m.moveInfo(id)?.phase === 'recover', 200)).toBeGreaterThan(0);
      const p = { ...r.info(id).position };
      const yaw = r.info(id).yawDeg;
      const hits = r.hits.length;
      r.moveTo({ x: p.x - 4, y: FEET, z: p.z + 3 });
      for (let k = 0; k < 40; k++) {
        r.step(1);
        expect(flat(r.info(id).position, p)).toBeLessThan(1e-9);
        expect(r.info(id).yawDeg).toBeCloseTo(yaw, 9);
      }
      r.moveTo(r.info(id).position);
      r.step(5);
      expect(r.hits.length).toBe(hits);
      const hp = r.info(id).hp;
      r.m.damage(id, 1, { x: p.x + 1, y: FEET, z: p.z });
      expect(r.info(id).hp).toBe(hp - 1);
    });
  }
});

describe('AC11: こおりの いき', () => {
  for (const dist of [3, 5]) {
    it(`距離 ${dist}: 動かないと 1 回だけ 3（おそい）。18 ステップ目から 横へ 歩くと 当たらない`, () => {
      const stay = onnaRig({ dist });
      const steps = stay.run(stay.onna(), 'breath');
      expect(steps).toHaveLength(1);
      expect(steps[0]).toBeGreaterThanOrEqual(55);
      expect(steps[0]).toBeLessThanOrEqual(75);
      expect(amounts(stay)).toEqual([[3, ONNA, 'slow']]);
      for (const vz of [4, -4]) {
        const dodge = onnaRig({ dist });
        expect(dodge.run(dodge.onna(), 'breath', 260, { from: 18, vx: 0, vz })).toEqual([]);
      }
    });
  }
  it('先は 5 ブロック・向きは 始まりで 決まる', () => {
    const far = onnaRig({ dist: 6 });
    expect(far.run(far.onna(), 'breath')).toEqual([]);
    const turn = onnaRig({ dist: 3 });
    const id = turn.onna();
    turn.attack(id, 'breath');
    turn.moveTo({ x: OX, y: FEET, z: CENTER + 3 });
    turn.step(200);
    expect(turn.hits).toEqual([]);
  });
  it('固い ブロックの うしろは 当たらない。ブロックは かわらない', () => {
    const w = flatWorld();
    w.fill(Math.floor(OX) + 2, FEET, Math.floor(CENTER) - 2, Math.floor(OX) + 2, FEET + 2, Math.floor(CENTER) + 2, 'stone');
    const hash = w.hash();
    const r = onnaRig({ dist: 4, world: w });
    expect(r.run(r.onna(), 'breath')).toEqual([]);
    expect(w.hash()).toBe(hash);
  });
  it('氷の 壁の うしろは 当たらない。壁は へらない', () => {
    const r = onnaRig({ dist: 4 });
    const jijii = r.spawn({ x: OX, z: CENTER });
    r.m.attackNow(jijii, 'wall');
    r.step(31);
    expect(r.m.iceWalls()).toHaveLength(1);
    const id = r.spawn({ kind: ONNA, x: OX - 0.3 });
    expect(r.run(id, 'breath', 200)).toEqual([]);
    expect(r.m.iceWalls()[0]!.hitsLeft).toBe(3);
  });
});

describe('AC12: つらら おとし', () => {
  const angle = (from: Vec3, to: { x: number; z: number }) => (Math.atan2(to.z - from.z, to.x - from.x) * 180) / Math.PI;
  const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  /** 6 ステップ目の 影: 足もとの 1 つと、まわりの 2 つの 角度 */
  function cast(seed: number) {
    const r = onnaRig({ dist: 5, seed });
    const id = r.onna();
    const home = { ...r.player.position };
    r.attack(id, 'icicle');
    r.step(6);
    const list = r.shadows();
    const outer = list.filter((s) => flat(s, home) > 0.5);
    return { r, id, home, list, outer };
  }
  it('影は 3 つ: 足もとと、2 ブロック はなれた 120 度の 2 つ。6 ステップ目から 動かない', () => {
    const { r, home, list, outer } = cast(1);
    expect(list).toHaveLength(3);
    for (const s of list) expect(s.radius).toBeCloseTo(0.6, 6);
    expect(outer).toHaveLength(2);
    for (const s of outer) expect(flat(s, home)).toBeCloseTo(2, 2);
    expect(gap(angle(home, outer[0]!), angle(home, outer[1]!))).toBeCloseTo(120, 1);
    r.moveTo({ x: home.x, y: FEET, z: home.z + 6 });
    r.step(60);
    expect(r.shadows()).toEqual(list);
    r.step(60);
    expect(r.shadows()).toEqual([]);
  });
  it('動かないと 1 回だけ 3', () => {
    const r = onnaRig({ dist: 5 });
    const steps = r.run(r.onna(), 'icicle');
    expect(steps).toEqual([expect.any(Number)]);
    expect([76, 80, 84]).toContain(steps[0]);
    expect(amounts(r)).toEqual([[3, ONNA, null]]);
  });
  // 1 本 5 秒の 上限の ために シード 4 こずつに わける
  it.each([1, 5, 9, 13, 17])('24 ステップ目から、影の ない 240 度の どの 向き（30 度きざみ）へ 歩いても 当たらない（シード %i から 4 こ）', (first) => {
    for (let seed = first; seed < first + 4; seed++) {
      const probe = cast(seed);
      const [a, b] = probe.outer.map((s) => angle(probe.home, s));
      // a から b と 反対まわりに 30〜210 度
      const sign = ((b! - a! + 360) % 360) < 180 ? -1 : 1;
      for (let off = 30; off <= 210; off += 30) {
        const rad = ((a! + sign * off) * Math.PI) / 180;
        const t = cast(seed);
        for (let k = 7; k <= 120; k++) {
          if (k >= 24) {
            t.r.player.position.x += (Math.cos(rad) * 4) / 60;
            t.r.player.position.z += (Math.sin(rad) * 4) / 60;
          }
          t.r.step(1);
        }
        expect(t.r.hits, `seed ${seed} +${off}`).toEqual([]);
      }
    }
  });
});

describe('AC13: まわりを こおらせる', () => {
  for (const [dist, n] of [
    [2.9, 1],
    [3.1, 0],
  ] as const) {
    it(`距離 ${dist}: 94 ステップ目に ${n} 回`, () => {
      const r = onnaRig({ dist });
      expect(r.run(r.onna(), 'freeze')).toEqual(n ? [94] : []);
      if (n) expect(amounts(r)).toEqual([[3, ONNA, 'freeze']]);
    });
  }
  it('高さの 差が 2 以上・あいだに 壁（体が 見えない）なら 当たらない', () => {
    const high = onnaRig({ dist: 2 });
    high.player.position.y = FEET + 2;
    expect(high.run(high.onna(), 'freeze')).toEqual([]);
    const w = flatWorld();
    w.fill(Math.floor(OX) + 1, FEET, Math.floor(CENTER) - 3, Math.floor(OX) + 1, FEET + 3, Math.floor(CENTER) + 3, 'stone');
    const hidden = onnaRig({ dist: 2.4, world: w });
    expect(hidden.run(hidden.onna(), 'freeze')).toEqual([]);
  });
  for (const dist of [0.65, 0.7]) {
    it(`距離 ${dist}: 18 ステップ目に 歩き出すと 当たらない（足が 0.6 倍でも）`, () => {
      for (const speed of [4, 4 * COMBAT_DEFAULTS.slowMoveMul]) {
        const r = onnaRig({ dist });
        expect(r.run(r.onna(), 'freeze', 200, { from: 18, vx: speed, vz: 0 }), `${speed}`).toEqual([]);
      }
    });
  }
});

describe('AC14: 3 つの 氷の わざの パリィ', () => {
  for (const move of MOVES) {
    it(`${move}: 成功は 当たりも おそい・こおるも なく、よろけず、長さも 同じ。おしいは 半分で つく`, () => {
      const asked: string[] = [];
      const parry = (result: 'success' | 'early') => ({ hit: (h: { by: string; amount: number }) => (asked.push(h.by), { result, amount: h.amount / 2 }) });
      const t = table()[move];
      const ok = onnaRig({ extra: { parry: parry('success') } });
      const id = ok.onna();
      ok.attack(id, move);
      let n = 0;
      while (ok.info(id).state === 'attack' && n < 600) {
        ok.step(1);
        n++;
      }
      expect(asked).toContain('attack');
      expect(ok.hits).toEqual([]);
      expect(ok.m.stagger(id)).toBeNull();
      expect(Math.abs(n - (t.windup + t.active + t.recover))).toBeLessThanOrEqual(1);
      const early = onnaRig({ extra: { parry: parry('early') } });
      early.run(early.onna(), move);
      expect(amounts(early)).toEqual([[1.5, ONNA, move === 'breath' ? 'slow' : move === 'freeze' ? 'freeze' : null]]);
    });
  }
});

describe('AC18: こおっても・おそくても 反撃と よけ方が のこる', () => {
  it('とけた あとも 雪女の 隙が 90 ステップ以上 のこる', () => {
    const r = onnaRig({ dist: 2 });
    const id = r.onna();
    r.attack(id, 'freeze');
    r.step(table().freeze.hitStep + COMBAT_DEFAULTS.freezeTicks);
    expect(r.m.moveInfo(id)?.phase).toBe('recover');
    let left = 0;
    while (r.info(id).state === 'attack' && left < 600) {
      r.step(1);
      left++;
    }
    expect(left).toBeGreaterThanOrEqual(90);
  });
  for (const [move, dist, title, speed] of [
    ['staff', 1, 'none', 'walk'],
    ['staff', 2, 'none', 'walk'],
    ['snowball', 3, 'none', 'walk'],
    ['snowball', 6, 'none', 'walk'],
    ['staff', 2, 'nushi', 'run'],
  ] as const) {
    it(`${move} 距離 ${dist} ${title}: 足が 0.6 倍でも 18 ステップ目から 横へ（${speed}）で 当たらない`, () => {
      expect(COMBAT_DEFAULTS.slowMoveMul).toBe(0.6);
      const v = (speed === 'run' ? 5.6 : 4) * COMBAT_DEFAULTS.slowMoveMul;
      const r = onnaRig({ dist });
      const id = r.spawn({ title });
      r.m.attackNow(id, move);
      for (let k = 1; k <= 220; k++) {
        if (k >= 18) r.player.position.z += v / 60;
        r.step(1);
      }
      expect(r.hits).toEqual([]);
    });
  }
});

describe('AC19: 2 人プレイ（妖怪の 側）', () => {
  for (const move of MOVES) {
    it(`${move}: ねらって いる 2P だけに 当たる（範囲の 中の 1P は へらない）`, () => {
      const got: unknown[][] = [];
      const partner = {
        position: { x: OX + 2, y: FEET, z: CENTER },
        targetable: true,
        hurt: (...a: unknown[]) => (got.push(a), true),
      };
      const r = onnaRig({ dist: 2.5, extra: { partner: () => partner as never } });
      r.run(r.onna(), move);
      expect(r.hits).toEqual([]);
      expect(got).toHaveLength(1);
      expect(got[0]![5] ?? null).toBe(move === 'breath' ? 'slow' : move === 'freeze' ? 'freeze' : null);
    });
  }
});
