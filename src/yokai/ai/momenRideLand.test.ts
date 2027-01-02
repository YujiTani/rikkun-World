import { describe, expect, it } from 'vitest';
import { ride, tuning, withTuning } from './momenRideKit';
import { CENTER, FEET, flat, flatWorld } from './momenTestKit';

/**
 * MOMEN-1 PR 3: 降りる・ゲージ・乗れないはんい・保存（docs/design/MOMEN-1.md §4.7〜§4.9・AC37・39〜43・48）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 3」。
 */
type S = ReturnType<typeof ride>;
const climb = (s: S, steps: number) => {
  s.press(1, { up: true });
  s.step(steps);
  s.press(1, {});
  s.step(30);
};
/** `off` に なる まで。降りた 所を 返す */
function land(s: S, max = 1500) {
  let at: { x: number; y: number; z: number } | null = null;
  for (let i = 0; i < max && !at; i++) s.step(1, () => (at = s.info(1)?.stage === 'off' ? { ...s.info(1)!.hold } : at));
  expect(at, '降りる').not.toBeNull();
  s.step(1);
  expect(s.info(1), 'off は 1 ステップ').toBeNull();
  return at as unknown as { x: number; y: number; z: number };
}

describe('降りる（AC37）', () => {
  it('高さ 3 以下は すぐ 地面', () => {
    const s = ride();
    s.board();
    s.press(1, { getOff: true });
    s.step(1);
    expect(s.info(1)?.stage).toBe('off');
    expect(s.info(1)!.hold.y).toBeCloseTo(FEET, 1);
  });

  it('高い 所は 速さ 4 で 下がって 降りる。降りる・前・後ろを 押しても そのまま。30 ステップは 乗れない', () => {
    const s = ride();
    const id = s.board();
    climb(s, 300);
    const y = s.friendPos(id).y;
    expect(y).toBeGreaterThan(FEET + 15);
    s.press(1, { getOff: true });
    s.step(2);
    expect(s.info(1)?.stage).toBe('down');
    const a = s.friendPos(id).y;
    s.step(60);
    expect(a - s.friendPos(id).y).toBeCloseTo(4, 0);
    for (let i = 0; i < 10; i++) {
      s.press(1, { getOff: true, forward: i % 2 === 0, back: i % 2 === 1 });
      s.step(3);
    }
    s.press(1, {});
    const at = land(s);
    expect(at.y).toBeCloseTo(FEET, 1);
    expect(s.mount(1, id)).toBe('wait');
    s.step(tuning().landCooldownSteps!);
    s.pin(id);
    expect(s.mount(1, id)).toBe('front');
  });

  it('「上がる」を 押すと やめて 飛びつづける', () => {
    const s = ride();
    const id = s.board();
    climb(s, 240);
    s.press(1, { getOff: true });
    s.step(30);
    expect(s.info(1)?.stage).toBe('down');
    const y = s.friendPos(id).y;
    s.press(1, { up: true });
    s.step(60);
    expect(s.info(1)?.stage).toBe('fly');
    expect(s.friendPos(id).y).toBeGreaterThan(y + 2);
  });

  it('AC38（流れ）: 真下が 水なら よこの 安全な 所へ 行ってから。なければ 降りずに 首を ふる', () => {
    const w = flatWorld();
    const s = ride({ world: w });
    const id = s.board();
    climb(s, 240);
    const under = s.friendPos(id);
    w.fill(Math.floor(under.x) - 6, FEET - 1, Math.floor(under.z) - 6, Math.floor(under.x) + 6, FEET - 1, Math.floor(under.z) + 6, 'water');
    s.press(1, { getOff: true });
    const at = land(s);
    expect(at.y).toBeCloseTo(FEET, 1);
    expect(Math.max(Math.abs(at.x - under.x), Math.abs(at.z - under.z))).toBeGreaterThan(5);
    expect(flat(at, under)).toBeLessThanOrEqual(12);

    const sea = flatWorld();
    const t = ride({ world: sea });
    const tid = t.board();
    climb(t, 240);
    sea.fill(0, FEET - 1, 0, 95, FEET - 1, 95, 'water');
    t.press(1, { getOff: true });
    t.step(120);
    expect(t.log.refuse).toEqual([1]);
    expect(t.info(1)?.stage).toBe('fly');
    expect(t.friendPos(tid).y).toBeGreaterThan(FEET + 10);
  });

  it('AC38: 降りる とちゅうで 妖怪が 近づいても 着く所は 変わらない。ふさがったら さがし直す', () => {
    const run = (change?: (s: S, under: { x: number; y: number; z: number }) => void) => {
      const w = flatWorld();
      const s = ride({ world: w });
      const id = s.board();
      climb(s, 240);
      const under = s.friendPos(id);
      s.press(1, { getOff: true });
      s.step(60);
      change?.(s, under);
      return { s, w, at: land(s), under };
    };
    const plain = run();
    const foe = run((s, u) => {
      s.r.m.spawn('karakasa', u.x + 5, FEET, u.z, { ai: false });
    });
    expect(flat(foe.at, plain.at)).toBeLessThanOrEqual(0.1);
    const filled = run((s, u) => s.r.world.fill(Math.floor(u.x) - 1, FEET, Math.floor(u.z) - 1, Math.floor(u.x) + 1, FEET + 2, Math.floor(u.z) + 1, 'stone'));
    expect(filled.at.y === FEET || filled.at.y === FEET + 3).toBe(true);
    expect(filled.w.isSolid(Math.floor(filled.at.x), Math.floor(filled.at.y + 0.5), Math.floor(filled.at.z))).toBe(false);
  });
});

describe('AC38: マネージャが 妖怪と noLandAt を わたす', () => {
  /** 高く 上がって から、`before` を して「降りる」 */
  const run = (before?: (s: S, u: { x: number; y: number; z: number }) => void, options?: Record<string, unknown>) => {
    const s = ride({ options });
    const id = s.board();
    climb(s, 240);
    const under = s.friendPos(id);
    before?.(s, under);
    s.press(1, { getOff: true });
    return { at: land(s), under };
  };

  it('前から いる 妖怪の よこ 10 より 近くには 降りない（対照: いなければ 真下）', () => {
    const plain = run();
    expect(flat(plain.at, plain.under)).toBeLessThanOrEqual(1.5);
    const foe = { x: 0, z: 0 };
    const near = run((s, u) => {
      Object.assign(foe, { x: u.x + 3, z: u.z });
      s.r.m.spawn('karakasa', foe.x, FEET, foe.z, { ai: false });
    });
    expect(flat(near.at, { ...near.at, ...foe })).toBeGreaterThanOrEqual(10);
  });

  it('昼の 一反木綿は 妖怪の 距離に 数えない（近くに いても 真下へ 降りる）', () => {
    const near = run((s, u) => {
      s.r.m.spawn('ittan_momen', u.x + 5, FEET + 6, u.z, { ai: false });
    });
    expect(flat(near.at, near.under)).toBeLessThanOrEqual(1.5);
  });

  it('noLandAt の 所には 降りない', () => {
    const ng = run(undefined, { noLandAt: (x: number) => Math.abs(x - CENTER) < 12 });
    expect(Math.abs(ng.at.x - CENTER)).toBeGreaterThanOrEqual(12);
  });

  it('AC48: 飛んでいる 間の 安全な所さがしは 30 ステップに 1 回まで', () => {
    let calls = 0;
    const s = ride({ options: { noLandAt: () => (calls++, false) } });
    s.board();
    s.press(1, { forward: true });
    let last = calls;
    let searched = 0;
    s.step(600, () => {
      if (calls !== last) searched++;
      last = calls;
    });
    expect(searched, '飛んでいる 間も さがす（セーブの 足もと）').toBeGreaterThan(0);
    expect(searched).toBeLessThanOrEqual(21);
  });
});

describe('ゲージ（AC39〜AC41・§4.8）', () => {
  it('はじめは 108,000。乗ると 1 ずつ へり、降りると 3 ずつ、たこは 9 ずつ。世界が 止まれば 変わらない', () => {
    const kite = { up: false };
    const s = ride({ options: { kiteOf: () => (kite.up ? { x: CENTER, y: FEET + 20, z: CENTER } : null) } });
    expect(s.config.momenGaugeSteps).toBe(108000);
    expect(s.config.momenRideMinSteps).toBe(7200);
    s.config.momenGaugeSteps = 600;
    s.config.momenRideMinSteps = 100;
    s.board();
    expect(s.api.momenGauge(1)).toBeGreaterThan(590);
    s.api.setMomenGauge(1, 600);
    s.step(200);
    expect(s.api.momenGauge(1)).toBe(400);
    expect(s.info(1)!.gauge).toBe(400);
    s.press(1, { getOff: true });
    s.step(2);
    const a = s.api.momenGauge(1);
    expect(s.api.momenGauge(1), '世界が 止まる（update が ない）間は 同じ').toBe(a);
    s.step(20);
    expect(s.api.momenGauge(1) - a).toBe(60);
    kite.up = true;
    const b = s.api.momenGauge(1);
    s.step(10);
    expect(s.api.momenGauge(1) - b).toBe(90);
    s.step(100);
    expect(s.api.momenGauge(1)).toBe(600);
  });

  it('AC40: のこり 3,600 で 知らせが 1 回。7,199 は 乗れず 7,200 は 乗れる', () => {
    const s = ride();
    const id = s.friend(1);
    s.pin(id);
    const min = s.config.momenRideMinSteps!;
    const notice = s.config.momenNoticeSteps!;
    expect(notice).toBe(3600);
    // 固定の 間も たまるので、乗る 直前に 置きなおす
    s.api.setMomenGauge(1, min - 1);
    expect(s.mount(1, id)).toBe('sleepy');
    s.api.setMomenGauge(1, min);
    expect(s.mount(1, id)).toBe('front');
    s.step(2);
    s.api.setMomenGauge(1, notice + 10);
    s.step(9);
    expect(s.log.notice).toEqual([]);
    s.step(60);
    expect(s.log.notice).toEqual([1]);
  });

  it('AC41: 0 に なると 何を 押しても 安全な 所へ 降りる', () => {
    const s = ride();
    const id = s.board();
    climb(s, 240);
    s.api.setMomenGauge(1, 5);
    s.press(1, { up: true, forward: true, right: true, getOff: true });
    s.step(10);
    expect(s.info(1)?.stage).toBe('auto');
    const at = land(s);
    expect(at.y).toBeCloseTo(FEET, 1);
    expect(flat(s.friendPos(id), s.r.player.position)).toBeLessThanOrEqual(6);
    expect(s.r.hits).toEqual([]);
  });

  it('AC41: 安全な 所の ない 海は、さがしてから 水面へ そっと', () => {
    withTuning({ seaGiveUpSteps: 600 }, () => {
      const w = flatWorld();
      const s = ride({ world: w });
      s.board();
      climb(s, 120);
      w.fill(0, FEET - 1, 0, 95, FEET - 1, 95, 'water');
      s.api.setMomenGauge(1, 1);
      s.step(590);
      expect(s.info(1)?.stage).toBe('auto');
      const at = land(s, 900);
      expect(at.y).toBeGreaterThan(FEET - 1.5);
      expect(at.y).toBeLessThan(FEET + 1);
      expect(s.r.hits).toEqual([]);
    });
  });

  it('実績の 時間: 持ち主の 飛行で 1 ステップに 1 回（2 人でも）', () => {
    const s = ride({ two: true });
    const id = s.board();
    s.board2(id);
    s.log.steps.length = 0;
    s.step(100);
    expect(s.log.steps).toHaveLength(100);
    expect(new Set(s.log.steps)).toEqual(new Set([1]));
  });
});

describe('乗れないはんい（AC43）', () => {
  const zone = { x0: Math.floor(CENTER) + 10, z0: 0, x1: 95, z1: 95 };

  it('乗って 入ると 外の 安全な 所で 降ろす', () => {
    const s = ride({ options: { noRideZones: () => [zone] } });
    s.board();
    s.press(1, { forward: true });
    const at = land(s, 900);
    expect(at.x).toBeLessThan(zone.x0);
    expect(at.x).toBeGreaterThan(zone.x0 - 10);
    expect(at.y).toBeCloseTo(FEET, 1);
  });

  it('中では 乗れない。空なら 何も 起きない', () => {
    const s = ride({ options: { noRideZones: () => [{ x0: 0, z0: 0, x1: 95, z1: 95 }] } });
    const id = s.friend(1);
    s.pin(id);
    expect(s.mount(1, id)).toBe('refuse');
    const t = ride({ options: { noRideZones: () => [] } });
    t.board();
    t.press(1, { forward: true });
    t.step(120);
    expect(t.info(1)?.stage).toBe('fly');
  });
});

describe('保存（AC42）', () => {
  it('ゲージ・知らせ・回数を 人ごとに 書き、読むと 同じ。無い・おかしな 数は おさめる', () => {
    const a = ride();
    a.board();
    a.step(300);
    const data = JSON.parse(JSON.stringify(a.api.serializeMomen()));
    expect(data.p1.gauge).toBe(a.api.momenGauge(1));
    expect(data.p1.rides).toBe(1);
    expect(data.p2).toBeNull();
    const b = ride();
    b.api.restoreMomen(data);
    expect(b.api.momenRide?.(1) ?? null).toBeNull();
    expect(Math.abs(b.api.momenGauge(1) - data.p1.gauge)).toBeLessThanOrEqual(3);
    for (const [gauge, want] of [[undefined, 108000], ['x', 108000], [-5, 0], [1e9, 108000]] as const) {
      b.api.restoreMomen({ p1: { ...data.p1, gauge }, p2: null });
      expect(b.api.momenGauge(1), `${gauge}`).toBe(want);
    }
  });

  it('飛んでいる 間の セーブの 足もとは 地面。乗っていなければ null', () => {
    const s = ride();
    const id = s.board();
    climb(s, 240);
    const spot = s.api.momenSaveSpot(1)!;
    expect(spot).not.toBeNull();
    expect(spot.y).toBeCloseTo(FEET, 1);
    expect(flat(spot, s.friendPos(id))).toBeLessThanOrEqual(48);
    s.press(1, { getOff: true });
    land(s);
    expect(s.api.momenSaveSpot(1)).toBeNull();
  });
});
