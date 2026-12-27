// スタートメニューの 動きの テストで 使う 準備（にせ物の 世界の 入れ物・localStorage）。
import { createStartModel, type StartButton, type StartChoice, type StartModelDeps } from './startModel';
import type { WorldRow, WorldShelf } from '../save/worldTypes';

export interface Deferred<T> {
  promise: Promise<T>;
  resolve(v: T): void;
}
export function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
export const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

export class Store {
  data = new Map<string, string>();
  writes: string[] = [];
  throws = false;
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (this.throws) throw new Error('quota');
    this.writes.push(`${k}=${v}`);
    this.data.set(k, v);
  };
}

export const row = (saveId: string, o: Partial<WorldRow> = {}): WorldRow => ({
  saveId,
  seed: 5,
  name: `なまえ ${saveId}`,
  lastPlayedAt: null,
  playSec: null,
  dama: null,
  strength: 'normal',
  ...o,
});

class FakeShelf implements WorldShelf {
  calls: string[] = [];
  removeResult = true;
  exportResult: Promise<boolean> = Promise.resolve(true);
  constructor(public rows: WorldRow[]) {}
  list = async () => (this.calls.push('list'), [...this.rows]);
  thumb = async (id: string) => (this.calls.push(`thumb ${id}`), id === 'b' ? null : new Blob(['x']));
  remove = async (id: string) => {
    this.calls.push(`remove ${id}`);
    if (this.removeResult) this.rows = this.rows.filter((r) => r.saveId !== id);
    return this.removeResult;
  };
  exportFile = (r: WorldRow) => (this.calls.push(`export ${r.saveId}`), this.exportResult);
}

export function setup(o: { search?: string; rows?: WorldRow[] | 'pending'; store?: Store | null } = {}) {
  const store = o.store === undefined ? new Store() : o.store;
  const shelf = new FakeShelf(o.rows === 'pending' ? [] : (o.rows ?? []));
  const shelfD = deferred<WorldShelf | null>();
  if (o.rows !== 'pending') shelfD.resolve(shelf);
  const sounds: string[] = [];
  const begins: StartChoice[] = [];
  const shakes: string[] = [];
  const timers: { ms: number; fn: () => void }[] = [];
  let ids = 0;
  const deps: StartModelDeps = {
    search: o.search ?? '?menu=1',
    store,
    shelf: shelfD.promise,
    newSaveId: async () => `vox-w-${++ids}`,
    random: () => 0.5,
    sound: (n) => sounds.push(n),
    shake: (t) => shakes.push(t),
    begin: (c) => begins.push(c),
    thumbUrl: () => 'blob:x',
    later: (ms, fn) => void timers.push({ ms, fn }),
  };
  const model = createStartModel(deps);
  const press = (...bs: StartButton[]) => bs.forEach((b) => model.press(b));
  const type = (digits: string) => {
    model.press('seed-field');
    [...digits].forEach((d) => model.press(`key-${d}` as StartButton));
  };
  const kana = (s: string) => [...s].forEach((c) => model.press(`kana-${c}`));
  const runTimers = () => timers.splice(0).forEach((t) => t.fn());
  return { model, deps, store, shelf, shelfD, sounds, begins, shakes, timers, press, type, kana, runTimers, s: () => model.state() };
}

/** 作って、はじめの 調べ（世界の 一覧）が おわるまで 待つ */
export async function ready(o: Parameters<typeof setup>[0] = {}) {
  const t = setup(o);
  await flush();
  return t;
}

/** 世界が 3 つ ある 一覧を 開いた 状態 */
export async function atList(o: Parameters<typeof setup>[0] = {}) {
  const t = await ready({ rows: [row('a'), row('b'), row('c')], ...o });
  t.press('continue');
  t.sounds.length = 0;
  return t;
}
