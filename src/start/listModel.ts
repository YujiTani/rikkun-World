// WORLD-1 §2.2・§2.4: 世界の 一覧・大人の モード・消す 確認・書き出し（DOM に よらない 状態の 機械）。startModel.ts が 使う。
import type { WorldRow, WorldShelf } from '../save/worldTypes';

/** 「できた」「だめ」の 文を 出して おく 時間（ミリ秒） */
export const NOTE_MS = 3000;

export type ExportState = 'busy' | 'done' | 'fail';
export interface RowNote {
  saveId: string;
  kind: 'unreadable' | 'remove-failed';
}

export interface ListDeps {
  shelf(): WorldShelf | null;
  sound(name: 'tab' | 'dry'): void;
  changed(): void;
  later(ms: number, fn: () => void): void;
  /** 行で 世界を えらんだ */
  pick(row: WorldRow): void;
  /** 1 枚目へ もどる（世界が 0 に なった ときも） */
  toMenu(): void;
}

export interface ListViewState {
  worlds: WorldRow[];
  adult: boolean;
  confirm: 0 | 1 | 2;
  confirmRow: WorldRow | null;
  confirmFocus: 'yes' | 'no';
  /** 'row:<saveId>' | 'export:<saveId>' | 'delete:<saveId>' | 'back' | 'adult' */
  listFocus: string;
  /** えらんでいる 行 */
  selected: string | null;
  rowNote: RowNote | null;
  exports: ReadonlyMap<string, ExportState>;
}

export function createListModel(deps: ListDeps) {
  let worlds: WorldRow[] = [];
  let adult = false;
  let confirm: 0 | 1 | 2 = 0;
  let confirmRow: WorldRow | null = null;
  let confirmFocus: 'yes' | 'no' = 'no';
  let focus = 'back';
  let selected: string | null = null;
  let rowNote: RowNote | null = null;
  let removing = false;
  const exports = new Map<string, ExportState>();

  const rowFocus = (id: string | null): string => (id === null ? 'back' : adult ? `export:${id}` : `row:${id}`);
  const find = (id: string): WorldRow | undefined => worlds.find((w) => w.saveId === id);

  function open(at: string | null = worlds[0]?.saveId ?? null): void {
    adult = false;
    confirm = 0;
    confirmRow = null;
    rowNote = null;
    selected = at;
    focus = rowFocus(at);
  }

  function toggleAdult(): void {
    deps.sound('tab');
    adult = !adult;
    focus = 'adult';
  }

  function note(n: RowNote): void {
    rowNote = n;
    deps.later(NOTE_MS, () => {
      if (rowNote !== n) return;
      rowNote = null;
      deps.changed();
    });
  }

  function remove(row: WorldRow): void {
    const shelf = deps.shelf();
    removing = true;
    void Promise.resolve(shelf?.remove(row.saveId) ?? false)
      .catch(() => false)
      .then((ok) => {
        removing = false;
        const at = worlds.findIndex((w) => w.saveId === row.saveId);
        if (!ok) {
          deps.sound('dry');
          note({ saveId: row.saveId, kind: 'remove-failed' });
        } else if (at >= 0) {
          worlds = worlds.filter((w) => w.saveId !== row.saveId);
          const next = worlds[at] ?? worlds[at - 1];
          if (!next) deps.toMenu();
          else {
            selected = next.saveId;
            focus = `delete:${next.saveId}`;
          }
        }
        deps.changed();
      });
  }

  function exportWorld(row: WorldRow): void {
    if (exports.get(row.saveId) === 'busy') return;
    deps.sound('tab');
    exports.set(row.saveId, 'busy');
    void Promise.resolve(deps.shelf()?.exportFile(row) ?? false)
      .catch(() => false)
      .then((ok) => {
        exports.set(row.saveId, ok ? 'done' : 'fail');
        deps.changed();
        deps.later(NOTE_MS, () => {
          if (exports.get(row.saveId) === 'busy') return;
          exports.delete(row.saveId);
          deps.changed();
        });
      });
  }

  function cancelConfirm(): void {
    deps.sound('tab');
    confirm = 0;
    focus = `delete:${confirmRow!.saveId}`;
    confirmRow = null;
  }

  function confirmYes(): void {
    deps.sound('tab');
    if (confirm === 1) {
      confirm = 2;
      confirmFocus = 'no';
      return;
    }
    const row = confirmRow!;
    confirm = 0;
    confirmRow = null;
    focus = `delete:${row.saveId}`;
    remove(row);
  }

  /** ボタンを 押した。一覧の ボタンで なければ 何も しない */
  function press(b: string): void {
    if (confirm !== 0) {
      if (b === 'confirm-yes') confirmYes();
      else if (b === 'confirm-no') cancelConfirm();
      return;
    }
    if (removing) return;
    if (b === 'list-back') {
      deps.sound('tab');
      deps.toMenu();
      return;
    }
    if (b === 'adult') {
      toggleAdult();
      return;
    }
    const at = b.indexOf(':');
    const row = find(b.slice(at + 1));
    if (!row) return;
    const kind = b.slice(0, at);
    if (kind === 'world') {
      if (adult) return;
      selected = row.saveId;
      focus = `row:${row.saveId}`;
      rowNote = null;
      deps.pick(row);
    } else if (adult && kind === 'export') {
      selected = row.saveId;
      focus = b;
      exportWorld(row);
    } else if (adult && kind === 'delete') {
      deps.sound('tab');
      selected = row.saveId;
      focus = b;
      confirm = 1;
      confirmRow = row;
      confirmFocus = 'no';
    }
  }

  function move(step: number): void {
    const at = worlds.findIndex((w) => w.saveId === selected);
    const onRow = focus.includes(':');
    const next = worlds[onRow ? at + step : at];
    if (!next) return;
    deps.sound('tab');
    selected = next.saveId;
    focus = adult && focus.startsWith('delete:') ? `delete:${next.saveId}` : rowFocus(next.saveId);
  }

  /** Tab の 順: 行（大人の モードは その 行の 2 つの ボタン）→ もどる → 大人の ボタン */
  function tab(step: number): void {
    const order = [...(selected === null ? [] : adult ? [`export:${selected}`, `delete:${selected}`] : [`row:${selected}`]), 'back', 'adult'];
    const at = order.indexOf(focus);
    focus = order[(at + step + order.length) % order.length]!;
  }

  function key(k: string, shift: boolean): void {
    if (confirm !== 0) {
      if (k === 'Escape') cancelConfirm();
      else if (k === 'Tab' || k === 'ArrowLeft' || k === 'ArrowRight') {
        deps.sound('tab');
        confirmFocus = confirmFocus === 'yes' ? 'no' : 'yes';
      } else if (k === 'Enter') press(confirmFocus === 'yes' ? 'confirm-yes' : 'confirm-no');
      return;
    }
    if (k === 'ArrowUp') move(-1);
    else if (k === 'ArrowDown') move(1);
    else if (k === 'Tab') tab(shift ? -1 : 1);
    else if (k === 'Escape') {
      if (adult) toggleAdult();
      else press('list-back');
    } else if (k === 'Enter') {
      if (focus === 'back') press('list-back');
      else if (focus === 'adult') press('adult');
      else press(focus.replace(/^row:/, 'world:'));
    }
  }

  return {
    press,
    key,
    open,
    setWorlds(rows: WorldRow[]): void {
      worlds = rows;
    },
    /** マウスや Tab で 画面の フォーカスが 移った */
    focused(f: string): void {
      focus = f;
      const at = f.indexOf(':');
      if (at >= 0) selected = f.slice(at + 1);
    },
    /** えらんだ 世界が 読めなかった */
    unreadable(saveId: string): void {
      open(find(saveId) ? saveId : (worlds[0]?.saveId ?? null));
      rowNote = { saveId, kind: 'unreadable' };
    },
    count: (): number => worlds.length,
    state: (): ListViewState => ({ worlds, adult, confirm, confirmRow, confirmFocus, listFocus: focus, selected, rowNote, exports }),
  };
}
