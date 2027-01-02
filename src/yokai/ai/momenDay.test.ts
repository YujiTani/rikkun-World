import { describe, expect, it } from 'vitest';
import type { DayPhase, Vec3 } from '../../contracts';
import { CENTER, FEET, KIND, attackFrom, flat, flatWorld, momenDay, rig, stepUntil, until, withDay, type Rig } from './momenTestKit';
import type { YokaiManagerOptions } from './managerTypes';
import { SOAR_TUNING as T } from './soarTuning';

/**
 * MOMEN-1 段階 1: 昼の 一反木綿は おとなしい（docs/design/MOMEN-1.md §4.2・AC12・17・19・20・84・85。
 * 決定 2027-01-02。約束は docs/tickets/MOMEN-1-contract.md「段階 1」）。
 * 下の 数は 決定の 値。表 `MOMEN_DAY` と 合う ことは 1 本目で 見る。
 */
const LOW = 3;
const BOB = 0.5;
const CHANGE = 180;
const LONELY = 18_000;

const height = (r: Rig, id: number) => r.info(id).position.y - FEET;
const present = (r: Rig, id: number) => r.m.list().some((e) => e.id === id && e.state !== 'dying' && e.state !== 'leaving');
const ATTACKS = ['windup', 'dive', 'overshoot', 'recover'];
const attacking = (r: Rig, id: number) => r.info(id).state === 'attack' || ATTACKS.includes(r.phase(id)!);
const ended = (r: Rig) => r.m.takeHookEvents().filter((e) => e.type === 'leave' || e.type === 'defeat' || e.type === 'drop');

/** 昼の 子を よこ d に 手で 出す */
function dayChild(d = 8, o: { wander?: boolean; seed?: number } = {}) {
  const r = rig({ phase: 'day', seed: o.seed });
  r.m.config.yokaiWander = o.wander ?? false;
  const id = r.spawn(d, LOW);
  return { r, id };
}

describe('昼の 数の 表（MOMEN_DAY）', () => {
  it('決定の 値', () => {
    expect(momenDay()).toEqual({
      intervalSteps: 600,
      chance: 0.01,
      minDist: 12,
      maxDist: 28,
      height: LOW,
      bob: BOB,
      speed: 1.5,
      fleeDistance: 5,
      changeSteps: CHANGE,
      lonelyRange: 24,
      lonelySteps: LONELY,
    });
  });
});

describe('昼は 高さ 3 を ふわふわ。おそわない（AC85）', () => {
  it('高さ 3（±0.5）・速さ 1.5 まで で 動き、攻撃を 始めない', () => {
    const { r, id } = dayChild(8, { wander: true });
    let prev: Vec3 = { ...r.info(id).position };
    let path = 0;
    for (let i = 0; i < 1800; i++) {
      r.step(1);
      expect(attacking(r, id), `${i}`).toBe(false);
      expect(Math.abs(height(r, id) - LOW), `${i}: 高さ`).toBeLessThanOrEqual(BOB + 0.01);
      const p = r.info(id).position;
      const v = flat(p, prev);
      expect(v, `${i}: 速さ`).toBeLessThanOrEqual((1.5 / 60) * 1.05);
      path += v;
      prev = { ...p };
    }
    expect(path, 'ふわふわ 動く').toBeGreaterThan(3);
    expect(r.hits).toEqual([]);
  });

  it('すぐ そばに いても 体力は へらない', () => {
    const { r, id } = dayChild(0);
    for (let i = 0; i < 900; i++) {
      r.step(1);
      expect(attacking(r, id), `${i}`).toBe(false);
    }
    expect(r.hits).toEqual([]);
  });

  it.each(['day', 'dusk'] as const)('%s は attackNow でも 攻撃しない', (phase) => {
    // ai を 止めた 子で 見る（自分から 攻撃中の 子は、今の コードでも null に なる）
    const r = rig({ phase });
    const id = r.spawn(8, phase === 'day' ? LOW : T.circleHeight, { ai: false });
    r.step(5);
    expect(r.m.attackNow(id)).toBeNull();
  });

  it('遠くても 600 ステップでは 去らない', () => {
    const { r, id } = dayChild(40);
    r.step(1500);
    expect(present(r, id)).toBe(true);
    expect(ended(r)).toEqual([]);
  });

  it('自動で 出た 子は「見つけられない まま 去る」でも 消えない', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const r = autoDay();
      r.m.config.yokaiForgetSteps = 100;
      expect(stepUntil(r, () => r.m.list().length > 0, 10)).toBeGreaterThan(0);
      const id = r.m.list()[0]!.id;
      r.step(2000);
      expect(present(r, id)).toBe(true);
    });
  });

  it('24 ブロック以内に だれもいない まま 18,000 ステップで いなくなる', () => {
    const { r, id } = dayChild(40);
    r.step(LONELY - 100);
    expect(present(r, id)).toBe(true);
    r.step(300);
    expect(present(r, id)).toBe(false);
  });

  it('とちゅうで だれかが 近づくと、数え直す', () => {
    const { r, id } = dayChild(40);
    r.step(10_000);
    r.player.position.x = CENTER + 30;
    r.step(1);
    r.player.position.x = CENTER;
    r.step(LONELY - 100);
    expect(present(r, id)).toBe(true);
  });
});

describe('昼は たたいても 矢でも へらない（AC19）', () => {
  for (const [name, knock] of [
    ['押しなし', undefined],
    ['強い 押し', { dist: 2, up: 3 }],
  ] as const) {
    it(`${name}: 体力は そのまま、5 ブロック はなれる`, () => {
      const { r, id } = dayChild(3);
      r.step(5);
      const before = { ...r.info(id) };
      const p = { ...before.position };
      expect(r.m.damage(id, 4, r.player.position, knock)).toBe(0);
      r.step(CHANGE);
      expect(r.info(id).hp).toBe(before.hp);
      expect(Math.abs(flat(r.info(id).position, p) - 5)).toBeLessThanOrEqual(0.75);
      expect(flat(r.info(id).position, r.player.position)).toBeGreaterThan(flat(p, r.player.position) + 4);
      expect(Math.abs(height(r, id) - LOW)).toBeLessThanOrEqual(BOB + 0.01);
    });
  }

  it('大きな ダメージでも たおれない・落とし物なし', () => {
    const { r, id } = dayChild(3);
    r.step(5);
    r.m.takeHookEvents();
    r.m.damage(id, 9999, r.player.position);
    r.step(CHANGE);
    expect(present(r, id)).toBe(true);
    expect(ended(r)).toEqual([]);
    expect(r.scattered).toEqual([]);
  });

  it('弓の 自動ねらいの 相手に しない（夜は する）', () => {
    const { r, id } = dayChild(6);
    r.step(5);
    expect(r.m.aimBoxes().filter((b) => b.id === id)).toEqual([]);
    r.clock.phase = 'night';
    r.step(5);
    expect(r.m.aimBoxes().filter((b) => b.id === id).length).toBeGreaterThan(0);
  });
});

describe('夕方は 上がる だけ。夜は 敵（AC20）', () => {
  it('180 ステップで 高さ 12。夜まで 攻撃しない・去らない。夜に なると 攻撃する', () => {
    const { r, id } = dayChild();
    r.step(60);
    expect(Math.abs(height(r, id) - LOW)).toBeLessThanOrEqual(BOB + 0.01);
    r.clock.phase = 'dusk';
    r.step(60);
    expect(height(r, id), 'とちゅう').toBeGreaterThan(LOW + 1);
    expect(height(r, id), 'とちゅう').toBeLessThan(T.circleHeight - 1);
    r.step(CHANGE - 60 + 10);
    expect(Math.abs(height(r, id) - T.circleHeight)).toBeLessThanOrEqual(0.5);
    for (let i = 0; i < 1500; i++) {
      r.step(1);
      expect(attacking(r, id), `${i}`).toBe(false);
    }
    expect(present(r, id)).toBe(true);
    expect(r.hits).toEqual([]);
    r.clock.phase = 'night';
    expect(stepUntil(r, () => r.phase(id) === 'windup', 900)).toBeGreaterThan(0);
  });
});

describe('夕方に たたいても 矢でも へらない（AC19・PO 2027-01-02: 昼と 同じ）', () => {
  for (const [name, steps] of [
    ['上がる とちゅう', 60],
    ['上がりきった あと', CHANGE + 60],
  ] as const) {
    /** 昼の 子を 夕方に して steps ステップ 進める */
    function duskChild(): { r: Rig; id: number } {
      const { r, id } = dayChild(3);
      r.step(5);
      r.clock.phase = 'dusk';
      r.step(steps);
      if (steps < CHANGE) {
        expect(height(r, id)).toBeGreaterThan(LOW + 1);
        expect(height(r, id)).toBeLessThan(T.circleHeight - 1);
      } else expect(Math.abs(height(r, id) - T.circleHeight)).toBeLessThanOrEqual(0.5);
      r.m.takeHookEvents();
      return { r, id };
    }

    it(`${name}: 体力は そのまま、5 ブロック はなれる`, () => {
      const { r, id } = duskChild();
      const before = { ...r.info(id) };
      const p = { ...before.position };
      expect(r.m.damage(id, 4, r.player.position, { dist: 2, up: 3 })).toBe(0);
      r.step(CHANGE);
      expect(r.info(id).hp).toBe(before.hp);
      expect(Math.abs(flat(r.info(id).position, p) - 5)).toBeLessThanOrEqual(0.75);
      expect(flat(r.info(id).position, r.player.position)).toBeGreaterThan(flat(p, r.player.position) + 4);
      expect(Math.abs(height(r, id) - T.circleHeight), 'はなれた あとも 高さ 12 へ').toBeLessThanOrEqual(0.5);
    });

    it(`${name}: 大きな ダメージでも たおれない・落とし物なし`, () => {
      const { r, id } = duskChild();
      expect(r.m.damage(id, 9999, r.player.position)).toBe(0);
      r.step(CHANGE);
      expect(present(r, id)).toBe(true);
      expect(ended(r)).toEqual([]);
      expect(r.scattered).toEqual([]);
    });

    it(`${name}: 弓の 自動ねらいの 相手に しない`, () => {
      const { r, id } = duskChild();
      expect(r.m.aimBoxes().filter((b) => b.id === id)).toEqual([]);
    });
  }
});

describe('朝: 二つ名なしは 降りて 昼の 姿（AC12）', () => {
  /** 朝に してから 昼の 高さに 落ちつくまでを 確かめる */
  function settles(r: Rig, id: number): void {
    r.step(CHANGE + 10);
    expect(present(r, id)).toBe(true);
    expect(Math.abs(height(r, id) - LOW)).toBeLessThanOrEqual(BOB + 0.01);
    expect(r.info(id).hp).toBe(r.info(id).maxHp);
    for (let i = 0; i < 1500; i++) {
      r.step(1);
      expect(attacking(r, id), `${i}`).toBe(false);
    }
    expect(present(r, id)).toBe(true);
    expect(ended(r), '帰らない・ごほうびなし').toEqual([]);
    expect(r.scattered).toEqual([]);
  }

  it('まわって いる 子: ゆっくり 降りて 体力 満タン', () => {
    const r = rig();
    const id = r.spawn();
    r.step(5);
    r.m.setHp(id, 5);
    r.m.takeHookEvents();
    r.clock.phase = 'dawn';
    r.step(60);
    expect(height(r, id), 'いきなり 下へ ワープ しない').toBeGreaterThan(LOW + 1);
    settles(r, id);
    const hp = r.info(id).hp;
    r.m.damage(id, 4, r.player.position);
    expect(r.info(id).hp, '朝の 子も へらない').toBe(hp);
  });

  it('たこで 呼んだ 子も 同じ', () => {
    const r = rig();
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
    const id = r.m.list()[0]!.id;
    r.step(60);
    r.m.setHp(id, 5);
    r.m.takeHookEvents();
    r.clock.phase = 'dawn';
    settles(r, id);
  });

  it('合図〜隙の とちゅうなら、隙が 終わってから 降りる', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    r.clock.phase = 'dawn';
    r.m.takeHookEvents();
    until(r, id, 'recover');
    expect(stepUntil(r, () => !ATTACKS.includes(r.phase(id)!), 200), '隙が おわる').toBeGreaterThan(0);
    settles(r, id);
  });
});

/** 昼の 自然出現の 準備 */
function autoDay(o: { seed?: number; phase?: DayPhase; world?: ReturnType<typeof flatWorld>; extra?: Partial<YokaiManagerOptions> } = {}) {
  const r = rig({ seed: o.seed ?? 7, phase: o.phase ?? 'day', world: o.world ?? flatWorld(128, 64), player: { x: 64.5, y: FEET, z: 32.5 }, extra: o.extra });
  r.m.config.yokaiAutoSpawn = true;
  return r;
}
/** steps ステップ 回して、出た 子の（何ステップ目か・場所）を 集める。出るたびに 消す */
function draws(r: Rig, steps: number) {
  const out: { at: number; position: Vec3; title: string; kind: string }[] = [];
  for (let i = 1; i <= steps; i++) {
    r.step(1);
    const e = r.m.list()[0];
    if (!e) continue;
    out.push({ at: i, position: { ...e.position }, title: e.title, kind: e.kind });
    r.m.clear();
    r.m.takeHookEvents();
  }
  return out;
}

describe('昼の 出方（AC17）', () => {
  it('600 ステップごとに 1 回 引く（陸の 妖怪の 間かくに よらない）', () => {
    withDay({ chance: 1 }, () => {
      const r = autoDay();
      r.m.config.yokaiSpawnInterval = 7;
      const got = draws(r, 3000);
      expect(got.length).toBeGreaterThanOrEqual(4);
      expect(got.slice(1).map((s, i) => s.at - got[i]!.at)).toEqual(got.slice(1).map(() => 600));
    });
  });

  it('当たるのは 1%（±0.2）', () => {
    withDay({ intervalSteps: 1 }, () => {
      const rate = draws(autoDay(), 40_000).length / 40_000;
      expect(rate).toBeGreaterThan(0.008);
      expect(rate).toBeLessThan(0.012);
    });
  });

  it('よこ 12〜28・高さ 3・二つ名なし', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const r = autoDay();
      const got = draws(r, 300);
      expect(got.length).toBeGreaterThan(100);
      for (const s of got) {
        expect(s.kind).toBe(KIND);
        expect(s.title).toBe('none');
        expect(Math.abs(s.position.y - FEET - LOW)).toBeLessThanOrEqual(BOB);
        const d = flat(s.position, r.player.position);
        expect(d).toBeGreaterThanOrEqual(12 - 0.01);
        expect(d).toBeLessThanOrEqual(28 + 0.01);
      }
    });
  });

  it('明るさ（たいまつ）は 見ない', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const light = { level: () => 15, isDarkForSpawn: () => false, brightness: () => 1 } as unknown as NonNullable<YokaiManagerOptions['light']>;
      expect(draws(autoDay({ extra: { light } }), 100).length).toBeGreaterThan(0);
    });
  });

  const roofed = () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET + 25, 0, 127, FEET + 25, 63, 'stone');
    return w;
  };
  const watery = () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET - 1, 0, 127, FEET - 1, 63, 'water');
    return w;
  };
  const NONE: readonly (readonly [string, () => Rig])[] = [
    ['朝', () => autoDay({ phase: 'dawn' })],
    ['夕方', () => autoDay({ phase: 'dusk' })],
    ['地下の 人', () => autoDay({ extra: { groundY: () => 100 } })],
    ['高い 屋根の 下', () => autoDay({ world: roofed() })],
    ['水の 上', () => autoDay({ world: watery() })],
    ['ほたるの ほらあな など（noSpawnAt）', () => autoDay({ extra: { noSpawnAt: () => true } })],
    ['街の わかない 範囲（canSpawnAt）', () => autoDay({ extra: { canSpawnAt: () => false } })],
    ['出やすさ 0', () => {
      const r = autoDay();
      r.m.config.yokaiWeights[KIND] = 0;
      return r;
    }],
  ];
  it.each(NONE)('%s は 0 回', (_name, make) => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      expect(draws(make(), 100).filter((s) => s.kind === KIND)).toEqual([]);
    });
  });

  it('世界に 1 体まで', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const r = autoDay();
      r.step(1000);
      expect(r.m.list().filter((e) => e.kind === KIND)).toHaveLength(1);
    });
  });

  it('ほかの 妖怪が 上限（3）でも 出る', () => {
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      const r = autoDay();
      for (let i = 0; i < 3; i++) r.m.spawn('karakasa', 50.5 + i * 4, FEET, 20.5, { ai: false });
      r.step(20);
      expect(r.m.list().filter((e) => e.kind === KIND)).toHaveLength(1);
    });
  });

  it('昼の 子は 上限に 数えない（ほかの 妖怪が 出られる）', () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET + 6, 0, 127, FEET + 6, 63, 'stone');
    const r = autoDay({ world: w });
    r.m.config.yokaiMax = 1;
    r.m.config.yokaiSpawnInterval = 1;
    r.m.spawn(KIND, 60.5, FEET + LOW, 32.5, { ai: false });
    r.step(600);
    expect(r.m.list().filter((e) => e.kind !== KIND)).toHaveLength(1);
  });
});

describe('たこの 呼び出しは 世界に 1 体まで（AC84）', () => {
  const momens = (r: Rig) => r.m.list().filter((e) => e.kind === KIND);

  it.each(['day', 'night'] as const)('%s: 2 回目は 呼ばない', (phase) => {
    const r = rig({ phase });
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
    r.step(30);
    expect(r.m.spawnFromKite(r.player.position, 180)).toBe(false);
    expect(momens(r)).toHaveLength(1);
  });

  it('ほかの 出方で いる ときも 呼ばない', () => {
    const r = rig();
    r.spawn(20);
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(false);
    expect(momens(r)).toHaveLength(1);
  });

  it('たおれる とちゅうの 子は 数えない', () => {
    const r = rig();
    const id = r.spawn(20);
    r.m.damage(id, 9999, r.player.position);
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
  });

  it('昼に 呼んだ 子は ひくい 所に 来て、おそわない', () => {
    const r = rig({ phase: 'day' });
    expect(r.m.spawnFromKite(r.player.position, 0)).toBe(true);
    const id = momens(r)[0]!.id;
    r.step(CHANGE + 30);
    expect(Math.abs(height(r, id) - LOW)).toBeLessThanOrEqual(BOB + 0.01);
    for (let i = 0; i < 900; i++) {
      r.step(1);
      expect(attacking(r, id), `${i}`).toBe(false);
    }
    expect(present(r, id)).toBe(true);
    expect(r.hits).toEqual([]);
  });
});
