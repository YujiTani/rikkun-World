import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScreenLock } from '../input/screenLock/screenLock';
import { mountScreenLockBadge } from './screenLockBadge';
import { lockIconPixels } from './screenLockIcon';

/** この 部品が 使う ぶんだけの 要素（テストは DOM なしで 回す） */
class FakeEl {
  hidden = false;
  className = '';
  textContent = '';
  src = '';
  alt = '';
  id = '';
  width = 0;
  height = 0;
  readonly dataset: Record<string, string> = {};
  readonly attrs: Record<string, string> = {};
  readonly children: FakeEl[] = [];
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  append(...c: FakeEl[]): void {
    this.children.push(...c);
  }
  getContext(): null {
    return null;
  }
  toDataURL(): string {
    return 'data:fake';
  }
}

beforeEach(() => vi.stubGlobal('document', { createElement: () => new FakeEl() }));
afterEach(() => vi.unstubAllGlobals());

function setup(saved: string | null = null) {
  const win = new EventTarget();
  const root = {
    requestFullscreen: () => {
      doc.fullscreenElement = root;
      doc.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    },
  };
  const doc = Object.assign(new EventTarget(), {
    documentElement: root,
    fullscreenElement: null as object | null,
    exitFullscreen: () => {
      doc.fullscreenElement = null;
      doc.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    },
  });
  const screenLock = createScreenLock({ win, doc, keyboard: () => undefined, store: { getItem: () => saved, setItem: () => {} } });
  const parent = new FakeEl();
  mountScreenLockBadge(screenLock, parent as unknown as HTMLElement);
  const badge = parent.children[0]!;
  const text = badge.children[1]!;
  const dropFullscreen = () => {
    doc.fullscreenElement = null;
    doc.dispatchEvent(new Event('fullscreenchange'));
  };
  return { win, screenLock, parent, badge, text, dropFullscreen };
}

describe('こてい中の アイコン', () => {
  it('OFF の ときは かくれる。部品は 1 つで、目印と よみあげの 名前が ある', () => {
    const t = setup();
    expect(t.parent.children).toHaveLength(1);
    expect(t.badge.dataset.testid).toBe('screen-lock-badge');
    expect(t.badge.attrs['aria-label']).toBe('がめん こてい中');
    expect(t.badge.hidden).toBe(true);
  });

  it('固定中で 全画面は locked（字は 出さない）', () => {
    const t = setup();
    t.screenLock.set(true);
    expect(t.badge.hidden).toBe(false);
    expect(t.badge.dataset.state).toBe('locked');
    expect(t.text.hidden).toBe(true);
  });

  it('全画面が とけたら waiting と 短い 字、クリックで もどったら locked、OFF で 消える', () => {
    const t = setup();
    t.screenLock.set(true);
    t.dropFullscreen();
    expect(t.badge.hidden).toBe(false);
    expect(t.badge.dataset.state).toBe('waiting');
    expect(t.text.hidden).toBe(false);
    expect(t.text.textContent).toBe('クリックで ぜんがめん');
    vi.useFakeTimers(); // 入りなおしは クリックの 処理の あと
    t.win.dispatchEvent(new Event('click'));
    vi.advanceTimersByTime(0);
    vi.useRealTimers();
    expect(t.badge.dataset.state).toBe('locked');
    expect(t.text.hidden).toBe(true);
    t.screenLock.set(false);
    expect(t.badge.hidden).toBe(true);
  });

  it('保存が ON で 開いた ばかり（まだ 全画面で ない）は waiting', () => {
    const t = setup('1');
    expect(t.badge.hidden).toBe(false);
    expect(t.badge.dataset.state).toBe('waiting');
  });

  it('とじた 錠と あいた 錠は 16×16 の ちがう 絵', () => {
    const locked = lockIconPixels('locked');
    const waiting = lockIconPixels('waiting');
    expect(locked).toHaveLength(256);
    expect(waiting).toHaveLength(256);
    expect(locked).not.toEqual(waiting);
  });
});
