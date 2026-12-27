// WORLD-1: 情報・遊んだ 時間・サムネイル・空き容量・読めない 世界・失敗中の 書き出し（AC8・10・11・12・13・14・20）
import { describe, expect, it, vi } from 'vitest';
import type { Inventory, PlayerState } from '../contracts';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { populateWorld } from '../world/gen/populate';
import { MemoryBackend, unpackColumn } from './backend';
import { SAVE_GEN } from './gens';
import { openWorld } from './openWorld';
import { SaveManager } from './SaveManager';
import { createSpaceWatch, isLowSpace, SPACE_LOW_BYTES } from './space';
import { coverRect, createThumbTaker, ThumbSchedule } from './thumbs';
import { WorldRecorder } from './worldRecord';

class Store {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
}
const SEED = 12345;
const ID = 'vox-w-a';

function session(db: MemoryBackend, store = new Store()) {
  const world = new ArrayVoxelWorld({ x: 0, z: 0 });
  const island = populateWorld(world, SEED);
  world.resetSaveTracking();
  const clock = { now: 1000 };
  const rec = new WorldRecorder({ saveId: ID, seed: SEED, strength: 'normal', prior: db.extras.get(`world:${ID}`), existed: db.metas.has(ID), newName: 'しろ', now: () => clock.now, dama: () => 3 });
  const spawn = island.spawn();
  const state = { position: { x: spawn.x, y: spawn.y, z: spawn.z }, yawDeg: 0, pitchDeg: 0 } as PlayerState;
  const save = new SaveManager({
    world, seed: SEED, saveId: ID, db, store,
    inventory: { serialize: () => null, deserialize: () => {}, clear: () => {} } as unknown as Inventory,
    player: { get: () => state, set: () => {} },
    spawn: () => island.spawn(), tick: () => 0, settings: { saveIntervalTicks: 600 },
    worldInfo: () => rec.info(),
  });
  return { world, save, rec, clock, store };
}

describe('AC8 本体と 情報は 同じ 書きこみ', () => {
  it('情報が 書かれ、失敗すると 両方 前の まま', async () => {
    const db = new MemoryBackend();
    const s = session(db);
    s.world.setBlock(1, 100, 1, 'log');
    await s.save.now();
    expect(db.writes).toBe(1);
    expect(db.extras.get(`world:${ID}`)).toEqual({ v: 1, saveId: ID, seed: SEED, name: 'しろ', createdAt: 1000, lastPlayedAt: 1000, playSec: 0, dama: 3, strength: 'normal' });
    const before = structuredClone([db.metas.get(ID), db.extras.get(`world:${ID}`)]);
    s.clock.now = 2000;
    s.world.setBlock(2, 100, 1, 'log');
    s.save.setFail(true);
    await s.save.now();
    expect([db.metas.get(ID), db.extras.get(`world:${ID}`)]).toEqual(before);
    expect(s.save.broken()).toBe(true);
    s.save.setFail(false);
    await s.save.now();
    expect(s.save.broken()).toBe(false);
    expect(db.extras.get(`world:${ID}`)).toMatchObject({ lastPlayedAt: 2000, createdAt: 1000 });
  });
  it('playSec が 進んだ だけでは 本体を 書かない', async () => {
    const db = new MemoryBackend();
    const s = session(db);
    await s.save.now();
    for (let i = 0; i < 600; i++) s.rec.step();
    s.save.saveIfChanged();
    await s.save.idle();
    expect(db.writes).toBe(1);
  });
});

describe('AC10 遊んだ 時間', () => {
  it('3,600 ステップで 60 秒。開き直すと 続きから', async () => {
    const db = new MemoryBackend();
    const s = session(db);
    for (let i = 0; i < 3600; i++) s.rec.step();
    expect(s.rec.info().playSec).toBe(60);
    await s.save.now();
    const b = session(db);
    for (let i = 0; i < 60; i++) b.rec.step();
    expect(b.rec.info()).toMatchObject({ playSec: 61, createdAt: 1000, name: 'しろ' });
  });
  it('情報の ない 前からの 世界は createdAt が null・名前は 空のまま', () => {
    const rec = new WorldRecorder({ saveId: 'vox-main', seed: 1, strength: 'easy', prior: undefined, existed: true, newName: '', now: () => 9, dama: () => null });
    expect(rec.info()).toMatchObject({ createdAt: null, playSec: 0, name: '', lastPlayedAt: 9 });
    expect(rec.name()).toBe('はじめの せかい');
  });
});

describe('AC11・AC15 サムネイル', () => {
  it('1,800 で 1 枚、19,800 で 2 枚。開いて いる 間は 待つ。撮らない コマの 仕事は 0', async () => {
    let free = true;
    let grabs = 0;
    const write = vi.fn(async () => true);
    const t = createThumbTaker({ schedule: new ThumbSchedule(), ready: () => free, on: () => true, grab: async () => (grabs++, new Blob()), write });
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        t.step();
        t.afterRender();
      }
    };
    run(1799);
    expect(grabs).toBe(0);
    run(1);
    expect(grabs).toBe(1);
    run(17999);
    expect(grabs).toBe(1);
    free = false;
    run(100);
    expect(grabs).toBe(1);
    free = true;
    run(1);
    expect(grabs).toBe(2);
    await Promise.resolve();
  });
  it('最初の 保存の 前は 書かない。情報も いっしょ', async () => {
    const db = new MemoryBackend();
    const s = session(db);
    const blob = new Blob(['a'], { type: 'image/jpeg' });
    expect(await db.putThumb(ID, blob, s.rec.info())).toBe(false);
    expect(db.extras.size).toBe(0);
    await s.save.now();
    s.clock.now = 5000;
    expect(await db.putThumb(ID, blob, s.rec.info())).toBe(true);
    expect(db.extras.get(`thumb:${ID}`)).toBe(blob);
    expect(db.extras.get(`world:${ID}`)).toMatchObject({ lastPlayedAt: 5000 });
  });
  it('まん中を 16:9 に 切る', () => {
    expect(coverRect(1000, 1000, 320, 180)).toEqual({ x: 0, y: 218.75, w: 1000, h: 562.5 });
    expect(coverRect(1800, 900, 320, 180)).toEqual({ x: 100, y: 0, w: 1600, h: 900 });
  });
});

describe('AC12 空き容量', () => {
  it('50 MB ちょうどは 出ず、1 バイト 少ないと 出る。答えなしは 出ない', async () => {
    expect(SPACE_LOW_BYTES).toBe(50 * 1024 * 1024);
    expect(isLowSpace({ quota: SPACE_LOW_BYTES + 10, usage: 10 })).toBe(false);
    expect(isLowSpace({ quota: SPACE_LOW_BYTES + 9, usage: 10 })).toBe(true);
    expect(isLowSpace({})).toBeNull();
    expect(isLowSpace({ quota: NaN, usage: 0 })).toBeNull();
    const w = createSpaceWatch(() => Promise.reject(new Error('no')));
    await w.check();
    expect(w.low()).toBe(false);
    await w.override(10);
    expect(w.low()).toBe(true);
  });
});

describe('AC13 失敗して いる 間の 書き出し', () => {
  it('まだ 書けて いない ブロックも 入る', async () => {
    const db = new MemoryBackend();
    const s = session(db);
    await s.save.now();
    s.save.setFail(true);
    s.world.setBlock(1, 100, 1, 'log');
    await s.save.now();
    const snap = await s.save.snapshot();
    const col = await unpackColumn(snap.chunks.find((c) => c.cx === 0 && c.cz === 0)!, Math.ceil(s.world.size.y / 16));
    const w2 = new ArrayVoxelWorld({ x: 0, z: 0 });
    w2.loadColumn(col);
    expect(w2.getBlock(1, 100, 1)).toBe('log');
    expect(snap.meta).toMatchObject({ seed: SEED });
    expect(s.world.saveDirtyCount()).toBe(1); // 保存の 印は そのまま
  });
});

describe('AC20 読めない 世界・AC14', () => {
  const good = async () => {
    const db = new MemoryBackend();
    await db.write(ID, [{ cx: 0, cz: 0, v: 2, gen: SAVE_GEN, h: 22, data: new Uint8Array([1]) }], { v: 1, gen: SAVE_GEN, seed: SEED });
    return db;
  };
  const open = (db: MemoryBackend | null, o: Partial<Parameters<typeof openWorld>[0]> = {}) => openWorld({ db, store: new Store(), seed: SEED, saveId: ID, reset: false, mustExist: true, timeoutMs: 20, ...o });

  it.each([
    ['例外', (db: MemoryBackend) => void (db.readKeys = () => Promise.reject(new Error('x')))],
    ['返事なし', (db: MemoryBackend) => void (db.readKeys = () => new Promise(() => {}))],
    ['meta が こわれた 形', (db: MemoryBackend) => void db.metas.set(ID, 'こわれた' as never)],
    ['meta が ない', (db: MemoryBackend) => void db.metas.delete(ID)],
  ])('%s → 読めない。書かない・消さない', async (_n, breakIt) => {
    const db = await good();
    breakIt(db);
    const chunks = db.chunks.size;
    const writes = db.writes;
    const r = await open(db);
    expect(r.unreadable).toBe(true);
    expect(r.db).toBeNull();
    expect(r.restored.readOnly).toBe(true);
    expect(db.writes).toBe(writes);
    expect(db.chunks.size).toBe(chunks);
    expect(db.extras.size).toBe(0);
  });
  it('元に もどすと 開ける', async () => {
    const r = await open(await good());
    expect(r.unreadable).toBe(false);
    expect(r.restored.meta).toMatchObject({ seed: SEED });
  });
  it('新しい 世界・URL の はじめての 世界は 空でも 読める', async () => {
    expect((await open(new MemoryBackend(), { mustExist: false })).unreadable).toBe(false);
  });
  it('db なし（?nosave=1）は 読み書き なし', async () => {
    const r = await open(null, { mustExist: false, store: null });
    expect(r).toMatchObject({ db: null, unreadable: false, prior: null });
  });
});
