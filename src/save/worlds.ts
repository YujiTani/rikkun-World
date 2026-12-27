// WORLD-1: 世界の 入れ物（一覧・絵・消す・書き出し）と 新しい saveId。仕様 docs/design/WORLD-1.md §4。
import { readLastSeed, SAVE_BOOT_TIMEOUT_MS, within } from '../start/lastWorld';
import { readSavedStrength } from '../yokai/strengthPref';
import { SAVE_ID, type PersistBackend } from './backend';
import { CHUNK_FORMAT_VERSION_WIDE } from './chunkCodec';
import { SAVE_GEN } from './gens';
import { downloadSave, exportFileName, exportSave } from './portable';
import { removePendingOf } from './restore';
import { saveIdFor } from './saveId';
import { SAVE_VERSION, type KeyValueStore } from './SaveManager';
import { infoKey, thumbKey } from './worldKeys';
import { damaOfMeta, parseWorldInfo, provisionalName, seedOfSaveId } from './worldRecord';
import type { WorldRow, WorldShelf } from './worldTypes';

export { saveIdFor, exportFileName };

/** 一覧に 出す 世界の saveId の 頭（前の 世界 `main`・`seed-N` は 出さない） */
const WORLD_PREFIX = 'vox-';
const NEW_ID_PREFIX = 'vox-w-';
/** 新しい saveId の うしろの 字数（36 種の 字） */
const NEW_ID_LENGTH = 8;

/** 今 ある id と 重ならない `vox-w-<ランダム>` */
export async function newSaveId(db: PersistBackend, random: () => number): Promise<string> {
  const used = new Set(await db.metaKeys());
  for (;;) {
    let id = NEW_ID_PREFIX;
    for (let i = 0; i < NEW_ID_LENGTH; i++) id += Math.floor(random() * 36).toString(36);
    if (!used.has(id) && !used.has(infoKey(id))) return id;
  }
}

/** 今の ゲームより 新しい 版の 保存か（開けないので 出さない） */
async function isNewer(db: PersistBackend, saveId: string, meta: unknown, first: { cx: number; cz: number } | undefined, nSections: number): Promise<boolean> {
  const m = meta as { v?: unknown; gen?: unknown } | null;
  if (typeof m?.v === 'number' && m.v > SAVE_VERSION) return true;
  if (typeof m?.gen === 'number' && m.gen > SAVE_GEN) return true;
  if (!first) return false;
  const rec = await db.readChunk(saveId, first.cx, first.cz);
  return rec !== null && (rec.gen > SAVE_GEN || rec.v > CHUNK_FORMAT_VERSION_WIDE || rec.h > nSections);
}

async function readRow(db: PersistBackend, saveId: string, nSections: number): Promise<WorldRow | null> {
  // 本体が 読めない 世界も 出す（えらんだ ときに「ひらけないよ」）
  const body = await within(
    db.readKeys(saveId).then(async (all) => ({ meta: all.meta as unknown, newer: await isNewer(db, saveId, all.meta, all.keys[0], nSections) })),
    SAVE_BOOT_TIMEOUT_MS,
  );
  if (body?.newer) return null;
  const info = parseWorldInfo(await within(db.getMeta(infoKey(saveId)), SAVE_BOOT_TIMEOUT_MS));
  const meta = body?.meta ?? null;
  const metaSeed = (meta as { seed?: unknown } | null)?.seed;
  return {
    saveId,
    seed: info?.seed ?? (Number.isInteger(metaSeed) ? (metaSeed as number) : seedOfSaveId(saveId)),
    name: info?.name || provisionalName(saveId),
    lastPlayedAt: info?.lastPlayedAt ?? null,
    playSec: info?.playSec ?? null,
    dama: info?.dama ?? damaOfMeta(meta),
    strength: info?.strength ?? readSavedStrength(meta) ?? 'normal',
  };
}

/** §4.2: 新しく 遊んだ 順。分からない 世界は 下に（lastSeed の 世界 → vox-main → シードの 小さい 順） */
function sortRows(rows: WorldRow[], lastSeed: number | null): WorldRow[] {
  const lastId = lastSeed === null ? null : saveIdFor(lastSeed);
  const rank = (r: WorldRow) => (r.saveId === lastId ? 0 : r.saveId === SAVE_ID ? 1 : 2);
  return rows.sort((a, b) => {
    if (a.lastPlayedAt !== null || b.lastPlayedAt !== null) return (b.lastPlayedAt ?? -1) - (a.lastPlayedAt ?? -1);
    return rank(a) - rank(b) || (a.seed ?? Infinity) - (b.seed ?? Infinity) || a.saveId.localeCompare(b.saveId);
  });
}

export function createWorldShelf(o: {
  db: PersistBackend;
  store: KeyValueStore | null;
  nSections: number;
  /** ファイルを わたす 係（テストで 差しかえる） */
  download?: (bytes: Uint8Array, fileName: string) => void;
}): WorldShelf {
  const { db, store, nSections } = o;
  const download = o.download ?? downloadSave;
  return {
    async list() {
      try {
        const ids = (await db.metaKeys()).filter((k) => k.startsWith(WORLD_PREFIX));
        const rows = await Promise.all(ids.map((id) => readRow(db, id, nSections)));
        return sortRows(rows.filter((r): r is WorldRow => r !== null), readLastSeed(store));
      } catch {
        return [];
      }
    },
    async thumb(saveId) {
      try {
        const v = await db.getMeta(thumbKey(saveId));
        return v instanceof Blob && v.type === 'image/jpeg' && v.size > 0 ? v : null;
      } catch {
        return null;
      }
    },
    async remove(saveId) {
      try {
        await db.clear(saveId);
      } catch {
        return false;
      }
      if (store) removePendingOf(store, saveId);
      return true;
    },
    async exportFile(row) {
      try {
        download(await exportSave(db, row.saveId), exportFileName(row.name, row.seed));
        return true;
      } catch {
        return false;
      }
    },
  };
}
