import { describe, expect, it } from 'vitest';
import type { BlockId, ItemId, LockStatus, LookSource, SpawnPoint, VoxelWorld } from '../contracts';
import { createW2Settings } from '../contracts';
import { GADGET_TUNING, jumpHeightWith } from '../content/items/gadgetTuning';
import { NINJA_GEAR, CRAFT_DEFAULTS } from '../craft/config';
import { ArmorSystemImpl } from '../craft/ArmorSystem';
import { p2SpeedMul } from '../duo/p2Legend';
import { createP2Gadgets } from '../duo/p2Gadgets';
import { P2State } from '../duo/p2State';
import { ActionState } from '../input/actions';
import { InventoryImpl } from '../inventory/Inventory';
import * as legendDefs from '../legend/defs';
import { PlayerController } from './PlayerController';
import { createPlayerSettings } from './config';

/**
 * NOPPERA-1 PR2 AC26（docs/design/NOPPERA-1.md §4.8）: はやてわらじ の 足の 速さ 1.15 倍。
 * 約束（docs/tickets/NOPPERA-1-contract.md「PR2」）: `legend/defs.ts` の `moveMulOf(settings, held, legs)` = 手に 持つ 物と 足の 装備の 大きい ほう。
 * 1P（step.ts）も 2P（p2SpeedMul の 5 つ目の 引数 legs）も これを 使う。
 */

const ID = 'hayate_waraji' as ItemId;
const S = createW2Settings();
const base = createPlayerSettings();
const mulOf = (held: ItemId | null, legs: ItemId | null): number =>
  (legendDefs as unknown as { moveMulOf(s: typeof S, h: ItemId | null, l: ItemId | null): number }).moveMulOf(S, held, legs);
const hayate = (): number => (GADGET_TUNING as unknown as { hayate_waraji: { moveMul: number } }).hayate_waraji.moveMul;

/** 平らな 地面（y 0〜8 が 石）の 上の 本物の 体 */
function rig() {
  const blocks = new Map<string, BlockId>();
  const getBlock = (x: number, y: number, z: number): BlockId | 'outside' =>
    x < 0 || y < 0 || z < 0 || x >= 64 || y >= 64 || z >= 64 ? 'outside' : (blocks.get(`${x},${y},${z}`) ?? (y <= 8 ? 'stone' : 'air'));
  const world = {
    size: { x: 64, y: 64, z: 64 },
    isLoaded: () => true,
    loadedBounds: () => ({ x0: 0, z0: 0, x1: 64, z1: 64 }),
    getBlock,
    setBlock: (x: number, y: number, z: number, id: BlockId) => (blocks.set(`${x},${y},${z}`, id), true),
    isSolid: (x: number, y: number, z: number) => {
      const b = getBlock(x, y, z);
      return b !== 'outside' && b !== 'air';
    },
  } as unknown as VoxelWorld;
  const actions = new ActionState();
  const look: LookSource = { consume: () => ({ dx: 0, dy: 0 }) };
  const lock: LockStatus = { locked: () => true, overlayVisible: () => false, realtimeAllowed: () => true, playInputEnabled: () => true };
  const spawn: SpawnPoint = { x: 32.5, y: 12, z: 32.5, yawDeg: 0, pitchDeg: 0 };
  const player = new PlayerController(world, actions, look, lock, () => spawn);
  const step = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      player.update(1 / 60);
      actions.endFrame();
    }
  };
  /** 足の 装備を かえて、歩き（run = ダッシュ）の 速さ（ブロック / 秒）を 測る。1P の step.ts と 同じ 口 */
  const speed = (held: ItemId | null, legs: ItemId | null, run = false): number => {
    player.set({ position: { x: 4.5, y: 9, z: 32.5 }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 90, pitchDeg: 0 });
    player.motion.speedMul = mulOf(held, legs);
    step(2);
    actions.press('moveForward');
    if (run) actions.press('run');
    step(40);
    const v = Math.hypot(player.state.velocity.x, player.state.velocity.z);
    actions.release('moveForward');
    actions.release('run');
    step(40);
    return v;
  };
  return { player, speed };
}

describe('AC26: 足の 速さ', () => {
  it('歩き 4.6・ダッシュ 6.44（表の 1.15 倍）。ぬぐと もどる。わらじは 1 倍の まま', () => {
    expect(hayate()).toBe(1.15);
    const r = rig();
    expect(r.speed(null, ID)).toBeCloseTo(base.walkSpeed * hayate(), 2);
    expect(r.speed(null, ID, true)).toBeCloseTo(base.runSpeed * hayate(), 2);
    expect(r.speed(null, null)).toBeCloseTo(base.walkSpeed, 2);
    expect(r.speed(null, 'waraji', true)).toBeCloseTo(base.runSpeed, 2);
  });

  it('風神剣・黒龍と いっしょなら 大きい ほうだけ（1.2 倍。かけ算に しない）', () => {
    for (const held of ['fujin_ken', 'kokuryu'] as ItemId[]) {
      const own = legendDefs.legendMoveMulOf(S, held);
      expect(own, held).toBeGreaterThan(hayate());
      expect(mulOf(held, ID), held).toBeCloseTo(own, 9);
      expect(p2SpeedMul(1, 1, S, held, ID, 1), `2P ${held}`).toBeCloseTo(own, 9);
    }
    expect(mulOf('katana', ID)).toBeCloseTo(hayate(), 9);
  });

  it('おそくなる 物とは かけ算: 弓を 引く 0.5 × 1.15 = 0.575。止まる ものは 止まる', () => {
    expect(S.bowMoveMul * mulOf('yumi', ID)).toBeCloseTo(0.575, 9);
    expect(p2SpeedMul(1, 1, S, 'yumi', ID, S.bowMoveMul), '2P').toBeCloseTo(0.575, 9);
    expect(p2SpeedMul(1, 0.5, S, null, ID, 1)).toBeCloseTo(0.5 * hayate(), 9);
    expect(p2SpeedMul(0, 1, S, null, ID, 1)).toBe(0);
  });

  it('忍者の 頭・体・手を いっしょに 着ても 1.15 倍の まま', () => {
    const inv = new InventoryImpl();
    const armor = new ArmorSystemImpl(inv, CRAFT_DEFAULTS);
    for (const id of [NINJA_GEAR.head, NINJA_GEAR.body, NINJA_GEAR.arms, ID]) {
      inv.setSlot(0, { item: id, count: 1 });
      inv.select(0);
      expect(armor.tryEquip(id), id).toBe(true);
    }
    expect(armor.equipped('head')).toBe(NINJA_GEAR.head);
    expect(mulOf(null, armor.equipped('legs'))).toBeCloseTo(hayate(), 9);
  });
});

describe('AC26: 2P も 同じ', () => {
  it('2P が はくと 速さ 1.15 倍・ジャンプは わらじの 高さ。セーブで もどる', () => {
    const p2 = new P2State();
    p2.inventory.setSlot(0, { item: ID, count: 1 });
    p2.inventory.select(0);
    expect(p2.armor.tryEquip(ID)).toBe(true);
    const back = new P2State();
    back.deserialize(JSON.parse(JSON.stringify(p2.serialize())));
    const legs = back.armor.equipped('legs');
    expect(legs).toBe(ID);
    expect(p2SpeedMul(1, 1, S, null, legs, 1)).toBeCloseTo(hayate(), 9);
    let jump: number | null = null;
    createP2Gadgets({
      body: { state: { position: { x: 0, y: 0, z: 0 }, yawDeg: 0 }, settings: { jumpHeight: base.jumpHeight }, setJumpHeight: (h) => (jump = h) },
      held: () => null,
      legs: () => legs,
      tick: () => 0,
    }).step();
    expect(jump).toBe(GADGET_TUNING.waraji.jumpHeight);
    expect(jump).toBe(jumpHeightWith(legs, base.jumpHeight));
  });
});
