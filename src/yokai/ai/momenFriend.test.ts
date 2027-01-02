import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3, YokaiKind } from '../../contracts';
import type { IttanMomen } from '../models/ittan_momen';
import { CENTER, FEET, KIND, flat, flatWorld, rig, stepUntil, withDay, type Rig } from './momenTestKit';
import type { YokaiManagerOptions } from './managerTypes';

/**
 * MOMEN-1 PR 2: たこで 仲良し・ついてくる・保存（docs/design/MOMEN-1.md §4.4・§4.9・AC11・21〜25・27・28・42・70・84）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 2」。
 */
const LOW = 3;
const TOTAL = 1800;
const HEART = 600;

interface Bond {
  progress: number;
  hearts: number;
  stage: 0 | 1 | 2 | 3;
  friendOf: 1 | 2 | null;
  pinned: boolean;
  heartsShown: boolean;
}
interface FriendApi {
  momenBond(id: number): Bond | null;
  momenFriend(who: 1 | 2): number | null;
  hasMomenFriend(who: 1 | 2): boolean;
  serializeMomen(): { p1: Vec3 | null; p2: Vec3 | null } | null;
  restoreMomen(data: unknown): void;
  spawnFromKite(position: Vec3, yawDeg: number, who?: 1 | 2): boolean;
}

/** たこを 上げて いる 人と、2P の ようす（テストが 書きかえる） */
function setup(o: { phase?: 'day' | 'dusk' | 'night'; world?: ReturnType<typeof flatWorld>; two?: boolean; yaw?: number; groundY?: (x: number, z: number) => number } = {}) {
  const flying: Record<1 | 2, boolean> = { 1: false, 2: false };
  const view = { yaw: o.yaw ?? 90 };
  const made: (1 | 2)[] = [];
  const p2 = { on: o.two ?? false, targetable: true, position: { x: CENTER, y: FEET, z: CENTER + 2 } };
  const extra = {
    // たこは 前へ 14・上へ 20（GADGET_TUNING と 同じ くらい）
    kiteOf: (who: 1 | 2) => (flying[who] ? { x: CENTER + 14, y: FEET + 20, z: CENTER } : null),
    onMomenFriend: (who: 1 | 2) => made.push(who),
    partner: () => (p2.on ? { position: p2.position, targetable: p2.targetable, hurt: () => true } : null),
    ...(o.groundY ? { groundY: o.groundY } : {}),
  } as unknown as Partial<YokaiManagerOptions>;
  const r = rig({ phase: o.phase ?? 'day', world: o.world, extra, view });
  const api = r.m as unknown as FriendApi;
  const bond = (id: number): Bond => {
    expect(api.momenBond, 'momenBond が ある').toBeDefined();
    return api.momenBond(id)!;
  };
  return { r, api, bond, flying, view, made, p2 };
}
type Setup = ReturnType<typeof setup>;

/** 昼の 子を よこ d（東）に 出す */
const child = (s: Setup, d = 8) => s.r.spawn(d, LOW);
const until = (s: Setup, id: number, progress: number, max = TOTAL + 300) => {
  if (s.bond(id).progress >= progress) return;
  expect(stepUntil(s.r, () => s.bond(id).progress >= progress, max), `進み ${progress}`).toBeGreaterThan(0);
};
/** 友だちを よこ d・高さ h の 所に 読みこんで 出す */
function friend(s: Setup, d = 3, h = 1.5, who: 1 | 2 = 1): number {
  expect(s.api.restoreMomen, 'restoreMomen が ある').toBeDefined();
  const at = { x: s.r.player.position.x + d, y: FEET + h, z: s.r.player.position.z };
  s.api.restoreMomen(who === 1 ? { p1: at, p2: null } : { p1: null, p2: at });
  s.r.step(1);
  const id = s.api.momenFriend(who);
  expect(id, '友だちが 出る').not.toBeNull();
  return id!;
}
const pos = (r: Rig, id: number) => ({ ...r.info(id).position });
const moved = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ATTACKS = ['windup', 'dive', 'overshoot', 'recover', 'hold'];
const attacking = (r: Rig, id: number) => r.info(id).state === 'attack' || ATTACKS.includes(r.phase(id)!);

describe('たこの 進み（AC21・AC22）', () => {
  it('はじめは 0・ハート 0・友だちなし・ハートは 出さない', () => {
    const s = setup();
    const id = child(s);
    s.r.step(60);
    expect(s.bond(id)).toMatchObject({ progress: 0, hearts: 0, stage: 0, friendOf: null, heartsShown: false });
  });

  it('1 ステップに 1。600・1,200・1,800 で ハート 1・2・3。1,799 では 友だちでない', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    s.r.step(100);
    expect(Math.abs(s.bond(id).progress - 100)).toBeLessThanOrEqual(1);
    expect(s.bond(id)).toMatchObject({ stage: 1, heartsShown: true });
    for (const [at, hearts] of [
      [HEART - 1, 0],
      [HEART, 1],
      [2 * HEART - 1, 1],
      [2 * HEART, 2],
      [TOTAL - 1, 2],
    ] as const) {
      until(s, id, at);
      expect(s.bond(id).hearts, `進み ${at}`).toBe(hearts);
    }
    expect(s.bond(id).friendOf).toBeNull();
    expect(s.api.hasMomenFriend(1)).toBe(false);
    expect(s.made).toEqual([]);
    s.r.step(1);
    expect(s.bond(id)).toMatchObject({ hearts: 3, friendOf: 1 });
    expect(s.api.momenFriend(1)).toBe(id);
    s.r.step(600);
    expect(s.made, '仲良しの 知らせは 1 回').toEqual([1]);
  });

  it('600 ステップずつ 3 回に 分けても なれる', () => {
    const s = setup();
    const id = child(s);
    for (let i = 0; i < 3; i++) {
      s.flying[1] = true;
      s.r.step(HEART);
      s.flying[1] = false;
      if (i < 2) {
        expect(s.bond(id).friendOf).toBeNull();
        s.r.step(2000);
      }
    }
    expect(s.bond(id).friendOf).toBe(1);
  });

  it('段ごとに 動きが かわり、動く はばは 1 < 2 < 3。2 は たこの 高さへ', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    const spans: number[] = [];
    let high = 0;
    for (const stage of [1, 2, 3]) {
      until(s, id, (stage - 1) * HEART + 300);
      expect(s.bond(id).stage).toBe(stage);
      const min = { ...pos(s.r, id) };
      const max = { ...min };
      for (let i = 0; i < 280; i++) {
        s.r.step(1);
        const p = s.r.info(id).position;
        for (const k of ['x', 'y', 'z'] as const) {
          min[k] = Math.min(min[k], p[k]);
          max[k] = Math.max(max[k], p[k]);
        }
        if (stage === 2) high = Math.max(high, p.y - FEET);
        expect(attacking(s.r, id)).toBe(false);
      }
      spans.push(Math.max(max.x - min.x, max.y - min.y, max.z - min.z));
    }
    expect(spans[0]).toBeLessThan(spans[1]!);
    expect(spans[1]).toBeLessThan(spans[2]!);
    expect(high, '段 2 は たこの 高さ').toBeGreaterThan(12);
    expect(s.r.hits).toEqual([]);
  });

  it('プレイヤーから 12 以内なら、たこが 遠くても 進む（よこ 8 の 子）', () => {
    const s = setup();
    const id = child(s, -8); // たこは 東 14 = 子から 22
    s.flying[1] = true;
    s.r.step(60);
    expect(s.bond(id).progress).toBeGreaterThan(55);
  });

  it('プレイヤーが 遠くても、たこから 12 以内なら 進む', () => {
    const s = setup();
    const id = child(s, 20); // プレイヤーから 20・たこから 6
    s.flying[1] = true;
    s.r.step(30);
    expect(s.bond(id).progress).toBeGreaterThan(0);
  });

  const NONE: readonly (readonly [string, () => { s: Setup; id: number }])[] = [
    ['両方が 12 より 遠い', () => {
      const s = setup();
      return { s, id: child(s, -20) };
    }],
    ['上が ふさがって いる', () => {
      const w = flatWorld();
      w.fill(46, FEET + 6, 46, 50, FEET + 6, 50, 'stone');
      const s = setup({ world: w });
      return { s, id: child(s) };
    }],
    ['夜', () => {
      const s = setup({ phase: 'night' });
      return { s, id: s.r.spawn(8, LOW, { ai: false }) };
    }],
  ];
  it.each(NONE)('%s では 進まない', (_name, make) => {
    const { s, id } = make();
    s.flying[1] = true;
    s.r.step(300);
    expect(s.bond(id).progress).toBe(0);
  });

  it('夕方も、よろこび中の 子は 進み、上がらない。夜の 始まりで 敵に なる（AC20）', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    s.r.step(300);
    s.r.clock.phase = 'dusk';
    for (let i = 0; i < 299; i++) {
      s.r.step(1);
      expect(s.r.info(id).position.y - FEET, `夕方 ${i}: 上がらない`).toBeLessThanOrEqual(LOW + 0.6);
    }
    s.r.step(1);
    expect(Math.abs(s.bond(id).progress - 600)).toBeLessThanOrEqual(2);
    s.r.clock.phase = 'night';
    s.r.step(300);
    expect(Math.abs(s.bond(id).progress - 600), '夜は ふえも へりも しない').toBeLessThanOrEqual(2);
    s.flying[1] = false;
    s.r.step(900);
    expect(Math.abs(s.bond(id).progress - 600)).toBeLessThanOrEqual(2);
  });

  it('夕方に 間に合えば 友だちに なれる', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    until(s, id, TOTAL - 60);
    s.r.clock.phase = 'dusk';
    s.r.step(120);
    expect(s.bond(id).friendOf).toBe(1);
  });
});

describe('やめると（AC23）', () => {
  it('900 で やめる → 300 ステップは 900・さらに 400 で 800・そのあと 600 で 止まる。低く もどる', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    until(s, id, 900);
    s.flying[1] = false;
    s.r.step(300);
    expect(Math.abs(s.bond(id).progress - 900)).toBeLessThanOrEqual(1);
    s.r.step(400);
    expect(Math.abs(s.bond(id).progress - 800)).toBeLessThanOrEqual(2);
    s.r.step(2000);
    expect(s.bond(id)).toMatchObject({ progress: HEART, hearts: 1, friendOf: null, heartsShown: true });
    expect(Math.abs(s.r.info(id).position.y - FEET - LOW)).toBeLessThanOrEqual(0.6);
  });

  it('ハートが つく 前は 0 まで へる', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    until(s, id, 100);
    s.flying[1] = false;
    s.r.step(1000);
    expect(s.bond(id).progress).toBe(0);
  });
});

describe('2 人（AC24）・友だちは 1 人 1 体', () => {
  it('2 人で あげても 1 ステップに 1。同じ 長さなら 1P', () => {
    const s = setup({ two: true });
    const id = child(s);
    s.flying[1] = s.flying[2] = true;
    s.r.step(600);
    expect(Math.abs(s.bond(id).progress - 600)).toBeLessThanOrEqual(1);
    until(s, id, TOTAL);
    expect(s.bond(id).friendOf).toBe(1);
    expect(s.api.hasMomenFriend(2)).toBe(false);
  });

  it('長く あげた 人の 友だちに なる', () => {
    const s = setup({ two: true });
    const id = child(s);
    s.flying[2] = true;
    until(s, id, 1000);
    s.flying[1] = true;
    until(s, id, TOTAL);
    expect(s.bond(id).friendOf).toBe(2);
    expect(s.made).toEqual([2]);
    expect(s.api.momenFriend(1)).toBeNull();
  });

  it('1P が 先に あげても、2P の ほうが 長ければ 2P', () => {
    const s = setup({ two: true });
    const id = child(s);
    s.flying[1] = true;
    until(s, id, 600);
    s.flying[1] = false;
    s.flying[2] = true;
    until(s, id, TOTAL);
    expect(s.bond(id).friendOf).toBe(2);
    expect(s.made).toEqual([2]);
  });

  it('友だちが いる 人だけが あげても 進まない。もう 1 人は なれて、1P の 友だちは かわらない', () => {
    const s = setup({ two: true });
    const first = friend(s, -3);
    const id = child(s);
    s.flying[1] = true;
    s.r.step(600);
    expect(s.bond(id).progress).toBe(0);
    s.flying[2] = true;
    until(s, id, TOTAL);
    expect(s.bond(id).friendOf, '長く あげた 1P では なく、友だちの いない 2P').toBe(2);
    expect(s.api.momenFriend(1)).toBe(first);
    expect(s.api.momenFriend(2)).toBe(id);
  });
});

describe('友だちは 夕方・夜・朝も かわらない（AC25・AC28）', () => {
  it('昼の 顔・低い まま・友だちの まま・おそわない', () => {
    const s = setup();
    const id = friend(s);
    for (const phase of ['dusk', 'night', 'dawn', 'day'] as const) {
      s.r.clock.phase = phase;
      for (let i = 0; i < 900; i++) {
        s.r.step(1);
        expect(attacking(s.r, id), `${phase} ${i}`).toBe(false);
      }
      expect(s.api.momenFriend(1), phase).toBe(id);
      expect(s.r.info(id).position.y - FEET, phase).toBeLessThanOrEqual(2.1);
      expect((s.r.m.modelOf(id) as IttanMomen).setDaylight(true), `${phase}: 昼の 顔の まま`).toBe(false);
    }
    expect(s.r.hits).toEqual([]);
  });

  it('仲良くなった 子も、夜に なっても 友だち', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    until(s, id, TOTAL);
    s.flying[1] = false;
    s.r.clock.phase = 'night';
    for (let i = 0; i < 1500; i++) {
      s.r.step(1);
      expect(attacking(s.r, id)).toBe(false);
    }
    expect(s.api.momenFriend(1)).toBe(id);
  });

  it('こうげきで 体力も 場所も かわらない。ねらい・線・ブロックの じゃまを しない', () => {
    const s = setup();
    const id = friend(s, 4, 0.5);
    s.r.step(300); // 見て いる ので じっと する
    expect(s.bond(id).pinned).toBe(true);
    const before = s.r.info(id);
    const p = pos(s.r, id);
    const hp = before.hp;
    const from = s.r.player.position;
    for (const by of ['player', 'other'] as const) expect(s.r.m.damage(id, 9999, from, { dist: 3, up: 3 }, by as never)).toBe(0);
    s.r.m.pull(id, from.x, from.z, 3);
    s.r.step(120);
    expect(s.r.info(id).hp).toBe(hp);
    expect(moved(pos(s.r, id), p)).toBeLessThan(0.01);
    for (const by of ['bow', 'melee'] as const) expect(s.r.m.aimBoxes(by).filter((b) => b.id === id), by).toEqual([]);
    const eye = { x: from.x, y: p.y + 0.5, z: from.z };
    expect(s.r.m.raycast(eye, { x: 1, y: 0, z: 0 }, 10)).toBeNull();
    expect(s.r.m.raycastAll(eye, { x: 1, y: 0, z: 0 }, 10)).toEqual([]);
    expect(s.r.m.occupies(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))).toBe(false);
    expect(s.r.m.takeHookEvents().filter((e) => (e.type as string) === 'defeat' || e.type === 'drop')).toEqual([]);
    expect(s.r.scattered).toEqual([]);
  });
});

describe('ついてくる（AC27）', () => {
  const near = (s: Setup, id: number) => flat(s.r.info(id).position, s.r.player.position);

  it('歩くと うしろを ついてくる（高さ 1.5・速さ 8 まで）', () => {
    const s = setup();
    const id = friend(s, -3);
    let prev = pos(s.r, id);
    for (let i = 0; i < 480; i++) {
      s.r.player.position.x += 4 / 60;
      s.r.step(1);
      const p = pos(s.r, id);
      expect(flat(p, prev), `${i}: 速さ`).toBeLessThanOrEqual((8 / 60) * 1.05);
      prev = p;
    }
    expect(near(s, id)).toBeLessThanOrEqual(6);
    expect(s.r.info(id).position.x, 'うしろ').toBeLessThan(s.r.player.position.x);
    expect(Math.abs(s.r.info(id).position.y - FEET - 1.5)).toBeLessThanOrEqual(0.5);
  });

  it('よこ 30 はなすと 120 ステップ以内に 6 ブロック以内。ワープは うしろ', () => {
    const s = setup();
    const id = friend(s, -3);
    s.r.player.position.x += 30;
    expect(stepUntil(s.r, () => near(s, id) <= 6, 120)).toBeGreaterThan(0);
    expect(s.r.info(id).position.x).toBeLessThan(s.r.player.position.x);
  });

  it('地下に 入ると 来ないで 待つ。出ると 60 ステップ以内に 来る', () => {
    let under = false;
    const s = setup({ groundY: () => (under ? 100 : 0) });
    const id = friend(s, -3);
    s.r.step(30);
    under = true;
    s.r.step(1);
    const p = pos(s.r, id);
    s.r.player.position.x += 30;
    s.r.step(600);
    expect(flat(pos(s.r, id), p)).toBeLessThanOrEqual(2.5);
    expect(s.api.momenFriend(1)).toBe(id);
    under = false;
    expect(stepUntil(s.r, () => near(s, s.api.momenFriend(1)!) <= 6, 60)).toBeGreaterThan(0);
  });
});

describe('見たら じっと 待つ（AC70）', () => {
  it('5 ブロックで 止まって 見ると 固定。600 ステップ・2 ブロックまで 近づいても 動かない', () => {
    const s = setup();
    const id = friend(s, 5, 0.5);
    expect(stepUntil(s.r, () => s.bond(id).pinned, 60)).toBeGreaterThan(0);
    const p = pos(s.r, id);
    s.r.step(600);
    expect(moved(pos(s.r, id), p)).toBeLessThan(0.001);
    while (flat(p, s.r.player.position) > 2) {
      s.r.player.position.x += 4 / 60;
      s.r.step(1);
    }
    s.r.step(60);
    expect(moved(pos(s.r, id), p)).toBeLessThan(0.001);
    expect(Math.abs(p.y - FEET - 0.5)).toBeLessThanOrEqual(0.1);
  });

  it('6 ブロックより 遠く → また ついてくる', () => {
    const s = setup();
    const id = friend(s, 5, 0.5);
    s.r.step(60);
    const p = pos(s.r, id);
    for (let i = 0; i < 240; i++) {
      s.r.player.position.x -= 4 / 60;
      s.r.step(1);
    }
    expect(s.bond(id).pinned).toBe(false);
    expect(moved(pos(s.r, id), p)).toBeGreaterThan(3);
  });

  it('うしろを 向いて 60 ステップで とける', () => {
    const s = setup();
    const id = friend(s, 5, 0.5);
    s.r.step(60);
    s.view.yaw = 270;
    s.r.step(55);
    expect(s.bond(id).pinned).toBe(true);
    s.r.step(15);
    expect(s.bond(id).pinned).toBe(false);
  });

  it('見て いない ときは 固定しない', () => {
    const s = setup({ yaw: 270 });
    const id = friend(s, 5, 0.5);
    for (let i = 0; i < 300; i++) {
      s.r.step(1);
      expect(s.bond(id).pinned, `${i}`).toBe(false);
    }
  });

  /** 東へ 歩いて 止まる */
  function walkAndStop(s: Setup): number {
    const id = friend(s, -3);
    for (let i = 0; i < 240; i++) {
      s.r.player.position.x += 4 / 60;
      s.r.step(1);
    }
    return id;
  }

  it('流れ: 歩いて 止まると 120 ステップ以内に ななめ前で 固定', () => {
    const s = setup();
    const id = walkAndStop(s);
    expect(stepUntil(s.r, () => s.bond(id).pinned, 120)).toBeGreaterThan(0);
    const p = s.r.info(id).position;
    const d = flat(p, s.r.player.position);
    expect(d).toBeGreaterThanOrEqual(1.5);
    expect(d).toBeLessThanOrEqual(2.5);
    const angle = (Math.atan2(Math.abs(p.z - s.r.player.position.z), p.x - s.r.player.position.x) * 180) / Math.PI;
    expect(angle).toBeLessThanOrEqual(30);
  });

  it('来る とちゅうで 横を 向いても 行き先は かわらない', () => {
    const s = setup();
    const id = walkAndStop(s);
    s.r.step(5);
    s.view.yaw = 180;
    s.r.step(240);
    expect(s.r.info(id).position.x - s.r.player.position.x).toBeGreaterThan(1);
  });
});

describe('数に 数えない・くじ（AC11・AC84）', () => {
  /** 昼の くじを 毎ステップ 当てて、出た 友だちでない 子の 数 */
  function draws(s: Setup): number {
    s.r.m.config.yokaiAutoSpawn = true;
    let n = 0;
    withDay({ intervalSteps: 1, chance: 1 }, () => {
      s.r.step(30);
      n = s.r.m.list().filter((e) => e.kind === KIND && e.id !== s.api.momenFriend(1)).length;
    });
    return n;
  }

  it('友だちが いる 人の まわりでは 昼の くじを 引かない', () => {
    const s = setup();
    friend(s);
    expect(draws(s)).toBe(0);
  });

  it('友だちの いない もう 1 人の まわりには 出る（友だちは 1 体に 数えない）', () => {
    const s = setup({ two: true });
    friend(s);
    expect(draws(s)).toBe(1);
  });

  it('友だちは 妖怪の 数の 上限に 数えない', () => {
    const w = flatWorld(128, 64);
    w.fill(0, FEET + 6, 0, 127, FEET + 6, 63, 'stone');
    const s = setup({ world: w });
    friend(s);
    s.r.m.config.yokaiAutoSpawn = true;
    s.r.m.config.yokaiMax = 1;
    s.r.m.config.yokaiSpawnInterval = 1;
    s.r.clock.phase = 'night';
    s.r.step(600);
    expect(s.r.m.list().filter((e) => e.kind !== KIND)).toHaveLength(1);
  });

  it('たこの 呼び出し: 友だちの いる 人は 呼ばない。いない 人は 呼べる', () => {
    const s = setup({ two: true });
    friend(s);
    expect(s.api.spawnFromKite(s.r.player.position, 0, 1)).toBe(false);
    expect(s.api.spawnFromKite(s.p2.position, 0, 2)).toBe(true);
    expect(s.r.m.list().filter((e) => e.kind === KIND)).toHaveLength(2);
    expect(s.api.spawnFromKite(s.p2.position, 0, 2), '友だちでない 子は 1 体まで').toBe(false);
  });
});

describe('保存（AC42）', () => {
  it('仲良くなると serialize に 入り、読みなおすと 友だちが そばに 出る', () => {
    const a = setup();
    const id = child(a);
    a.flying[1] = true;
    until(a, id, TOTAL);
    const data = a.api.serializeMomen();
    expect(data?.p1).toMatchObject({ x: expect.any(Number), y: expect.any(Number), z: expect.any(Number) });
    expect(data?.p2).toBeNull();
    const b = setup();
    b.api.restoreMomen(JSON.parse(JSON.stringify(data)));
    b.r.step(120);
    const got = b.api.momenFriend(1)!;
    expect(got).not.toBeNull();
    expect(flat(b.r.info(got).position, b.r.player.position)).toBeLessThanOrEqual(12);
    expect(b.bond(got).friendOf).toBe(1);
    expect(b.made, '読みこみでは 祝わない').toEqual([]);
  });

  it('進みだけの 子は 保存しない', () => {
    const s = setup();
    const id = child(s);
    s.flying[1] = true;
    until(s, id, 900);
    expect(s.api.serializeMomen()?.p1 ?? null).toBeNull();
  });

  it.each([undefined, null, 5, 'x', {}, { p1: 'x', p2: 3 }, { p1: { x: 'a' } }])('古い・おかしな 中身（%j）は 友だちなし', (data) => {
    const s = setup();
    friend(s);
    s.api.restoreMomen(data);
    s.r.step(30);
    expect(s.api.hasMomenFriend(1)).toBe(false);
    expect(s.api.momenFriend(1)).toBeNull();
    expect(s.r.m.list().filter((e) => e.kind === (KIND as YokaiKind))).toEqual([]);
  });

  it('2P の 友だちは 2P と いっしょに 消え、また 参加すると もどる。保存には のこる', () => {
    const s = setup({ two: true });
    friend(s, 3, 1.5, 2);
    expect(s.api.momenFriend(1)).toBeNull();
    s.p2.targetable = false; // たおれて いる だけ では 消えない
    s.r.step(30);
    expect(s.api.momenFriend(2)).not.toBeNull();
    s.p2.on = false;
    s.r.step(30);
    expect(s.api.momenFriend(2)).toBeNull();
    expect(s.r.m.list()).toEqual([]);
    expect(s.api.hasMomenFriend(2)).toBe(true);
    expect(s.api.serializeMomen()?.p2).not.toBeNull();
    s.p2.on = true;
    s.p2.targetable = true;
    s.r.step(60);
    expect(s.api.momenFriend(2)).not.toBeNull();
  });
});

describe('数を 短くする 設定（momenFriendSteps。AC26 の 通しで 使う）', () => {
  it('はじめは 1,800。180 に すると 60・120・180 で ハート 1・2・3', () => {
    const s = setup();
    const c = s.r.m.config as unknown as { momenFriendSteps?: number };
    expect(c.momenFriendSteps).toBe(TOTAL);
    c.momenFriendSteps = 180;
    const id = child(s);
    s.flying[1] = true;
    until(s, id, 60, 70);
    expect(s.bond(id).hearts).toBe(1);
    until(s, id, 180, 130);
    expect(s.bond(id)).toMatchObject({ hearts: 3, friendOf: 1 });
  });
});

describe('友だちの ハート（つなぎ）', () => {
  it('友だちは 毎ステップ すすみ、600 ステップで 3 回 出る', () => {
    const s = setup();
    const id = friend(s);
    const ents = (s.r.m as unknown as { ents: { id: number; model: { root: THREE.Object3D } }[] }).ents;
    const hearts = ents.find((e) => e.id === id)!.model.root.getObjectByName('momen-hearts')!;
    let was = false;
    let bursts = 0;
    for (let i = 0; i < 600; i++) {
      s.r.step(1);
      if (hearts.visible && !was) bursts++;
      was = hearts.visible;
    }
    expect(bursts).toBe(3);
  });
});
