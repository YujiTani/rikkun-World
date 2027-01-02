import { Mesh, MeshBasicMaterial, type Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { DayPhase, YokaiKind, YokaiTitle } from '../../contracts';
import { COUNTRY_KINDS, countryAt } from '../../world/gen/biome';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { YAKATA_TABLE, ZONE_LIST } from '../../world/gen/mineYakataConfig';
import { foesOf } from '../../world/gen/mineYakataPlan';
import type { Yakata } from '../../world/gen/mineYakataTypes';
import { stageTextures } from '../models/ittan_momenParts';
import { EVERYWHERE_SPAWN } from '../everywhere';
import { KIND_AI } from './config';
import { FEET, KIND, flatWorld, momenDay, rig, withDay } from './momenTestKit';
import { isNoppera } from './nopperaTestKit';
import type { YokaiManagerOptions } from './managerTypes';
import { SOAR_TUNING } from './soarTuning';

/** MOMEN-1 §4.2（PR1）: AC10・11・14（落とし物）・81 */

const UP = SOAR_TUNING.circleHeight;
/** 出る 高さの「床 ＋ 4」（仕様 §4.2） */
const FLOOR_GAP = SOAR_TUNING.minGroundGap;

interface Opts {
  seed?: number;
  phase?: DayPhase;
  world?: ReturnType<typeof flatWorld>;
  playerY?: number;
  extra?: Partial<YokaiManagerOptions>;
}
function auto(o: Opts = {}) {
  const r = rig({ seed: o.seed ?? 7, phase: o.phase ?? 'night', world: o.world ?? flatWorld(128, 64), player: { x: 64.5, y: o.playerY ?? FEET, z: 32.5 }, extra: o.extra });
  r.m.config.yokaiAutoSpawn = true;
  r.m.config.yokaiSpawnInterval = 1;
  r.m.config.yokaiSpawnIntervalUnder = 1;
  return r;
}

interface Spawned {
  kind: YokaiKind;
  title: YokaiTitle;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** 1 体 出るたびに 消して、count 体 ぶん 集める（毎回「ほかに いない」） */
function collect(r: ReturnType<typeof auto>, count: number): Spawned[] {
  const out: Spawned[] = [];
  const num = (v: number) => Math.round(v * 1000) / 1000;
  for (let i = 0; i < count * 30 && out.length < count; i++) {
    r.m.update(1 / 60);
    const events = r.m.takeHookEvents();
    const e = r.m.list()[0];
    if (!e) continue;
    const ev = events.find((v) => v.type === 'spawn') as { position: { x: number; y: number; z: number } } | undefined;
    if (ev) out.push({ kind: e.kind, title: e.title, x: num(ev.position.x), y: num(ev.position.y), z: num(ev.position.z), yaw: num(e.yawDeg) });
    r.m.clear();
    r.m.takeHookEvents();
  }
  return out;
}
const rate = (list: Spawned[], kind: YokaiKind) => list.filter((s) => s.kind === kind).length / list.length;
const count = (list: Spawned[], kind: YokaiKind = KIND) => list.filter((s) => s.kind === kind).length;

/** くじを「いつも 一反木綿」に して f を 回す */
function forced<T>(f: () => T): T {
  const chance = EVERYWHERE_SPAWN.chance;
  const band = EVERYWHERE_SPAWN.bands[KIND]!;
  const { from, to } = band;
  EVERYWHERE_SPAWN.chance = 0;
  band.from = 0;
  band.to = 1;
  // YUKI-1: 雪の はば（0.10〜0.20）も 外す
  const yuki = (EVERYWHERE_SPAWN as unknown as { yuki?: { from: number; to: number } }).yuki;
  const was = yuki && { from: yuki.from, to: yuki.to };
  if (yuki) Object.assign(yuki, { from: 0, to: 0 });
  // 昼の くじも いつも 当てる（地下・屋根の 下の 0 回が、くじの 外れで 通らない ように）
  const day = momenDay();
  const dayWas = day && { intervalSteps: day.intervalSteps, chance: day.chance };
  if (day) Object.assign(day, { intervalSteps: 1, chance: 1 });
  try {
    return f();
  } finally {
    if (day) Object.assign(day, dayWas);
    if (yuki) Object.assign(yuki, was);
    EVERYWHERE_SPAWN.chance = chance;
    band.from = from;
    band.to = to;
  }
}

function clothMaps(r: ReturnType<typeof rig>, id: number): Texture[] {
  const maps: Texture[] = [];
  r.m.modelOf(id)?.root.traverse((obj) => {
    if (obj instanceof Mesh && obj.material instanceof MeshBasicMaterial && obj.material.map) {
      maps.push(obj.material.map);
    }
  });
  return maps;
}

describe('凧で 呼んだ 一反木綿の 姿', () => {
  it.each(['dawn', 'day', 'dusk', 'night'] as const)('%s に 出た 瞬間の 布と 顔', (phase) => {
    const r = rig({ phase });
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
    const id = r.m.list()[0]!.id;
    const daylight = phase !== 'night';
    const stage = r.m.paletteInfo(id)!.stage;
    expect(clothMaps(r, id)).toContain(stageTextures(null, daylight)[stage]);
    expect(clothMaps(r, id)).toContain(stageTextures(daylight ? 'day' : 'night', daylight)[stage]);
  });

  it('同じ 個体が 夜明けに 白くなり、夜に 夜の 姿に 戻る', () => {
    const r = rig();
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
    const id = r.m.list()[0]!.id;
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      r.clock.phase = phase;
      r.step();
      const daylight = phase !== 'night';
      const stage = r.m.paletteInfo(id)!.stage;
      expect(clothMaps(r, id), phase).toContain(stageTextures(daylight ? 'day' : 'night', daylight)[stage]);
    }
  });
});

describe('AC10: 夜の 出方', () => {
  it('表: くじの 数 r が 0.20 以上 0.25 未満 なら 一反木綿。のっぺら小僧は 0.10 未満の まま', () => {
    expect(EVERYWHERE_SPAWN.chance).toBe(0.1);
    expect(EVERYWHERE_SPAWN.bands[KIND]).toEqual({ from: 0.2, to: 0.25 });
    expect(EVERYWHERE_SPAWN.weights[KIND] ?? 0).toBe(0);
  });

  // CI の 1 本 5 秒に 合わせて、シードを かえて 2,500 回 × 8 本に 分ける
  const all: Spawned[] = [];
  for (let n = 0; n < 8; n++) {
    it(`夜の くじを 集める ${n + 1}/8（2,500 回）`, () => {
      const list = collect(auto({ seed: 100 + n }), 2500);
      expect(list).toHaveLength(2500);
      expect(count(list), 'この 回でも 一反木綿が 出る').toBeGreaterThan(0);
      all.push(...list);
    });
  }
  it('20,000 回で 一反木綿 5%（±0.6）・のっぺら小僧 10%（±0.6）', () => {
    expect(all).toHaveLength(20_000);
    expect(rate(all, KIND)).toBeGreaterThanOrEqual(0.044);
    expect(rate(all, KIND)).toBeLessThanOrEqual(0.056);
    expect((all.filter((s) => isNoppera(s.kind)).length / all.length)).toBeGreaterThanOrEqual(0.094);
    expect((all.filter((s) => isNoppera(s.kind)).length / all.length)).toBeLessThanOrEqual(0.106);
  });

  it('くじは 1 回の 場面に 1 回だけ: のっぺら小僧の 当たる 回が、一反木綿を 足す 前に とった 列と 同じ', async () => {
    const before = (await import('./__fixtures__/momen-noppera-hits.json')).default as { count: number; hits: number[] };
    const list = collect(auto(), before.count);
    expect(count(list), 'この 列で 一反木綿も 出る').toBeGreaterThan(0);
    expect(list.flatMap((s, i) => (isNoppera(s.kind) ? [i] : []))).toEqual(before.hits);
  });

  it('重み 0 と 1 で くらべる: ちがうのは 一反木綿の 回だけ。その 回も 場所・向き・二つ名は 同じ', () => {
    const off = auto();
    off.m.config.yokaiWeights[KIND] = 0;
    const a = collect(off, 2000);
    const b = collect(auto(), 2000);
    expect(count(a), '重み 0 なら 出ない').toBe(0);
    expect(count(b)).toBeGreaterThan(0);
    b.forEach((s, i) => {
      const t = a[i]!;
      if (s.kind !== KIND) expect(s, `${i}`).toEqual(t);
      else {
        expect([s.title, s.x, s.z, s.yaw], `${i}`).toEqual([t.title, t.x, t.z, t.yaw]);
        expect(isNoppera(t.kind), `${i}: のっぺら小僧の 回は とらない`).toBe(false);
      }
    });
  });

  it('12 の 国 すべてで 出る', () => {
    forced(() => {
      for (const c of COUNTRY_KINDS) {
        const list = collect(auto({ extra: { countryOf: () => c } }), 10);
        expect(count(list), c).toBe(10);
      }
    });
  });

  it('地下（屋根の下・ひる）では 0 回で、もとの 妖怪が 出る', () => {
    forced(() => {
      const w = flatWorld(128, 64);
      w.fill(0, FEET + 5, 0, 127, FEET + 5, 63, 'stone');
      const list = collect(auto({ phase: 'day', world: w, extra: { groundY: () => 100 } }), 100);
      expect(list).toHaveLength(100);
      expect(count(list)).toBe(0);
    });
  });

  it('よるでも 高い 屋根の 下（空が 見えない）は 0 回で、もとの 妖怪が 出る', () => {
    forced(() => {
      const w = flatWorld(128, 64);
      w.fill(0, FEET + 25, 0, 127, FEET + 25, 63, 'stone');
      const list = collect(auto({ world: w }), 100);
      expect(list).toHaveLength(100);
      expect(count(list)).toBe(0);
    });
  });

  it('体が 入らない 高さ（すきまだらけの 梁）では もとの 妖怪が 出る', () => {
    forced(() => {
      const w = flatWorld(128, 64);
      // 体の はば 1.0 は どこに 置いても 奇数の x の 列に かかる
      for (let x = 1; x < 128; x += 2) w.fill(x, FEET + UP, 0, x, FEET + UP, 63, 'stone');
      expect(KIND_AI[KIND].radius).toBe(0.5);
      const list = collect(auto({ world: w }), 100);
      expect(list).toHaveLength(100);
      expect(count(list)).toBe(0);
    });
  });

  it('ひるは 屋外の 低い 所に 一反木綿だけ 自然に 出る（昼の くわしい 確かめは momenDay.test.ts）', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const list = collect(auto({ phase: 'day' }), 10);
      expect(list).toHaveLength(10);
      for (const e of list) {
        expect(e.kind).toBe(KIND);
        expect(e.y).toBeCloseTo(FEET + momenDay()!.height, 3);
      }
    });
  });

  it('出る 高さ: 床 ＋ 4 と プレイヤーの 足 ＋ 12 の 高い方', () => {
    forced(() => {
      const flat = collect(auto(), 20);
      for (const s of flat) expect(s.y).toBeCloseTo(FEET + UP, 3);
      const high = collect(auto({ playerY: FEET + 5 }), 20);
      for (const s of high) expect(s.y).toBeCloseTo(FEET + 5 + UP, 3);
      // プレイヤーは くぼ地、まわりは 15 高い 台地 → 床 ＋ 4 の ほうが 高い
      const w = flatWorld(128, 64);
      w.fill(0, FEET, 0, 127, FEET + 14, 63, 'stone');
      w.fill(58, FEET, 26, 70, FEET + 14, 38, 'air');
      const r = auto({ world: w });
      r.m.config.yokaiSpawnHeight = 20;
      const list = collect(r, 20);
      expect(list).toHaveLength(20);
      for (const s of list) expect(s.y).toBeCloseTo(FEET + 15 + FLOOR_GAP, 3);
    });
  });
});

describe('AC11: 数の 上限', () => {
  const alive = (r: ReturnType<typeof rig>) => r.m.list().filter((e) => e.state !== 'dying' && e.state !== 'leaving');

  it('いつも 当たる ことに しても 世界に 1 体まで。上限（地上 3）を こえない', () => {
    forced(() => {
      const r = auto();
      let max = 0;
      for (let i = 0; i < 600; i++) {
        r.step(1);
        expect(alive(r).filter((e) => e.kind === KIND).length, `${i}`).toBeLessThanOrEqual(1);
        max = Math.max(max, alive(r).length);
      }
      expect(r.m.list().filter((e) => e.kind === KIND)).toHaveLength(1);
      expect(max, 'ほかの 妖怪は 上限まで 出る').toBe(r.m.config.yokaiMax);
    });
  });

  it('2 人でも 一反木綿は 1 体・世界で 5 まで', () => {
    forced(() => {
      const p2 = { position: { x: 30.5, y: FEET, z: 32.5 }, targetable: true, hurt: () => true };
      const r = auto({ extra: { partner: () => p2 } });
      let max = 0;
      for (let i = 0; i < 600; i++) {
        r.step(1);
        expect(alive(r).filter((e) => e.kind === KIND).length, `${i}`).toBeLessThanOrEqual(1);
        max = Math.max(max, alive(r).length);
      }
      expect(max).toBe(r.m.config.yokaiMaxTotal);
    });
  });
});

describe('AC81: 妖怪の やかた', () => {
  it('国の表の 重みは 12 の 国で 0。くじが いつも 当たっても、20 の やかたの 7 ひきに いない', () => {
    for (const c of COUNTRY_KINDS) expect(COUNTRY_TABLE.find((r) => r.kind === c)?.yokai[KIND] ?? 0, c).toBe(0);
    forced(() => {
      const seed = 7;
      const each = YAKATA_TABLE.oyabun + YAKATA_TABLE.taisho;
      const countries = new Set<string>();
      for (let i = 0; i < 20; i++) {
        // 7 ひきは 区画の id と 大広間の まん中の 国で きまる（地形は 作らない）
        const x = (i - 10) * 3000;
        const z = (((i * 7) % 20) - 10) * 3000;
        const spawns = Array.from({ length: each }, (_, k) => ({ at: { x: x + k, y: 0, z }, zone: ZONE_LIST[k % ZONE_LIST.length]! }));
        const yakata = { id: `r${i}_${i * 3}`, hall: { x0: x, x1: x + 8, z0: z, z1: z + 8 }, spawns } as unknown as Yakata;
        const foes = foesOf(seed, yakata);
        expect(foes).toHaveLength(each);
        expect(foes.filter((q) => q.kind === KIND), `${i}`).toEqual([]);
        countries.add(countryAt(seed, x + 4, z + 4).kind);
      }
      expect(countries.size, 'いろいろな 国の やかた').toBeGreaterThan(3);
    });
  });
});

describe('AC14: ぬの', () => {
  // CI の 1 本 5 秒に 合わせて 1,000 回 × 10 本に 分ける（乱数は 1 つの 世界で つづける）
  const r = rig();
  const n = [0, 0, 0, 0];
  for (let part = 0; part < 10; part++) {
    it(`落とし物を 集める ${part + 1}/10（1,000 回）`, () => {
      for (let i = 0; i < 1000; i++) {
        r.scattered.length = 0;
        const id = r.m.spawn(KIND, 40.5, FEET, 40.5, { ai: false, title: 'none', m: 1 });
        r.m.damage(id, 9999, { x: 39, y: FEET, z: 40.5 });
        expect(r.scattered.length).toBeLessThanOrEqual(1);
        const s = r.scattered[0];
        if (s) expect(s.item).toBe('cloth');
        n[s?.count ?? 0]!++;
        r.m.clear();
        r.m.takeHookEvents();
      }
    });
  }
  it('10,000 回で ぬの 70%（±1.5）、1〜3 こ。ほかの 落とし物は なし', () => {
    expect(n[0]! + n[1]! + n[2]! + n[3]!).toBe(10_000);
    const got = n[1]! + n[2]! + n[3]!;
    expect(got / 10_000).toBeGreaterThanOrEqual(0.685);
    expect(got / 10_000).toBeLessThanOrEqual(0.715);
    for (const c of [1, 2, 3]) expect(Math.abs(n[c]! / got - 1 / 3), `${c} こ`).toBeLessThan(0.03);
  });
});
