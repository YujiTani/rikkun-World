import { describe, expect, it } from 'vitest';
import { PlayerCombatImpl } from '../../combat/PlayerCombat';
import { ArmorSystemImpl } from '../../craft/ArmorSystem';
import { CRAFT_DEFAULTS } from '../../craft/config';
import { InventoryImpl } from '../../inventory/Inventory';
import { ride } from './momenRideKit';
import { CENTER, FEET, flatWorld } from './momenTestKit';

/**
 * MOMEN-1 PR 3: 本物の PlayerCombat（AC36・AC37・AC41・AC88・AC89 の 体力）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 3」の `setRiding`。順は ゲームと 同じ: 妖怪 → 人の 場所 → 戦い。
 */
function real(two = false) {
  const world = flatWorld();
  const state = { position: { x: CENTER, y: FEET, z: CENTER }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 90, pitchDeg: 0, onGround: true, inWater: false, moving: false, facingDeg: 90, running: false };
  const inventory = new InventoryImpl();
  let s!: ReturnType<typeof ride>;
  const combat = new PlayerCombatImpl({
    world,
    inventory,
    armor: new ArmorSystemImpl(inventory, { armorValue: CRAFT_DEFAULTS.armorValue }),
    player: {
      get: () => Object.assign(state, { position: s.r.player.position }) as never,
      set: (v) => {
        if (v.position) Object.assign(s.r.player.position, v.position);
        if (v.velocity) Object.assign(state.velocity, v.velocity);
      },
    },
    yokai: () => s.r.m,
    spawn: () => ({ x: CENTER, y: FEET, z: CENTER, yawDeg: 90, pitchDeg: 0 }),
  });
  s = ride({ world, two, options: { combat, rideDown: (who: 1 | 2) => who === 1 && combat.dead() } });
  const tick = () => {
    const r = s.info(1);
    state.onGround = !r || r.stage === 'off';
    combat.update();
  };
  const run = (n: number) => s.step(n, tick);
  const fly = () => {
    s.press(1, { up: true });
    run(270);
    s.press(1, {});
    run(30);
    expect(s.r.player.position.y, '高い 所').toBeGreaterThan(FEET + 12);
  };
  const landed = () => {
    run(900);
    expect(s.info(1)).toBeNull();
    expect(s.r.player.position.y).toBeCloseTo(FEET, 1);
    expect(combat.hp(), '落下ダメージ 0').toBe(combat.maxHp());
    expect(combat.lastFall()).toBe(0);
  };
  return { s, combat, state, run, fly, landed };
}

describe('落下ダメージは 0（AC37・AC41・AC88・AC89）', () => {
  it('高い 所から「降りる」', () => {
    const t = real();
    t.s.board();
    t.fly();
    t.s.press(1, { getOff: true });
    t.landed();
  });

  it('時間切れ', () => {
    const t = real();
    t.s.board();
    t.fly();
    t.s.api.setMomenGauge(1, 3);
    t.landed();
  });

  it('前の 2P が やめて、うしろの 1P が 降ろされる', () => {
    const t = real(true);
    const { s } = t;
    Object.assign(s.p2.position, { x: CENTER, y: FEET, z: CENTER + 6 });
    const id = s.friend(2);
    s.pin(id);
    expect(s.mount(2, id)).toBe('front');
    t.run(2);
    Object.assign(s.r.player.position, { x: s.info(2)!.hold.x, y: FEET, z: s.info(2)!.hold.z + 2 });
    expect(s.mount(1, id)).toBe('back');
    s.press(2, { up: true });
    t.run(270);
    expect(s.r.player.position.y).toBeGreaterThan(FEET + 12);
    s.p2.on = false;
    t.landed();
  });

  it('降りた あとは、ふつうに 落下ダメージを 受ける（乗っている 印を 消す）', () => {
    const t = real();
    t.s.board();
    t.s.press(1, { getOff: true });
    t.run(60);
    expect(t.s.info(1)).toBeNull();
    const p = t.s.r.player.position;
    t.state.onGround = false;
    for (let y = FEET; y <= FEET + 12; y++) {
      p.y = y;
      t.combat.update();
    }
    for (let y = FEET + 11.5; y >= FEET; y -= 0.5) {
      p.y = y;
      t.state.onGround = y <= FEET;
      t.combat.update();
    }
    expect(t.combat.hp()).toBeLessThan(t.combat.maxHp());
  });
});

describe('AC36: 乗っている 間の ダメージ', () => {
  it('4 へるが、降ろされない・押されない', () => {
    const t = real();
    const id = t.s.board();
    t.fly();
    const at = { ...t.s.r.player.position };
    const f = t.s.friendPos(id);
    const from = { x: at.x - 1, y: at.y, z: at.z };
    expect(t.combat.damage(4, 'karakasa', from, 'normal', { distance: 6 })).toBe(true);
    expect(t.combat.hp()).toBe(t.combat.maxHp() - 4);
    for (let i = 0; i < 60; i++) {
      t.run(1);
      expect(t.combat.knockedDown()).toBe(false);
    }
    expect(t.s.info(1)).toMatchObject({ seat: 'front', stage: 'fly' });
    expect(t.s.r.player.position.x).toBeCloseTo(at.x, 2);
    expect(t.s.r.player.position.y).toBeCloseTo(at.y, 2);
    expect(t.s.friendPos(id).y).toBeCloseTo(f.y, 2);
    expect(t.state.velocity).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('体力 0 なら 今と同じに やられて、乗るのは おわる', () => {
    const t = real();
    t.s.board();
    t.fly();
    t.combat.damage(100, 'karakasa', { x: 0, y: 0, z: 0 });
    expect(t.combat.dead()).toBe(true);
    t.run(3);
    expect(t.s.info(1)).toBeNull();
  });
});
