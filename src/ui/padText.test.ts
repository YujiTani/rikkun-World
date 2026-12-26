/**
 * コントローラーで 遊ぶ 時の 文（yuzu 2026-12-26）: キーボード・マウスの 名前が PS の ボタン名に なる。
 * toPadText(text, binds) は DOM なしの 純粋関数。binds は その 人の 割り当て。
 */
import { describe, expect, it } from 'vitest';
import { ITEM_INFO } from '../craft/info/table';
import { DEFAULT_PLAY_BINDS } from '../input/gamepad/mapping';
import { ANIMAL_HINT_VIEW } from './animalHintModel';
import { BOOK_ITEMS } from './book/bookData';
import { zukanEntries } from './book/zukanData';
import { FARM_HINT_VIEW } from './farmHintModel';
import { padSourceOf } from './padSource';
import { padInfo, textFor, toPadText } from './padText';
import { badgeHtml, TEXT } from './settings/padBadge';

const BINDS = { ...DEFAULT_PLAY_BINDS };
const KEYS = /クリック|スペース|シフト|Shift|ホイール|マウス|W ?A ?S ?D|(?<![A-Za-z0-9])[EQ](?![A-Za-z0-9])/;
const bare = (s: string): string => s.replace(/<ruby>.*?<\/ruby>/g, '').replace(/［[^］]*］/g, '');

function allTexts(): [string, string][] {
  const out: [string, string][] = [];
  for (const [id, row] of Object.entries(ITEM_INFO)) {
    out.push([`${id}.use`, row.use], [`${id}.how`, row.how]);
    if (row.special) out.push([`${id}.special`, row.special]);
  }
  for (const e of zukanEntries()) out.push([`zukan.${e.id}`, e.text]);
  for (const b of BOOK_ITEMS) out.push([`book.${b.id}`, b.caption]);
  for (const [k, v] of Object.entries(FARM_HINT_VIEW)) out.push([`farm.${k}`, v.html]);
  for (const [k, v] of Object.entries(ANIMAL_HINT_VIEW)) out.push([`animal.${k}`, v.html]);
  return out;
}

describe('印の表は PS の 字', () => {
  it('面・肩・まんなかの ボタン', () => {
    expect(TEXT).toEqual({
      faceBottom: '×', faceRight: '○', faceLeft: '□', faceTop: '△',
      l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', select: 'SHARE', start: 'OPTIONS', l3: 'L3', r3: 'R3',
    });
  });
  it('長い 字（SHARE・OPTIONS）は 小さい 字の しるしが つく', () => {
    expect(badgeHtml(['start'])).toContain('pad-b-long');
    expect(badgeHtml(['r2'])).not.toContain('pad-b-long');
  });
});

describe('toPadText', () => {
  it('全アイテムの 説明・ずかん・本・合図に キーボードと マウスの 名前が のこらない', () => {
    for (const [name, text] of allTexts()) {
      const out = toPadText(text, BINDS);
      expect(out, name).not.toMatch(KEYS);
      expect(bare(out), name).not.toMatch(/[一-龠]/);
    }
  });

  it('日本語として 自然に 言いかえる', () => {
    const t = (s: string): string => toPadText(s, BINDS);
    expect(t('てに もって みぎクリック で おく')).toBe('てに もって L2 で おく');
    expect(t('もって みぎクリック')).toBe('もって L2 を おす');
    expect(t('かまど に みぎクリック して やく')).toBe('かまど に L2 を おして やく');
    expect(t('みぎクリックすると ひらく')).toBe('L2 を おすと ひらく');
    expect(t('［畑｜はたけ］を ［右｜みぎ］クリック すると')).toBe('［畑｜はたけ］に むけて L2 を おすと');
    expect(t('えらんで、ブロック に むけて ひだりクリック を おしつづける')).toBe('えらんで、ブロック に むけて R2 を おしつづける');
    expect(t('おいて、かまど に むけて みぎクリック（E でも）')).toBe('おいて、かまど に むけて L2 を おす');
    expect(t('ダブルクリック か、てに もって みぎクリック で きる。E の そうび の マス に いれても よい')).toBe('てに もって L2 で きる。□ の そうび の マス に いれても よい');
    expect(t('W A S D で あるく')).toBe('ひだりスティック で あるく');
    expect(t('マウス で カメラ を まわす')).toBe('みぎスティック で カメラ を まわす');
    expect(t('1〜9 か ホイール で もちものを えらぶ')).toBe('L1・R1 で もちものを えらぶ');
    expect(t('スペース で ジャンプ')).toBe('× で ジャンプ');
    expect(t('かたな で シフト を おしながら ［左｜ひだり］クリック すると はじく')).toBe('かたな で ○ を おしながら R2 を おすと はじく');
    expect(t('Q で 1こ すてる')).toBe('じゅうじ の した で 1こ すてる');
    expect(t('L で できごと を みる')).toBe('SHARE で できごと を みる');
  });

  it('かまえの R は コントローラーに ない: how からは 1 文を 消し、本は キーボードの R と 書く', () => {
    expect(toPadText('えらんで、ようかい に むけて ひだりクリック。R で かまえ を かえると わざ が かわる。ながおし して はなすと ためわざ', BINDS)).toBe(
      'えらんで、ようかい に むけて R2 を おす。ながおし して はなすと ためわざ',
    );
    expect(toPadText('R で かまえ を かえる', BINDS)).toBe('かまえ は キーボード の R で かえる');
  });

  it('ロープ・たんすは パッドで できる ことだけ 書く', () => {
    const rope = toPadText(ITEM_INFO['rope']!.how, BINDS);
    expect(rope).toContain('× で のぼる・○ で おりる');
    expect(rope).not.toContain('ぶらさがり'); // つなぎロープの のぼり下りは はじめの 割り当てでは パッドで できない
    const tansu = toPadText(ITEM_INFO['tansu']!.how, BINDS);
    expect(tansu).toContain('「ぜんぶ しまう」を × で おすと いっきに しまえる');
  });

  it('割り当てを かえると 字も かわる', () => {
    expect(toPadText('みぎクリック で おく', { ...BINDS, l2: null, r1: 'secondary' })).toBe('R1 で おく');
    expect(toPadText('スペース で ジャンプ', { ...BINDS, faceBottom: null })).toBe('ボタンなし で ジャンプ');
  });

  it('padInfo は use・how・special を かえる（もとは そのまま）', () => {
    const row = { use: 'みぎクリックで あく', how: 'もって みぎクリック', special: 'スペース', other: 1 };
    expect(padInfo(row, BINDS)).toEqual({ use: 'L2 で あく', how: 'もって L2 を おす', special: '×', other: 1 });
    expect(padInfo(row, null)).toBe(row);
  });
});

describe('だれの 表示か', () => {
  const binds1 = { ...BINDS };
  const binds2 = { ...BINDS, l2: null, r1: 'secondary' as const };
  let last: 'gamepad' | 'keyboard' | 'mouse' = 'mouse';
  const of = padSourceOf({ getLastInput: () => last, peekBinds: () => binds1 }, { peekBinds: () => binds2 });
  const how = 'みぎクリック で おく';

  it('1P は 持ちかえると その場で かわる', () => {
    expect(textFor(how, of(1))).toBe(how);
    last = 'gamepad';
    expect(textFor(how, of(1))).toBe('L2 で おく');
    last = 'keyboard';
    expect(textFor(how, of(1))).toBe(how);
  });

  it('2P は いつも PS（2P の 割り当て）', () => {
    last = 'mouse';
    expect(textFor(how, of(2))).toBe('R1 で おく');
  });

  it('2P が キーボードの あいだは 2P が キーの 名前、1P は パッドの 名前（#507）', () => {
    const kb = padSourceOf({ getLastInput: () => 'keyboard', peekBinds: () => binds1 }, { peekBinds: () => binds2 }, () => 2);
    expect(textFor(how, kb(2))).toBe(how);
    expect(textFor(how, kb(1))).toBe('L2 で おく');
  });
});
