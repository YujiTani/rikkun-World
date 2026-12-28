import { describe, expect, it } from 'vitest';
import type { DayPhase, YokaiKind, YokaiTitle } from '../../contracts';
import { DamaService } from '../../dama/dama';
import { DAMA } from '../../dama/damaTuning';
import { YOKAI_IDS } from '../../content/yokai/ids';
import { COUNTRY_KINDS } from '../../world/gen/biome';
import { EVERYWHERE_SPAWN, rollEverywhere } from '../everywhere';
import { KIND_AI } from './config';
import { createRng } from '../../world/gen/random';
import { createYokaiConfig } from './config';
import { FEET, KAZEKIRI, KIND, NOPPERA_KINDS, OOWARAJI, flatWorld, isNoppera, rig } from './nopperaTestKit';
import type { YokaiManagerOptions } from './managerTypes';

/** NOPPERA-1 §4.6・§4.7（PR1・PR3）: AC19・20・21・23・24 */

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
  at: number[];
}
/** 1 体 出るたびに 消して、count 体 ぶん 集める */
function collect(r: ReturnType<typeof auto>, count: number): Spawned[] {
  const out: Spawned[] = [];
  const num = (v: number) => Math.round(v * 1000) / 1000;
  for (let i = 0; i < count * 30 && out.length < count; i++) {
    r.m.update(1 / 60);
    const e = r.m.list()[0];
    if (e) out.push({ kind: e.kind, title: e.title, at: [num(e.position.x), num(e.position.y), num(e.position.z), num(e.yawDeg)] });
    r.m.clear();
    r.m.takeHookEvents();
  }
  return out;
}
const rate = (list: Spawned[]) => list.filter((s) => isNoppera(s.kind)).length / list.length;

describe('AC19: どこの国でも 10%', () => {
  it('出方の 表: 3 種 あわせて 10%、つるつる 6・かぜきり 2・大わらじ 2', () => {
    expect(EVERYWHERE_SPAWN.chance).toBe(0.1);
    expect(NOPPERA_KINDS.map((k) => EVERYWHERE_SPAWN.weights[k])).toEqual([6, 2, 2]);
  });

  it('くじ 10 万回: のっぺら小僧 10%（±0.5）。中は 60%・20%・20%（±2）', () => {
    const rng = createRng(3);
    const scale = createYokaiConfig().yokaiWeights;
    const got: YokaiKind[] = [];
    for (let i = 0; i < 100_000; i++) {
      const k = rollEverywhere(scale, rng);
      if (k && isNoppera(k)) got.push(k);
    }
    expect(Math.abs(got.length / 100_000 - 0.1)).toBeLessThanOrEqual(0.005);
    NOPPERA_KINDS.forEach((k, i) => expect(Math.abs(got.filter((x) => x === k).length / got.length - [0.6, 0.2, 0.2][i]!), k).toBeLessThanOrEqual(0.02));
  });

  it('陸の 妖怪が 10,000 回 出ると のっぺら小僧が 10%（±1）', { timeout: 60_000 }, () => {
    const list = collect(auto(), 10_000);
    expect(list).toHaveLength(10_000);
    expect(rate(list)).toBeGreaterThanOrEqual(0.09);
    expect(rate(list)).toBeLessThanOrEqual(0.11);
  });

  it('12 の 国 すべてで 出る', { timeout: 60_000 }, () => {
    for (const c of COUNTRY_KINDS) {
      const list = collect(auto({ extra: { countryOf: () => c } }), 150);
      expect(list.some((s) => isNoppera(s.kind)), c).toBe(true);
    }
  });

  it('地下（屋根の下・ひる）でも 出る', () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
    const list = collect(auto({ phase: 'day', world: w, extra: { groundY: () => 100 } }), 300);
    expect(list.some((s) => isNoppera(s.kind))).toBe(true);
  });

  it('水の 列には くじを 使わない（うみでは タコはちまき だけ）', () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET - 4, 0, 127, FEET - 1, 63, 'water');
    const before = EVERYWHERE_SPAWN.chance;
    EVERYWHERE_SPAWN.chance = 1;
    try {
      const list = collect(auto({ world: w, phase: 'day', extra: { countryOf: () => 'sunahama' } }), 30);
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((s) => s.kind))).toEqual(new Set(['tako_hachimaki']));
    } finally {
      EVERYWHERE_SPAWN.chance = before;
    }
  });

  it('出やすさの倍率が 0 なら くじは いつも 外れ', () => {
    const r = auto();
    for (const k of NOPPERA_KINDS) r.m.config.yokaiWeights[k] = 0;
    expect(collect(r, 500).filter((s) => isNoppera(s.kind))).toHaveLength(0);
  });
});

describe('AC20: くじに 外れた ときは 今と 同じ', () => {
  it('実装の 前に とった 出現の 列（__fixtures__/noppera-before.json）と、場所・向き・二つ名が 全部 同じ。種類も 外れた 回は 同じ', async () => {
    const before = (await import('./__fixtures__/noppera-before.json')).default as Spawned[];
    const r = auto();
    for (const k of ['yuki_jijii', 'yuki_onna']) (r.m.config.yokaiWeights as Record<string, number>)[k] = 0; // YUKI-1: 雪の くじ（10%）は 外す（yukiSpawn.test.ts の AC26 が 見る）
    r.m.config.yokaiWeights.ittan_momen = 0; // MOMEN-1: この 列は 一反木綿の くじが なかった ときの もの（くじの 外れ・当たりの 回は momenSpawn.test.ts）
    const now = collect(r, before.length);
    expect(now.map((s) => [s.title, ...s.at])).toEqual(before.map((s) => [s.title, ...s.at]));
    expect(now.map((s, i) => (isNoppera(s.kind) ? before[i]!.kind : s.kind))).toEqual(before.map((s) => s.kind));
    expect(now.filter((s) => isNoppera(s.kind)).length, 'この 列の 中で くじに 当たる').toBeGreaterThan(0);
  });

  it('spawnWeights の のっぺら小僧の 重みは どの国でも 0（国の表には 足さない）', () => {
    for (const c of COUNTRY_KINDS) {
      const w = rig({ extra: { countryOf: () => c } }).m.spawnWeights(0, 0).weights;
      for (const k of NOPPERA_KINDS) expect(w[k], `${c} ${k}`).toBe(0);
      for (const k of YOKAI_IDS) expect(w[k] ?? 0, `${c} ${k}`).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('AC21: 同時の 数・入らない 場所', () => {
  const forced = <T>(f: () => T): T => {
    const before = EVERYWHERE_SPAWN.chance;
    EVERYWHERE_SPAWN.chance = 1;
    try {
      return f();
    } finally {
      EVERYWHERE_SPAWN.chance = before;
    }
  };

  it('いつも 当たる ことに しても 地上 3・2 人で 世界 5 を こえない', () => {
    forced(() => {
      const one = auto();
      one.step(600);
      expect(one.m.list().filter((e) => isNoppera(e.kind))).toHaveLength(3);
      const p2 = { position: { x: 30.5, y: FEET, z: 32.5 }, targetable: true, hurt: () => true };
      const two = auto({ extra: { partner: () => p2 } });
      two.step(600);
      expect(two.m.list().length).toBe(two.m.config.yokaiMaxTotal);
    });
  });

  it('地下も 3 まで', () => {
    forced(() => {
      const w = flatWorld(128, 64);
      w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
      const r = auto({ phase: 'day', world: w, extra: { groundY: () => 100 } });
      r.step(600);
      expect(r.m.list()).toHaveLength(r.m.config.yokaiMaxUnder);
    });
  });

  it.each(NOPPERA_KINDS)('えらんだ 体（%s）が 入らない 場所では もとの 妖怪が 出る', (picked) => {
    forced(() => {
      const height = KIND_AI[picked].height;
      // 天井の 下（地下・ひる）だけに 出る 条件。天井の 上は 明るいので 出ない
      const cave = () => {
        const w = flatWorld(128, 64);
        w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
        const r = auto({ world: w, phase: 'day', extra: { groundY: () => 100 } });
        for (const k of NOPPERA_KINDS) if (k !== picked) r.m.config.yokaiWeights[k] = 0;
        return collect(r, 100);
      };
      KIND_AI[picked].height = 20; // 天井に つかえる 大きさに して みる
      try {
        const list = cave();
        expect(list).toHaveLength(100);
        expect(list.filter((s) => s.kind === picked)).toHaveLength(0);
      } finally {
        KIND_AI[picked].height = height;
      }
      expect(cave().some((s) => s.kind === picked), '高さを 戻すと 同じ 条件で 出る').toBe(true);
    });
  });
});

/** ai なしで 出して すぐ たおす */
function kill(r: ReturnType<typeof rig>, kind: YokaiKind, title: YokaiTitle = 'none'): void {
  const id = r.m.spawn(kind, 40.5, FEET, 40.5, { ai: false, title, m: 1 });
  r.m.damage(id, 9999, { x: 39, y: FEET, z: 40.5 });
  r.step(130);
}

describe('AC23: ようかいダマ 3〜7', () => {
  const dama = (kind: YokaiKind, title: YokaiTitle, ids: number): number[] => {
    const s = new DamaService({ joined: () => true }, 11);
    return Array.from({ length: ids }, (_, i) => s.fromYokai({ id: i + 1, kind, title, hit1: true, hit2: false }));
  };
  it.each([KAZEKIRI, OOWARAJI])('%s も 3〜7（二つ名は 10・20・40）', (k) => {
    expect([...new Set(dama(k, 'none', 1000))].sort()).toEqual([3, 4, 5, 6, 7]);
    for (const t of ['oyabun', 'taisho', 'nushi'] as const) expect(dama(k, t, 1)).toEqual([DAMA.title[t]]);
  });
  it('1,000 回で 3〜7 だけが 出て、5 つの 数が 同じ わりあい', () => {
    const got = dama(KIND, 'none', 1000);
    expect([...new Set(got)].sort()).toEqual([3, 4, 5, 6, 7]);
    for (let v = 3; v <= 7; v++) expect(Math.abs(got.filter((x) => x === v).length / 1000 - 0.2), `${v}`).toBeLessThan(0.05);
  });
  it('二つ名は 今の 表（10・20・40）、ほかの 妖怪は 1〜3 の まま', () => {
    for (const t of ['oyabun', 'taisho', 'nushi'] as const) expect(dama(KIND, t, 3)).toEqual([DAMA.title[t], DAMA.title[t], DAMA.title[t]]);
    expect([...new Set(dama('karakasa', 'none', 500))].sort()).toEqual([1, 2, 3]);
    expect([DAMA.title.oyabun, DAMA.title.taisho, DAMA.title.nushi]).toEqual([10, 20, 40]);
  });
});

describe('AC24: わらじを 落とす', () => {
  it('二つ名なしを たおすと わらじ ちょうど 1 足。ほかの 落とし物は はやてわらじ だけ（100 回）', () => {
    const r = rig();
    for (let i = 0; i < 100; i++) {
      r.scattered.length = 0;
      kill(r, KIND);
      expect(r.scattered.filter((s) => (s.item as string) !== 'hayate_waraji'), `${i}`).toEqual([{ item: 'waraji', count: 1 }]);
    }
  });
  it('二つ名は 表を 2・3・4 回 ひく', () => {
    const r = rig();
    for (const [t, n] of [['oyabun', 2], ['taisho', 3]] as const) {
      r.scattered.length = 0;
      kill(r, KIND, t);
      expect(r.scattered.filter((s) => s.item === 'waraji')).toHaveLength(n);
    }
    r.scattered.length = 0;
    kill(r, KIND, 'nushi');
    expect(r.scattered.filter((s) => s.item === 'waraji')).toHaveLength(4);
  });
});
