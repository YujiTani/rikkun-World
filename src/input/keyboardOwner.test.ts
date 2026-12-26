import { describe, expect, it } from 'vitest';
import { ActionState, bindKeyboardAndMouse } from './actions';
import { CombinedLook } from './gamepad/combinedLook';
import { AlwaysLook } from './gamepad/reader';
import { KeyboardRouter, ownedLook } from './keyboardOwner';

/** KIDCTRL-1（#507）段 C: キーボード・マウスを 1P か 2P の どちらか 一方に つなぐ。CC2・CC3。AC8（マウスだけに 倍率） */

function make() {
  const p1 = new ActionState();
  const p2 = new ActionState();
  let who: 1 | 2 = 1;
  const router = new KeyboardRouter(p1, p2, () => who);
  return { p1, p2, router, give: (w: 1 | 2) => (who = w) };
}

describe('CC2: キーは 持ち主の ActionState だけに 入る', () => {
  it('持ち主 1 → 1P だけ、持ち主 2 → 2P だけ', () => {
    const m = make();
    m.router.press('moveForward');
    expect(m.p1.isHeld('moveForward')).toBe(true);
    expect(m.p2.isHeld('moveForward')).toBe(false);
    m.router.release('moveForward');
    m.give(2);
    for (const a of ['moveForward', 'jump', 'primary', 'toggleInventory', 'hotbar2'] as const) {
      m.router.press(a);
      expect(m.p2.isHeld(a), a).toBe(true);
      expect(m.p1.isHeld(a), a).toBe(false);
    }
  });

  it('押して いる あいだに 持ち主が かわっても、はなすのは 押した 方（押しっぱなしが のこらない）', () => {
    const m = make();
    m.router.press('jump');
    m.give(2);
    m.router.release('jump');
    expect(m.p1.isHeld('jump')).toBe(false);
    expect(m.p2.isHeld('jump')).toBe(false);
  });

  it('releaseAll は キーで 押した 物だけ はなす（2P の パッドが 押して いる 物は のこる）', () => {
    const m = make();
    m.give(2);
    m.p2.press('run'); // パッド
    m.router.press('jump');
    m.router.releaseAll();
    expect(m.p2.isHeld('jump')).toBe(false);
    expect(m.p2.isHeld('run')).toBe(true);
  });

  it('bindKeyboardAndMouse に そのまま わたせる（キーと 左クリック）', () => {
    const m = make();
    const win = new EventTarget() as unknown as Window;
    bindKeyboardAndMouse(win, m.router);
    m.give(2);
    const fire = (type: string, props: object) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
    fire('keydown', { code: 'KeyW', shiftKey: false, repeat: false });
    fire('mousedown', { button: 0 });
    expect(m.p2.isHeld('moveForward')).toBe(true);
    expect(m.p2.isHeld('primary')).toBe(true);
    expect(m.p1.isHeld('moveForward')).toBe(false);
    fire('keyup', { code: 'KeyW' });
    fire('mouseup', { button: 0 });
    expect(m.p2.isHeld('moveForward')).toBe(false);
    expect(m.p2.isHeld('primary')).toBe(false);
  });
});

describe('CC2: マウスの 動きも 持ち主だけが 読む', () => {
  it('持ち主で ない 方は 0 で、ためた 分を 使わない', () => {
    const mouse = new AlwaysLook();
    let who: 1 | 2 = 2;
    const l1 = ownedLook(mouse, () => who, 1);
    const l2 = ownedLook(mouse, () => who, 2);
    mouse.push(10, 4);
    expect(l1.consume()).toEqual({ dx: 0, dy: 0 });
    expect(l2.consume()).toEqual({ dx: 10, dy: 4 });
    who = 1;
    mouse.push(3, 1);
    expect(l2.consume()).toEqual({ dx: 0, dy: 0 });
    expect(l1.consume()).toEqual({ dx: 3, dy: 1 });
  });
  it('push（テストの input.look の 入口）は マウスへ そのまま 入る', () => {
    const mouse = new AlwaysLook();
    ownedLook(mouse, () => 2, 1).push(5, 0);
    expect(ownedLook(mouse, () => 2, 2).consume().dx).toBe(5);
  });
});

describe('AC8: マウスの 倍率は パッドに かからない', () => {
  it('CombinedLook の 3 つ目の 引数は 1 つ目（マウス）だけに かける', () => {
    const mouse = new AlwaysLook();
    const pad = new AlwaysLook();
    let k = 2;
    const look = new CombinedLook(mouse, pad, () => k);
    mouse.push(10, 5);
    pad.push(1, 1);
    expect(look.consume()).toEqual({ dx: 21, dy: 11 });
    k = 0.5;
    mouse.push(10, 0);
    expect(look.consume()).toEqual({ dx: 5, dy: 0 });
  });
});

describe('2P の 画面が 開いて いる あいだ: 矢印＝十字、Enter＝けってい、Esc＝とじる（#507）', () => {
  function bound(open: () => boolean) {
    const m = make();
    const win = new EventTarget() as unknown as Window;
    bindKeyboardAndMouse(win, m.router, undefined, { menuKeys: open });
    m.give(2);
    const fire = (type: string, code: string) => {
      const e = Object.assign(new Event(type, { cancelable: true }), { code, shiftKey: false, repeat: false });
      win.dispatchEvent(e);
      return e;
    };
    return { ...m, fire };
  }

  it('矢印は 十字の Action だけ（歩き・本の ページは 出さない）。はなすと 消える', () => {
    const m = bound(() => true);
    const table = [
      ['ArrowUp', 'focusUp'],
      ['ArrowDown', 'focusDown'],
      ['ArrowLeft', 'focusLeft'],
      ['ArrowRight', 'focusRight'],
    ] as const;
    for (const [code, action] of table) {
      m.fire('keydown', code);
      expect(m.p2.wasPressed(action), code).toBe(true);
      expect(m.p1.wasPressed(action), code).toBe(false);
      m.fire('keyup', code);
      expect(m.p2.isHeld(action), code).toBe(false);
    }
    expect(m.p2.wasPressed('moveForward')).toBe(false);
    expect(m.p2.wasPressed('pageNext')).toBe(false);
  });

  it('Enter は confirm（ブラウザの「ボタンを 押す」は 止める）、Esc は closeMenu', () => {
    const m = bound(() => true);
    expect(m.fire('keydown', 'Enter').defaultPrevented).toBe(true);
    expect(m.p2.wasPressed('confirm')).toBe(true);
    m.fire('keydown', 'Escape');
    expect(m.p2.wasPressed('closeMenu')).toBe(true);
  });

  it('画面が 開いて いない とき・W A S D は 今までどおり', () => {
    let open = false;
    const m = bound(() => open);
    m.fire('keydown', 'ArrowUp');
    expect(m.p2.wasPressed('moveForward')).toBe(true);
    expect(m.p2.wasPressed('focusUp')).toBe(false);
    open = true;
    m.fire('keyup', 'ArrowUp'); // 開く 前に 押した 物は 開いた 後に はなしても のこらない
    expect(m.p2.isHeld('moveForward')).toBe(false);
    m.fire('keydown', 'KeyW');
    expect(m.p2.wasPressed('focusUp')).toBe(false);
  });
});
