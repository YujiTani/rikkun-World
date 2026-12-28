import { describe, expect, it } from 'vitest';
import type { LockStatus, PlayerState } from '../contracts';
import { ActionState } from '../input/actions';
import { InventoryImpl } from '../inventory/Inventory';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { createDigConfig } from './config';
import { DigSystemImpl } from './DigSystem';

/** NOPPERA-1 PR3b AC45: レジェンダリーの ためは 今の 怯みでは 消えず、ふっとばしでは 消える */

function legendActive(knocked: boolean): boolean[] {
  const actions = new ActionState();
  const inv = new InventoryImpl();
  inv.add('katana', 1);
  const seen: boolean[] = [];
  const player = { position: { x: 4.5, y: 9, z: 4.5 }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0, onGround: true, inWater: false, moving: false, facingDeg: 0, running: false } as PlayerState;
  const gate = {
    blocksInput: () => true,
    flinching: () => true,
    knockedDown: () => knocked,
    primaryStep: () => false,
    aimsYokai: () => false,
    aimedYokai: () => null,
    placeBlocked: () => false,
    punchDirDeg: () => null,
  };
  const blade = { state: () => ({ phase: 'idle', tech: null, frame: 0, item: null, stance: 'chudan', move: null, combo: null, lengths: null }), update: () => {}, dropBuffer: () => {}, busyNext: () => ({ busy: false, accepts: false }), yieldToParry: () => {} };
  const legend = {
    step: (c: { active: boolean }) => (seen.push(c.active), { fireTech: false, busy: false }),
    chargeable: () => false,
    busyNext: () => ({ busy: false, accepts: false }),
    dropBuffer: () => {},
  };
  const dig = new DigSystemImpl(
    new ArrayVoxelWorld({ x: 16, y: 16, z: 16 }),
    () => player,
    actions,
    { playInputEnabled: () => true, overlayVisible: () => false } as unknown as LockStatus,
    inv,
    () => 1.62,
    createDigConfig(),
    undefined,
    gate as never,
    { blade, legend } as never,
  );
  actions.press('primary');
  for (let i = 0; i < 3; i++) {
    dig.update();
    actions.endFrame();
  }
  return seen;
}

describe('ふっとばしと レジェンダリーの ため', () => {
  it('ふつうの 怯みでは ためは 続き、ふっとばしでは 消える', () => {
    expect(legendActive(false)).toEqual([true, true, true]);
    expect(legendActive(true)).toEqual([false, false, false]);
  });
});
