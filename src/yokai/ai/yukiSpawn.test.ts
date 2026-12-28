import { describe, expect, it } from 'vitest';
import type { DayPhase, YokaiKind, YokaiTitle } from '../../contracts';
import { DamaService } from '../../dama/dama';
import { DAMA } from '../../dama/damaTuning';
import { COUNTRY_KINDS } from '../../world/gen/biome';
import { EVERYWHERE_SPAWN } from '../everywhere';
import { TITLE_RULES, isBigTitle } from '../title';
import type { YokaiManagerOptions } from './managerTypes';
import { FEET, flatWorld, isNoppera, rig } from './nopperaTestKit';

/** YUKI-1 PR3（docs/design/YUKI-1.md §4.2・§4.8）の 出方: AC25〜AC30 */

type Band = { from: number; to: number; pair: number; onna: number; jijii: number };
const yukiBand = (): Band => (EVERYWHERE_SPAWN as unknown as { yuki: Band }).yuki;
const isYuki = (k: string) => k === 'yuki_onna' || k === 'yuki_jijii';
const JIJII = 'yuki_jijii' as YokaiKind;
const ONNA_K = 'yuki_onna' as YokaiKind;

function auto(o: { seed?: number; phase?: DayPhase; world?: ReturnType<typeof flatWorld>; extra?: Partial<YokaiManagerOptions> } = {}) {
  const r = rig({ seed: o.seed ?? 7, phase: o.phase ?? 'night', world: o.world ?? flatWorld(128, 64), player: { x: 64.5, y: FEET, z: 32.5 }, extra: o.extra });
  r.m.config.yokaiAutoSpawn = true;
  r.m.config.yokaiSpawnInterval = 1;
  r.m.config.yokaiSpawnIntervalUnder = 1;
  return r;
}
interface Spawned {
  kind: YokaiKind;
  title: YokaiTitle;
  m: number;
  at: number[];
}
/** 1 回 出るたびに 消して、rounds 回ぶん（ペアは 1 回で 2 体） */
function collect(r: ReturnType<typeof auto>, rounds: number): Spawned[][] {
  const out: Spawned[][] = [];
  const num = (v: number) => Math.round(v * 1000) / 1000;
  for (let i = 0; i < rounds * 30 && out.length < rounds; i++) {
    r.m.update(1 / 60);
    const list = r.m.list();
    if (list.length) out.push(list.map((e) => ({ kind: e.kind, title: e.title, m: e.m, at: [num(e.position.x), num(e.position.y), num(e.position.z), num(e.yawDeg)] })));
    r.m.clear();
    r.m.takeHookEvents();
  }
  return out;
}
/** くじを いつも 雪に する（pair・onna・jijii の 重みも 指定） */
function onlyYuki<T>(w: Partial<Band>, f: () => T): T {
  const chance = EVERYWHERE_SPAWN.chance;
  const before = { ...yukiBand() };
  EVERYWHERE_SPAWN.chance = 0;
  Object.assign(yukiBand(), { from: 0, to: 1, ...w });
  try {
    return f();
  } finally {
    EVERYWHERE_SPAWN.chance = chance;
    Object.assign(yukiBand(), before);
  }
}

describe('AC25: 出方', () => {
  it('表: 0.10 以上 0.20 未満・ペア 8・雪女 1・雪じじい 1', () => {
    expect(yukiBand()).toEqual({ from: 0.1, to: 0.2, pair: 8, onna: 1, jijii: 1 });
  });
  it('10,000 回（夜の 外）: のっぺら 10・雪 10・一反木綿 5・いつも 75。雪の 中は 80・10・10', { timeout: 60_000 }, () => {
    const rounds = collect(auto(), 10_000);
    expect(rounds).toHaveLength(10_000);
    const rate = (p: (r: Spawned[]) => boolean) => rounds.filter(p).length / rounds.length;
    const yuki = rounds.filter((r) => r.some((s) => isYuki(s.kind)));
    expect(Math.abs(rate((r) => r.some((s) => isNoppera(s.kind))) - 0.1)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(yuki.length / rounds.length - 0.1)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(rate((r) => r.some((s) => s.kind === 'ittan_momen')) - 0.05)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(rate((r) => !r.some((s) => isYuki(s.kind) || isNoppera(s.kind) || s.kind === 'ittan_momen')) - 0.75)).toBeLessThanOrEqual(0.015);
    const share = (p: (r: Spawned[]) => boolean) => yuki.filter(p).length / yuki.length;
    expect(Math.abs(share((r) => r.length === 2) - 0.8)).toBeLessThanOrEqual(0.04);
    expect(Math.abs(share((r) => r.length === 1 && r[0]!.kind === ONNA_K) - 0.1)).toBeLessThanOrEqual(0.04);
    expect(Math.abs(share((r) => r.length === 1 && r[0]!.kind === JIJII) - 0.1)).toBeLessThanOrEqual(0.04);
  });
  it('12 の 国 すべてと 地下で 出る', { timeout: 60_000 }, () => {
    for (const c of COUNTRY_KINDS) expect(collect(auto({ extra: { countryOf: () => c } }), 150).some((r) => r.some((s) => isYuki(s.kind))), c).toBe(true);
    const w = flatWorld(128, 64);
    w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
    expect(collect(auto({ phase: 'day', world: w, extra: { groundY: () => 100 } }), 300).some((r) => r.some((s) => isYuki(s.kind)))).toBe(true);
  });
  it('水の 列には 入れない・重みが 全部 0 なら 外れ', () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET - 4, 0, 127, FEET - 1, 63, 'water');
    onlyYuki({}, () => {
      const list = collect(auto({ world: w, phase: 'day', extra: { countryOf: () => 'sunahama' } }), 30);
      expect(list.length).toBeGreaterThan(0);
      expect(list.flat().filter((s) => isYuki(s.kind))).toEqual([]);
      const off = auto();
      off.m.config.yokaiWeights[ONNA_K] = 0;
      off.m.config.yokaiWeights[JIJII] = 0;
      expect(collect(off, 100).flat().filter((s) => isYuki(s.kind))).toEqual([]);
    });
  });
});

describe('AC26: ほかの 出方を かえない', () => {
  it('雪の 2 人の 重みを 0 に した ときと、雪で ない 回は 種類・場所・向きが 同じ', () => {
    const base = auto();
    base.m.config.yokaiWeights[ONNA_K] = 0;
    base.m.config.yokaiWeights[JIJII] = 0;
    const before = collect(base, 600);
    const now = collect(auto(), 600);
    let yuki = 0;
    now.forEach((r, i) => {
      if (r.some((s) => isYuki(s.kind))) yuki++;
      else expect(r.map((s) => [s.kind, ...s.at]), `${i} 回目`).toEqual(before[i]!.map((s) => [s.kind, ...s.at]));
    });
    expect(yuki).toBeGreaterThan(0);
  });
});

describe('AC27: 空きが 1 つ', () => {
  const scenes = {
    地上: () => ({ r: auto(), max: 3 }),
    地下: () => {
      const w = flatWorld(128, 64);
      w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
      return { r: auto({ phase: 'day', world: w, extra: { groundY: () => 100 } }), max: 3 };
    },
    '2 人': () => {
      const p2 = { position: { x: 30.5, y: FEET, z: 32.5 }, targetable: true, hurt: () => true };
      return { r: auto({ extra: { partner: () => p2 } }), max: 5 };
    },
  };
  for (const [name, make] of Object.entries(scenes)) {
    it(`${name}: ペアの あとも 上限を こえず、空きが 1 つでは もとの 妖怪`, () => {
      onlyYuki({ pair: 1, onna: 0, jijii: 0 }, () => {
        const { r, max } = make();
        r.step(600);
        const list = r.m.list();
        expect(list).toHaveLength(max);
        expect(list.filter((e) => isYuki(e.kind))).toHaveLength(max - 1);
      });
    });
  }
});

describe('AC28: ペアの 場所', () => {
  it('2〜3 ブロック・高さの 差 1 以下・M が 同じ。雪じじいが 先', () => {
    onlyYuki({ pair: 1, onna: 0, jijii: 0 }, () => {
      const rounds = collect(auto(), 200);
      for (const r of rounds) {
        expect(r.map((s) => s.kind)).toEqual([JIJII, ONNA_K]);
        const [a, b] = r;
        const d = Math.hypot(a!.at[0]! - b!.at[0]!, a!.at[2]! - b!.at[2]!);
        expect(d).toBeGreaterThanOrEqual(1.99);
        expect(d).toBeLessThanOrEqual(3.01);
        expect(Math.abs(a!.at[1]! - b!.at[1]!)).toBeLessThanOrEqual(1);
        expect(b!.m).toBe(a!.m);
      }
    });
  });
  it('雪女の 場所が ない 所では もとの 妖怪が 1 体', () => {
    onlyYuki({ pair: 1, onna: 0, jijii: 0 }, () => {
      // 出て よい 所は 8 ブロックおきの 1 マスだけ
      const only = auto({ extra: { canSpawnAt: (x, z) => Math.floor(x) % 8 === 0 && Math.floor(z) % 8 === 0 } });
      const rounds = collect(only, 30);
      expect(rounds.length).toBeGreaterThan(0);
      for (const r of rounds) {
        expect(r).toHaveLength(1);
        expect(isYuki(r[0]!.kind)).toBe(false);
      }
    });
  });
});

describe('AC29: 二つ名', () => {
  function withChances<T>(c: { oyabun: number; taisho: number; nushi: number }, f: () => T): T {
    const before = [TITLE_RULES.oyabun.chance, TITLE_RULES.taisho.chance, TITLE_RULES.nushi.chance];
    [TITLE_RULES.oyabun.chance, TITLE_RULES.taisho.chance, TITLE_RULES.nushi.chance] = [c.oyabun, c.taisho, c.nushi];
    try {
      return f();
    } finally {
      [TITLE_RULES.oyabun.chance, TITLE_RULES.taisho.chance, TITLE_RULES.nushi.chance] = before as [number, number, number];
    }
  }
  const pairs = (n: number) => onlyYuki({ pair: 1, onna: 0, jijii: 0 }, () => collect(auto(), n));
  it('別々に ひく（片方だけ おやぶん の ペアも ある）', () => {
    const rounds = withChances({ oyabun: 0.5, taisho: 0, nushi: 0 }, () => pairs(100));
    for (const [a, b] of [
      ['oyabun', 'none'],
      ['none', 'oyabun'],
      ['oyabun', 'oyabun'],
    ])
      expect(rounds.some((r) => r.length === 2 && r[0]!.title === a && r[1]!.title === b), `${a}+${b}`).toBe(true);
  });
  it('たいしょう・ヌシは 合わせて 1 体まで（雪じじいが 先に ひく）', () => {
    for (const r of withChances({ oyabun: 0, taisho: 1, nushi: 0 }, () => pairs(20))) expect(r.map((s) => s.title)).toEqual(['taisho', 'none']);
    for (const r of withChances({ oyabun: 0, taisho: 0.5, nushi: 0.5 }, () => pairs(100))) expect(r.filter((s) => isBigTitle(s.title))).toHaveLength(1);
  });
});

describe('AC30: ようかいダマ', () => {
  it.each([JIJII, ONNA_K])('%s: 3〜7 の 5 つが 全部 出る。二つ名は 10・20・40', (kind) => {
    const s = new DamaService({ joined: () => true }, 11);
    const got = Array.from({ length: 1000 }, (_, i) => s.fromYokai({ id: i + 1, kind, title: 'none', hit1: true, hit2: false }));
    expect([...new Set(got)].sort()).toEqual([3, 4, 5, 6, 7]);
    for (const t of ['oyabun', 'taisho', 'nushi'] as const) expect(s.fromYokai({ id: 9000, kind, title: t, hit1: true, hit2: false })).toBe(DAMA.title[t]);
  });
});
