// START-1 AC7〜AC10: スタートメニューの 1 枚目と はじめから の 動き（DOM に よらない 状態の 機械）。WORLD-1 の 分は startWorld.test.ts。
import { describe, expect, it } from 'vitest';
import type { StartButton } from './startModel';
import { atList, flush, ready, row, setup, Store } from './startModel.testkit';
import { START_STORAGE_KEY } from './lastWorld';
import { WEIGHT_STORAGE_KEY } from './weightPref';
import { CHAR_STORAGE_KEY } from '../char/charPref';

describe('AC8 1 枚目 ― はじめの 状態', () => {
  it('作った 直後: 1 枚目・調べている・つづきから 暗い・フォーカスは はじめから', async () => {
    const t = setup({ rows: 'pending' });
    expect(t.s()).toMatchObject({ screen: 'menu', checking: true, continue: null, focus: 'new', started: false });
  });
  it('保存が なければ 調べおわっても 暗い・フォーカスは はじめから のまま', async () => {
    const t = setup({ rows: [] });
    await flush();
    expect(t.s()).toMatchObject({ checking: false, continue: null, focus: 'new' });
  });
  it('はじめの キャラ・おもさ: 何も おぼえていなければ 女の子・かるい（GFX-1。?nosave=1 は きれい）', () => {
    const t = setup();
    expect(t.s()).toMatchObject({ char: 'girl', charRow: true, weight: 'light' });
  });
  it('おぼえた キャラ・おもさ（boy・light）が はじめの 値', () => {
    const store = new Store();
    store.data.set(CHAR_STORAGE_KEY, 'boy');
    store.data.set(WEIGHT_STORAGE_KEY, 'light');
    expect(setup({ store }).s()).toMatchObject({ char: 'boy', weight: 'light' });
  });
  it('?menu=1&char=boy → boy が はじめの 値。?menu=1&char=block → 行を 出さない', () => {
    expect(setup({ search: '?menu=1&char=boy' }).s()).toMatchObject({ char: 'boy', charRow: true });
    expect(setup({ search: '?menu=1&char=block' }).s()).toMatchObject({ char: 'block', charRow: false });
  });
  it('?menu=1&nosave=1: おぼえた 値を 読まない（女の子・きれい）', () => {
    const store = new Store();
    store.data.set(CHAR_STORAGE_KEY, 'boy');
    store.data.set(WEIGHT_STORAGE_KEY, 'light');
    expect(setup({ search: '?menu=1&nosave=1', store: null }).s()).toMatchObject({ char: 'girl', weight: 'fine' });
  });
  it('2.4: menu=1 なしの URL 指定も はじめの 選び方に 入る（?seed=5・?char=boy・?strength=hard）', () => {
    expect(setup({ search: '?seed=5' }).s().seedText).toBe('5');
    expect(setup({ search: '?char=boy' }).s().char).toBe('boy');
    expect(setup({ search: '?strength=hard' }).s().strength).toBe('hard');
    expect(setup({ search: '?char=boy&seed=5&strength=easy' }).s()).toMatchObject({ char: 'boy', seedText: '5', strength: 'easy' });
  });
  it('?menu=1&seed=5 → 2 枚目の まどに はじめから 5、?strength=hard → つよい（ほかの URL 指定も はじめの 値）', () => {
    expect(setup({ search: '?menu=1&seed=5' }).s().seedText).toBe('5');
    expect(setup({ search: '?menu=1&strength=hard' }).s().strength).toBe('hard');
    expect(setup({ search: '?menu=1' }).s()).toMatchObject({ seedText: '', strength: 'normal' });
  });
});

describe('AC8 1 枚目 ― フォーカスと Enter', () => {
  it('調べている あいだは Enter が きかない（2 枚目へ 行かない）・クリックは きく', () => {
    const t = setup({ rows: 'pending' });
    t.model.key('Enter');
    t.model.key('Enter');
    t.model.key('Enter');
    expect(t.s().screen).toBe('menu');
    expect(t.begins).toEqual([]);
    t.press('new');
    expect(t.s().screen).toBe('new');
  });
  it('調べおわって つづきから が ある → 何も 押していなければ フォーカスが つづきから へ 移る', async () => {
    const t = setup({ rows: 'pending' });
    expect(t.s().focus).toBe('new');
    t.shelf.rows = [row('a')];
    t.shelfD.resolve(t.shelf);
    await flush();
    expect(t.s()).toMatchObject({ checking: false, continue: { count: 1 }, focus: 'continue' });
  });
  it('調べているあいだに 何か 押していれば（クリック）フォーカスは 移さない', async () => {
    const t = setup({ rows: 'pending' });
    t.press('char-boy');
    t.shelf.rows = [row('a')];
    t.shelfD.resolve(t.shelf);
    await flush();
    expect(t.s()).toMatchObject({ continue: { count: 1 }, focus: 'new' });
  });
  it('おもさを 押していても 移さない', async () => {
    const t = setup({ rows: 'pending' });
    t.press('weight-light');
    t.shelf.rows = [row('a')];
    t.shelfD.resolve(t.shelf);
    await flush();
    expect(t.s().focus).toBe('new');
  });
  it('調べおわった あと Enter: フォーカスが つづきから なら 一覧へ', async () => {
    const t = await ready({ rows: [row('a')] });
    t.model.key('Enter');
    expect(t.s().screen).toBe('list');
    expect(t.begins).toEqual([]);
  });
  it('調べおわった あと Enter: フォーカスが はじめから（保存なし）なら 2 枚目へ', async () => {
    const t = setup({ rows: [] });
    await flush();
    t.model.key('Enter');
    expect(t.s().screen).toBe('new');
    expect(t.begins).toEqual([]);
  });
  it('調べているあいだに Enter を 連打しても 調べおわった とたんに「はじめから」へ 入らない', async () => {
    const t = setup({ rows: 'pending' });
    for (let i = 0; i < 10; i++) t.model.key('Enter');
    t.shelf.rows = [row('a')];
    t.shelfD.resolve(t.shelf);
    await flush();
    expect(t.s().screen).toBe('menu');
    expect(t.begins).toEqual([]);
  });
  it('つづきから が 暗いとき 押しても 始まらない（dry）', async () => {
    const t = setup({ rows: [] });
    await flush();
    t.press('continue');
    expect(t.begins).toEqual([]);
    expect(t.s().screen).toBe('menu');
    expect(t.sounds).toEqual(['dry']);
  });
  it('1 枚目で 数字キーは 何もしない（まどは 空のまま・音もなし）', async () => {
    const t = setup({ rows: [] });
    await flush();
    for (const k of '0123456789') t.model.key(k);
    t.model.key('Backspace');
    expect(t.s()).toMatchObject({ screen: 'menu', seedText: '' });
    expect(t.sounds).toEqual([]);
  });
  it('1 枚目で Escape は 何もしない', async () => {
    const t = setup({ rows: [] });
    await flush();
    t.model.key('Escape');
    expect(t.s().screen).toBe('menu');
  });
});

describe('AC8 1 枚目 ― キャラ・おもさ', () => {
  it('キャラ: おとこのこ → 押された 方が かわる', () => {
    const t = setup();
    t.press('char-boy');
    expect(t.s().char).toBe('boy');
    t.press('char-girl');
    expect(t.s().char).toBe('girl');
  });
  it('おもさ: いちばん かるい〜きれいの 5 つ', () => {
    const t = setup();
    t.press('weight-min');
    expect(t.s().weight).toBe('min');
    t.press('weight-xlight');
    expect(t.s().weight).toBe('xlight');
    t.press('weight-light');
    expect(t.s().weight).toBe('light');
    t.press('weight-normal');
    expect(t.s().weight).toBe('normal');
    t.press('weight-fine');
    expect(t.s().weight).toBe('fine');
  });
  it('char=block の とき キャラの ボタンを 押しても かわらない・書かない', () => {
    const t = setup({ search: '?menu=1&char=block' });
    t.press('char-boy');
    expect(t.s().char).toBe('block');
    expect(t.store!.writes.filter((w) => w.startsWith(CHAR_STORAGE_KEY))).toEqual([]);
  });
});

describe('AC9 2 枚目', () => {
  it('はじめは まどが 空・つよさ ふつう', () => {
    const t = setup();
    t.press('new');
    expect(t.s()).toMatchObject({ screen: 'new', seedText: '', strength: 'normal', nameText: '', field: 'name', kana: 'hira' });
  });
  it('数字キーと 画面の 数字ボタンが 同じ 結果', () => {
    const a = setup();
    const b = setup();
    a.press('new', 'seed-field');
    b.press('new', 'seed-field');
    for (const d of '4207') {
      a.model.key(d);
      b.press(`key-${d}` as StartButton);
    }
    expect(a.s().seedText).toBe('4207');
    expect(b.s().seedText).toBe(a.s().seedText);
  });
  it('Backspace と ⌫ が 同じ。空で けしても 空', () => {
    const a = setup();
    const b = setup();
    a.press('new');
    b.press('new');
    a.type('12');
    b.type('12');
    a.model.key('Backspace');
    b.press('key-back');
    expect(a.s().seedText).toBe('1');
    expect(b.s().seedText).toBe('1');
    a.model.key('Backspace');
    a.model.key('Backspace');
    expect(a.s().seedText).toBe('');
  });
  it('先の 0 は のこさない。9 けた まで', () => {
    const t = setup();
    t.press('new');
    t.type('0');
    expect(t.s().seedText).toBe('0');
    t.type('5');
    expect(t.s().seedText).toBe('5');
    t.type('12345678912');
    expect(t.s().seedText).toBe('512345678');
  });
  it('つよさの 3 つ: 押すと かわる', () => {
    const t = setup();
    t.press('new', 'strength-easy');
    expect(t.s().strength).toBe('easy');
    t.press('strength-hard');
    expect(t.s().strength).toBe('hard');
    t.press('strength-normal');
    expect(t.s().strength).toBe('normal');
  });
  it('ランダム: 1〜9999 の 数が 入る（random を 渡した 値から）', () => {
    const t = setup();
    t.press('new', 'random');
    const n = Number(t.s().seedText);
    expect(Number.isInteger(n)).toBe(true);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(9999);
  });
  it('Esc・もどる で 1 枚目へ。入れた シード・つよさは のこる', () => {
    const t = setup();
    t.press('new', 'strength-hard');
    t.type('42');
    t.model.key('Escape');
    expect(t.s().screen).toBe('menu');
    t.press('new');
    expect(t.s()).toMatchObject({ screen: 'new', seedText: '42', strength: 'hard' });
    t.press('back');
    expect(t.s().screen).toBe('menu');
    t.press('new');
    expect(t.s()).toMatchObject({ seedText: '42', strength: 'hard' });
  });
  it('スタートで 始まる（その シード・つよさ・キャラ・おもさ）', async () => {
    const a = await ready();
    a.press('char-boy', 'weight-light', 'new', 'strength-easy');
    a.type('42');
    a.press('go');
    await flush();
    expect(a.begins).toMatchObject([{ kind: 'new', seed: 42, strength: 'easy', char: 'boy', weight: 'light' }]);
  });
  it('何も 変えずに スタート: ふだんの シード（20261012）・ふつう', async () => {
    const t = await ready();
    t.press('new', 'go');
    await flush();
    expect(t.begins).toMatchObject([{ kind: 'new', seed: 20261012, strength: 'normal', char: 'girl', weight: 'light' }]);
  });
  it('char=block のまま 始める → char は block のまま', async () => {
    const t = await ready({ search: '?menu=1&char=block' });
    t.press('new', 'go');
    await flush();
    expect(t.begins[0]?.char).toBe('block');
  });
});

describe('AC7 おぼえる', () => {
  it('おとこのこ → rikkun.char.v1 = boy。かるい → rikkun.weight.v1 = light（押した とき すぐ）', async () => {
    const t = await ready();
    t.press('char-boy');
    expect(t.store!.data.get(CHAR_STORAGE_KEY)).toBe('boy');
    t.press('weight-light');
    expect(t.store!.data.get(WEIGHT_STORAGE_KEY)).toBe('light');
  });
  it('スタート → rikkun.start.v1 の lastSeed = その シード（4・2 → 42）', async () => {
    const t = await ready();
    t.press('new');
    t.type('42');
    await flush();
    t.press('go');
    await flush();
    expect(JSON.parse(t.store!.data.get(START_STORAGE_KEY)!).lastSeed).toBe(42);
  });
  it('つづきから でも lastSeed を 書く', async () => {
    const t = await ready({ rows: [row('a')] });
    t.press('continue', 'world:a');
    expect(JSON.parse(t.store!.data.get(START_STORAGE_KEY)!).lastSeed).toBe(5);
  });
  it('空の シードで スタート → lastSeed 20261012', async () => {
    const t = await ready();
    t.press('new', 'go');
    await flush();
    expect(JSON.parse(t.store!.data.get(START_STORAGE_KEY)!).lastSeed).toBe(20261012);
  });
  it('始める 前には 書かない（シードを 入れただけ では lastSeed なし）', async () => {
    const t = await ready();
    t.press('new');
    t.type('42');
    expect(t.store!.data.has(START_STORAGE_KEY)).toBe(false);
  });
  it('?nosave=1 のときは どれも 書かない（store が null でも search だけでも）', async () => {
    const t = await ready({ search: '?menu=1&nosave=1', store: null });
    t.press('char-boy', 'weight-light', 'new');
    t.type('42');
    await flush();
    expect(() => t.press('go')).not.toThrow();
    await flush();
    expect(t.begins).toHaveLength(1);
    const s = new Store();
    const t2 = await ready({ search: '?menu=1&nosave=1', store: s });
    t2.press('char-boy', 'weight-light', 'new', 'go');
    await flush();
    expect(s.writes).toEqual([]);
  });
  it('書くと 例外でも 止まらない（それでも 始まる）', async () => {
    const s = new Store();
    s.throws = true;
    const t = await ready({ store: s });
    expect(() => t.press('char-boy', 'weight-light', 'new', 'go')).not.toThrow();
    await flush();
    expect(t.begins).toHaveLength(1);
    expect(t.s().char).toBe('boy');
  });
  it('?menu=1&char=block: おぼえた キャラは 書きかえない', async () => {
    const s = new Store();
    s.data.set(CHAR_STORAGE_KEY, 'boy');
    const t = await ready({ search: '?menu=1&char=block', store: s });
    t.press('new', 'go');
    await flush();
    expect(s.data.get(CHAR_STORAGE_KEY)).toBe('boy');
  });
});

describe('AC10 音', () => {
  it('えらぶ（キャラ・おもさ・つよさ）・数字・ランダム = tab', async () => {
    const t = await ready();
    t.press('char-boy');
    t.press('weight-light');
    t.press('new', 'seed-field');
    t.sounds.length = 0;
    t.press('strength-easy');
    t.press('key-1');
    t.press('random');
    expect(t.sounds).toEqual(['tab', 'tab', 'tab']);
  });
  it('1 枚目の キャラ・おもさも tab', async () => {
    const t = await ready();
    t.press('char-boy', 'weight-normal');
    expect(t.sounds).toEqual(['tab', 'tab']);
  });
  it('10 けた目 = dry ＋ ゆれ 1 回。9 けたまでは tab', async () => {
    const t = await ready();
    t.press('new', 'seed-field');
    t.sounds.length = 0;
    t.type('123456789');
    expect(t.sounds).toEqual(Array(9).fill('tab'));
    expect(t.shakes).toEqual([]);
    t.sounds.length = 0;
    t.press('key-1');
    expect(t.sounds).toEqual(['dry']);
    expect(t.shakes).toEqual(['seed']);
    expect(t.s().seedText).toBe('123456789');
  });
  it('10 けた目を キーボードで 打っても dry', async () => {
    const t = await ready();
    t.press('new');
    t.type('123456789');
    t.sounds.length = 0;
    t.model.key('5');
    expect(t.sounds).toEqual(['dry']);
  });
  it('スタート = sparkle 1 回。つづきから = sparkle 1 回', async () => {
    const a = await ready();
    a.press('new');
    a.sounds.length = 0;
    a.press('go');
    expect(a.sounds).toEqual(['sparkle']);
    const b = await ready({ rows: [row('a')] });
    b.press('continue');
    b.sounds.length = 0;
    b.press('world:a');
    expect(b.sounds).toEqual(['sparkle']);
  });
  it('スタートを 3 回 すばやく 押しても 始まりは 1 回だけ・sparkle は 1 回', async () => {
    const t = await ready();
    t.press('new');
    t.sounds.length = 0;
    t.press('go', 'go', 'go');
    t.model.key('Enter');
    await flush();
    expect(t.begins).toHaveLength(1);
    expect(t.sounds.filter((s) => s === 'sparkle')).toHaveLength(1);
    expect(t.s().started).toBe(true);
  });
  it('一覧の 行を 3 回 すばやく → 1 回', async () => {
    const t = await atList();
    t.press('world:a', 'world:a', 'world:b');
    expect(t.begins).toHaveLength(1);
    expect(t.sounds).toEqual(['sparkle']);
  });
  it('始まった あとは なにも 受けつけない（ボタン・キー・シード）', async () => {
    const t = await ready();
    t.press('new', 'go');
    await flush();
    t.sounds.length = 0;
    t.press('char-boy', 'key-1', 'back');
    t.model.key('Escape');
    t.model.key('5');
    expect(t.sounds).toEqual([]);
    expect(t.store!.data.get(CHAR_STORAGE_KEY), '始まった あとに 押した おとこのこは おぼえない').not.toBe('boy');
  });
  it('押せない つづきから = dry', async () => {
    const t = await ready({ rows: [] });
    await flush();
    t.press('continue');
    expect(t.sounds).toEqual(['dry']);
  });
});
