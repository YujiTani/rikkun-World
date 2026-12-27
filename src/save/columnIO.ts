import type { ChunkColumn } from '../contracts';
import { NewerFormatError, unpackColumn, type PersistBackend } from './backend';
import { decodeSections, encodeSectionsV, padSections } from './chunkCodec';
import { colKey } from '../world/stream/ring';
import type { StreamIO } from '../world/stream/ChunkStream';

/**
 * 列の出どころ・保存先（ChunkStream の StreamIO）。VOX-D D1〜D5。
 * - 一覧（keys）にある列は、いるときに 1 列だけ readChunk で読む。読めない・こわれている → null（stream が 生成して saveDirty にする）。
 * - 保存できないとき（persistent() が false）は、捨てる列を ページの中の入れ物（kept）に縮めて預け、もどったらそこから読む（D5）。
 */
export interface ColumnIODeps {
  db: PersistBackend | null;
  saveId: string;
  nSections: number;
  /** 保存にある列（colKey）。書けた列は noteWritten で足す */
  keys: Set<number>;
  generate: (cx: number, cz: number) => ChunkColumn;
  /** 保存が 使えるか（?nosave=1・IndexedDB なし・読むだけ では false） */
  saveOn: () => boolean;
  /** 列を読む返事を待つ上限（ミリ秒）。こえたら 保存なしの扱い（生成）。起動のキー一覧と同じ 3 秒 */
  readTimeoutMs?: number;
  /** 読みが時間切れ・DB の例外になった（この遊びでは 保存をやめる。保存にある列を 生成で上書きしないため） */
  onReadTimeout?: () => void;
  /** いま保存を書いている最中か / 書いている列か / 保存を始めてよいか / 保存を始める */
  saving: () => boolean;
  writing: (cx: number, cz: number) => boolean;
  canFlush: () => boolean;
  flush: () => void;
  /** こわれた列・新しすぎる形式の列を 見つけた */
  onCorrupt?: (cx: number, cz: number) => void;
  onNewer?: () => void;
}

export class ColumnIO implements StreamIO {
  /** ページの中の入れ物: colKey → 縮めた列（バイト列と 書いた 版） */
  private readonly kept = new Map<number, { cx: number; cz: number; raw: Uint8Array; v: number }>();
  /** 数える用 */
  readCalls = 0;

  constructor(private readonly d: ColumnIODeps) {}

  generate(cx: number, cz: number): ChunkColumn {
    return this.d.generate(cx, cz);
  }

  has(cx: number, cz: number): boolean {
    const k = colKey(cx, cz);
    return this.kept.has(k) || (this.d.db !== null && this.d.keys.has(k));
  }

  read(cx: number, cz: number): ChunkColumn | null | Promise<ChunkColumn | null> {
    const k = colKey(cx, cz);
    const kept = this.kept.get(k);
    if (kept !== undefined) {
      try {
        return { cx, cz, sections: padSections(decodeSections(kept.raw, this.d.nSections, kept.v), this.d.nSections) };
      } catch {
        this.d.onCorrupt?.(cx, cz);
        return null;
      }
    }
    const db = this.d.db;
    if (db === null || !this.d.keys.has(k)) return null;
    this.readCalls++;
    const reading = db.readChunk(this.d.saveId, cx, cz).then(
      async (rec) => {
        if (rec === null) return null;
        try {
          return await unpackColumn(rec, this.d.nSections);
        } catch (e) {
          if (e instanceof NewerFormatError) this.d.onNewer?.();
          else this.d.onCorrupt?.(cx, cz);
          return null;
        }
      },
      () => {
        this.d.onReadTimeout?.(); // DB の 例外も 時間切れと 同じ（保存に ある 列を 生成で 上書きしない）
        return null;
      },
    );
    // IndexedDB が止まっても ready を止めない: 返事が無ければ null（生成）。
    // 画面が 止まっていた時間（重い起動・遅い機械）は 数えない: 1 回の見はりで 進める時間に 上限を つける（#263。
    // 止まっている間に 返事が 来ていたのに 先に 時間切れ になり、保存した列が 生成で 置きかわっていた）
    const limit = this.d.readTimeoutMs ?? 3000;
    const beat = Math.max(1, Math.min(250, limit / 4));
    let timer: ReturnType<typeof setInterval> | undefined;
    const giveUp = new Promise<null>((ok) => {
      let waited = 0;
      let last = Date.now();
      timer = setInterval(() => {
        const now = Date.now();
        waited += Math.min(Math.max(0, now - last), beat * 2);
        last = now;
        if (waited < limit) return;
        this.d.onReadTimeout?.();
        ok(null);
      }, beat);
    });
    return Promise.race([reading, giveUp]).finally(() => clearInterval(timer));
  }

  persistent(): boolean {
    return this.d.db !== null && this.d.saveOn();
  }

  keep(col: ChunkColumn): void {
    this.kept.set(colKey(col.cx, col.cz), { cx: col.cx, cz: col.cz, ...encodeSectionsV(col.sections) });
  }

  canFlush(): boolean {
    return this.d.canFlush();
  }
  flush(): void {
    this.d.flush();
  }
  writing(cx: number, cz: number): boolean {
    return this.d.writing(cx, cz);
  }
  saving(): boolean {
    return this.d.saving();
  }

  /** 書けた列を 一覧に足す */
  noteWritten(cols: readonly { cx: number; cz: number }[]): void {
    for (const c of cols) this.d.keys.add(colKey(c.cx, c.cz));
  }

  /** 預かっている列（ファイルへの 書き出しに 入れる） */
  unsaved(): { cx: number; cz: number; raw: Uint8Array; v: number; h: number }[] {
    return [...this.kept.values()].map((c) => ({ ...c, h: this.d.nSections }));
  }

  /** 預かっている列の数（テスト用） */
  keptCount(): number {
    return this.kept.size;
  }
}
