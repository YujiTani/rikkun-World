import { describe, expect, it } from 'vitest';
import type { PadChoice, PlayerSide } from '../../input/gamepad/padChoice';
import { fakePad } from '../../input/gamepad/testPad';
import { PadPicker, type PadPickerHost } from './padPicker';

/**
 * KIDCTRL-1（#507）段 C: 「つかう コントローラー」の キーボード/マウスと「2P を 決めたら すぐ 参加」。CC1・CC3・CC4。
 * つなぎ目: start(who, 'keyboard')（＋ は いらず すぐ 決まる）・keyboard(who).chosen・host.join()・notice 'needPad'。
 */

const START = 9;

function make(initial: PadChoice = { p1: 0, p2: 1 }, count = 2, side: PlayerSide = 1) {
  let pads: (Gamepad | null)[] = Array.from({ length: count }, (_, i) => fakePad(i));
  let choice = initial;
  const commits: PadChoice[] = [];
  let joins = 0;
  let kb = side;
  const host: PadPickerHost = {
    getPads: () => pads,
    choice: () => choice,
    commit: (c) => {
      commits.push(c);
      choice = c;
    },
    padIndex: () => null,
    setPicking: () => {},
    keyboardSide: () => kb,
    setKeyboardSide: (s) => void (kb = s),
    join: () => void joins++,
  };
  const picker = new PadPicker(host);
  /** 待ちに して、その コントローラーの ＋ を 押す */
  const decide = (who: 1 | 2, index: number) => {
    picker.start(who, index);
    picker.step();
    pads = pads.map((p, i) => (p && i === index ? fakePad(i, { buttons: [START] }) : p));
    picker.step();
  };
  return { picker, commits, decide, joins: () => joins, side: () => kb };
}

describe('CC1: 両方の 行に キーボードの えらび', () => {
  it('どちらも 選べて、決まって いる 方だけ chosen', () => {
    const m = make({ p1: 0, p2: null }, 2, 2);
    expect(m.picker.keyboard(1).chosen).toBe(false);
    expect(m.picker.keyboard(2).chosen).toBe(true);
    expect(m.picker.buttons(1).map((b) => b.index), 'パッドの ボタンは 今のまま').toEqual([0, 1]);
  });
  it('2P が パッドの あいだは、キーボードは 1P の 物（1P が パッドを 使って いても chosen）', () => {
    const m = make({ p1: 0, p2: 1 });
    expect(m.picker.keyboard(1).chosen).toBe(true);
    expect(m.picker.keyboard(2).chosen).toBe(false);
  });
});

describe('CC3・CC4: キーボードを 当てる', () => {
  it('2P: すぐ 決まって、参加を 1 回 頼む（パッドの えらびは そのまま）', () => {
    const m = make();
    m.picker.start(2, 'keyboard');
    expect(m.side()).toBe(2);
    expect(m.commits).toEqual([]);
    expect(m.picker.pending()).toBeNull();
    expect(m.joins()).toBe(1);
  });
  it('2P: 1P に パッドが なければ 1 本 わたして 決まる', () => {
    const m = make({ p1: null, p2: 0 }, 1);
    m.picker.start(2, 'keyboard');
    expect(m.commits).toEqual([{ p1: 0, p2: null }]);
    expect(m.side()).toBe(2);
  });
  it('1P: 決まるが 参加は 頼まない。1P の パッドは 外れない', () => {
    const m = make({ p1: 0, p2: 1 }, 2, 2);
    m.picker.start(1, 'keyboard');
    expect(m.side()).toBe(1);
    expect(m.commits).toEqual([]);
    expect(m.joins()).toBe(0);
  });
  it('パッドが 0 本: 2P に 当てられず needPad を 知らせる', () => {
    const m = make({ p1: null, p2: null }, 0);
    m.picker.start(2, 'keyboard');
    expect(m.side()).toBe(1);
    expect(m.joins()).toBe(0);
    expect(m.picker.notice()).toBe('needPad');
  });
  it('もう 決まって いる 2P の キーボードを おすと、もう一度 参加を 頼む（保存は かえない）', () => {
    const m = make({ p1: 0, p2: null }, 2, 2);
    m.picker.start(2, 'keyboard');
    expect(m.commits).toEqual([]);
    expect(m.joins()).toBe(1);
  });
  it('2P が パッドに 決めたら キーボードは 1P に もどる', () => {
    const m = make({ p1: 0, p2: null }, 2, 2);
    m.decide(2, 1);
    expect(m.commits).toEqual([{ p1: 0, p2: 1 }]);
    expect(m.side()).toBe(1);
  });
});

describe('CC4: 2P に パッドを 当てた 時点で 参加', () => {
  it('＋ で 決まった ときに 1 回。待ちの あいだは まだ', () => {
    const m = make({ p1: 0, p2: null });
    m.picker.start(2, 1);
    expect(m.joins()).toBe(0);
    m.decide(2, 1);
    expect(m.commits).toEqual([{ p1: 0, p2: 1 }]);
    expect(m.joins()).toBe(1);
  });
  it('1P を 決めても 参加しない', () => {
    const m = make();
    m.decide(1, 1);
    expect(m.commits.length).toBe(1);
    expect(m.joins()).toBe(0);
  });
  it('はじめから 2P に なって いる パッドを おしても 参加する', () => {
    const m = make({ p1: 0, p2: 1 });
    m.picker.start(2, 1);
    expect(m.commits).toEqual([]);
    expect(m.joins()).toBe(1);
  });
});
