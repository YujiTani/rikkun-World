import { describe, expect, it } from 'vitest';
import type { PlayerState } from '../contracts';
import { InventoryImpl } from '../inventory/Inventory';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { MemoryBackend, SAVE_ID } from './backend';
import { NO_SAVE } from './restore';
import { SaveManager, type SaveExtra } from './SaveManager';

/** MOMEN-1 PR 2（AC42）: 友だちは `meta.momen`。`SaveDeps.momen?: SaveExtra`（約束「PR 2」）。版は 上げない */
const DATA = { p1: { x: 1, y: 13, z: 2 }, p2: null };

function fake(value: unknown) {
  const o = {
    value,
    loaded: [] as unknown[],
    serialize: () => o.value,
    deserialize: (d: unknown) => void o.loaded.push(d),
  };
  return o;
}

function build(db: MemoryBackend, momen: SaveExtra, meta: Record<string, unknown> | null) {
  const data = new Map<string, string>();
  const state: PlayerState = {
    position: { x: 100, y: 200, z: 100 }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0,
    onGround: true, inWater: false, moving: false, facingDeg: 0, running: false,
  };
  const deps = {
    world: new ArrayVoxelWorld({ x: 0, z: 0 }), seed: 1, db,
    store: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) },
    restored: meta ? { ...NO_SAVE, meta } : NO_SAVE,
    inventory: new InventoryImpl(),
    player: { get: () => state, set: () => {} },
    spawn: () => ({ x: 100, y: 200, z: 100, yawDeg: 0, pitchDeg: 0 }),
    tick: () => 0,
    settings: { saveIntervalTicks: 600 },
    momen,
  };
  return new SaveManager(deps);
}

describe('AC42: 友だちの セーブ', () => {
  it('meta.momen に 書き、読みなおすと deserialize に 渡る', async () => {
    const db = new MemoryBackend();
    await build(db, fake(DATA), null).now();
    const meta = db.metas.get(SAVE_ID) as Record<string, unknown>;
    expect(meta.momen).toEqual(DATA);
    const m = fake(null);
    expect(build(db, m, meta).load()).toBe(true);
    expect(m.loaded).toEqual([DATA]);
  });

  it('友だちの 項目が ない 前の セーブも 読める', async () => {
    const db = new MemoryBackend();
    await build(db, fake(DATA), null).now();
    const meta = { ...(db.metas.get(SAVE_ID) as Record<string, unknown>) };
    delete meta.momen;
    const m = fake(null);
    expect(build(db, m, meta).load()).toBe(true);
    expect(m.loaded).toHaveLength(1);
    expect(m.loaded[0] ?? null).toBeNull();
  });
});
