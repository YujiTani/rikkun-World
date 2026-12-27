// WORLD-1 §5: 世界を 開く。読めない 世界は 空の 世界と して 始めない（何も 書かない・消さない）。
import type { PersistBackend } from './backend';
import { NO_SAVE } from './restore';
import { saveIdFor } from './saveId';
import type { KeyValueStore } from './SaveManager';
import { emptyStreamRestore, openWorldKeys, type StreamRestore } from './streamRestore';
import { infoKey } from './worldKeys';
import type { WorldPick } from './worldTypes';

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

/** 世界が 読めるか（読むだけ） */
async function canReadWorld(db: PersistBackend | null, saveId: string, mustExist: boolean, timeoutMs: number): Promise<boolean> {
  if (!db) return !mustExist;
  try {
    const { meta } = await late(db.readKeys(saveId), timeoutMs);
    return !isBrokenMeta(meta) && !(mustExist && !meta);
  } catch {
    return false;
  }
}

/** 本体の meta の シード（読めた 前からの 世界には 必ず ある） */
async function seedOfStored(db: PersistBackend | null, saveId: string, timeoutMs: number): Promise<number | null> {
  if (!db) return null;
  try {
    const seed = ((await late(db.readKeys(saveId), timeoutMs)).meta as { seed?: unknown } | null)?.seed;
    return Number.isInteger(seed) ? (seed as number) : null;
  } catch {
    return null;
  }
}

const none = (unreadable: boolean): OpenedWorld => ({ db: null, restored: emptyStreamRestore({ ...NO_SAVE, readOnly: unreadable }), unreadable, prior: null });

export async function openWorld(o: OpenWorldOptions): Promise<OpenedWorld> {
  if (!o.reset && !(await canReadWorld(o.db, o.saveId, o.mustExist, o.timeoutMs))) return none(true);
  const db = o.db;
  if (!db) return none(false);
  const signal = { aborted: false };
  try {
    // 情報は 本体より 先に 読む。読めない（例外・返事なし）なら 何も 書かない。まだ 無いだけ（undefined）は 通す
    const prior = o.reset ? undefined : await late(db.getMeta(infoKey(o.saveId)), o.timeoutMs);
    const restored = await late(openWorldKeys({ db, store: o.store, seed: o.seed, saveId: o.saveId, reset: o.reset, signal }), o.timeoutMs);
    if (restored.unreadable) return none(true);
    return { db, restored, unreadable: false, prior };
  } catch {
    signal.aborted = true; // あとから 返って きた 読みは 何も 書かない
    return none(true);
  }
}

/**
 * 起動で 開く 世界を きめて 開く。一覧から えらんだ 世界が 読めなければ `failed`（一覧へ もどる）で えらび直して くりかえす。
 * 前からの 世界の シードは 本体の meta が 正しい（一覧で 分からない 世界も ある）。`plan.close()` より 前に 呼ぶ。
 */
export async function openChosenWorld<P extends { seed: number; world?: WorldPick }>(o: {
  db: PersistBackend | null;
  store: KeyValueStore | null;
  plan: P;
  failed: (saveId: string) => Promise<P>;
  /** ?reset=1（メニューで えらんだ 世界には 効かせない） */
  reset: boolean;
  timeoutMs: number;
}): Promise<{ plan: P; saveId: string; seed: number; opened: OpenedWorld }> {
  let plan = o.plan;
  for (;;) {
    const pick = plan.world;
    const saveId = pick?.saveId ?? saveIdFor(plan.seed);
    const stored = pick?.kind === 'continue' ? await seedOfStored(o.db, saveId, o.timeoutMs) : null;
    const lost = pick?.kind === 'continue' && stored === null;
    const seed = stored ?? pick?.seed ?? plan.seed;
    const opened = lost ? none(true) : await openWorld({ db: o.db, store: o.store, seed, saveId, reset: o.reset && !pick, mustExist: pick?.kind === 'continue', timeoutMs: o.timeoutMs });
    if (pick?.kind !== 'continue' || !opened.unreadable) return { plan, saveId, seed, opened };
    plan = await o.failed(saveId);
  }
}
