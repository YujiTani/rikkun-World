import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREEN_LOCK_CONFIG } from './config';
import { createScreenLock, type ScreenLockDeps } from './screenLock';

function setup(saved: string | null = null, broken = false) {
  const win = new EventTarget();
  const root = {
    requestFullscreen: vi.fn(() => {
      if (broken) return Promise.reject(new TypeError('denied'));
      doc.fullscreenElement = root;
      doc.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    }),
  };
  const doc = Object.assign(new EventTarget(), {
    documentElement: root,
    fullscreenElement: null as object | null,
    exitFullscreen: vi.fn(() => {
      doc.fullscreenElement = null;
      return broken ? Promise.reject(new TypeError('no')) : Promise.resolve();
    }),
  });
  const keyboard = { lock: vi.fn(() => Promise.resolve()), unlock: vi.fn() };
  const data = new Map<string, string>();
  if (saved !== null) data.set(SCREEN_LOCK_CONFIG.storageKey, saved);
  const deps: ScreenLockDeps = {
    win,
    doc,
    keyboard: () => (broken ? undefined : keyboard),
    store: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) },
  };
  const screenLock = createScreenLock(deps);
  const key = (type: 'keydown' | 'keyup', code: string, mods: object = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { code, ctrlKey: false, shiftKey: false, repeat: false, ...mods });
    win.dispatchEvent(e);
    return e;
  };
  const shortcut = (mods: object = {}) => key('keydown', 'KeyF', { ctrlKey: true, shiftKey: true, ...mods });
  const asks = () => {
    const e = new Event('beforeunload', { cancelable: true });
    win.dispatchEvent(e);
    return e.defaultPrevented;
  };
  /** クリック 1 回（全画面の 入りなおしは クリックの 処理の あとに 回るので、タイマーも すすめる） */
  const click = () => {
    win.dispatchEvent(new Event('click'));
    vi.advanceTimersByTime(0);
  };
  return { win, doc, root, keyboard, data, screenLock, key, shortcut, asks, click };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('がめんを こてい', () => {
  it('はじめは OFF で 何も しない', () => {
    const t = setup();
    expect(t.screenLock.isOn()).toBe(false);
    t.click();
    expect(t.root.requestFullscreen).not.toHaveBeenCalled();
    expect(t.keyboard.lock).not.toHaveBeenCalled();
    expect(t.asks()).toBe(false);
  });

  it('ON で 全画面・keyboard lock・とじる 確認・保存、OFF で もどす', () => {
    const t = setup();
    t.screenLock.set(true);
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(t.keyboard.lock).toHaveBeenCalledTimes(1);
    expect(t.asks()).toBe(true);
    expect(t.data.get(SCREEN_LOCK_CONFIG.storageKey)).toBe('1');
    t.screenLock.toggle();
    expect(t.doc.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(t.keyboard.unlock).toHaveBeenCalledTimes(1);
    expect(t.asks()).toBe(false);
    expect(t.data.get(SCREEN_LOCK_CONFIG.storageKey)).toBe('0');
  });

  it('Ctrl+Shift+F で ON/OFF。くりかえし・修飾キーなし・文字入力欄では 効かない', () => {
    const t = setup();
    expect(t.shortcut().defaultPrevented).toBe(true);
    expect(t.screenLock.isOn()).toBe(true);
    t.shortcut({ repeat: true });
    t.shortcut({ ctrlKey: false });
    t.shortcut({ shiftKey: false });
    expect(t.screenLock.isOn()).toBe(true);
    t.shortcut();
    expect(t.screenLock.isOn()).toBe(false);
    const input = { tagName: 'INPUT', type: 'text' };
    const e = Object.assign(new Event('keydown'), { code: 'KeyF', ctrlKey: true, shiftKey: true, repeat: false });
    Object.defineProperty(e, 'target', { value: input });
    t.win.dispatchEvent(e);
    expect(t.screenLock.isOn()).toBe(false);
  });

  it('Esc を 3 秒 押しつづけると OFF。くりかえしでは のばさない', () => {
    const t = setup('1');
    const holds: boolean[] = [];
    t.screenLock.onHold((h) => holds.push(h));
    t.key('keydown', 'Escape');
    vi.advanceTimersByTime(2900);
    t.key('keydown', 'Escape', { repeat: true });
    expect(t.screenLock.isOn()).toBe(true);
    vi.advanceTimersByTime(100);
    expect(t.screenLock.isOn()).toBe(false);
    expect(holds).toEqual([true, false]);
  });

  it('3 秒 より 前に はなす・blur は 取り消し。足し算 しない', () => {
    const t = setup('1');
    t.key('keydown', 'Escape');
    vi.advanceTimersByTime(2900);
    t.key('keyup', 'Escape');
    vi.advanceTimersByTime(5000);
    t.key('keydown', 'Escape');
    vi.advanceTimersByTime(2000);
    t.win.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(5000);
    expect(t.screenLock.isOn()).toBe(true);
  });

  it('OFF の あいだは Esc を 数えない', () => {
    const t = setup();
    const hold = vi.fn();
    t.screenLock.onHold(hold);
    t.key('keydown', 'Escape');
    vi.advanceTimersByTime(5000);
    expect(hold).not.toHaveBeenCalled();
  });

  it('保存が ON なら 最初の クリックで 全画面。とけても ON の まま 次の クリックで もう一度', () => {
    const t = setup('1');
    expect(t.screenLock.isOn()).toBe(true);
    expect(t.asks()).toBe(true);
    expect(t.root.requestFullscreen).not.toHaveBeenCalled();
    t.click();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(1);
    t.click();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(1);
    t.doc.fullscreenElement = null;
    t.doc.dispatchEvent(new Event('fullscreenchange'));
    expect(t.screenLock.isOn()).toBe(true);
    t.click();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(2);
    expect(t.keyboard.lock).toHaveBeenCalledTimes(2);
  });

  it('Esc の すぐ あとの クリックより おくれて 全画面が とけたら、1 回だけ 入りなおす', () => {
    const t = setup('1');
    const drop = () => {
      t.doc.fullscreenElement = null;
      t.doc.dispatchEvent(new Event('fullscreenchange'));
    };
    t.click();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(1);
    t.key('keydown', 'Escape');
    t.key('keyup', 'Escape');
    vi.advanceTimersByTime(300);
    t.click(); // まだ 全画面の まま
    vi.advanceTimersByTime(300);
    drop();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(2);
    drop(); // 2 回目は 次の クリックまで 待つ
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('Esc の ない クリックの あと・時間が たった あとに とけても、かってに 入りなおさない', () => {
    const t = setup('1');
    const drop = () => {
      t.doc.fullscreenElement = null;
      t.doc.dispatchEvent(new Event('fullscreenchange'));
    };
    t.click();
    t.click();
    drop();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(1);
    t.click();
    t.key('keydown', 'Escape');
    t.key('keyup', 'Escape');
    t.click();
    vi.advanceTimersByTime(SCREEN_LOCK_CONFIG.lateExitWatchMs);
    drop();
    expect(t.root.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('入りなおしは クリックの 処理が ぜんぶ おわった あとに 1 回。pointerdown では 呼ばない', () => {
    const t = setup('1');
    const order: string[] = [];
    t.root.requestFullscreen.mockImplementation(() => {
      order.push('fullscreen');
      return Promise.resolve();
    });
    // あとから 足した 聞き手 = 「あそぼう」の requestPointerLock の 役（全画面より 先で ないと 始まらない）
    t.win.addEventListener('click', () => order.push('pointerLock'));
    t.win.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(0);
    expect(order).toEqual([]);
    t.win.dispatchEvent(new Event('click'));
    expect(order).toEqual(['pointerLock']);
    vi.advanceTimersByTime(0);
    expect(order).toEqual(['pointerLock', 'fullscreen']);
  });

  it('入りなおしを 待つ あいだに OFF に なったら 呼ばない', () => {
    const t = setup('1');
    t.win.dispatchEvent(new Event('click'));
    t.screenLock.set(false);
    vi.advanceTimersByTime(0);
    expect(t.root.requestFullscreen).not.toHaveBeenCalled();
    expect(t.keyboard.lock).not.toHaveBeenCalled();
  });

  it('OFF に した あとに 全画面が 届いたら ぬける', () => {
    const t = setup();
    t.doc.fullscreenElement = t.root;
    t.doc.dispatchEvent(new Event('fullscreenchange'));
    expect(t.doc.exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it('全画面が 失敗し keyboard が なくても ON/OFF できる', async () => {
    const t = setup(null, true);
    t.screenLock.set(true);
    t.screenLock.set(false);
    await vi.runAllTimersAsync();
    expect(t.screenLock.isOn()).toBe(false);
  });

  it('ゲーム自身の 読みこみ直しは 1 回だけ 確認を 出さない。保存は ON の まま', () => {
    const t = setup();
    t.screenLock.set(true);
    t.screenLock.allowNextUnload();
    expect(t.asks()).toBe(false);
    expect(t.screenLock.isOn()).toBe(true);
    expect(t.data.get(SCREEN_LOCK_CONFIG.storageKey)).toBe('1');
    expect(t.asks()).toBe(true);
  });

  it('OFF の ときに 呼んでも、あとで ON に したら 確認を 出す', () => {
    const t = setup();
    t.screenLock.allowNextUnload();
    t.screenLock.set(true);
    expect(t.asks()).toBe(true);
  });

  it('状態が かわると 知らせる', () => {
    const t = setup();
    const seen: boolean[] = [];
    t.screenLock.onChange((on) => seen.push(on));
    t.screenLock.set(true);
    t.screenLock.set(true);
    t.shortcut();
    expect(seen).toEqual([true, false]);
  });
});
