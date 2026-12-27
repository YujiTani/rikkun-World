// START-1・WORLD-1: スタートメニューの 動き（画面の しくみ。DOM に よらない 状態の 機械）。
// 画面（startMenu.ts・listView.ts）は state() を 見て 描き、押された ものを press / key で 渡すだけ。一覧の 動きは listModel.ts。
import { decideChar, saveChar, type CharMode } from '../char/charPref';
import type { WorldPick, WorldRow, WorldShelf } from '../save/worldTypes';
import { GEN_CONFIG } from '../world/gen/config';
import type { StrengthLevel } from '../yokai/stats';
import { strengthFromUrl } from '../yokai/strengthPref';
import { saveLastSeed, SAVE_BOOT_TIMEOUT_MS, within } from './lastWorld';
import { createListModel, NOTE_MS, type ListViewState } from './listModel';
import { appendSeedDigit, backspaceSeed, randomSeed, seedFromText, seedTextFromUrl } from './seedInput';
import { decideWeight, saveWeight, type Weight } from './weightPref';
import { cleanName, filterTyped, NAME_MAX, pickOmakase, toKata, transformLast, type NameMark } from './worldName';

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StartChoice {
  kind: 'continue' | 'new';
  seed: number;
  strength: StrengthLevel;
  char: CharMode;
  weight: Weight;
  world: WorldPick;
}

export interface StartModelDeps {
  search: string;
  store: Store | null;
  shelf: Promise<WorldShelf | null>;
  newSaveId(): Promise<string>;
  random(): number;
  sound(name: 'tab' | 'dry' | 'sparkle'): void;
  shake(target: 'name' | 'seed'): void;
  begin(choice: StartChoice): void;
  /** 状態が かわった とき（画面を 描きなおす） */
  onChange?(): void;
  /** 絵（Blob）の URL。画面の 側で 作って 片づける */
  thumbUrl(blob: Blob): string;
  later?(ms: number, fn: () => void): void;
}

export type StartButton =
  | 'continue' | 'new' | 'back' | 'go' | 'random'
  | 'char-girl' | 'char-boy'
  | 'weight-min' | 'weight-xlight' | 'weight-light' | 'weight-normal' | 'weight-fine'
  | 'strength-easy' | 'strength-normal' | 'strength-hard'
  | 'key-0' | 'key-1' | 'key-2' | 'key-3' | 'key-4' | 'key-5' | 'key-6' | 'key-7' | 'key-8' | 'key-9' | 'key-back'
  | 'name-field' | 'seed-field' | 'name-random' | `kana-${string}`
  | 'list-back' | 'adult' | 'confirm-yes' | 'confirm-no' | `world:${string}` | `export:${string}` | `delete:${string}`;

export interface StartViewState extends Omit<ListViewState, 'worlds'> {
  worlds: (WorldRow & { thumb: boolean })[];
  screen: 'menu' | 'new' | 'list';
  checking: boolean;
  continue: { count: number } | null;
  focus: 'continue' | 'new';
  seedText: string;
  nameText: string;
  /** 「ひらがなと カタカナで かいてね」を 出している */
  nameNote: boolean;
  field: 'name' | 'seed';
  kana: 'hira' | 'kata';
  /** はじめから で フォーカスを 移す 合図（n が かわったら 移す） */
  newFocus: { target: 'name' | 'go'; n: number };
  strength: StrengthLevel;
  char: CharMode;
  charRow: boolean;
  weight: Weight;
  started: boolean;
  /** saveId → 絵の URL（絵の ない 世界は 入らない） */
  thumbs: ReadonlyMap<string, string>;
}

export interface StartModel {
  press(button: StartButton): void;
  key(key: string, shift?: boolean): void;
  /** なまえの まどに キーボードで 打たれた（変換が 決まった あと） */
  typed(value: string): void;
  /** 一覧の 画面の フォーカスが 移った */
  focused(target: string): void;
  /** えらんだ 世界が 読めなかった: 一覧へ もどして、もう一度 えらべる ように する */
  failed(saveId: string): void;
  state(): StartViewState;
}

export function createStartModel(deps: StartModelDeps): StartModel {
  const nosave = new URLSearchParams(deps.search).get('nosave') === '1';
  const store = nosave ? null : deps.store;
  const later = deps.later ?? ((ms: number, fn: () => void) => void setTimeout(fn, ms));

  let screen: StartViewState['screen'] = 'menu';
  let checking = true;
  let shelf: WorldShelf | null = null;
  let focus: 'continue' | 'new' = 'new';
  let touched = false;
  let seedText = seedTextFromUrl(deps.search);
  let nameText = '';
  let nameNote = 0;
  let noteSeq = 0;
  let field: 'name' | 'seed' = 'name';
  let kana: 'hira' | 'kata' = 'hira';
  let newFocus: StartViewState['newFocus'] = { target: 'name', n: 0 };
  let strength: StrengthLevel = strengthFromUrl(deps.search) ?? 'normal';
  let char: CharMode = decideChar(deps.search, store);
  let weight: Weight = decideWeight(deps.search, store);
  let started = false;
  const thumbs = new Map<string, string>();

  const changed = (): void => deps.onChange?.();
  const list = createListModel({
    shelf: () => shelf,
    sound: deps.sound,
    changed,
    later,
    pick: (row) => beginContinue(row),
    toMenu: () => {
      screen = 'menu';
      focus = list.count() > 0 ? 'continue' : 'new';
    },
  });

  /** 世界の 一覧を 調べる（保存場所を 開く 時間も ふくめて 最長 3 秒） */
  async function loadWorlds(): Promise<void> {
    const rows = nosave
      ? null
      : await within(
          deps.shelf.then(async (s) => {
            shelf = s;
            return s ? await s.list() : null;
          }),
          SAVE_BOOT_TIMEOUT_MS,
        );
    checking = false;
    list.setWorlds(rows ?? []);
    if (list.count() > 0 && !touched && !started) focus = 'continue';
    changed();
    for (const row of rows ?? []) void loadThumb(row.saveId);
  }

  /** 絵は 行より あとで よい（こわれていれば 代わりの 絵の まま） */
  async function loadThumb(saveId: string): Promise<void> {
    const blob = await shelf!.thumb(saveId).catch(() => null);
    if (!blob) return;
    thumbs.set(saveId, deps.thumbUrl(blob));
    changed();
  }

  function start(kind: 'continue' | 'new', pick: WorldPick, level: StrengthLevel, seedKnown = true): void {
    if (seedKnown) saveLastSeed(store, pick.seed);
    deps.begin({ kind, seed: pick.seed, strength: level, char, weight, world: pick });
  }

  function beginContinue(row: WorldRow): void {
    started = true;
    deps.sound('sparkle');
    // シードが 分からない 世界は 本体の 読みで きまる（ここでは ふだんの シードを 入れて おく）
    start('continue', { kind: 'continue', saveId: row.saveId, seed: row.seed ?? GEN_CONFIG.defaultSeed, name: row.name }, row.strength, row.seed !== null);
  }

  async function beginNew(): Promise<void> {
    started = true;
    deps.sound('sparkle');
    changed();
    const seed = seedFromText(seedText);
    const name = cleanName(nameText) || pickOmakase(deps.random, list.state().worlds.map((w) => w.name));
    // 返事が なければ 自分で 作る（スタートが 止まらない ように）
    const saveId = (await within(deps.newSaveId(), SAVE_BOOT_TIMEOUT_MS)) ?? `vox-w-${Math.floor(deps.random() * 1e9).toString(36)}-${Date.now().toString(36)}`;
    start('new', { kind: 'new', saveId, seed, name }, strength);
  }

  const shake = (target: 'name' | 'seed'): void => {
    deps.sound('dry');
    deps.shake(target);
  };

  /** 画面の かなボタン */
  function pressKana(id: string): void {
    if (id === 'toggle') {
      kana = kana === 'hira' ? 'kata' : 'hira';
      deps.sound('tab');
    } else if (id === 'back') {
      nameText = nameText.slice(0, -1);
      deps.sound('tab');
    } else if (id === 'dakuten' || id === 'handakuten' || id === 'small') {
      const next = transformLast(nameText, id satisfies NameMark);
      if (next === null) deps.sound('dry');
      else {
        nameText = next;
        deps.sound('tab');
      }
    } else if (nameText.length >= NAME_MAX) shake('name');
    else {
      nameText += id === 'space' ? ' ' : kana === 'kata' ? toKata(id) : id;
      deps.sound('tab');
    }
  }

  function pressDigit(id: string): void {
    if (id === 'back') {
      deps.sound('tab');
      seedText = backspaceSeed(seedText);
      return;
    }
    const r = appendSeedDigit(seedText, id);
    if (r.rejected) {
      shake('seed');
      return;
    }
    deps.sound('tab');
    seedText = r.text;
  }

  /** はじめから の ボタン */
  function pressNew(b: StartButton): void {
    if (b.startsWith('key-')) {
      if (field !== 'seed') return;
      pressDigit(b.slice(4));
    } else if (b.startsWith('kana-')) {
      if (field !== 'name') return;
      pressKana(b.slice(5));
    } else if (b === 'go') {
      void beginNew();
      return;
    } else if (b === 'back') {
      deps.sound('tab');
      screen = 'menu';
    } else if (b === 'name-field' || b === 'seed-field') {
      const next = b === 'name-field' ? 'name' : 'seed';
      if (field === next) return;
      deps.sound('tab');
      field = next;
    } else if (b === 'name-random') {
      deps.sound('tab');
      nameText = pickOmakase(deps.random, list.state().worlds.map((w) => w.name));
    } else if (b === 'random') {
      deps.sound('tab');
      seedText = String(randomSeed(deps.random));
    } else if (b === 'strength-easy' || b === 'strength-normal' || b === 'strength-hard') {
      deps.sound('tab');
      strength = b.slice(9) as StrengthLevel;
    } else return;
    changed();
  }

  /** 1 枚目の ボタン */
  function pressMenu(b: StartButton): void {
    if (b === 'continue') {
      if (checking || list.count() === 0) {
        deps.sound('dry');
        return;
      }
      deps.sound('tab');
      screen = 'list';
      list.open();
    } else if (b === 'new') {
      deps.sound('tab');
      screen = 'new';
      field = 'name';
      newFocus = { target: 'name', n: newFocus.n + 1 };
    } else if (b === 'char-girl' || b === 'char-boy') {
      if (char === 'block') return;
      deps.sound('tab');
      char = b === 'char-girl' ? 'girl' : 'boy';
      saveChar(store, char);
    } else if (b === 'weight-min' || b === 'weight-xlight' || b === 'weight-light' || b === 'weight-normal' || b === 'weight-fine') {
      deps.sound('tab');
      weight = b.slice(7) as Weight;
      saveWeight(store, weight);
    } else return;
    changed();
  }

  function press(b: StartButton): void {
    if (started) return;
    touched = true;
    if (screen === 'menu') pressMenu(b);
    else if (screen === 'new') pressNew(b);
    else {
      list.press(b);
      changed();
    }
  }

  function key(k: string, shift = false): void {
    if (started) return;
    if (screen === 'list') {
      list.key(k, shift);
      changed();
    } else if (screen === 'menu') {
      if (k !== 'Enter' || checking) return; // 調べている あいだは Enter が きかない
      press(focus === 'continue' && list.count() > 0 ? 'continue' : 'new');
    } else if (/^[0-9]$/.test(k)) press(`key-${k}` as StartButton);
    else if (k === 'Backspace') press('key-back');
    else if (k === 'Escape') press('back');
    else if (k === 'Enter') {
      // まどの 中の Enter は スタートへ 移すだけ
      newFocus = { target: 'go', n: newFocus.n + 1 };
      changed();
    }
  }

  function typed(value: string): void {
    if (started || screen !== 'new') return;
    const r = filterTyped(value);
    nameText = r.text;
    if (r.removed) {
      const n = (nameNote = ++noteSeq);
      later(NOTE_MS, () => {
        if (nameNote !== n) return;
        nameNote = 0;
        changed();
      });
    }
    if (r.removed || r.over) shake('name');
    changed();
  }

  void loadWorlds();

  return {
    press,
    key,
    typed,
    focused(target) {
      if (started || screen !== 'list' || list.state().confirm !== 0 || list.state().listFocus === target) return;
      list.focused(target);
      changed();
    },
    failed(saveId) {
      started = false;
      screen = list.count() > 0 ? 'list' : 'menu';
      list.unreadable(saveId);
      deps.sound('dry');
      changed();
    },
    state: () => ({
      ...list.state(),
      worlds: list.state().worlds.map((w) => ({ ...w, thumb: thumbs.has(w.saveId) })),
      screen,
      checking,
      continue: !checking && list.count() > 0 ? { count: list.count() } : null,
      focus,
      seedText,
      nameText,
      nameNote: nameNote !== 0,
      field,
      kana,
      newFocus,
      strength,
      char,
      charRow: char !== 'block',
      weight,
      started,
      thumbs,
    }),
  };
}
