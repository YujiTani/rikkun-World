import { describe, expect, it } from 'vitest';
import type { BlockId, Vec3 } from '../contracts';
import { DROP, DropField } from '../drops/DropField';
import { InventoryImpl } from '../inventory/Inventory';
import { createRng } from '../world/gen/random';
import { createCombatConfig } from './config';
import { PlayerCombatImpl } from './PlayerCombat';

/** MOMEN-1 §4.6: 乗っている 人は ひろえない。乗って いない 人は ひろえる（人ごと）。 */
const world = {
  size: { x: 64, y: 96, z: 64 },
  isLoaded: () => true,
  loadedBounds: () => ({ x0: 0, z0: 0, x1: 64, z1: 64 }),
  getBlock: (_x: number, y: number): BlockId => (y < 8 ? 'stone' : 'air'),
  setBlock: () => true,
  isSolid: (_x: number, y: number) => y < 8,
};

function rig() {
  const inv1 = new InventoryImpl();
  const inv2 = new InventoryImpl();
  const pos1: Vec3 = { x: 30.5, y: 8, z: 30.5 };
  const pos2: Vec3 = { x: 10.5, y: 8, z: 10.5 };
  const drops = new DropField({ world: world as never, inventory: inv1, player: () => pos1, rng: createRng(1), partner: () => ({ position: pos2, inventory: inv2 }) });
  const player = { position: pos1, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0, onGround: true, inWater: false, moving: false, facingDeg: 0, running: false };
  const combat = new PlayerCombatImpl({
    world: world as never,
    player: { get: () => player, set: () => {} },
    inventory: inv1,
    yokai: () => ({ occupies: () => false }) as never,
    spawn: () => ({ x: 30, y: 8, z: 30, yawDeg: 0, pitchDeg: 0 }),
    config: createCombatConfig(),
    drops,
  });
  /** 物を 落として、人の 足もとへ */
  const dropAt = (p: Vec3) => {
    drops.scatter({ x: p.x, y: p.y + 0.5, z: p.z }, [{ item: 'dirt', count: 2 }], { speedMin: 0, speedMax: 0, upMin: 0, upMax: 0 });
    for (let i = 0; i < DROP.pickupDelay + 200; i++) combat.update();
  };
  return { combat, inv1, inv2, pos1, pos2, dropAt };
}

describe('乗っている 間の 落とし物', () => {
  it('1P が 乗っていても 2P は ひろえる', () => {
    const r = rig();
    r.combat.setRiding(true);
    r.dropAt(r.pos2);
    expect(r.inv2.count('dirt')).toBe(2);
  });
  it('1P は 乗っている 間 ひろえず、降りると ひろう', () => {
    const r = rig();
    r.combat.setRiding(true);
    r.dropAt(r.pos1);
    expect(r.inv1.count('dirt')).toBe(0);
    r.combat.setRiding(false);
    r.combat.update();
    expect(r.inv1.count('dirt')).toBe(2);
  });
});
