// WORLD-1: 実 IndexedDB 版（版 1 の まま・本体と 情報が 同じ トランザクション・消す）と、読むだけの 状態（AC8・AC20）
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { Inventory, PlayerState } from '../contracts';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { IdbBackend, MemoryBackend } from './backend';
import { NO_SAVE, pendingKey } from './restore';
import { SaveManager } from './SaveManager';
import type { WorldInfo } from './worldTypes';

const info = (saveId: string): WorldInfo => ({ v: 1, saveId, seed: 1, name: 'あ', createdAt: 1, lastPlayedAt: 2, playSec: 3, dama: 4, strength: 'normal' });
const chunk = { cx: 0, cz: 0, v: 2, gen: 5, h: 22, data: new Uint8Array([1]) };

describe('IdbBackend', () => {
  const open = async () => {
    const factory = new IDBFactory();
    return { factory, db: await IdbBackend.open(factory) };
  };

  it('版は 1。情報は 本体と いっしょに 書き、書けなければ 両方 残らない', async () => {
    const { factory, db } = await open();
    expect((await factory.databases())[0]!.version).toBe(1);
    await db.write('vox-a', [chunk], { v: 1, seed: 1 }, info('vox-a'));
    expect((await db.metaKeys()).sort()).toEqual(['vox-a', 'world:vox-a']);
    const bad = { ...info('vox-b'), extra: () => 0 } as unknown as WorldInfo; // 複製できない 値
    await expect(db.write('vox-b', [chunk], { v: 1, seed: 1 }, bad)).rejects.toThrow();
    expect((await db.metaKeys()).sort()).toEqual(['vox-a', 'world:vox-a']);
  });

  it('絵は 本体の ある 世界だけ。消すと 本体・情報・絵が なくなり、ほかは 残る', async () => {
    const { db } = await open();
    const thumb = new Blob(['x'], { type: 'image/jpeg' });
    expect(await db.putThumb('vox-a', thumb, info('vox-a'))).toBe(false);
    expect(await db.metaKeys()).toEqual([]);
    for (const id of ['vox-a', 'vox-b']) {
      await db.write(id, [chunk], { v: 1, seed: 1 }, info(id));
      expect(await db.putThumb(id, thumb, info(id))).toBe(true);
    }
    await db.clear('vox-a');
    expect((await db.metaKeys()).sort()).toEqual(['thumb:vox-b', 'vox-b', 'world:vox-b']);
    expect((await db.readKeys('vox-a')).keys).toEqual([]);
    expect((await db.readKeys('vox-b')).keys).toHaveLength(1);
  });
});

describe('読むだけの 状態', () => {
  it('本体・情報・控えを 書かない', async () => {
    const db = new MemoryBackend();
    const store = new Map<string, string>();
    const world = new ArrayVoxelWorld({ x: 16, z: 16 });
    const save = new SaveManager({
      world, seed: 1, saveId: 'vox-a', db,
      store: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
      restored: { ...NO_SAVE, readOnly: true },
      inventory: { serialize: () => null, deserialize: () => {}, clear: () => {} } as unknown as Inventory,
      player: { get: () => ({ position: { x: 1, y: 1, z: 1 }, yawDeg: 0, pitchDeg: 0 }) as PlayerState, set: () => {} },
      spawn: () => ({ x: 1, y: 1, z: 1, yawDeg: 0, pitchDeg: 0 }), tick: () => 0, settings: { saveIntervalTicks: 600 },
      worldInfo: () => info('vox-a'),
    });
    world.setBlock(1, 1, 1, 'log');
    await save.now();
    expect(save.isOn()).toBe(false); // 絵も これで 止まる
    expect(save.broken()).toBe(true);
    expect([db.writes, db.extras.size, store.size, store.has(pendingKey('vox-a'))]).toEqual([0, 0, 0, false]);
  });
});
