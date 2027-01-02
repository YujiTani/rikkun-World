/**
 * LOCK-1「がめんを こてい」の 本体（docs/tickets/LOCK-1.md）。
 * ON の あいだ: 全画面・keyboard lock・とじる 前の 確認。Esc の 長押しと Ctrl+Shift+F も ここで 受ける。
 * 長押しの 秒は 実時間（setTimeout）。ゲームが 止まって いても 数える。
 */
import { SCREEN_LOCK_CONFIG } from './config';

/** 使う ぶんだけの document（テストでは 偽物を 渡す） */
interface FullscreenDoc extends EventTarget {
  readonly documentElement: { requestFullscreen?(): Promise<void> };
  readonly fullscreenElement: unknown;
  exitFullscreen?(): Promise<void>;
}

/** navigator.keyboard（Chrome だけに ある） */
interface KeyboardLockLike {
  lock?(): Promise<void>;
  unlock?(): void;
}

export interface ScreenLockDeps {
  win: EventTarget;
  doc: FullscreenDoc;
  keyboard(): KeyboardLockLike | undefined;
  /** null = 使えない（おぼえない） */
  store: Pick<Storage, 'getItem' | 'setItem'> | null;
}

export interface ScreenLock {
  isOn(): boolean;
  set(on: boolean): void;
  toggle(): void;
  /** 次の 1 回の beforeunload は 確認を 出さない（ゲーム自身が 読みこみ直す 直前に 呼ぶ。ON/OFF は かえない） */
  allowNextUnload(): void;
  /** ON/OFF が かわったら 呼ぶ */
  onChange(fn: (on: boolean) => void): void;
  /** いま 全画面か */
  isFullscreen(): boolean;
  /** 全画面に 入った・とけたら 呼ぶ */
  onFullscreenChange(fn: () => void): void;
  /** とく ための 長押しを 数えはじめた・やめた */
  onHold(fn: (holding: boolean) => void): void;
}

/** 字を 打たない input（ここに フォーカスが あっても ショートカットは 効く） */
const NON_TEXT_INPUTS: readonly string[] = ['button', 'checkbox', 'color', 'radio', 'range', 'reset', 'submit'];

function isTextEntry(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (!el) return false;
  if (el.isContentEditable === true || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !NON_TEXT_INPUTS.includes(el.type ?? 'text');
}

const ignore = (): void => {};

export function createScreenLock(deps: ScreenLockDeps): ScreenLock {
  const { win, doc, store } = deps;
  const changeFns: Array<(on: boolean) => void> = [];
  const fullFns: Array<() => void> = [];
  const holdFns: Array<(holding: boolean) => void> = [];
  let on = false;
  let passUnload = false;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  /** この 時刻（ミリ秒）まで は Esc を 押した すぐ あと／全画面が おくれて とけるのを 見はる */
  let escUntil = 0;
  let watchUntil = 0;

  const read = (): boolean => {
    try {
      return store?.getItem(SCREEN_LOCK_CONFIG.storageKey) === '1';
    } catch {
      return false;
    }
  };
  const write = (): void => {
    try {
      store?.setItem(SCREEN_LOCK_CONFIG.storageKey, on ? '1' : '0');
    } catch {
      // 保存できない ブラウザでは この 回だけ 効く
    }
  };

  // 全画面・keyboard lock は ない・ことわられる ことが ある（操作なしの とき など）。その ときは 何も しない
  const enter = (): void => {
    try {
      doc.documentElement.requestFullscreen?.()?.catch(ignore);
      deps.keyboard()?.lock?.()?.catch(ignore);
    } catch {
      // 古い ブラウザの 同期の 例外
    }
  };
  const exit = (): void => {
    try {
      if (doc.fullscreenElement) doc.exitFullscreen?.()?.catch(ignore);
      deps.keyboard()?.unlock?.();
    } catch {
      // 同上
    }
  };

  const onBeforeUnload = (e: Event): void => {
    if (passUnload) {
      passUnload = false;
      return;
    }
    e.preventDefault();
    (e as BeforeUnloadEvent).returnValue = '';
  };

  const cancelHold = (): void => {
    if (holdTimer === undefined) return;
    clearTimeout(holdTimer);
    holdTimer = undefined;
    for (const fn of holdFns) fn(false);
  };

  const apply = (next: boolean): void => {
    on = next;
    passUnload = false;
    if (on) win.addEventListener('beforeunload', onBeforeUnload);
    else {
      win.removeEventListener('beforeunload', onBeforeUnload);
      cancelHold();
    }
  };

  const set = (next: boolean): void => {
    if (next === on) return;
    apply(next);
    write();
    if (on) enter();
    else exit();
    for (const fn of changeFns) fn(on);
  };

  const onKeyDown = (ev: Event): void => {
    const e = ev as KeyboardEvent;
    if (e.code === SCREEN_LOCK_CONFIG.toggleCode && e.ctrlKey && e.shiftKey) {
      if (isTextEntry(e.target)) return;
      e.preventDefault();
      if (!e.repeat) set(!on);
      return;
    }
    if (e.code === SCREEN_LOCK_CONFIG.releaseCode) escUntil = Date.now() + SCREEN_LOCK_CONFIG.lateExitEscMs;
    if (e.code !== SCREEN_LOCK_CONFIG.releaseCode || !on || e.repeat || holdTimer !== undefined) return;
    holdTimer = setTimeout(() => set(false), SCREEN_LOCK_CONFIG.holdReleaseMs);
    for (const fn of holdFns) fn(true);
  };
  const onKeyUp = (e: Event): void => {
    if ((e as KeyboardEvent).code === SCREEN_LOCK_CONFIG.releaseCode) cancelHold();
  };

  // capture: ほかの 部品が 止めても 受けとる
  win.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('keyup', onKeyUp, true);
  win.addEventListener('blur', cancelHold);
  // ブラウザの 側で 全画面が とけた・まだ 入って いない ときは、次の クリックで 入りなおす。
  // 全画面は ユーザー操作の 権利を 使いきるので、クリックの 処理（「あそぼう」の requestPointerLock）が ぜんぶ おわった あとに 回す。
  // capture で 受けるのは、ボタンが stopPropagation しても 届く ように
  const needsEnter = (): boolean => on && !doc.fullscreenElement;
  win.addEventListener(
    'click',
    () => {
      if (!needsEnter()) {
        // Esc で とける 全画面が、クリックより おくれて とける ことが ある（重い とき）。その ときは 1 回だけ 入りなおす
        if (on && Date.now() < escUntil) watchUntil = Date.now() + SCREEN_LOCK_CONFIG.lateExitWatchMs;
        return;
      }
      setTimeout(() => {
        if (needsEnter()) enter();
      }, 0);
    },
    true,
  );
  // 全画面に 入る 返事より 先に OFF に された とき
  doc.addEventListener('fullscreenchange', () => {
    if (!on && doc.fullscreenElement) exit();
    if (needsEnter() && Date.now() < watchUntil) {
      watchUntil = 0;
      enter();
    }
    for (const fn of fullFns) fn();
  });

  if (read()) apply(true);

  return {
    isOn: () => on,
    set,
    toggle: () => set(!on),
    allowNextUnload: () => {
      passUnload = true;
    },
    onChange: (fn) => void changeFns.push(fn),
    isFullscreen: () => Boolean(doc.fullscreenElement),
    onFullscreenChange: (fn) => void fullFns.push(fn),
    onHold: (fn) => void holdFns.push(fn),
  };
}

/** 本物の ブラウザに つなぐ */
export function createBrowserScreenLock(): ScreenLock {
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {
    store = null;
  }
  return createScreenLock({
    win: window,
    doc: document,
    keyboard: () => (navigator as Navigator & { keyboard?: KeyboardLockLike }).keyboard,
    store,
  });
}
