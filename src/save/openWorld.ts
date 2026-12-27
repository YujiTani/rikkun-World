// WORLD-1 §5: 世界を 開く。読めない 世界は 空の 世界と して 始めない（何も 書かない・消さない）。
import type { PersistBackend } from './backend';
import { NO_SAVE } from './restore';
import type { KeyValueStore } from './SaveManager';
import { emptyStreamRestore, openWorldKeys, type StreamRestore } from './streamRestore';
import { infoKey } from './worldKeys';

export interface OpenWorldOptions {
  db: PersistBackend | null;
  store: KeyValueStore | null;
  seed: number;
  saveId: string;
  /** ?reset=1（消してから 始める） */
  reset: boolean;
  /** 一覧から えらんだ 前からの 世界（保存に ない・読めない なら「ひらけない」） */
  mustExist: boolean;
  /** 返事を 待つ 上限（ミリ秒） */
  timeoutMs: number;
}

export interface OpenedWorld {
  /** null = この 遊びでは 保存場所を 使わない */
  db: PersistBackend | null;
  restored: StreamRestore;
  /** true = 世界が 読めなかった */
  unreadable: boolean;
  /** 保存に あった `world:<saveId>` の 中身 */
  prior: unknown;
}

const late = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((ok, ng) => {
    const t = setTimeout(() => ng(new Error('timeout')), ms);
    p.then(ok, ng).finally(() => clearTimeout(t));
  });

/** meta が ある のに 版・シードの 形で ない */
const isBrokenMeta = (m: unknown): boolean => {
  if (m === null || m === undefined) return false;
  const o = m as { v?: unknown; seed?: unknown };
  return typeof o.v !== 'number' || typeof o.seed !== 'number';
};

/** えらんだ 世界が 読めるか（読むだけ。世界を 作る 前に 調べて、一覧へ もどれる ように する） */
export async function canReadWorld(db: PersistBackend | null, saveId: string, mustExist: boolean, timeoutMs: number): Promise<boolean> {
  if (!db) return !mustExist;
  try {
    const { meta } = await late(db.readKeys(saveId), timeoutMs);
    return !isBrokenMeta(meta) && !(mustExist && !meta);
  } catch {
    return false;
  }
}

/** 本体の meta の シード（読めた 前からの 世界には 必ず ある） */
export async function seedOfStored(db: PersistBackend | null, saveId: string, timeoutMs: number): Promise<number | null> {
  if (!db) return null;
  try {
    const seed = ((await late(db.readKeys(saveId), timeoutMs)).meta as { seed?: unknown } | null)?.seed;
    return Number.isInteger(seed) ? (seed as number) : null;
  } catch {
    return null;
  }
}

export async function openWorld(o: OpenWorldOptions): Promise<OpenedWorld> {
  const none = (unreadable: boolean): OpenedWorld => ({ db: null, restored: emptyStreamRestore({ ...NO_SAVE, readOnly: unreadable }), unreadable, prior: null });
  if (!o.reset && !(await canReadWorld(o.db, o.saveId, o.mustExist, o.timeoutMs))) return none(true);
  const db = o.db;
  if (!db) return none(false);
  const signal = { aborted: false };
  try {
    const restored = await late(openWorldKeys({ db, store: o.store, seed: o.seed, saveId: o.saveId, reset: o.reset, signal }), o.timeoutMs);
    if (restored.unreadable) return none(true);
    const prior = await late(db.getMeta(infoKey(o.saveId)), o.timeoutMs).catch(() => null);
    return { db, restored, unreadable: false, prior };
  } catch {
    signal.aborted = true;
    return none(true);
  }
}
