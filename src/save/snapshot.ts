// WORLD-1 §4.8: 保存ずみの 列に、まだ 書けて いない 列を かさねた「今の 世界」を 作る。
import { colKey } from '../world/stream/ring';
import { packColumn, type StoredChunk, type StoredMeta } from './backend';
import { encodeSectionsV } from './chunkCodec';
import { SAVE_GEN } from './gens';
import type { SaveTracking } from './saveDeps';
import { columnForSave, type SaveBlockOverride } from './saveOverride';

/** 縮める 前の 列（h = セクションの 数、v = 書いた 版） */
export interface UnsavedColumn {
  cx: number;
  cz: number;
  raw: Uint8Array;
  v: number;
  h: number;
}

export interface SaveSnapshot {
  meta: StoredMeta;
  chunks: StoredChunk[];
}

export async function snapshotSave(o: {
  /** 保存ずみの 列（読んで いる 途中で よい） */
  stored: Promise<readonly StoredChunk[]>;
  meta: StoredMeta;
  world: SaveTracking;
  overrides: readonly SaveBlockOverride[];
  /** 世界から 捨てて ページの 中に 預けて いる 列 */
  unsaved: readonly UnsavedColumn[];
}): Promise<SaveSnapshot> {
  // さわった列は 同じ コマで 読んで すぐ もどす（保存の 印は かえない）
  const taken = o.world.takeSaveDirty();
  let dirty: UnsavedColumn[];
  try {
    dirty = taken.map((col) => ({ cx: col.cx, cz: col.cz, h: col.sections.length, ...encodeSectionsV(columnForSave(col, o.overrides).sections) }));
  } finally {
    o.world.requeueSaveDirty(taken);
  }
  // ここまでは 呼ばれた コマの うちに すむ（await より 前）
  const chunks = new Map((await o.stored).map((c) => [colKey(c.cx, c.cz), c]));
  for (const c of await Promise.all([...o.unsaved, ...dirty].map((r) => packColumn(r.cx, r.cz, r.raw, SAVE_GEN, r.h, r.v)))) chunks.set(colKey(c.cx, c.cz), c);
  return { meta: o.meta, chunks: [...chunks.values()] };
}
