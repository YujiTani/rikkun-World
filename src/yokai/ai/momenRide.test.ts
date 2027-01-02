import { describe, expect, it } from 'vitest';
import { ride, tuning } from './momenRideKit';
import { CENTER, FEET, flat, flatWorld } from './momenTestKit';

/**
 * MOMEN-1 PR 3: 乗る・飛ぶ・2 人乗り（docs/design/MOMEN-1.md §4.5・§4.6・AC29・30・32〜34・47・71・76・77・86〜89）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 3」。
 */
const STEPS_PER_SEC = 60;
/** ステップ n の 間の よこの 道のり */
function travel(s: ReturnType<typeof ride>, id: number, n: number): number {
  const a = s.friendPos(id);
  s.step(n);
  return flat(a, s.friendPos(id));
}
/** 広い 世界（前へ 長く 飛ぶ） */
const wide = () => flatWorld(320, 96);

describe('乗る（AC71・§4.5）', () => {
  it('固定で 待つ 友だちを ねらって 乗る。乗った 人は 背中の 上', () => {
    const s = ride();
    const id = s.board();
    const at = s.info(1)!;
    expect(at).toMatchObject({ id, owner: 1, seat: 'front', stage: 'fly' });
    const f = s.friendPos(id);
    expect(flat(at.hold, f)).toBeLessThanOrEqual(1.5);
    expect(at.hold.y - f.y).toBeGreaterThanOrEqual(0);
    expect(at.hold.y - f.y).toBeLessThanOrEqual(1);
    expect(s.log.mount).toEqual([[1, 'front']]);
  });

  it('箱の はし（よこ 0.9）を ねらっても 乗れる。外れ・固定していない・4 より 遠いは none', () => {
    const s = ride();
    const id = s.friend();
    expect(s.mount(1, id), '固定して いない').toBe('none');
    s.pin(id);
    const [o] = s.aim(1, id);
    const e = s.friendPos(id);
    const at = (z: number, y: number) => {
      const d = { x: e.x - o.x, y: y - o.y, z: e.z + z - o.z };
      const l = Math.hypot(d.x, d.y, d.z);
      return { x: d.x / l, y: d.y / l, z: d.z / l };
    };
    expect(s.api.momenMount, 'momenMount が ある').toBeDefined();
    expect(s.api.momenMount(1, o, at(2, e.y + 0.5)), '外れ').toBe('none');
    expect(s.api.momenRideTarget(o, at(0.9, e.y + 0.5), 1)).toBe(id);
    expect(s.api.momenMount(1, o, at(0.9, e.y + 0.5))).toBe('front');

    const far = ride();
    const fid = far.friend(1, 5);
    far.pin(fid);
    expect(far.mount(1, fid), '4 ブロックより 遠い').toBe('none');
  });

  it('条件が だめなら refuse（地上で ない・いす・だっこ など = rideAllowed）', () => {
    const s = ride({ options: { rideAllowed: () => false } });
    const id = s.friend();
    s.pin(id);
    expect(s.mount(1, id)).toBe('refuse');
    expect(s.info(1)).toBeNull();
  });
});

describe('飛ぶ（AC29・AC30）', () => {
  it('前へ: 30 ステップで 7 の 95% 以上。60 ステップで ダッシュ（5.6）より 長く 進む', () => {
    const s = ride({ world: wide() });
    const id = s.board();
    s.press(1, { forward: true });
    s.step(30);
    expect(s.info(1)!.speed).toBeGreaterThanOrEqual(7 * 0.95);
    const d = travel(s, id, 60);
    expect(d).toBeGreaterThan(5.6);
    expect(d).toBeCloseTo(7, 0);
    expect(s.info(1)!.hold.x, '向いて いる 東へ').toBeGreaterThan(CENTER + 7);
  });

  it('上・下・後ろの 速さは 4・4・2。上と 下の 両方は 高さが 変わらない', () => {
    const s = ride({ world: wide() });
    const id = s.board();
    const dy = (keys: Parameters<typeof s.press>[1]) => {
      s.press(1, keys);
      s.step(45);
      const y = s.friendPos(id).y;
      s.step(STEPS_PER_SEC);
      return s.friendPos(id).y - y;
    };
    expect(dy({ up: true })).toBeCloseTo(4, 0);
    expect(Math.abs(dy({ up: true, down: true }))).toBeLessThanOrEqual(0.1);
    expect(dy({ down: true })).toBeCloseTo(-4, 0);
    s.press(1, { back: true });
    s.step(45);
    expect(travel(s, id, 60)).toBeCloseTo(2, 0);
    expect(s.info(1)!.speed).toBeCloseTo(-2, 1);
  });

  it('手を はなすと 30 ステップ以内に 止まり、600 ステップ 落ちない（カメラの 中心 = hold は ゆれない）', () => {
    const s = ride({ world: wide() });
    const id = s.board();
    s.press(1, { forward: true, up: true });
    s.step(90);
    s.press(1, {});
    s.step(30);
    expect(s.info(1)!.speed).toBeCloseTo(0, 3);
    const y = s.friendPos(id).y;
    const hold = s.info(1)!.hold;
    expect(y).toBeGreaterThan(FEET + 3);
    let worst = 0;
    s.step(600, () => (worst = Math.max(worst, Math.abs(s.info(1)!.hold.y - hold.y), Math.abs(s.info(1)!.hold.x - hold.x))));
    expect(Math.abs(s.friendPos(id).y - y)).toBeLessThanOrEqual(0.1);
    expect(worst).toBeLessThanOrEqual(0.001);
  });

  it('A・D で 1 秒に 90 度 向きが 変わり、そちらへ 進む', () => {
    const s = ride({ world: wide() });
    const id = s.board();
    s.press(1, { right: true });
    s.step(60);
    expect(s.info(1)!.yawDeg).toBeCloseTo(180, -0.7);
    s.press(1, { forward: true });
    s.step(30);
    const a = s.friendPos(id);
    s.step(30);
    const b = s.friendPos(id);
    expect(b.z - a.z, '南へ').toBeGreaterThan(2.5);
    expect(Math.abs(b.x - a.x)).toBeLessThan(0.3);
  });

  it('カメラの 向き（マウス）へ 向く', () => {
    const s = ride();
    s.board();
    s.cam[1] = 200;
    // 移動の 入力が 入ってから 向く（オーナー 2027-01-03）
    s.press(1, { forward: true });
    s.step(30);
    expect(s.info(1)!.yawDeg).toBeCloseTo(200, 0);
  });
});

describe('飛べる所（§4.6）', () => {
  it('AC32: 上は 9 か所の いちばん高い 地形 ＋ 24。見る 列は 1 ステップに 9 つ まで。40 下がっても ゆっくり', () => {
    const ground = { h: FEET };
    let calls = 0;
    const s = ride({ world: wide(), options: { terrainHeight: (x: number) => (calls++, x >= CENTER + 10 ? ground.h + 10 : FEET) } });
    const id = s.board();
    s.press(1, { up: true });
    let most = 0;
    let before = calls;
    s.step(600, () => {
      most = Math.max(most, calls - before);
      before = calls;
    });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(9);
    // よこ 16 先が ＋10 の 地形
    expect(Math.abs(s.friendPos(id).y - (FEET + 10 + 24))).toBeLessThanOrEqual(1.5);
    ground.h = FEET - 40;
    let drop = 0;
    let y = s.friendPos(id).y;
    s.step(300, () => {
      const now = s.friendPos(id).y;
      drop = Math.max(drop, y - now);
      y = now;
    });
    expect(drop).toBeGreaterThan(0.02);
    expect(drop).toBeLessThanOrEqual(0.0501);
    expect(Math.abs(s.friendPos(id).y - (FEET + 24))).toBeLessThanOrEqual(1.5);
  });

  it('AC32: 世界の 天井から 8 以上 あける', () => {
    const s = ride({ options: { terrainHeight: () => 50 } });
    const id = s.board();
    s.press(1, { up: true });
    s.step(900);
    expect(s.friendPos(id).y).toBeLessThanOrEqual(64 - 8 + 0.01);
    expect(s.friendPos(id).y).toBeGreaterThan(64 - 10);
  });

  it('AC33: 壁は 手前で 止まる。体は 重ならず、ブロックは 変わらず、乗ったまま。ななめは そって 進む', () => {
    const w = flatWorld();
    const wall = Math.floor(CENTER) + 8;
    w.fill(wall, FEET, 0, wall, 60, 95, 'stone');
    const s = ride({ world: w, options: { terrainHeight: () => FEET } });
    const id = s.board();
    s.press(1, { forward: true });
    s.step(600);
    const x = s.friendPos(id).x;
    expect(x).toBeGreaterThan(wall - 2);
    expect(x).toBeLessThanOrEqual(wall - 0.5);
    expect(w.getBlock(wall, FEET, Math.floor(CENTER))).toBe(w.getBlock(wall, 60, 0));
    expect(s.info(1)?.stage).toBe('fly');
    const z = s.friendPos(id).z;
    s.cam[1] = 135;
    s.step(120);
    expect(s.friendPos(id).z - z, 'かべに そって 南へ').toBeGreaterThan(3);
    expect(s.friendPos(id).x).toBeLessThanOrEqual(wall - 0.5);
  });

  it.each(['leaves', 'water'] as const)('AC33: %s の かべ（葉・滝）も 手前で 止まり、変わらない', (block) => {
    const w = flatWorld();
    const wall = Math.floor(CENTER) + 8;
    w.fill(wall, FEET, 0, wall, 60, 95, block);
    const s = ride({ world: w, options: { terrainHeight: () => FEET } });
    const id = s.board();
    s.press(1, { forward: true });
    s.step(600);
    expect(s.friendPos(id).x).toBeGreaterThan(wall - 2);
    expect(s.friendPos(id).x).toBeLessThanOrEqual(wall - 0.5);
    for (const y of [FEET, FEET + 1, 40]) expect(w.getBlock(wall, y, Math.floor(CENTER))).toBe(block);
    expect(s.info(1)?.stage).toBe('fly');
    expect(s.r.hits).toEqual([]);
  });

  it('AC33: 世界の はしで 止まる', () => {
    const s = ride();
    const id = s.board();
    s.press(1, { forward: true });
    s.step(600);
    expect(s.friendPos(id).x).toBeGreaterThan(96 - 3);
    expect(s.friendPos(id).x).toBeLessThanOrEqual(96 - 0.5);
    expect(s.info(1)?.stage).toBe('fly');
  });

  it('AC33: 地下の 入口（地面が 上に 6 以上）で 止まる', () => {
    const mouth = Math.floor(CENTER) + 8;
    const s = ride({ options: { groundY: (x: number) => (x >= mouth ? FEET + 10 : FEET), terrainHeight: () => FEET } });
    const id = s.board();
    s.press(1, { forward: true });
    s.step(600);
    expect(s.friendPos(id).x).toBeGreaterThan(mouth - 2);
    expect(s.friendPos(id).x).toBeLessThanOrEqual(mouth + 0.5);
    expect(s.info(1)?.stage).toBe('fly');
  });

  it('下は 地面・水面から 0.5。水には 入らない', () => {
    const w = flatWorld();
    const s = ride({ world: w });
    const id = s.board();
    w.fill(0, FEET - 1, 0, 95, FEET - 1, 95, 'water');
    s.press(1, { down: true });
    s.step(300);
    expect(s.friendPos(id).y).toBeGreaterThanOrEqual(FEET + 0.5 - 0.05);
    expect(s.friendPos(id).y).toBeLessThanOrEqual(FEET + 1);
  });

  it('AC34: 体の 通る 列が まだ なら 止まって 落ちない。できたら 押したままで 進む', () => {
    const rest = { band: 59, near: 59 };
    const s = ride({ world: wide(), options: { rideRemaining: () => ({ ...rest }) } });
    const id = s.board();
    s.press(1, { forward: true });
    s.step(60);
    rest.near = 3;
    s.step(120);
    expect(s.info(1)!.speed).toBeCloseTo(0, 2);
    const a = s.friendPos(id);
    s.step(120);
    expect(flat(a, s.friendPos(id))).toBeLessThanOrEqual(0.01);
    expect(s.friendPos(id).y).toBeGreaterThanOrEqual(a.y - 0.01);
    rest.near = 59;
    s.step(90);
    expect(s.info(1)!.speed).toBeCloseTo(7, 1);
  });

  it.each([
    [60, 7], [32, 7], [28, 6], [24, 5], [20, 4], [16, 3], [8, 3],
  ])('AC76: 残り %i → 速さ %i', (band, speed) => {
    const s = ride({ world: wide(), options: { rideRemaining: () => ({ band, near: 59 }) } });
    s.board();
    s.press(1, { forward: true });
    s.step(90);
    expect(Math.abs(s.info(1)!.speed - speed)).toBeLessThanOrEqual(0.05);
  });

  it('AC77: 7 ↔ 3 は 1 秒かけて。1 ステップの 変わりは 0.067 以下。残り距離は 10 ステップに 1 回まで', () => {
    const rest = { band: 60, near: 60 };
    let calls = 0;
    const s = ride({ world: wide(), options: { rideRemaining: () => (calls++, { ...rest }) } });
    s.board();
    s.press(1, { forward: true });
    s.step(60);
    const from = calls;
    let steps = 0;
    let worst = 0;
    let last = s.info(1)!.speed;
    const watch = () => {
      steps++;
      const v = s.info(1)!.speed;
      worst = Math.max(worst, Math.abs(v - last));
      last = v;
    };
    for (const [band, target] of [[16, 3], [60, 7]] as const) {
      rest.band = band;
      s.step(10, watch); // 10 ステップに 1 回 見るので、ここまでに 気づく
      const took = (() => {
        for (let n = 0; n < 200; n++) {
          if (Math.abs(s.info(1)!.speed - target) < 0.05) return n;
          s.step(1, watch);
        }
        return -1;
      })();
      expect(took, `${target} まで`).toBeGreaterThanOrEqual(45);
      expect(took).toBeLessThanOrEqual(61);
    }
    expect(worst).toBeLessThanOrEqual(0.068);
    expect(calls - from).toBeGreaterThan(0);
    expect(calls - from).toBeLessThanOrEqual(Math.floor(steps / 10) + 1);
  });

  it('AC47: 2 体を 2 人で 飛ばしても、ブロックを 見る 回数は 1 人の 2.4 倍 以下', () => {
    const count = (two: boolean) => {
      const w = wide();
      const s = ride({ world: w, two });
      s.friend(1);
      if (two) {
        Object.assign(s.p2.position, { x: CENTER, y: FEET, z: CENTER + 20 });
        s.friend(2);
      }
      const id = s.api.momenFriend(1)!; // 2 体目を 読みこむと 体は 出し直し
      s.pin(id);
      expect(s.mount(1, id)).toBe('front');
      if (two) {
        const id2 = s.api.momenFriend(2)!;
        s.pin(id2);
        expect(s.mount(2, id2)).toBe('front');
      }
      let n = 0;
      const get = w.getBlock.bind(w);
      const solid = w.isSolid.bind(w);
      w.getBlock = (x, y, z) => (n++, get(x, y, z));
      w.isSolid = (x, y, z) => (n++, solid(x, y, z));
      s.press(1, { forward: true });
      s.press(2, { forward: true });
      s.step(240);
      return n;
    };
    const one = count(false);
    expect(one).toBeGreaterThan(0);
    expect(count(true)).toBeLessThanOrEqual(one * 2.4);
  });

  it('乗っている 人は 夜の 一反木綿に ねらわれない（前も うしろも）', () => {
    const s = ride({ two: true, phase: 'night' });
    const id = s.board();
    s.board2(id);
    const foe = s.r.spawn(8, 12);
    let attacked = false;
    s.step(900, () => (attacked ||= s.r.phase(foe) === 'windup'));
    expect(attacked).toBe(false);
  });
});

describe('2 人乗り（AC86〜AC89）', () => {
  it('AC86: 持ち主が 乗る 友だちに、友だちの いない 人が うしろに 乗る', () => {
    const s = ride({ two: true });
    const id = s.board();
    expect(s.api.hasMomenFriend(2)).toBe(false);
    s.board2(id);
    expect(s.info(2)).toMatchObject({ id, owner: 1, seat: 'back' });
    expect(s.log.mount).toEqual([[1, 'front'], [2, 'back']]);
  });

  it('AC86: 持ち主が 乗って いなければ 乗れない。遠いと 乗れない', () => {
    const s = ride({ two: true });
    const id = s.friend(1);
    s.pin(id);
    Object.assign(s.p2.position, { x: CENTER + 3, y: FEET, z: CENTER + 2 });
    expect(s.mount(2, id)).toBe('none');
    expect(s.mount(1, id)).toBe('front');
    s.step(2);
    Object.assign(s.p2.position, { x: s.info(1)!.hold.x, y: FEET, z: s.info(1)!.hold.z + 5.5 });
    expect(s.mount(2, id)).toBe('none');
    expect(s.info(2)).toBeNull();
  });

  it('AC87: 席は 前の 人の うしろ。うしろの 人の 操作は きかない', () => {
    const s = ride({ world: wide(), two: true });
    const id = s.board();
    s.board2(id);
    const gap = s.info(1)!.hold.x - s.info(2)!.hold.x;
    expect(gap, '東を 向くので 西が うしろ').toBeGreaterThanOrEqual(0.5);
    expect(gap).toBeLessThanOrEqual(1.5);
    const before = { p: s.friendPos(id), yaw: s.info(1)!.yawDeg };
    s.cam[2] = 10;
    s.press(2, { forward: true, up: true, right: true, getOff: true });
    s.step(60);
    expect(flat(before.p, s.friendPos(id))).toBeLessThanOrEqual(0.05);
    expect(s.friendPos(id).y).toBeCloseTo(before.p.y, 2);
    expect(s.info(1)!.yawDeg).toBeCloseTo(before.yaw, 2);
    expect(s.info(2)?.stage).toBe('fly');
    s.press(2, {});
    s.press(1, { forward: true });
    s.step(60);
    expect(s.info(1)!.hold.x - s.info(2)!.hold.x, '飛んでも いっしょ').toBeCloseTo(gap, 1);
  });

  it.each([0, 90])('AC88: うしろの 人は 降りられない。前の 人が 降りると 2 人とも（上がる %i ステップ）', (climb) => {
    const s = ride({ two: true });
    const id = s.board();
    s.board2(id);
    s.press(1, { up: true });
    s.step(climb);
    s.press(1, {});
    s.step(30);
    s.press(2, { getOff: true });
    s.step(30);
    expect(s.info(2)?.seat).toBe('back');
    s.press(1, { getOff: true });
    const off: string[] = [];
    s.step(400, () => {
      const a = s.info(1)?.stage === 'off';
      const b = s.info(2)?.stage === 'off';
      if (a || b) off.push(`${a}${b}`);
    });
    expect(off).toEqual(['truetrue']);
    expect([s.info(1), s.info(2)]).toEqual([null, null]);
    expect(s.r.player.position.y).toBeCloseTo(FEET, 1);
    expect(s.p2.position.y).toBeCloseTo(FEET, 1);
  });

  it('AC89: 前の 人が やられる・うしろの 2P が やめる', () => {
    const s = ride({ two: true });
    const id = s.board();
    s.board2(id);
    s.press(1, { up: true });
    s.step(90);
    s.down[1] = true;
    let landed = 0;
    s.step(3, () => (landed = s.info(2)?.stage === 'off' ? s.info(2)!.hold.y : landed));
    expect(s.info(1)).toBeNull();
    expect(s.info(2)).toBeNull();
    expect(landed, '2P は 地面').toBeCloseTo(FEET, 1);

    const t = ride({ two: true });
    const tid = t.board();
    t.board2(tid);
    t.p2.on = false;
    t.step(3);
    expect(t.info(1)?.seat).toBe('front');
    expect(t.info(2)).toBeNull();
  });

  it('AC89: 2P の 友だちに 1P が 乗っていて 2P が やめたら、1P は 地面に 降りる', () => {
    const s = ride({ two: true });
    Object.assign(s.p2.position, { x: CENTER, y: FEET, z: CENTER + 6 });
    const id = s.friend(2);
    s.pin(id);
    expect(s.mount(2, id)).toBe('front');
    s.step(2);
    Object.assign(s.r.player.position, { x: s.info(2)!.hold.x, y: FEET, z: s.info(2)!.hold.z + 2 });
    expect(s.mount(1, id)).toBe('back');
    s.press(2, { up: true });
    s.step(90);
    s.p2.on = false;
    let landed = 0;
    s.step(3, () => (landed = s.info(1)?.stage === 'off' ? s.info(1)!.hold.y : landed));
    expect(s.info(1)).toBeNull();
    expect(landed).toBeCloseTo(FEET, 1);
  });

  it('前の 人の やられた あと、友だちは そばに 来て ゲージは そのまま（AC36）', () => {
    const s = ride();
    const id = s.board();
    s.step(300);
    const gauge = s.api.momenGauge(1);
    expect(gauge).toBeLessThan(s.config.momenGaugeSteps!);
    s.down[1] = true;
    s.step(2);
    Object.assign(s.r.player.position, { x: CENTER - 30, y: FEET, z: CENTER });
    s.down[1] = false;
    s.step(130);
    expect(s.api.momenFriend(1)).toBe(id);
    expect(flat(s.friendPos(id), s.r.player.position)).toBeLessThanOrEqual(6);
    expect(s.api.momenGauge(1)).toBeGreaterThanOrEqual(gauge - 5);
    expect(tuning().drain).toBe(1);
  });
});

describe('2 人の ほかの 場面（AC88・AC89）', () => {
  it('うしろの 人が やられても、前の 人は 飛びつづける', () => {
    const s = ride({ two: true, world: wide() });
    const id = s.board();
    s.board2(id);
    s.press(1, { forward: true, up: true });
    s.step(60);
    s.down[2] = true;
    const a = s.friendPos(id);
    s.step(60);
    expect(s.info(2)).toBeNull();
    expect(s.info(1)).toMatchObject({ seat: 'front', stage: 'fly' });
    expect(flat(a, s.friendPos(id))).toBeGreaterThan(5);
  });

  it('2P が 前（操縦）: 2P の 操作で 飛び、1P は うしろ。降りるのは 2P だけ', () => {
    const s = ride({ two: true, world: wide() });
    Object.assign(s.p2.position, { x: CENTER, y: FEET, z: CENTER + 6 });
    const id = s.friend(2);
    s.pin(id);
    expect(s.mount(2, id)).toBe('front');
    s.step(2);
    Object.assign(s.r.player.position, { x: s.info(2)!.hold.x, y: FEET, z: s.info(2)!.hold.z + 2 });
    expect(s.mount(1, id)).toBe('back');
    expect(s.info(1)).toMatchObject({ seat: 'back', owner: 2 });
    const y = s.friendPos(id).y;
    s.press(1, { up: true, forward: true });
    s.step(45);
    expect(s.friendPos(id).y).toBeCloseTo(y, 1);
    s.press(1, { getOff: true });
    s.press(2, { up: true, forward: true });
    s.step(60);
    expect(s.friendPos(id).y).toBeGreaterThan(y + 2);
    expect(s.info(1)?.seat).toBe('back');
    s.press(2, { getOff: true });
    const off: string[] = [];
    s.step(400, () => {
      const a = s.info(1)?.stage === 'off';
      const b = s.info(2)?.stage === 'off';
      if (a || b) off.push(`${a}${b}`);
    });
    expect(off).toEqual(['truetrue']);
    expect(s.log.riding2.at(0), '2P の 戦いに 乗っている ことを 知らせる').toBe(true);
    expect(s.log.riding2.at(-1)).toBe(false);
  });

  it('PO: うしろの 人の 友だちは 残り、ゲージは へらない', () => {
    const s = ride({ two: true, world: wide() });
    Object.assign(s.p2.position, { x: CENTER, y: FEET, z: CENTER + 20 });
    s.friend(2);
    s.friend(1);
    const front = s.api.momenFriend(1)!; // 読みこむと 体は 出し直し
    s.pin(front);
    expect(s.mount(1, front)).toBe('front');
    s.step(2);
    s.board2(front);
    s.api.setMomenGauge(2, 50_000);
    s.press(1, { forward: true, up: true });
    s.step(300);
    expect(s.api.momenGauge(2)).toBeGreaterThanOrEqual(50_000);
    expect(s.api.momenFriend(2)).not.toBeNull();
    expect(s.api.momenFriend(2)).not.toBe(front);
    expect(s.info(2)).toMatchObject({ id: front, owner: 1 });
  });

  it('時間切れは 2 人とも 同じ ステップに 降りる', () => {
    const s = ride({ two: true });
    const id = s.board();
    s.board2(id);
    s.press(1, { up: true });
    s.step(90);
    s.api.setMomenGauge(1, 3);
    const off: string[] = [];
    s.step(900, () => {
      const a = s.info(1)?.stage === 'off';
      const b = s.info(2)?.stage === 'off';
      if (a || b) off.push(`${a}${b}`);
    });
    expect(off).toEqual(['truetrue']);
    expect(s.p2.position.y).toBeCloseTo(FEET, 1);
  });
});

describe('乗っている 間は 友だちの ハートを 出さない（PO）', () => {
  it('乗る 前は 出る・乗っている 間は 出ない・降りると また 出る', () => {
    const s = ride({ world: wide() });
    const id = s.friend(1);
    const shown = () => {
      let on = false;
      s.r.m.group.traverse((o) => {
        if (o.name !== 'momen-hearts') return;
        let v = true;
        for (let p: typeof o | null = o; p; p = p.parent) v &&= p.visible;
        on ||= v;
      });
      return on;
    };
    const ever = (n: number) => {
      let seen = false;
      s.step(n, () => (seen ||= shown()));
      return seen;
    };
    expect(ever(500), '乗る 前').toBe(true);
    s.pin(id);
    expect(s.mount(1, id)).toBe('front');
    s.step(2);
    expect(ever(500), '乗っている 間').toBe(false);
    s.press(1, { getOff: true });
    s.step(3);
    expect(s.info(1)).toBeNull();
    expect(ever(500), '降りた あと').toBe(true);
  });
});

