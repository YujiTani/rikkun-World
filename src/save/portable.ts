import { validMeta } from './restore';
import { OLDEST_READABLE_GEN } from './SaveManager';
import { gunzip, gzip } from './chunkCodec';
import type { PersistBackend, StoredChunk, StoredMeta } from './backend';
import type { WorldInfo } from './worldTypes';

/** ファイルに出す / 読む（大人向け。Safari の 7 日消去にそなえる）。全レコード + meta を JSON にして gzip した `.rikkun.gz` */
export const EXPORT_FORMAT = 'rikkun-world-save';
/** 前の世界のファイルを読もうとしたときの文 */
export const OLD_WORLD_FILE_MESSAGE = 'まえの せかいの ファイルなので よめません';

/** `rikkun-world-<世界の名前>-seed<シード>.rikkun.gz`（あきは `-`。WORLD-1 §2.4） */
export const exportFileName = (name: string, seed: number | null): string => `rikkun-world-${name.replace(/\s+/g, '-')}${seed === null ? '' : `-seed${seed}`}.rikkun.gz`;

/** ブラウザの ダウンロードに わたす */
export function downloadSave(bytes: Uint8Array, fileName: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/gzip' }));
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const toB64 = (u: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (t: string): Uint8Array => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

export async function exportSave(db: PersistBackend, saveId: string): Promise<Uint8Array> {
  const { meta, chunks } = await db.readAll(saveId);
  if (!meta) throw new Error('まだ ほぞんが ありません');
  return packSaveFile(meta, chunks);
}

/** 本体を ファイルの 中身（gzip の JSON）に する */
export async function packSaveFile(meta: StoredMeta, chunks: readonly StoredChunk[]): Promise<Uint8Array> {
  const text = JSON.stringify({
    format: EXPORT_FORMAT,
    v: 1,
    meta,
    chunks: chunks.map((c) => ({ cx: c.cx, cz: c.cz, v: c.v, gen: c.gen, h: c.h, data: toB64(c.data) })),
  });
  return gzip(new TextEncoder().encode(text));
}

/** ファイルの中身を 検査して、そのセーブを入れかえる。使えなければ Error（何も変えない）。戻り値 = 列の数。info = 本体と いっしょに 書く 世界の 情報 */
export async function importSave(db: PersistBackend, saveId: string, file: Uint8Array, seed: number, info?: (meta: StoredMeta) => WorldInfo): Promise<number> {
  let doc: { format?: unknown; v?: unknown; meta?: unknown; chunks?: unknown };
  try {
    doc = JSON.parse(new TextDecoder().decode(await gunzip(file)));
  } catch {
    throw new Error('ファイルが よめません');
  }
  if (doc.format !== EXPORT_FORMAT || doc.v !== 1 || !Array.isArray(doc.chunks)) throw new Error('りっくんワールドの ファイルでは ありません');
  // 前の世界（gen 2 まで。高さ 48 の島）のファイルは 読まない（VOX-B）。読める いちばん 古い 版（3）いじょうなら 読む（MINE-1A）
  const metaGen = (doc.meta as { gen?: unknown } | null | undefined)?.gen;
  const gens = (doc.chunks as { gen?: unknown }[]).map((c) => c?.gen);
  if ((typeof metaGen === 'number' && metaGen < OLDEST_READABLE_GEN) || gens.some((g) => typeof g === 'number' && g < OLDEST_READABLE_GEN)) throw new Error(OLD_WORLD_FILE_MESSAGE);
  if (!validMeta(doc.meta, seed)) throw new Error('この せかいの ファイルでは ありません');
  const chunks: StoredChunk[] = [];
  for (const c of doc.chunks as Record<string, unknown>[]) {
    if (!c || !Number.isInteger(c.cx) || !Number.isInteger(c.cz) || !Number.isInteger(c.v) || !Number.isInteger(c.gen) || !Number.isInteger(c.h) || typeof c.data !== 'string') {
      throw new Error('ファイルが こわれています');
    }
    chunks.push({ cx: c.cx as number, cz: c.cz as number, v: c.v as number, gen: c.gen as number, h: c.h as number, data: fromB64(c.data) });
  }
  await db.replaceAll(saveId, chunks, doc.meta as StoredMeta, info?.(doc.meta as StoredMeta));
  return chunks.length;
}
