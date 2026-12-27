// WORLD-1 §4.8: 書き出しの 途中の 自動保存と 食いちがわない
import { describe, expect, it } from 'vitest';
import type { Inventory, PlayerState } from '../contracts';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { MemoryBackend, unpackColumn } from './backend';
import { SaveManager } from './SaveManager';

describe('snapshot', () => {
  it('readAll を 待つ 間に 自動保存が 始まっても、まだ 書けて いない ブロックが 入る', async () => {
    const db = new MemoryBackend();
    const world = new ArrayVoxelWorld({ x: 16, z: 16 });
    const save = new SaveManager({
      world, seed: 1, saveId: 'vox-a', db,
      store: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      inventory: { serialize: () => null, deserialize: () => {}, clear: () => {} } as unknown as Inventory,
      player: { get: () => ({ position: { x: 1, y: 1, z: 1 }, yawDeg: 0, pitchDeg: 0 }) as PlayerState, set: () => {} },
      spawn: () => ({ x: 1, y: 1, z: 1, yawDeg: 0, pitchDeg: 0 }), tick: () => 0, settings: { saveIntervalTicks: 600 },
    });
    world.setBlock(1, 1, 1, 'sand');
    await save.now();
    // IndexedDB と 同じ: 読みの 中身は 読みを 始めた ときの もの。返事は おそい
    const real = db.readAll.bind(db);
    db.readAll = async (id) => {
      const out = await real(id);
      await new Promise((ok) => setTimeout(ok, 20));
      return out;
    };
    world.setBlock(2, 1, 1, 'log');
    const snapping = save.snapshot();
    await new Promise((ok) => setTimeout(ok, 5));
    void save.now();
    const snap = await snapping;
    await save.idle();
    const copy = new ArrayVoxelWorld({ x: 16, z: 16 });
    copy.loadColumn(await unpackColumn(snap.chunks.find((c) => c.cx === 0 && c.cz === 0)!, Math.ceil(world.size.y / 16)));
    expect(copy.getBlock(2, 1, 1)).toBe('log');
  });
});
