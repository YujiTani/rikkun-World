// WORLD-1 §5・AC20: 情報の 読みの 失敗・2 段目の 失敗・起動の くりかえし（一覧へ もどる）
import { describe, expect, it } from 'vitest';
import { MemoryBackend } from './backend';
import { SAVE_GEN } from './gens';
import { openChosenWorld, openWorld } from './openWorld';
import type { WorldPick } from './worldTypes';

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
async function twoWorlds(gen = SAVE_GEN) {
  const db = new MemoryBackend();
  for (const [id, seed] of [['vox-w-a', 11], ['vox-w-b', 22]] as const) {
    await db.write(id, [{ cx: 0, cz: 0, v: 2, gen, h: 22, data: new Uint8Array([1]) }], { v: 1, gen, seed });
    db.extras.set(`world:${id}`, { v: 1, name: id });
  }
  return db;
}
const open = (db: MemoryBackend) => openWorld({ db, store: store(), seed: 11, saveId: 'vox-w-a', reset: false, mustExist: true, timeoutMs: 20 });
const failInfo = (db: MemoryBackend, how: () => Promise<unknown>) => {
  const real = db.getMeta.bind(db);
  db.getMeta = (k) => (k === 'world:vox-w-a' ? how() : real(k));
};

describe('情報（world:<id>）の 読み', () => {
  it.each([
    ['例外', () => Promise.reject(new Error('x'))],
    ['返事なし', () => new Promise<never>(() => {})],
  ])('%s → 読めない（何も 書かない）', async (_n, how) => {
    const db = await twoWorlds(3); // 古い 地形の 世界でも 作りなおしを 書かない
    const writes = db.writes;
    failInfo(db, how);
    const r = await open(db);
    expect([r.unreadable, r.db, r.restored.readOnly]).toEqual([true, null, true]);
    expect(db.writes).toBe(writes);
    expect(db.chunks.size).toBe(2);
  });
  it('まだ 無いだけの 世界は 通す', async () => {
    const db = await twoWorlds();
    db.extras.delete('world:vox-w-a');
    const r = await open(db);
    expect(r.unreadable).toBe(false);
    expect(r.prior).toBeUndefined();
  });
});

describe('起動の くりかえし', () => {
  interface Plan {
    seed: number;
    world?: WorldPick;
  }
  const pick = (saveId: string, kind: WorldPick['kind'] = 'continue'): Plan => ({ seed: 20261012, world: { kind, saveId, seed: 20261012, name: saveId } });

  it('2 段目の 読みが 失敗 → failed(saveId) で えらび直し、前の 世界は 混ざらない', async () => {
    const db = await twoWorlds();
    const real = db.readKeys.bind(db);
    let calls = 0;
    // 1 回目（シード）・2 回目（読めるかの 調べ）は 通り、本当の 読み（3 回目）は 返事が おくれる
    let late = () => {};
    db.readKeys = (id) => (id === 'vox-w-a' && ++calls === 3 ? new Promise((ok) => (late = () => void real(id).then(ok))) : real(id));
    const failed: string[] = [];
    const r = await openChosenWorld<Plan>({ db, store: store(), plan: pick('vox-w-a'), failed: async (id) => (failed.push(id), pick('vox-w-b')), reset: false, timeoutMs: 20 });
    expect(failed).toEqual(['vox-w-a']);
    expect([r.saveId, r.seed, r.opened.unreadable, r.plan.world!.saveId]).toEqual(['vox-w-b', 22, false, 'vox-w-b']);
    late();
    await new Promise((ok) => setTimeout(ok, 5));
    expect(r.opened.restored.meta).toMatchObject({ seed: 22 });
  });
  it('前からの 世界が 保存に ない → failed', async () => {
    const db = await twoWorlds();
    const failed: string[] = [];
    const r = await openChosenWorld<Plan>({ db, store: store(), plan: pick('vox-w-nai'), failed: async (id) => (failed.push(id), pick('vox-w-new', 'new')), reset: false, timeoutMs: 20 });
    expect(failed).toEqual(['vox-w-nai']);
    expect([r.saveId, r.seed]).toEqual(['vox-w-new', 20261012]);
  });
  it('URL で 始めた ときは もどらない（保存なし）', async () => {
    const db = await twoWorlds();
    db.readKeys = () => Promise.reject(new Error('x'));
    const r = await openChosenWorld<Plan>({ db, store: store(), plan: { seed: 7 }, failed: () => Promise.reject(new Error('呼ばない')), reset: false, timeoutMs: 20 });
    expect([r.saveId, r.seed, r.opened.db, r.opened.unreadable]).toEqual(['vox-seed-7', 7, null, true]);
  });
});
