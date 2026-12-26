import { describe, expect, it } from 'vitest';
import { ActionState } from '../actions';
import { GAMEPAD_CONFIG } from './config';
import { DuoPadRouter } from './duoPads';
import { KEYBOARD_SIDE_KEY, decideKeyboard, keyboardOwner, readKeyboardSide } from './padChoice';
import { AlwaysLook } from './reader';
import { FakeStorage, fakePad } from './testPad';

/** KIDCTRL-1（#507）: 段 A の 人ごとの みる はやさ（AC7・AC9）と、段 C の 2P の キーボード（CC2・CC3） */

const FWD = [0, -1, 0, 0];

function make(storage = new FakeStorage()) {
  const p1 = new ActionState();
  const p2 = new ActionState();
  const router = new DuoPadRouter({ p1, p2, look1: new AlwaysLook(), look2: new AlwaysLook(), storage, choiceStorage: storage });
  let pads: (Gamepad | null)[] = [fakePad(0), fakePad(1)];
  router.getPads = () => pads;
  router.bootstrap();
  return { p1, p2, router, storage, set: (...p: (Gamepad | null)[]) => void (pads = p) };
}

describe('AC7: みる はやさの 上限 30', () => {
  it('30 を 保存して 読みなおすと 30', () => {
    const m = make();
    expect(GAMEPAD_CONFIG.lookMax).toBe(30);
    m.router.reader1.setSettings({ lookSensitivity: 30 });
    expect(make(m.storage).router.reader1.getSettings().lookSensitivity).toBe(30);
  });
});

describe('AC9: みる はやさは 人ごと', () => {
  it('2P だけ かえても 1P は そのまま（読みなおしても）', () => {
    const m = make();
    m.router.reader2.setSettings({ lookSensitivity: 20 });
    expect(m.router.reader1.getSettings().lookSensitivity).toBe(GAMEPAD_CONFIG.lookSensitivity);
    const again = make(m.storage);
    expect(again.router.reader2.getSettings().lookSensitivity).toBe(20);
    expect(again.router.reader1.getSettings().lookSensitivity).toBe(GAMEPAD_CONFIG.lookSensitivity);
  });
});

describe('CC3: キーボードの 持ち主の 決まり（パッドの えらびとは 別の 1 つの 値。PO の 決め）', () => {
  it('2P に キーボード → 1P は パッド（パッドの えらびは そのまま）', () => {
    expect(decideKeyboard({ p1: 0, p2: 1 }, 2, [0, 1])).toEqual({ choice: { p1: 0, p2: 1 }, refused: false });
    expect(decideKeyboard({ p1: 0, p2: null }, 2, [0]).choice).toEqual({ p1: 0, p2: null });
  });
  it('1P に パッドが なければ 1 本 わたす（2P の 物しか なければ 1P へ 移す）', () => {
    expect(decideKeyboard({ p1: null, p2: 0 }, 2, [0]).choice).toEqual({ p1: 0, p2: null });
    expect(decideKeyboard({ p1: null, p2: 0 }, 2, [0, 1]).choice).toEqual({ p1: 1, p2: 0 });
  });
  it('パッドが 0 本なら 2P に キーボードは 当てられない（refused。えらびは そのまま）', () => {
    const d = decideKeyboard({ p1: null, p2: null }, 2, []);
    expect(d.refused).toBe(true);
    expect(d.choice).toEqual({ p1: null, p2: null });
  });
  it('1P に キーボードを もどしても パッドの えらびは そのまま', () => {
    expect(decideKeyboard({ p1: 0, p2: 1 }, 1, [0, 1])).toEqual({ choice: { p1: 0, p2: 1 }, refused: false });
  });
  it('持ち主: 2P が 参加して いて 2P の キーボードの ときだけ 2。ほかは 1', () => {
    expect(keyboardOwner(1, true)).toBe(1);
    expect(keyboardOwner(2, true)).toBe(2);
    expect(keyboardOwner(2, false)).toBe(1);
  });
  it('保存: なし・こわれた 値は 1', () => {
    expect(readKeyboardSide(new FakeStorage())).toBe(1);
    expect(readKeyboardSide(new FakeStorage({ [KEYBOARD_SIDE_KEY]: 'x' }))).toBe(1);
    expect(readKeyboardSide(new FakeStorage({ [KEYBOARD_SIDE_KEY]: '2' }))).toBe(2);
  });
});

describe('CC2: ルーター', () => {
  it('2P が キーボード: 2P は のこりの パッドを さがさない（ぬけた ことに しない）。1P は パッドで 動く', () => {
    const m = make();
    expect(m.router.setChoice({ p1: 0, p2: null })).toBe(true);
    m.router.setKeyboardSide(2);
    expect(m.router.keyboardOwner(), '参加 前は 1P').toBe(1);
    m.router.setJoined(true);
    expect(m.router.keyboardOwner()).toBe(2);
    m.set(fakePad(0), fakePad(1, { axes: FWD }));
    m.router.poll(0);
    m.router.poll(16);
    expect(m.p2.isHeld('moveForward'), 'のこりの パッドは 2P に しない').toBe(false);
    expect(m.router.padIndex(2)).toBeNull();
    expect(m.router.padLost()).toBe(false);
    m.set(fakePad(0, { axes: FWD }), fakePad(1));
    m.router.poll(32);
    expect(m.router.padIndex(1)).toBe(0);
    expect(m.p1.isHeld('moveForward')).toBe(true);
    m.router.setJoined(false);
    expect(m.router.keyboardOwner(), 'ぬけたら 1P に もどる').toBe(1);
  });
  it('2P の パッドの えらびは のこる: 2P は パッドでも 動き、ぬけても キーボードで 遊べる', () => {
    const m = make();
    m.router.setChoice({ p1: 0, p2: 1 });
    m.router.setKeyboardSide(2);
    m.router.setJoined(true);
    m.router.poll(0);
    expect(m.router.padIndex(2)).toBe(1);
    m.set(fakePad(0));
    m.router.poll(16);
    expect(m.router.padLost()).toBe(false);
  });
  it('2P が キーボードの まま ＋ で 参加した パッドは 2P の 物', () => {
    const m = make();
    m.router.setChoice({ p1: 0, p2: null });
    m.router.setKeyboardSide(2);
    m.router.poll(0); // 決めた 直後の ＋ は はなすまで 数えない
    m.set(fakePad(0), fakePad(1, { buttons: [9] }));
    expect(m.router.poll(16).joinRequested).toBe(true);
    m.router.setJoined(true);
    expect(m.router.padIndex(2)).toBe(1);
  });
  it('持ち主は 読みなおしても のこる', () => {
    const m = make();
    m.router.setKeyboardSide(2);
    expect(make(m.storage).router.keyboardSide()).toBe(2);
  });
});

describe('2P が キーボードの あいだに パッドが 全部 ぬけた（#507）', () => {
  function keyboard2P() {
    const m = make();
    m.router.setKeyboardSide(2);
    m.router.setJoined(true);
    m.router.poll(0);
    return m;
  }

  it('キーボードは 1P に もどる（保存も）。2P は つなぎ直し待ち', () => {
    const m = keyboard2P();
    expect(m.router.keyboardOwner()).toBe(2);
    m.set();
    m.router.poll(16);
    expect(m.router.keyboardOwner()).toBe(1);
    expect(readKeyboardSide(m.storage)).toBe(1);
    expect(m.router.padLost()).toBe(true);
  });

  it('世界が 止まって いる あいだ（せってい画面）でも もどる', () => {
    const m = keyboard2P();
    m.set();
    m.router.poll(16, false);
    expect(readKeyboardSide(m.storage)).toBe(1);
  });

  it('1P の パッドだけ ぬけたら、のこりの パッドは 1P に まわる（2P は キーボードの まま）', () => {
    const m = keyboard2P();
    m.set(null, fakePad(1, { axes: FWD }));
    m.router.poll(16);
    m.router.poll(32);
    expect(m.router.keyboardOwner()).toBe(2);
    expect(m.router.padIndex(1)).toBe(1);
    expect(m.router.choice()).toEqual({ p1: 1, p2: null });
    expect(m.router.padIndex(2)).toBeNull();
    expect(m.router.padLost()).toBe(false);
    expect(m.p1.isHeld('moveForward')).toBe(true);
    expect(m.p2.isHeld('moveForward')).toBe(false);
  });

  it('3 本目が あれば そちらを 1P に（2P の パッドは そのまま）', () => {
    const m = keyboard2P();
    m.set(null, fakePad(1), fakePad(2));
    m.router.poll(16);
    expect(m.router.choice()).toEqual({ p1: 2, p2: 1 });
    expect(m.router.padIndex(1)).toBe(2);
    expect(m.router.padIndex(2)).toBe(1);
  });

  it('1P の パッドが まだ 一度も 見えて いない ときは うばわない', () => {
    const m = make();
    m.set(null, fakePad(1));
    m.router.setChoice({ p1: 0, p2: 1 });
    m.router.setKeyboardSide(2);
    m.router.setJoined(true);
    m.router.poll(0);
    expect(m.router.choice()).toEqual({ p1: 0, p2: 1 });
  });

  it('1 本でも のこって いれば かわらない', () => {
    const m = keyboard2P();
    m.set(fakePad(0));
    m.router.poll(16);
    expect(m.router.keyboardOwner()).toBe(2);
  });
});
