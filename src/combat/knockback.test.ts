import { describe, expect, it } from 'vitest';
import type { ItemId } from '../contracts';
import { createW2Settings } from '../contracts';
import { DigSystemImpl } from '../dig/DigSystem';
import { createDigConfig } from '../dig/config';
import { createWaitWake } from '../duo/p2Gadgets';
import { SeatSystem } from '../house/seat';
import { InventoryImpl } from '../inventory/Inventory';
import { createBowSystem } from '../tools/bow/BowSystem';
import { createHammerSystem } from '../tools/hammer/HammerSystem';
import { furnCells } from '../world/blocks/houseBlocks';
import { FEET, START, flat, rig, type Knock } from './knockbackTestKit';

/**
 * NOPPERA-1 PR3b（docs/design/NOPPERA-1.md §4.10・AC43〜46）: プレイヤー共通の ふっとばし → ダウン → 起き上がり。
 * じっさいの PlayerController と PlayerCombatImpl を game/step.ts と 同じ 順で 回す。約束は docs/tickets/NOPPERA-1-contract.md「PR3b」。
 */

/** n ステップ 進め、ステップごとの 区間と 場所 */
function run(r: ReturnType<typeof rig>, n: number) {
  return Array.from({ length: n }, () => {
    r.step(1);
    return { phase: r.state().phase, x: r.st.position.x, y: r.st.position.y, z: r.st.position.z };
  });
}

/** むてきが 切れる ステップ（指定なしの 攻撃が 受かる 最初の ステップ） */
function freeAt(r: ReturnType<typeof rig>, max = 400): number {
  for (let i = 1; i <= max; i++) {
    r.step(1);
    if (r.poke()) return i;
  }
  return -1;
}

describe('AC43: 平らな 所', () => {
  it('30 ステップで 6 ブロック・高さ 1.0 以下 → ダウン 48 → 起き上がり 24', () => {
    const r = rig();
    const x0 = r.st.position.x;
    expect(r.hit()).toBe(true);
    const rows = run(r, 130);
    expect(Math.abs(rows[29]!.x - x0 - 6)).toBeLessThanOrEqual(0.3);
    expect(Math.max(...rows.map((q) => q.y))).toBeLessThanOrEqual(FEET + 1.0);
    expect(Math.max(...rows.map((q) => q.y))).toBeGreaterThan(FEET + 0.6);
    for (let i = 33; i < 100; i++) expect(rows[i]!.x, `${i}`).toBeCloseTo(rows[33]!.x, 2);
    const count = (p: string) => rows.filter((q) => q.phase === p).length;
    expect(Math.abs(count('fly') - 30)).toBeLessThanOrEqual(1);
    expect(Math.abs(count('down') - 48)).toBeLessThanOrEqual(1);
    expect(Math.abs(count('getup') - 24)).toBeLessThanOrEqual(1);
    expect(rows.map((q) => q.phase).filter((p) => p !== 'fall').filter((p, i, a) => p !== a[i - 1])).toEqual(['fly', 'down', 'getup', 'none']); // 落ちる は 着地が 30 より おそい ときだけ
    expect(count('fall')).toBeLessThanOrEqual(2);
  });

  it('押しっぱなしの 移動は 102 ステップ（±2）で 効く。それまで 動けない 印が ある', () => {
    const r = rig();
    r.hit();
    r.actions.press('moveForward'); // yaw 0 の まえ = -z
    let first = -1;
    for (let i = 1; i <= 130 && first < 0; i++) {
      r.step(1);
      if (Math.abs(r.st.position.z - START.z) > 0.01) first = i;
      else if (i < 100) {
        expect(r.combat.flinching(), `${i}`).toBe(true);
        expect(r.combat.blocksInput(), `${i}`).toBe(true);
        expect(r.extra.knockedDown?.(), `${i}`).toBe(true);
      }
    }
    expect(first).toBeGreaterThanOrEqual(100);
    expect(first).toBeLessThanOrEqual(104);
  });

  it('162 ステップ（±2）まで ほかの 妖怪の 攻撃でも 体力が へらず、そのあとは へる', () => {
    const r = rig();
    r.hit();
    const hp = r.combat.hp();
    const at = freeAt(r);
    expect(at).toBeGreaterThanOrEqual(160);
    expect(at).toBeLessThanOrEqual(164);
    expect(r.combat.hp()).toBe(hp - 1);
  });

  it('動けない 間に 押した ジャンプは、起きても 出ない', () => {
    const r = rig();
    r.hit();
    r.step(50);
    r.actions.press('jump');
    r.step(20);
    r.actions.release('jump');
    for (const q of run(r, 80)) expect(q.y).toBeLessThanOrEqual(FEET + 0.01);
    expect(r.state().phase).toBe('none');
  });

  it('向き・距離を 書かないと 当てた 相手から 遠い方へ 6、書けば その とおり', () => {
    const a = rig();
    a.hit({}, { x: START.x, y: FEET, z: START.z + 1 });
    a.step(40);
    expect(a.st.position.z).toBeCloseTo(START.z - 6, 0);
    expect(a.st.position.x).toBeCloseTo(START.x, 1);
    const b = rig();
    b.hit({ dir: { x: 0, z: 1 }, distance: 4 });
    b.step(40);
    expect(Math.abs(b.st.position.z - START.z - 4)).toBeLessThanOrEqual(0.3);
    expect(b.st.position.x).toBeCloseTo(START.x, 1);
  });

  it('指定の ない 当たりは 今の まま（怯み 24・1.8・むてき 90。区間に 入らない）', () => {
    const r = rig();
    r.combat.damage(1, 'chochin', { x: START.x - 1, y: FEET, z: START.z });
    expect(r.state().phase).toBe('none');
    expect(r.combat.flinchTicks()).toBe(24);
    expect(r.combat.invincibleTicks()).toBe(90);
    r.step(40);
    expect(r.st.position.x).toBeCloseTo(START.x + 1.8, 1);
  });
});

describe('AC44: ふっとばしの 場所', () => {
  it.each([
    ['壁', 2],
    ['1 段の 段差', 1],
  ])('%s の 手前で 止まり、体は 入らず、ダウンする。ブロックは 変わらない', (_name, h) => {
    const w = flat();
    w.fill(20, FEET, 0, 21, FEET + h - 1, 39, 'stone');
    const r = rig({ world: w });
    r.hit();
    for (const q of run(r, 60)) expect(q.x + 0.3).toBeLessThanOrEqual(20 + 1e-3);
    expect(r.st.position.x).toBeGreaterThan(19);
    expect(r.st.position.y).toBeCloseTo(FEET, 2);
    expect(r.state().phase).toBe('down');
    expect(w.getBlock(20, FEET + h - 1, 16)).toBe('stone');
    expect(r.combat.hp()).toBe(19);
  });

  it.each([
    ['4 段の がけ', 'air', 4],
    ['マグマ', 'magma', 1],
  ] as const)('%s の 手前で 横に 止まり、落ちない', (_name, block, depth) => {
    const w = flat();
    w.fill(20, FEET - depth, 0, 39, FEET - 1, 39, block);
    const r = rig({ world: w });
    r.hit();
    for (const q of run(r, 100)) expect(q.y).toBeGreaterThanOrEqual(FEET - 0.01);
    expect(r.st.position.x).toBeGreaterThan(19);
    expect(r.st.position.x).toBeLessThanOrEqual(20.31);
    expect(r.combat.hp()).toBe(19);
  });

  it('3 段の 下りは 落ちてよく、落下の ダメージは ない', () => {
    const w = flat();
    w.fill(20, FEET - 3, 0, 39, FEET - 1, 39, 'air');
    const r = rig({ world: w });
    r.hit();
    r.step(100);
    expect(r.st.position.y).toBeCloseTo(FEET - 3, 2);
    expect(r.st.position.x).toBeGreaterThan(21);
    expect(r.combat.hp()).toBe(19);
  });

  it('水の 中: 横は 半分・ダウンしない・30 ステップで 動ける・そのあと むてき 60', () => {
    const w = flat();
    w.fill(0, FEET, 0, 39, FEET + 3, 39, 'water');
    const r = rig({ world: w });
    expect(r.st.inWater).toBe(true);
    r.hit();
    const rows = run(r, 34);
    expect(rows.some((q) => q.phase === 'down' || q.phase === 'getup')).toBe(false);
    expect(Math.abs(rows[rows.length - 1]!.x - START.x - 3)).toBeLessThanOrEqual(0.7);
    expect(r.combat.flinching()).toBe(false);
    expect(r.state().phase).toBe('none');
    const at = 34 + freeAt(r);
    expect(at).toBeGreaterThanOrEqual(86);
    expect(at).toBeLessThanOrEqual(94);
  });

  it('空中で 当たると、着地の あとに ダウン。落下の ダメージは ない', () => {
    const r = rig({ at: { x: START.x, y: FEET + 7, z: START.z } });
    r.step(2);
    r.hit();
    const rows = run(r, 110);
    expect(rows.some((q) => q.phase === 'down')).toBe(true);
    const first = rows.find((q) => q.phase === 'down')!;
    expect(first.y).toBeCloseTo(FEET, 2);
    expect(r.combat.hp()).toBe(19);
  });

  it('床が なくても 180 ステップで おわり、むてき 60', () => {
    const p = { position: { ...START }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0, onGround: false, inWater: false, moving: false, facingDeg: 0, running: false };
    const r = rig({ deps: { player: { get: () => p, set: () => {} } } });
    r.hit();
    for (let i = 0; i < 150; i++) r.combat.update();
    expect(r.combat.flinching()).toBe(true);
    for (let i = 0; i < 33; i++) r.combat.update();
    expect(r.combat.flinching()).toBe(false);
    expect(r.state().phase).toBe('none');
    expect(r.poke()).toBe(false);
    for (let i = 0; i < 62; i++) r.combat.update();
    expect(r.poke()).toBe(true);
  });
});

const armor = (body: string | null, cut = 0) => ({ equipped: (s: string) => (s === 'body' ? body : null), cut: () => cut, resetHits: () => {} }) as never;

describe('AC45: ほかの ことと いっしょの とき', () => {
  it('侍の 羽織: 区間に 入らず 10 ステップで 1.8 押されるだけ（怯み 24・むてき 90）', () => {
    const r = rig({ deps: { armor: armor('samurai_haori') } });
    r.hit({ distance: 6 });
    expect(r.state().phase).toBe('none');
    expect(r.combat.flinchTicks()).toBe(24);
    expect(r.combat.invincibleTicks()).toBe(90);
    r.step(11);
    expect(r.st.position.x).toBeCloseTo(START.x + 1.8, 1);
    r.step(40);
    expect(r.st.position.x).toBeCloseTo(START.x + 1.8, 1);
    expect(r.state().phase).toBe('none');
  });

  it('まもりの ある 防具は ダメージを へらすだけ（ふっとぶ）', () => {
    const r = rig({ deps: { armor: armor(null, 1) } });
    r.hit({}, undefined, 4);
    expect(r.combat.hp()).toBe(17);
    expect(r.state().phase).toBe('fly');
  });

  it.each([
    ['乗っている・ロープ・体が ういている（noKnockdown）', { noKnockdown: () => true }],
    ['お店の 画面（holdStill）', { holdStill: () => true }],
  ])('%s: ダメージと 今の 怯みだけで、位置は 変わらない', (_name, deps) => {
    const r = rig({ deps });
    r.hit();
    expect(r.combat.hp()).toBe(19);
    expect(r.state().phase).toBe('none');
    expect(r.combat.flinchTicks()).toBe(24);
    expect(r.combat.invincibleTicks()).toBe(90);
    r.step(40);
    expect(r.st.position.x).toBeCloseTo(START.x, 2);
    expect(r.st.position.y).toBeCloseTo(FEET, 2);
  });

  it('体力 0 に なる 当たりは ふっとばず、復活したら すぐ 動ける', () => {
    const r = rig();
    r.combat.setHp(1);
    r.hit();
    expect(r.combat.dead()).toBe(true);
    expect(r.state().phase).toBe('none');
    r.step(r.combat.config.respawnDelayTicks + 1);
    expect(r.combat.dead()).toBe(false);
    expect(r.combat.flinching()).toBe(false);
  });

  it('ダウンの 間に 体力 0 に なっても、復活に ダウンは 残らない', () => {
    const r = rig();
    r.hit();
    r.step(45);
    expect(r.state().phase).toBe('down');
    r.combat.setHp(0);
    expect(r.state().phase).toBe('none');
    r.step(r.combat.config.respawnDelayTicks + 1);
    expect(r.combat.flinching()).toBe(false);
    expect(r.state().phase).toBe('none');
  });
});

describe('AC43: 動けない 間の たたく は ためない', () => {
  it('ダウン中に 押して はなした たたく は、起きても 出ない（起きた あと 押せば 出る）', () => {
    const yokai = { list: () => [], raycast: () => ({ id: 1, kind: 'karakasa', distance: 1.5 }), damage: () => {}, occupies: () => false, drainEvents: () => [] };
    const inv = new InventoryImpl();
    const r = rig({ yokai, inventory: inv });
    const dig = new DigSystemImpl(r.world, () => r.st, r.actions, r.lock, inv, () => 1.62, createDigConfig(), undefined, r.combat);
    let punches = 0;
    const tick = (n: number) => {
      for (let i = 0; i < n; i++) {
        dig.update();
        r.step(1);
        punches += r.combat.drainEvents().filter((e) => e.type === 'punchStart').length;
      }
    };
    const tap = () => {
      r.actions.press('primary');
      tick(1);
      r.actions.release('primary');
    };
    tap();
    tick(60);
    expect(punches, '当たる まえは 出る').toBe(1);
    r.hit();
    tick(50);
    tap();
    tick(90);
    expect(punches, 'ダウン中の 分は 出ない').toBe(1);
    tap();
    tick(2);
    expect(punches).toBe(2);
  });
});

describe('AC45: 弓・ハンマーは 取り消し', () => {
  it('弓: 引いて いる 途中で ふっとぶと 矢は へらない。ダウン中に 押して はなしても うたない', () => {
    const r = rig();
    let ya = 10;
    const bow = createBowSystem({
      world: r.world,
      yokai: () => ({ raycast: () => null }) as never,
      settings: createW2Settings(),
      inventory: { count: () => ya, remove: (_i: ItemId, n: number) => ((ya -= n), n), add: () => 0, canAdd: () => true },
      onShot: () => {},
      tick: () => 0,
    });
    let held = false;
    let prev = false;
    const tick = (n: number) => {
      for (let i = 0; i < n; i++) {
        bow.update({ item: 'yumi', pressed: held && !prev, held, eye: { x: START.x, y: FEET + 1.6, z: START.z }, dir: { x: 1, y: 0, z: 0 }, position: r.st.position, active: !r.combat.blocksInput() });
        prev = held;
        r.step(1);
      }
    };
    held = true;
    tick(20);
    expect(bow.state().drawing).toBe(true);
    r.hit();
    tick(2);
    expect(bow.state().drawing).toBe(false);
    held = false;
    tick(50);
    held = true;
    tick(20);
    held = false;
    tick(2);
    expect(ya).toBe(10);
  });

  it('ハンマー: 振って いる 途中で ふっとぶと 取り消し。起き上がるまで 押しつづけても 出ない', () => {
    const r = rig();
    const hammer = createHammerSystem({ world: r.world, yokai: () => ({ list: () => [], damage: () => {} }) as never, breakAt: () => false, focus: () => null, wear: () => {}, sound: () => {} });
    const tick = () => {
      hammer.update({ item: 'daichi_hammer', active: !r.combat.flinching(), pressed: false, held: true, position: r.st.position, yawDeg: 90, onGround: r.st.onGround, inWater: false }); // game/step.ts と 同じ active
      r.step(1);
    };
    for (let i = 0; i < 10; i++) tick();
    expect(hammer.view().phase).toBe('swing');
    r.hit();
    for (let i = 0; i < 95; i++) {
      tick();
      expect(hammer.view().phase, `${i}`).toBe('idle');
    }
  });
});

describe('AC45: いす・ふとん', () => {
  it('いすに 座って いて ふっとぶと 立って 飛ぶ', () => {
    const r = rig();
    for (const c of furnCells('chair', 0, 16, 14)) r.world.setBlock(c.x, FEET, c.z, c.id);
    const seat = new SeatSystem({ world: r.world, controller: r.controller, actions: r.actions, combat: r.combat });
    const tick = (n: number) => {
      for (let i = 0; i < n; i++) {
        seat.update();
        r.step(1);
        seat.afterUpdate();
      }
    };
    expect(seat.use(16, FEET, 14)).toBe(true);
    tick(5);
    const x0 = r.st.position.x;
    r.hit();
    tick(32);
    expect(seat.seat()).toBeNull();
    expect(r.st.position.x - x0).toBeGreaterThan(4); // いすの 中からは 出だしが つかえても よい
  });

  it('ふとんで 待って いて ふっとぶと 起きる', () => {
    const r = rig();
    const woke: number[] = [];
    const wake = createWaitWake({ who: 1, sleep: { waiting: () => 1, wake: (w) => woke.push(w) }, actions: r.actions, combat: r.combat });
    wake.step();
    expect(woke).toEqual([]);
    r.hit();
    wake.step();
    expect(woke).toEqual([1]);
  });
});

describe('AC44・AC45: 水に 落ちる・空中ジャンプ', () => {
  it('陸で 当たって 水に 落ちると、ダウンせず すぐ 動けて むてきが つく', () => {
    const w = flat();
    w.fill(20, FEET - 3, 0, 39, FEET - 1, 39, 'water');
    const r = rig({ world: w });
    r.hit();
    const phases: string[] = [];
    for (let i = 0; i < 70; i++) {
      r.step(1);
      phases.push(r.state().phase);
    }
    expect(r.st.inWater).toBe(true);
    expect(phases).not.toContain('down');
    expect(phases).not.toContain('getup');
    expect(r.combat.flinching()).toBe(false);
    expect(r.poke(), 'まだ むてき').toBe(false);
  });

  it('ふっとんで いる 間は 空中ジャンプ できない（天使の弓）', () => {
    const jumpInAir = (knock: Knock | null) => {
      const r = rig({ at: { x: START.x, y: FEET + 8, z: START.z } });
      r.controller.motion.tenshi = true;
      r.step(2);
      if (knock) r.hit(knock);
      r.step(20);
      r.actions.press('jump');
      r.step(1);
      return r.st.velocity.y;
    };
    expect(jumpInAir(null), '当たって いなければ 跳べる').toBeGreaterThan(0);
    expect(jumpInAir({})).toBeLessThanOrEqual(0);
  });
});
