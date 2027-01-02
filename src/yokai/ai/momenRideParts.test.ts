import { describe, expect, it } from 'vitest';
import { ActionState, type Action } from '../../input/actions';
import { DEFAULT_KEY_BINDINGS } from '../../input/actions';
import { DEFAULT_PLAY_BINDS } from '../../input/gamepad/mapping';
import type { Vec3 } from '../../contracts';
import { CENTER, FEET, flatWorld } from './momenTestKit';

/**
 * MOMEN-1 PR 3 の 純粋な 部品（AC31・35・38・44・48・76）。約束は docs/tickets/MOMEN-1-contract.md「PR 3」。
 */
const files = import.meta.glob<Record<string, unknown>>(['./rideControls.ts', './rideSpot.ts', './rideAhead.ts'], { eager: true });
function part<T>(file: string, name: string): T {
  const f = files[`./${file}.ts`]?.[name];
  expect(f, `${file}.ts の ${name}`).toBeDefined();
  return f as T;
}

type Read = (a: ActionState, yaw: number) => Record<string, unknown>;

describe('AC31: キーと パッドの 操作', () => {
  const key = (code: string) => DEFAULT_KEY_BINDINGS[code]!;
  const press = (...actions: Action[]) => {
    const a = new ActionState();
    for (const x of actions) a.press(x);
    return part<Read>('rideControls', 'readRideInput')(a, 30);
  };
  const none = { forward: false, back: false, left: false, right: false, up: false, down: false, getOff: false, yawDeg: 30 };

  it.each([
    ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'back'], ['KeyA', 'left'], ['KeyD', 'right'],
    ['Space', 'up'], ['ShiftLeft', 'down'],
  ])('キー %s → %s', (code, field) => {
    expect(press(key(code))).toEqual({ ...none, [field]: true });
  });

  it('右クリック・L2 は 降りる（押した 瞬間だけ）', () => {
    expect(press('secondary')).toEqual({ ...none, getOff: true });
    const a = new ActionState();
    a.press('secondary');
    a.endFrame();
    expect(part<Read>('rideControls', 'readRideInput')(a, 30).getOff).toBe(false);
  });

  it('パッド: 下のボタン = 上がる・右のボタン = 下がる・L2 = 降りる', () => {
    expect(press(DEFAULT_PLAY_BINDS.faceBottom!).up).toBe(true);
    expect(press(DEFAULT_PLAY_BINDS.faceRight!).down).toBe(true);
    expect(press(DEFAULT_PLAY_BINDS.l2!).getOff).toBe(true);
  });

  it('AC35: 乗っている 間は たたく・置く・すてる を わたさない', () => {
    const blocked = part<readonly Action[]>('rideControls', 'RIDE_BLOCKED');
    for (const a of ['primary', 'secondary', 'drop', 'dropStack'] as const) expect(blocked).toContain(a);
    for (const a of ['toggleInventory', 'openStartMenu', 'hotbarNext'] as const) expect(blocked).not.toContain(a);
  });
});

describe('AC44: カメラの きょり', () => {
  it.each([4, 5])('%i → 30 ステップで 7、降りて 30 ステップで もどる。1 ステップ 0.25 以下', (base) => {
    const cam = part<() => { step(riding: boolean, base?: number): number }>('rideControls', 'createRideCamera')();
    let last = base;
    let worst = 0;
    const run = (riding: boolean, n: number) => {
      for (let i = 0; i < n; i++) {
        const d = base + cam.step(riding, base);
        worst = Math.max(worst, Math.abs(d - last));
        last = d;
      }
      return last;
    };
    expect(run(false, 5)).toBe(base);
    expect(run(true, 30)).toBeCloseTo(7, 1);
    expect(run(true, 100)).toBeCloseTo(7, 1);
    expect(run(false, 30)).toBeCloseTo(base, 1);
    expect(worst).toBeLessThanOrEqual(0.25);
  });
});

describe('AC76: 残り距離と 速さ', () => {
  it.each([
    [60, 59, 7], [32, 59, 7], [30, 59, 6.5], [24, 59, 5], [16, 59, 3], [8, 59, 3], [4, 48, 3], [60, 4, 0], [60, 0, 0],
  ])('帯 %i・体の 列 %i → %f', (band, near, want) => {
    expect(part<(b: number, n: number) => number>('rideAhead', 'rideSpeedCap')(band, near)).toBeCloseTo(want, 3);
  });

  type Ahead = (drawn: (x: number, z: number) => boolean, x: number, z: number, yaw: number) => { band: number; near: number };
  it('前の まだの 列までを はかる。よこの 列は 帯だけに 数える。うしろは 数えない', () => {
    const ahead = part<Ahead>('rideAhead', 'remainingAhead');
    const all = ahead(() => true, CENTER, CENTER, 90);
    expect(all.band).toBeGreaterThanOrEqual(32);
    expect(all.near).toBeGreaterThanOrEqual(32);
    const front = ahead((x) => x < 80, CENTER, CENTER, 90);
    for (const v of [front.band, front.near]) {
      expect(v).toBeGreaterThanOrEqual(27);
      expect(v).toBeLessThanOrEqual(32);
    }
    const side = ahead((x, z) => !(x >= 60 && z >= CENTER + 10), CENTER, CENTER, 90);
    expect(side.band).toBeLessThan(16);
    expect(side.near).toBeGreaterThanOrEqual(32);
    expect(ahead((x) => x > 20, CENTER, CENTER, 90).band).toBeGreaterThanOrEqual(32);
  });
});

type Find = (
  world: ReturnType<typeof flatWorld>,
  from: Vec3,
  o: { range: number; threats?: Vec3[]; noLandAt?: (x: number, y: number, z: number) => boolean; zones?: { x0: number; z0: number; x1: number; z1: number }[] },
) => Vec3 | null;

describe('AC38: 安全な 所', () => {
  const find: Find = (...a) => part<Find>('rideSpot', 'findRideSpot')(...a);
  const from = { x: CENTER, y: FEET + 20, z: CENTER };
  const C = Math.floor(CENTER);
  const dist = (p: Vec3) => Math.hypot(p.x - from.x, p.z - from.z);
  /** まん中の (2r+1) 角の 地面を block に */
  const patch = (block: 'water' | 'magma' | 'leaves', r = 5) => {
    const w = flatWorld();
    w.fill(C - r, FEET - 1, C - r, C + r, FEET - 1, C + r, block as never);
    return w;
  };

  it('平らなら 真下', () => {
    const at = find(flatWorld(), from, { range: 48 })!;
    expect(at.y).toBe(FEET);
    expect(dist(at)).toBeLessThanOrEqual(0.8);
  });

  it.each(['water', 'magma', 'leaves'] as const)('%s には 降りない', (block) => {
    const at = find(patch(block), from, { range: 48 })!;
    expect(Math.max(Math.abs(at.x - from.x), Math.abs(at.z - from.z))).toBeGreaterThan(block === 'magma' ? 6 : 5);
    expect(dist(at)).toBeLessThanOrEqual(10);
  });

  it('がけの はじ（3 より 深い 落差の となり）には 降りない', () => {
    const w = flatWorld();
    w.fill(C + 2, FEET - 5, 0, 95, FEET - 1, 95, 'air' as never);
    const at = find(w, { ...from, x: C + 1.5 }, { range: 48 })!;
    expect(at.x).toBeLessThan(C + 1);
    expect(at.y).toBe(FEET);
  });

  it('アスレチック・がしゃどくろ（noLandAt）と 乗れないはんい の 外', () => {
    const ng = find(flatWorld(), from, { range: 48, noLandAt: (x) => Math.abs(x - CENTER) < 6 })!;
    expect(Math.abs(ng.x - CENTER)).toBeGreaterThanOrEqual(6);
    const out = find(flatWorld(), from, { range: 48, zones: [{ x0: C - 8, z0: C - 8, x1: C + 8, z1: C + 8 }] })!;
    expect(Math.max(Math.abs(out.x - from.x), Math.abs(out.z - from.z))).toBeGreaterThan(8);
  });

  it('おそう 妖怪から よこ 10 以上（高さの 差が 6 より 大きい ものは 数えない）', () => {
    const foe = { x: CENTER, y: FEET, z: CENTER };
    expect(dist(find(flatWorld(), from, { range: 48, threats: [foe] })!)).toBeGreaterThanOrEqual(10);
    expect(dist(find(flatWorld(), from, { range: 48, threats: [{ ...foe, y: FEET + 12 }] })!)).toBeLessThanOrEqual(0.8);
  });

  /** 海の 中の 石の 細道（x 44〜52）。西の はしの 妖怪から どこも 10 未満 */
  const strip = () => {
    const w = flatWorld();
    w.fill(0, FEET - 1, 0, 95, FEET - 1, 95, 'water');
    w.fill(44, FEET - 1, 47, 52, FEET - 1, 49, 'stone');
    return w;
  };
  const foe = { x: 44.5, y: FEET, z: 48.5 };

  it('妖怪だけで ぜんぶ だめなら、妖怪から いちばん 遠い所', () => {
    expect(Math.abs(find(strip(), from, { range: 48 })!.x - from.x), '妖怪が なければ 近い所').toBeLessThanOrEqual(0.8);
    const at = find(strip(), from, { range: 48, threats: [foe] })!;
    expect(at, '距離の 条件だけは はずす').not.toBeNull();
    expect(at.y).toBe(FEET);
    expect(at.x).toBeGreaterThanOrEqual(51);
    expect(Math.hypot(at.x - foe.x, at.z - foe.z)).toBeLessThan(10);
  });

  it('はずすのは 距離だけ（水・noLandAt は そのまま）', () => {
    const ng = find(strip(), from, { range: 48, threats: [foe], noLandAt: (x) => x >= 49 })!;
    expect(ng.x).toBeGreaterThan(47);
    expect(ng.x).toBeLessThan(49);
    expect(find(patch('water', 60), from, { range: 48, threats: [foe] })).toBeNull();
  });

  it('AC48: 広さ 24 → 48 で、ブロックを 見る 回数は 4.8 倍 以下', () => {
    const count = (range: number) => {
      const w = flatWorld(128, 128);
      w.fill(0, FEET - 1, 0, 127, FEET - 1, 127, 'water');
      let n = 0;
      const get = w.getBlock.bind(w);
      const solid = w.isSolid.bind(w);
      w.getBlock = (x, y, z) => (n++, get(x, y, z));
      w.isSolid = (x, y, z) => (n++, solid(x, y, z));
      expect(find(w, { x: 64.5, y: FEET + 20, z: 64.5 }, { range })).toBeNull();
      return n;
    };
    const small = count(24);
    expect(small).toBeGreaterThan(0);
    expect(count(48)).toBeLessThanOrEqual(small * 4.8);
  });
});
