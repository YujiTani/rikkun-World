import { describe, expect, it } from 'vitest';
import type { BlockId, LockStatus, PlayerState } from '../contracts';
import { ActionState } from '../input/actions';
import { InventoryImpl } from '../inventory/Inventory';
import { createDigConfig } from './config';
import { DigSystemImpl } from './DigSystem';

/** KIDCTRL-1（#507）AC4: ひびが MAX で こわれる。つなぎ目: `DigSystemImpl.controls = { digNoRepress }`（既定 false） */

function rig(locked = false) {
  const blocks = new Map<string, BlockId>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const world = {
    size: { x: 64, y: 32, z: 64 },
    isLoaded: () => true,
    loadedBounds: () => ({ x0: 0, z0: 0, x1: 64, z1: 64 }),
    getBlock: (x: number, y: number, z: number): BlockId | 'outside' => (x < 0 || y < 0 || z < 0 || x >= 64 || y >= 32 || z >= 64 ? 'outside' : (blocks.get(key(x, y, z)) ?? 'air')),
    setBlock: (x: number, y: number, z: number, id: BlockId) => (blocks.set(key(x, y, z), id), true),
    isSolid: (x: number, y: number, z: number) => {
      const b = blocks.get(key(x, y, z));
      return !!b && b !== 'air' && b !== 'water';
    },
  };
  for (let x = 0; x <= 12; x++) for (let z = 0; z <= 12; z++) blocks.set(key(x, 8, z), 'stone');
  blocks.set(key(4, 10, 6), 'dirt');
  const player: PlayerState = {
    position: { x: 2.5, y: 9, z: 6.5 }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 90, pitchDeg: 0,
    onGround: true, inWater: false, moving: false, facingDeg: 0, running: false,
  };
  const lock: LockStatus = { locked: () => true, overlayVisible: () => false, realtimeAllowed: () => true, playInputEnabled: () => true };
  const actions = new ActionState();
  const dig = new DigSystemImpl(world, () => player, actions, lock, new InventoryImpl(), () => 1.62, createDigConfig(), () => 0, undefined,
    locked ? ({ build: { locked: () => true } } as never) : {});
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      dig.update();
      actions.endFrame();
    }
  };
  step();
  /** ready に なるまで 押しっぱなしで 進む */
  const digToReady = () => {
    actions.press('primary');
    for (let i = 0; i < 2000 && !dig.state().ready; i++) step();
  };
  return { world, actions, dig, step, digToReady, block: () => world.getBlock(4, 10, 6) };
}

describe('AC4: ひびが MAX で こわれる', () => {
  it('ON: 押しっぱなしの まま、ready の あと 1 ステップ 以内に break', () => {
    const r = rig();
    r.dig.controls = { digNoRepress: true };
    r.digToReady();
    r.step(1);
    expect(r.block()).toBe('air');
    expect(r.dig.drainEvents().map((e) => e.type)).toEqual(['ready', 'break']);
  });

  it('既定 OFF: 押しっぱなしでは こわれない', () => {
    const r = rig();
    expect(r.dig.controls.digNoRepress).toBe(false);
    r.digToReady();
    r.step(200);
    expect(r.block()).toBe('dirt');
  });

  it('ON でも 建築中の 場所は こわれない（同じ 手順で ほかの 場所は こわれる）', () => {
    const open = rig();
    const locked = rig(true);
    for (const r of [open, locked]) {
      r.dig.controls = { digNoRepress: true };
      r.digToReady();
      r.step(5);
    }
    expect(open.block()).toBe('air');
    expect(locked.block()).toBe('dirt');
    expect(locked.dig.drainEvents().filter((e) => e.type === 'break')).toEqual([]);
  });
});
