// WORLD-1 AC3・AC5・AC6・AC14・AC21（画面の 側）: なまえ・はじめから・一覧の 動き。世界の 入れ物は にせ物（startModel.testkit.ts）。
import { describe, expect, it } from 'vitest';
import { createStartModel } from './startModel';
import { atList, deferred, flush, ready, row, setup } from './startModel.testkit';
import { omakaseAll } from './worldName';

describe('WORLD-1 AC3 なまえ', () => {
  async function atNew(o: Parameters<typeof setup>[0] = {}) {
    const t = await ready(o);
    t.press('new');
    t.sounds.length = 0;
    return t;
  }
  it('ボタンで「りっくんの おしろ」', async () => {
    const t = await atNew();
    t.kana('りつ');
    t.press('kana-small');
    t.kana('くんの');
    t.press('kana-space');
    t.kana('おしろ');
    expect(t.s().nameText).toBe('りっくんの おしろ');
  });
  it('゛゜・ちいさく は 戻せる。変えられない字は dry', async () => {
    const t = await atNew();
    t.kana('は');
    t.press('kana-handakuten');
    expect(t.s().nameText).toBe('ぱ');
    t.press('kana-handakuten');
    expect(t.s().nameText).toBe('は');
    t.sounds.length = 0;
    t.press('kana-small');
    expect(t.s().nameText).toBe('は');
    expect(t.sounds).toEqual(['dry']);
  });
  it('10 字で とまる（dry ＋ ゆれ）。⌫ で 1 字 消す', async () => {
    const t = await atNew();
    t.kana('あいうえおかきくけこ');
    t.sounds.length = 0;
    t.kana('さ');
    expect(t.s().nameText).toBe('あいうえおかきくけこ');
    expect(t.sounds).toEqual(['dry']);
    expect(t.shakes).toEqual(['name']);
    t.press('kana-back');
    expect(t.s().nameText).toBe('あいうえおかきくけ');
  });
  it('カナの 切りかえ: これからの 字が カタカナ。入れた 字は 変えない', async () => {
    const t = await atNew();
    t.kana('あ');
    t.press('kana-toggle');
    expect(t.s().kana).toBe('kata');
    t.kana('あ');
    t.press('kana-toggle');
    t.kana('あ');
    expect(t.s().nameText).toBe('あアあ');
  });
  it('キーボードの 漢字・英字・数字は 取りのぞいて 3 秒の 文', async () => {
    const t = await atNew();
    t.model.typed('しろ城a1');
    expect(t.s()).toMatchObject({ nameText: 'しろ', nameNote: true });
    expect(t.sounds).toEqual(['dry']);
    expect(t.shakes).toEqual(['name']);
    expect(t.timers.map((x) => x.ms)).toEqual([3000]);
    t.runTimers();
    expect(t.s().nameNote).toBe(false);
  });
  it('まどの 中では 数字キー・Backspace は シードに 入らない', async () => {
    const t = await atNew();
    t.model.key('5');
    t.model.key('Backspace');
    expect(t.s()).toMatchObject({ seedText: '', field: 'name', nameText: '' });
  });
  it('空・あきだけ → おまかせの 名前で 始まる', async () => {
    const t = await atNew();
    t.press('kana-space', 'kana-space', 'go');
    await flush();
    expect(omakaseAll()).toContain(t.begins[0]!.world.name);
  });
  it('前後の あきを 取り、続いた あきは 1 つ', async () => {
    const t = await atNew();
    t.model.typed(' しろ  の もり ');
    t.press('go');
    await flush();
    expect(t.begins[0]!.world.name).toBe('しろ の もり');
  });
  it('おまかせの 🎲 は 前の 字を 置きかえる', async () => {
    const t = await atNew();
    t.kana('あ');
    t.press('name-random');
    expect(omakaseAll()).toContain(t.s().nameText);
  });
});

describe('WORLD-1 AC5 はじめから', () => {
  it('同じ シード 42 で 2 回 → saveId が 2 つ・どちらも vox-w-', async () => {
    let n = 0;
    const picks: string[] = [];
    for (let i = 0; i < 2; i++) {
      const t = setup();
      t.deps.newSaveId = async () => `vox-w-${++n}`;
      await flush();
      t.press('new');
      t.type('42');
      t.press('go', 'go', 'go');
      await flush();
      expect(t.begins).toHaveLength(1);
      picks.push(t.begins[0]!.world.saveId);
    }
    expect(picks).toEqual(['vox-w-1', 'vox-w-2']);
  });
  it('まどの 中の Enter では 始まらず、フォーカスが スタートへ', async () => {
    const t = await ready();
    t.press('new');
    expect(t.s().newFocus.target).toBe('name');
    t.model.key('Enter');
    await flush();
    expect(t.begins).toEqual([]);
    expect(t.s().newFocus.target).toBe('go');
  });
});

describe('WORLD-1 AC6 一覧', () => {
  it('はじめは 一番上。↑↓ で 動き、端では 動かない（音なし）', async () => {
    const t = await atList();
    expect(t.s()).toMatchObject({ screen: 'list', adult: false, confirm: 0, listFocus: 'row:a' });
    t.model.key('ArrowUp');
    expect(t.sounds).toEqual([]);
    t.model.key('ArrowDown');
    t.model.key('ArrowDown');
    t.model.key('ArrowDown');
    expect(t.s().listFocus).toBe('row:c');
    expect(t.sounds).toEqual(['tab', 'tab']);
  });
  it('Enter で その 世界が 始まる', async () => {
    const t = await atList();
    t.model.key('ArrowDown');
    t.model.key('Enter');
    expect(t.begins).toMatchObject([{ kind: 'continue', seed: 5, strength: 'normal', world: { kind: 'continue', saveId: 'b', seed: 5, name: 'なまえ b' } }]);
  });
  it('Tab / Shift+Tab: 行 → もどる → 大人の ボタン', async () => {
    const t = await atList();
    const seen = [];
    for (let i = 0; i < 4; i++) (t.model.key('Tab'), seen.push(t.s().listFocus));
    expect(seen).toEqual(['back', 'adult', 'row:a', 'back']);
    t.model.key('Tab', true);
    t.model.key('Tab', true);
    expect(t.s().listFocus).toBe('adult');
  });
  it('Esc・もどる で 1 枚目。フォーカスは つづきから', async () => {
    const t = await atList();
    t.model.key('Escape');
    expect(t.s()).toMatchObject({ screen: 'menu', focus: 'continue' });
    t.press('continue', 'list-back');
    expect(t.s().screen).toBe('menu');
  });
  it('大人の モードでは 行を 押しても 始まらない。Esc で ふつうの 一覧。開くたびに ふつう', async () => {
    const t = await atList();
    t.press('adult', 'world:a');
    expect(t.begins).toEqual([]);
    expect(t.s().adult).toBe(true);
    t.model.key('Escape');
    expect(t.s()).toMatchObject({ screen: 'list', adult: false });
    t.press('adult', 'list-back', 'continue');
    expect(t.s().adult).toBe(false);
  });
  it('確認: やめる が 先に えらばれ、1 回の けす では 消えない。Esc・やめる は 取りけし', async () => {
    const t = await atList();
    t.press('adult', 'delete:a');
    expect(t.s()).toMatchObject({ confirm: 1, confirmFocus: 'no' });
    t.press('confirm-yes');
    expect(t.s()).toMatchObject({ confirm: 2, confirmFocus: 'no' });
    expect(t.shelf.calls).not.toContain('remove a');
    t.model.key('Escape');
    expect(t.s()).toMatchObject({ confirm: 0, adult: true });
    t.press('delete:a');
    t.model.key('Enter'); // やめる
    expect(t.s().confirm).toBe(0);
    t.press('delete:a');
    t.model.key('ArrowRight');
    expect(t.s().confirmFocus).toBe('yes');
    t.model.key('Tab');
    expect(t.s().confirmFocus).toBe('no');
  });
  it('確認の 間は 後ろを 押せない', async () => {
    const t = await atList();
    t.press('adult', 'delete:a', 'world:b', 'list-back', 'adult', 'delete:b');
    expect(t.s()).toMatchObject({ screen: 'list', confirm: 1, adult: true });
    expect(t.s().confirmRow?.saveId).toBe('a');
  });
  it('消したあとは 大人の モードの まま 次の 行の けす。最後なら 前の 行', async () => {
    const t = await atList();
    t.press('adult', 'delete:b', 'confirm-yes', 'confirm-yes');
    await flush();
    expect(t.s()).toMatchObject({ confirm: 0, adult: true, listFocus: 'delete:c', continue: { count: 2 } });
    expect(t.s().worlds.map((w) => w.saveId)).toEqual(['a', 'c']);
    t.press('delete:c', 'confirm-yes', 'confirm-yes');
    await flush();
    expect(t.s().listFocus).toBe('delete:a');
  });
  it('0 に なったら 1 枚目（つづきから は 暗い）', async () => {
    const t = await atList({ rows: [row('a')] });
    t.press('adult', 'delete:a', 'confirm-yes', 'confirm-yes');
    await flush();
    expect(t.s()).toMatchObject({ screen: 'menu', continue: null, focus: 'new' });
  });
  it('消せなかったら 行を 残して 3 秒の 文', async () => {
    const t = await atList();
    t.shelf.removeResult = false;
    t.press('adult', 'delete:a', 'confirm-yes', 'confirm-yes');
    await flush();
    expect(t.s().worlds).toHaveLength(3);
    expect(t.s().rowNote).toEqual({ saveId: 'a', kind: 'remove-failed' });
    t.runTimers();
    expect(t.s().rowNote).toBeNull();
  });
  it('読めなかった 世界: 一覧へ もどって 行の 下に 文。ほかの 世界は えらべる', async () => {
    const t = await atList();
    t.press('world:b');
    t.sounds.length = 0;
    t.model.failed('b');
    expect(t.s()).toMatchObject({ screen: 'list', started: false, listFocus: 'row:b', rowNote: { saveId: 'b', kind: 'unreadable' } });
    expect(t.sounds).toEqual(['dry']);
    t.press('world:a');
    expect(t.begins.map((b) => b.world.saveId)).toEqual(['b', 'a']);
  });
});

describe('WORLD-1 一覧の 中身（窓口）', () => {
  it('worlds は 出ている 順・絵の ある なし', async () => {
    const t = await atList();
    await flush();
    expect(t.s().worlds.map((w) => [w.saveId, w.thumb])).toEqual([['a', true], ['b', false], ['c', true]]);
    expect(t.s().thumbs.get('a')).toBe('blob:x');
  });
  it('?nosave=1: 世界の 入れ物を 1 回も 呼ばない。つづきから は 暗い', async () => {
    const t = await ready({ search: '?menu=1&nosave=1', rows: [row('a')] });
    expect(t.shelf.calls).toEqual([]);
    expect(t.s()).toMatchObject({ checking: false, continue: null });
  });
  it('保存場所が 開けない（null）・読めない（例外）→ つづきから は 暗い', async () => {
    for (const make of [() => Promise.resolve(null), () => Promise.reject(new Error('x'))]) {
      const shelf = make();
      const t = setup({ rows: 'pending' });
      const m = createStartModel({ ...t.deps, shelf });
      await flush();
      expect(m.state()).toMatchObject({ checking: false, continue: null });
    }
  });
});

describe('WORLD-1 AC21 書き出し・URL の 指定', () => {
  it('かきだす: 途中 → できた（3 秒で もどる）。行を わたす', async () => {
    const t = await atList();
    const d = deferred<boolean>();
    t.shelf.exportResult = d.promise;
    t.press('adult', 'export:a', 'export:a');
    expect(t.s().exports.get('a')).toBe('busy');
    d.resolve(true);
    await flush();
    expect(t.s().exports.get('a')).toBe('done');
    expect(t.shelf.calls.filter((c) => c.startsWith('export'))).toEqual(['export a']);
    t.runTimers();
    expect(t.s().exports.has('a')).toBe(false);
  });
  it('かきだせなかった', async () => {
    const t = await atList();
    t.shelf.exportResult = Promise.reject(new Error('x'));
    t.press('adult', 'export:b');
    await flush();
    expect(t.s().exports.get('b')).toBe('fail');
  });
  it('?menu=1&seed=5&strength=hard は「はじめから」に 入り、新しい 世界に なる', async () => {
    const t = await ready({ search: '?menu=1&seed=5&strength=hard' });
    t.press('new', 'go');
    await flush();
    expect(t.begins[0]).toMatchObject({ kind: 'new', seed: 5, strength: 'hard', world: { saveId: 'vox-w-1', seed: 5 } });
  });
});
