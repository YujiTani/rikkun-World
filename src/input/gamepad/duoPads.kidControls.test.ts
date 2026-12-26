import { describe, expect, it } from 'vitest';
import { ActionState } from '../actions';
import { GAMEPAD_CONFIG } from './config';
import { DuoPadRouter } from './duoPads';
import { PAD_CHOICE_KEY, decidePadChoice, keyboardOwner, readPadChoice } from './padChoice';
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

describe('CC3: えらびの 決まり', () => {
  it('2P に キーボード → 1P は パッド', () => {
    expect(decidePadChoice({ p1: 0, p2: 1 }, 2, 'keyboard', [0, 1]).choice).toEqual({ p1: 0, p2: 'keyboard' });
    expect(decidePadChoice({ p1: 0, p2: null }, 2, 'keyboard', [0]).choice).toEqual({ p1: 0, p2: 'keyboard' });
    expect(decidePadChoice({ p1: null, p2: 0 }, 2, 'keyboard', [0]).choice).toEqual({ p1: 0, p2: 'keyboard' });
  });
  it('パッドが 0 本なら 2P に キーボードは 当てられない（refused。えらびは そのまま）', () => {
    const d = decidePadChoice({ p1: null, p2: null }, 2, 'keyboard', []);
    expect(d.refused).toBe(true);
    expect(d.choice).toEqual({ p1: null, p2: null });
  });
  it('1P に キーボードを もどす → 2P は パッド。2P が キーボードの とき 1P の パッドを かえても 2P は そのまま', () => {
    expect(decidePadChoice({ p1: 0, p2: 'keyboard' }, 1, 'keyboard', [0]).choice).toEqual({ p1: 'keyboard', p2: 0 });
    expect(decidePadChoice({ p1: 0, p2: 'keyboard' }, 1, 1, [0, 1]).choice).toEqual({ p1: 1, p2: 'keyboard' });
    const back = decidePadChoice({ p1: 0, p2: 'keyboard' }, 2, 0, [0]).choice;
    expect(back.p2).toBe(0);
    expect(keyboardOwner(back, true)).toBe(1);
  });
  it('持ち主: 2P が 参加して いて 2P の えらびが キーボードの ときだけ 2。ほかは 1', () => {
    expect(keyboardOwner(null, true)).toBe(1);
    expect(keyboardOwner({ p1: 0, p2: 1 }, true)).toBe(1);
    expect(keyboardOwner({ p1: 'keyboard', p2: 0 }, true)).toBe(1);
    expect(keyboardOwner({ p1: 0, p2: 'keyboard' }, true)).toBe(2);
    expect(keyboardOwner({ p1: 0, p2: 'keyboard' }, false)).toBe(1);
  });
  it('保存: 片方の keyboard は 読める。両方・1P が 何もなし は こわれた 値', () => {
    const read = (raw: string) => readPadChoice(new FakeStorage({ [PAD_CHOICE_KEY]: raw }));
    expect(read('{"p1":0,"p2":"keyboard"}')).toEqual({ p1: 0, p2: 'keyboard' });
    expect(read('{"p1":"keyboard","p2":1}')).toEqual({ p1: 'keyboard', p2: 1 });
    expect(read('{"p1":"keyboard","p2":"keyboard"}')).toBeNull();
    expect(read('{"p1":null,"p2":"keyboard"}')).toBeNull();
  });
});

describe('CC2: ルーター', () => {
  it('2P が キーボード: 2P は パッドを 読まない（ぬけた ことに しない）。1P は パッドで 動く', () => {
    const m = make();
    expect(m.router.setChoice({ p1: 0, p2: 'keyboard' })).toBe(true);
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
  it('2 人 同時には 当てられない', () => {
    const m = make();
    expect(m.router.setChoice({ p1: 'keyboard', p2: 'keyboard' })).toBe(false);
    expect(m.router.setChoice({ p1: null, p2: 'keyboard' })).toBe(false);
    expect(m.router.choice()).toBeNull();
  });
  it('1P が キーボードだけ: 1P は パッドを 読まない。読みなおしても のこる', () => {
    const m = make();
    expect(m.router.setChoice({ p1: 'keyboard', p2: 0 })).toBe(true);
    expect(m.router.padIndex(1)).toBeNull();
    expect(make(m.storage).router.choice()).toEqual({ p1: 'keyboard', p2: 0 });
  });
});
