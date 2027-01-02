import { describe, expect, it } from 'vitest';
import { createW2Settings, type BowStepContext, type YokaiWorld } from '../contracts';
import { ArmorSystemImpl } from '../craft/ArmorSystem';
import { CRAFT_DEFAULTS } from '../craft/config';
import { InventoryImpl } from '../inventory/Inventory';
import { createBowSystem } from '../tools/bow/BowSystem';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { PlayerCombatImpl } from './PlayerCombat';

/** MOMEN-1 §4.12: 弓を 引いて いる 間に つかまると、止めた ボタンは「はなした」では ない（矢は 出ない） */
describe('まきつき落とし: つかまった ときの 弓', () => {
  it('引いて いた 弓は やめる（や は 飛ばない・へらない）', () => {
    const world = new ArrayVoxelWorld();
    const inventory = new InventoryImpl();
    inventory.add('ya', 5);
    const pos = { x: 20, y: 9, z: 20 };
    const yokai = { list: () => [], raycast: () => null, damage: () => {}, occupies: () => false, drainEvents: () => [] } as unknown as YokaiWorld;
    const combat = new PlayerCombatImpl({
      world,
      inventory,
      armor: new ArmorSystemImpl(inventory, CRAFT_DEFAULTS),
      player: { get: () => ({ position: pos, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0, onGround: true, inWater: false }) as never, set: () => {} },
      yokai: () => yokai,
      spawn: () => ({ ...pos, yawDeg: 0, pitchDeg: 0 }),
    });
    const bow = createBowSystem({ world, yokai: () => yokai, settings: createW2Settings(), inventory, onShot: () => {}, tick: () => 0 });
    const ctx: BowStepContext = { item: 'yumi', pressed: true, held: true, eye: { x: 20, y: 10.6, z: 20 }, dir: { x: 1, y: 0, z: 0 }, position: pos, active: true };
    for (let i = 0; i < 40; i++, ctx.pressed = false) bow.update(ctx);
    // つかまった: primary は 止まる（held = false）。DigSystem は blocksInput を 見て active を 決める
    combat.setGrabbed(true);
    ctx.held = false;
    ctx.active = !combat.blocksInput();
    bow.update(ctx);
    expect(bow.arrows()).toHaveLength(0);
    expect(inventory.count('ya')).toBe(5);
    combat.setGrabbed(false);
    expect(combat.blocksInput()).toBe(false);
  });
});
