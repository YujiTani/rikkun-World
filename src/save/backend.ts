import type { ChunkColumn, ChunkStore } from '../contracts';
import { infoKey, thumbKey } from './worldKeys';
import type { WorldInfo } from './worldTypes';
import { CHUNK_FORMAT_VERSION, CHUNK_FORMAT_VERSION_WIDE, decodeSections, deflateRaw, encodeSectionsV, inflateRaw, padSections } from './chunkCodec';

/** 1 列の保存（IndexedDB の `chunks` の値）。data = encodeSections を deflate-raw したもの */
export interface StoredChunk {
  cx: number;
  cz: number;
  v: number;
  gen: number;
  /** セクションの数 */
  h: number;
  data: Uint8Array;
}

/** `meta` の値: 今の JSON の「blocks 以外」 */
export type StoredMeta = Record<string, unknown>;

/** 保存先（IndexedDB 版とメモリ版）。write は 列たちと meta を 1 つのトランザクションで書く（全部か、何もか） */
export interface PersistBackend {
  /** 起動で読む物（VOX-D D1）: meta と、列のキーの一覧だけ。列の中身は読まない */
  readKeys(saveId: string): Promise<{ meta: StoredMeta | null; keys: { cx: number; cz: number }[] }>;
  readAll(saveId: string): Promise<{ meta: StoredMeta | null; chunks: StoredChunk[] }>;
  readChunk(saveId: string, cx: number, cz: number): Promise<StoredChunk | null>;
  /** info = 世界の 情報（`world:<saveId>`）。本体と 同じ トランザクションで 書く（WORLD-1 §4.1） */
  write(saveId: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo): Promise<void>;
  /** ファイルから読んだとき: そのセーブの 本体を ぜんぶ入れかえる（絵は のこす） */
  replaceAll(saveId: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo): Promise<void>;
  /** 本体・情報・絵を 1 つの トランザクションで 消す */
  clear(saveId: string): Promise<void>;
  /** `meta` ストアの 1 つの 値（なければ undefined） */
  getMeta(key: string): Promise<unknown>;
  /** `meta` ストアの キー ぜんぶ */
  metaKeys(): Promise<string[]>;
  /** 絵と 情報を 書く。本体が まだ ない 世界には どちらも 書かない（書いたら true） */
  putThumb(saveId: string, thumb: Blob, info: WorldInfo): Promise<boolean>;
}

/** 保存した列の形式が 今のゲームより新しい（読めない。上書きもしない） */
export class NewerFormatError extends Error {}

export const DB_NAME = 'rikkun-world';
/** 既定のシードの セーブの名前。VOX-B で 前の世界（'main'・'seed-N'）と別の名前にした（前の世界は読まない・消さない） */
export const SAVE_ID = 'vox-main';

const copyChunk = (c: StoredChunk): StoredChunk => ({ ...c, data: c.data.slice() });

/** テストや IndexedDB が使えないときの入れ物 */
export class MemoryBackend implements PersistBackend {
  readonly chunks = new Map<string, StoredChunk>();
  readonly metas = new Map<string, StoredMeta>();
  /** `meta` ストアの 情報・絵（`world:`・`thumb:`） */
  readonly extras = new Map<string, unknown>();
  /** true にすると write が失敗する（テスト用） */
  failWrites = false;
  writes = 0;
  /** 数える用（テスト）: readAll・readChunk・readKeys を呼んだ回数 */
  readAllCalls = 0;
  readChunkCalls = 0;
  readKeysCalls = 0;
  private key = (id: string, cx: number, cz: number) => `${id}/${cx}/${cz}`;

  async readKeys(id: string) {
    this.readKeysCalls++;
    const keys = [...this.chunks.entries()].filter(([k]) => k.startsWith(`${id}/`)).map(([, c]) => ({ cx: c.cx, cz: c.cz }));
    const m = this.metas.get(id);
    return { meta: m ? (structuredClone(m) as StoredMeta) : null, keys };
  }
  async readAll(id: string) {
    this.readAllCalls++;
    const chunks = [...this.chunks.entries()].filter(([k]) => k.startsWith(`${id}/`)).map(([, c]) => copyChunk(c));
    const m = this.metas.get(id);
    return { meta: m ? (structuredClone(m) as StoredMeta) : null, chunks };
  }
  async readChunk(id: string, cx: number, cz: number) {
    this.readChunkCalls++;
    const c = this.chunks.get(this.key(id, cx, cz));
    return c ? copyChunk(c) : null;
  }
  async write(id: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo) {
    if (this.failWrites) throw new Error('write failed');
    this.writes++;
    for (const c of chunks) this.chunks.set(this.key(id, c.cx, c.cz), copyChunk(c));
    if (meta) this.metas.set(id, structuredClone(meta) as StoredMeta);
    if (info) this.extras.set(infoKey(id), structuredClone(info));
  }
  async replaceAll(id: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo) {
    this.clearBody(id);
    await this.write(id, chunks, meta, info);
  }
  async clear(id: string) {
    if (this.failWrites) throw new Error('write failed');
    this.clearBody(id);
    this.extras.delete(infoKey(id));
    this.extras.delete(thumbKey(id));
  }
  private clearBody(id: string): void {
    for (const k of [...this.chunks.keys()]) if (k.startsWith(`${id}/`)) this.chunks.delete(k);
    this.metas.delete(id);
  }
  async getMeta(key: string) {
    const v = this.metas.get(key) ?? this.extras.get(key);
    return v instanceof Blob ? v : structuredClone(v);
  }
  async metaKeys() {
    return [...this.metas.keys(), ...this.extras.keys()];
  }
  async putThumb(id: string, thumb: Blob, info: WorldInfo) {
    if (this.failWrites) throw new Error('write failed');
    if (!this.metas.has(id)) return false;
    this.extras.set(thumbKey(id), thumb);
    this.extras.set(infoKey(id), structuredClone(info));
    return true;
  }
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, ng) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error ?? new Error('IDB request failed'));
  });

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((ok, ng) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => ng(tx.error ?? new Error('IDB transaction failed'));
    tx.onabort = () => ng(tx.error ?? new Error('IDB transaction aborted'));
  });

/** トランザクションに 積む。途中で 例外が 出たら 中止する（しないと 先に 積んだ 分だけ 書かれる） */
async function queue(tx: IDBTransaction, put: () => void): Promise<void> {
  const finished = done(tx);
  try {
    put();
  } catch (e) {
    finished.catch(() => {});
    tx.abort();
    throw e;
  }
  await finished;
}

/** IndexedDB 版。DB `rikkun-world`（版 1）、ストア `chunks`（キー [saveId,cx,cz]）と `meta`（キー saveId） */
export class IdbBackend implements PersistBackend {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<IdbBackend> {
    const r = factory.open(name, 1);
    const blocked = new Promise<never>((_, ng) => {
      r.onblocked = () => ng(new Error('IndexedDB が ほかで ふさがっている'));
    });
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    return new IdbBackend(await Promise.race([req(r), blocked]));
  }

  close(): void {
    this.db.close();
  }

  private range(id: string): IDBKeyRange {
    return IDBKeyRange.bound([id, -Infinity, -Infinity], [id, Infinity, Infinity]);
  }

  async readKeys(id: string) {
    const tx = this.db.transaction(['chunks', 'meta'], 'readonly');
    const [keys, meta] = await Promise.all([req(tx.objectStore('chunks').getAllKeys(this.range(id))), req(tx.objectStore('meta').get(id))]);
    const out: { cx: number; cz: number }[] = [];
    for (const k of keys) {
      const key = k as unknown as [string, number, number];
      if (Array.isArray(key) && Number.isInteger(key[1]) && Number.isInteger(key[2])) out.push({ cx: key[1], cz: key[2] });
    }
    return { meta: (meta ?? null) as StoredMeta | null, keys: out };
  }

  async readAll(id: string) {
    const tx = this.db.transaction(['chunks', 'meta'], 'readonly');
    const cs = tx.objectStore('chunks');
    const [keys, values, meta] = await Promise.all([req(cs.getAllKeys(this.range(id))), req(cs.getAll(this.range(id))), req(tx.objectStore('meta').get(id))]);
    const chunks: StoredChunk[] = [];
    keys.forEach((k, i) => {
      const v = values[i] as Partial<StoredChunk> | null;
      const key = k as unknown as [string, number, number];
      if (v && typeof v === 'object') chunks.push({ ...(v as StoredChunk), cx: key[1], cz: key[2] });
    });
    return { meta: (meta ?? null) as StoredMeta | null, chunks };
  }

  async readChunk(id: string, cx: number, cz: number) {
    const v = (await req(this.db.transaction('chunks', 'readonly').objectStore('chunks').get([id, cx, cz]))) as StoredChunk | undefined;
    return v ? { ...v, cx, cz } : null;
  }

  async write(id: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo) {
    const tx = this.db.transaction(['chunks', 'meta'], 'readwrite');
    await queue(tx, () => this.put(tx, id, chunks, meta, info));
  }

  async replaceAll(id: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo) {
    const tx = this.db.transaction(['chunks', 'meta'], 'readwrite');
    await queue(tx, () => {
      tx.objectStore('chunks').delete(this.range(id));
      tx.objectStore('meta').delete(id);
      this.put(tx, id, chunks, meta, info);
    });
  }

  private put(tx: IDBTransaction, id: string, chunks: readonly StoredChunk[], meta: StoredMeta | null, info?: WorldInfo): void {
    const cs = tx.objectStore('chunks');
    for (const c of chunks) cs.put({ v: c.v, gen: c.gen, h: c.h, data: c.data }, [id, c.cx, c.cz]);
    if (meta) tx.objectStore('meta').put(meta, id);
    if (info) tx.objectStore('meta').put(info, infoKey(id));
  }

  async clear(id: string) {
    const tx = this.db.transaction(['chunks', 'meta'], 'readwrite');
    tx.objectStore('chunks').delete(this.range(id));
    for (const k of [id, infoKey(id), thumbKey(id)]) tx.objectStore('meta').delete(k);
    await done(tx);
  }

  async getMeta(key: string) {
    return req(this.db.transaction('meta', 'readonly').objectStore('meta').get(key) as IDBRequest<unknown>);
  }

  async metaKeys() {
    return (await req(this.db.transaction('meta', 'readonly').objectStore('meta').getAllKeys())).map(String);
  }

  async putThumb(id: string, thumb: Blob, info: WorldInfo) {
    const tx = this.db.transaction('meta', 'readwrite');
    const ms = tx.objectStore('meta');
    let written = false;
    const has = ms.count(id);
    has.onsuccess = () => {
      if (has.result === 0) return;
      ms.put(thumb, thumbKey(id));
      ms.put(info, infoKey(id));
      written = true;
    };
    await done(tx);
    return written;
  }
}

/** IndexedDB が開けなければ null（遊びは続く。保存はしない） */
export async function openIdb(): Promise<IdbBackend | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    return await IdbBackend.open();
  } catch {
    return null;
  }
}

/** 縮めた record にする（縮めるのは非同期）。v = raw を 書いた 版（encodeSectionsV が 返す。省略 = 2） */
export async function packColumn(cx: number, cz: number, raw: Uint8Array, gen: number, h: number, v: number = CHUNK_FORMAT_VERSION): Promise<StoredChunk> {
  return { cx, cz, v, gen, h, data: await deflateRaw(raw) };
}

/** record を列にする（版 1 は凍らせた BLOCK_IDS_V1 の番号、版 2・3 は列の頭の id の一覧で読む）。版が新しすぎる・こわれている → Error。高さが低い保存は上を空気で足す */
export async function unpackColumn(rec: StoredChunk, nSections: number): Promise<ChunkColumn> {
  if (!Number.isInteger(rec.cx) || !Number.isInteger(rec.cz)) throw new Error('列の場所がおかしい');
  if (typeof rec.v === 'number' && rec.v > CHUNK_FORMAT_VERSION_WIDE) throw new NewerFormatError(`形式の版 ${rec.v} は新しい`);
  if (rec.v !== CHUNK_FORMAT_VERSION && rec.v !== CHUNK_FORMAT_VERSION_WIDE && rec.v !== 1) throw new Error(`形式の版 ${String(rec.v)} は読めない`);
  if (!Number.isInteger(rec.h) || rec.h < 1 || rec.h > nSections) throw new Error('高さがおかしい');
  if (!(rec.data instanceof Uint8Array)) throw new Error('data がおかしい');
  const raw = await inflateRaw(rec.data);
  return { cx: rec.cx, cz: rec.cz, sections: padSections(decodeSections(raw, rec.h, rec.v), nSections) };
}

/** contracts.ts の ChunkStore（1 列ずつ読み書き）。nSections = 世界の セクションの数 */
export function createChunkStore(backend: PersistBackend, saveId: string, nSections: number, gen: number): ChunkStore {
  return {
    async load(cx, cz) {
      const rec = await backend.readChunk(saveId, cx, cz);
      if (!rec) return null;
      try {
        return await unpackColumn(rec, nSections);
      } catch {
        return null; // こわれた列は 生成に戻す
      }
    },
    async save(column) {
      const { raw, v } = encodeSectionsV(column.sections);
      const rec = await packColumn(column.cx, column.cz, raw, gen, column.sections.length, v);
      await backend.write(saveId, [rec], null);
    },
  };
}

/** 起動のとき 1 回だけ「消さないで」とたのむ（だめでも・なくても 遊べる。待たない）。たのんだら true */
export function requestPersist(storage: { persist?: () => Promise<boolean> } | undefined = typeof navigator === 'undefined' ? undefined : navigator.storage): boolean {
  try {
    if (!storage || typeof storage.persist !== 'function') return false;
    void storage.persist().catch(() => {});
    return true;
  } catch {
    return false;
  }
}
