// WORLD-1: 世界の 一覧・消す・書き出し（AC1・7・9・14・15・21 の 保存側）
import { describe, expect, it } from 'vitest';
import { MemoryBackend, type StoredChunk } from './backend';
import { gunzip } from './chunkCodec';
import { SAVE_GEN } from './gens';
import { importSave, exportSave } from './portable';
import { pendingKey, PENDING_KEY, readPending, removePendingOf } from './restore';
import { createWorldShelf, exportFileName, newSaveId, saveIdFor } from './worlds';
import type { WorldInfo } from './worldTypes';

class Store {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
}

const chunk = (gen = SAVE_GEN): StoredChunk => ({ cx: 0, cz: 0, v: 2, gen, h: 22, data: new Uint8Array([1, 2, 3]) });
const meta = (seed: number, extra: Record<string, unknown> = {}) => ({ v: 1, gen: SAVE_GEN, seed, ...extra });
const info = (saveId: string, seed: number, o: Partial<WorldInfo> = {}): WorldInfo => ({ v: 1, saveId, seed, name: '', createdAt: 1, lastPlayedAt: 1, playSec: 0, dama: 0, strength: 'normal', ...o });

async function put(db: MemoryBackend, saveId: string, seed: number, o: { info?: Partial<WorldInfo>; meta?: Record<string, unknown>; chunks?: StoredChunk[] } = {}) {
  await db.write(saveId, o.chunks ?? [chunk()], meta(seed, o.meta), o.info ? info(saveId, seed, o.info) : undefined);
}

const shelf = (db: MemoryBackend, store = new Store(), download?: (b: Uint8Array, n: string) => void) => createWorldShelf({ db, store, nSections: 22, download });

describe('AC1 並び・対象', () => {
  it('情報 あり → 新しい 順。なし は lastSeed → vox-main → シードの 小さい 順。前の 世界・新しい 版は 出ず 消えない', async () => {
    const db = new MemoryBackend();
    const store = new Store();
    store.setItem('rikkun.start.v1', JSON.stringify({ lastSeed: 300 }));
    await put(db, 'vox-w-a', 1, { info: { name: 'あ', lastPlayedAt: 100 } });
    await put(db, 'vox-w-b', 2, { info: { name: 'い', lastPlayedAt: 300 } });
    await put(db, 'vox-w-c', 3, { info: { name: '', lastPlayedAt: 200 } });
    await put(db, 'vox-seed-9', 9);
    await put(db, 'vox-seed-300', 300);
    await put(db, 'vox-main', 20261012, { chunks: [] }); // 列 0 の 世界も 出る
    await put(db, 'main', 1);
    await put(db, 'seed-3', 3);
    await put(db, 'vox-seed-4', 4, { meta: { v: 2 } });
    await put(db, 'vox-seed-5', 5, { meta: { gen: SAVE_GEN + 1 } });
    await put(db, 'vox-seed-6', 6, { chunks: [chunk(SAVE_GEN + 1)] });
    const rows = await shelf(db, store).list();
    expect(rows.map((r) => r.saveId)).toEqual(['vox-w-b', 'vox-w-c', 'vox-w-a', 'vox-seed-300', 'vox-main', 'vox-seed-9']);
    expect(rows.map((r) => r.name)).toEqual(['い', 'なまえの ない せかい', 'あ', 'せかい 300', 'はじめの せかい', 'せかい 9']);
    expect(db.metas.size).toBe(11);
  });

  it('前からの 世界の ダマは さいふから。さいふが なければ null。情報が こわれても ほかは 出る', async () => {
    const db = new MemoryBackend();
    await put(db, 'vox-seed-1', 1, { meta: { dama: { v: 1, wallet: { n1: 5, n2: 7 } }, strength: 'hard' } });
    await put(db, 'vox-seed-2', 2);
    db.extras.set('world:vox-seed-2', 'こわれた');
    const rows = await shelf(db).list();
    expect(rows[0]).toEqual({ saveId: 'vox-seed-1', seed: 1, name: 'せかい 1', lastPlayedAt: null, playSec: null, dama: 12, strength: 'hard' });
    expect(rows[1]).toMatchObject({ saveId: 'vox-seed-2', dama: null, lastPlayedAt: null });
  });

  it('一覧は 何も 書かない。readAll は 0 回、readChunk は 世界の 数 以下（AC15）', async () => {
    const db = new MemoryBackend();
    await put(db, 'vox-seed-1', 1);
    await put(db, 'vox-seed-2', 2);
    const writes = db.writes;
    await shelf(db).list();
    expect(db.writes).toBe(writes);
    expect(db.readAllCalls).toBe(0);
    expect(db.readChunkCalls).toBeLessThanOrEqual(2);
  });

  it('thumb は JPEG の Blob だけ', async () => {
    const db = new MemoryBackend();
    db.extras.set('thumb:vox-a', new Blob(['x'], { type: 'image/jpeg' }));
    db.extras.set('thumb:vox-b', 'こわれた');
    const s = shelf(db);
    expect(await s.thumb('vox-a')).toBeInstanceOf(Blob);
    expect(await s.thumb('vox-b')).toBeNull();
    expect(await s.thumb('vox-c')).toBeNull();
  });
});

describe('新しい saveId', () => {
  it('vox-w-。今 ある id と 同じなら 引き直す', async () => {
    const db = new MemoryBackend();
    let i = 0;
    const seq = [0.1, 0.1, 0.5];
    const first = await newSaveId(db, () => seq[0]!);
    expect(first).toMatch(/^vox-w-[0-9a-z]+$/);
    await put(db, first, 1);
    const n = first.length - 'vox-w-'.length;
    const second = await newSaveId(db, () => (i++ < n ? 0.1 : 0.5));
    expect(second).not.toBe(first);
  });
  it('saveIdFor', () => {
    expect(saveIdFor(20261012)).toBe('vox-main');
    expect(saveIdFor(7)).toBe('vox-seed-7');
  });
});

describe('AC7 消す', () => {
  async function three() {
    const db = new MemoryBackend();
    const store = new Store();
    for (const [id, seed] of [['vox-w-a', 1], ['vox-w-b', 2], ['vox-w-c', 3]] as const) {
      await put(db, id, seed, { info: { name: id } });
      await db.putThumb(id, new Blob([id], { type: 'image/jpeg' }), info(id, seed));
      store.setItem(pendingKey(id), JSON.stringify({ saveId: id }));
    }
    store.setItem(PENDING_KEY, JSON.stringify({ saveId: 'vox-w-a' }));
    return { db, store };
  }
  const dump = (db: MemoryBackend, id: string) => [db.metas.get(id), db.extras.get(`world:${id}`), db.extras.get(`thumb:${id}`), [...db.chunks.keys()].filter((k) => k.startsWith(`${id}/`))];

  it('その 世界だけ 全部 なくなる', async () => {
    const { db, store } = await three();
    const before = [dump(db, 'vox-w-b'), dump(db, 'vox-w-c')];
    expect(await shelf(db, store).remove('vox-w-a')).toBe(true);
    expect(dump(db, 'vox-w-a')).toEqual([undefined, undefined, undefined, []]);
    expect([dump(db, 'vox-w-b'), dump(db, 'vox-w-c')]).toEqual(before);
    expect([...store.data.keys()].sort()).toEqual([pendingKey('vox-w-b'), pendingKey('vox-w-c')]);
  });

  it('途中で 失敗すると 全部 残る', async () => {
    const { db, store } = await three();
    const before = dump(db, 'vox-w-a');
    db.failWrites = true;
    expect(await shelf(db, store).remove('vox-w-a')).toBe(false);
    expect(dump(db, 'vox-w-a')).toEqual(before);
    expect(store.data.size).toBe(4);
  });
});

describe('AC9 控えは 世界ごと', () => {
  const pending = (saveId: string, seed: number) => JSON.stringify({ saveId, ids: ['air'], cells: [], meta: meta(seed) });
  it('A と B の 控えが 両方 残る。前の キーの 控えも その 世界で 読めて 消える', () => {
    const store = new Store();
    store.setItem(pendingKey('vox-seed-1'), pending('vox-seed-1', 1));
    store.setItem(PENDING_KEY, pending('vox-seed-2', 2));
    expect(readPending(store, 'vox-seed-1', 1)).not.toBeNull();
    expect(readPending(store, 'vox-seed-2', 2)).not.toBeNull();
    removePendingOf(store, 'vox-seed-2');
    expect(store.data.has(PENDING_KEY)).toBe(false);
    expect(store.data.has(pendingKey('vox-seed-1'))).toBe(true);
  });
});

describe('AC21 書き出し・読みこみ', () => {
  it('ファイル名', () => {
    expect(exportFileName('りっくんの おしろ', 42)).toBe('rikkun-world-りっくんの-おしろ-seed42.rikkun.gz');
  });
  it('一覧からの 書き出しは 保存ずみの 中身。だめなら false', async () => {
    const db = new MemoryBackend();
    await put(db, 'vox-seed-1', 1);
    const got: [Uint8Array, string][] = [];
    const s = shelf(db, new Store(), (b, n) => got.push([b, n]));
    const [row] = await s.list();
    expect(await s.exportFile(row!)).toBe(true);
    expect(got[0]![1]).toBe('rikkun-world-せかい-1-seed1.rikkun.gz');
    const doc = JSON.parse(new TextDecoder().decode(await gunzip(got[0]![0])));
    expect(Object.keys(doc)).toEqual(['format', 'v', 'meta', 'chunks']);
    expect(await s.exportFile({ ...row!, saveId: 'vox-nai' })).toBe(false);
  });
  it('読みこんでも 情報・絵は 残る', async () => {
    const db = new MemoryBackend();
    await put(db, 'vox-seed-1', 1, { info: { name: 'なまえ', createdAt: 5 } });
    const file = await exportSave(db, 'vox-seed-1');
    await importSave(db, 'vox-seed-1', file, 1);
    expect(db.extras.get('world:vox-seed-1')).toMatchObject({ name: 'なまえ', createdAt: 5 });
  });
});
