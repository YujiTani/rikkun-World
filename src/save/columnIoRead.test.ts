// WORLD-1: 遊びの 途中で 列の 読みが DB の 例外に なったら「読むだけ」に する（生成した 列で 上書きしない）
import { describe, expect, it, vi } from 'vitest';
import { MemoryBackend } from './backend';
import { ColumnIO } from './columnIO';
import { colKey } from '../world/stream/ring';

function make(db: MemoryBackend) {
  const onReadTimeout = vi.fn();
  const onCorrupt = vi.fn();
  const io = new ColumnIO({
    db, saveId: 'vox-a', nSections: 22, keys: new Set([colKey(0, 0)]),
    generate: (cx, cz) => ({ cx, cz, sections: [] }),
    saveOn: () => true, saving: () => false, writing: () => false, canFlush: () => true, flush: () => {},
    onReadTimeout, onCorrupt,
  });
  return { io, onReadTimeout, onCorrupt };
}

describe('ColumnIO の 読みの 失敗', () => {
  it('DB の 例外 → 時間切れと 同じ あつかい', async () => {
    const db = new MemoryBackend();
    db.readChunk = () => Promise.reject(new Error('db'));
    const s = make(db);
    expect(await s.io.read(0, 0)).toBeNull();
    expect(s.onReadTimeout).toHaveBeenCalledTimes(1);
  });
  it('こわれた 列は 今の まま（読むだけに しない）', async () => {
    const db = new MemoryBackend();
    await db.write('vox-a', [{ cx: 0, cz: 0, v: 2, gen: 5, h: 22, data: new Uint8Array([9, 9]) }], null);
    const s = make(db);
    expect(await s.io.read(0, 0)).toBeNull();
    expect(s.onReadTimeout).not.toHaveBeenCalled();
    expect(s.onCorrupt).toHaveBeenCalledTimes(1);
  });
});
