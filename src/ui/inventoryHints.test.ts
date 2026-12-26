import { describe, expect, it } from 'vitest';
import { hintRows } from './inventoryHints';

const words = (o: Parameters<typeof hintRows>[0]): string => hintRows(o).map(([a, b]) => `${a}|${b}`).join('\n');

describe('もちもの画面の ヘルプ帯', () => {
  it('キーボードは Q・E の 案内、パッドは 十字・つかむ・すてる・とじる の 案内', () => {
    expect(words({ tansu: false, duo: false })).toContain('inv-key');
    const pad = words({ tansu: false, duo: false, pad: true });
    for (const w of ['えらぶ', 'つかむ・おく', '1こ すてる', 'ぜんぶ すてる', 'とじる']) expect(pad).toContain(w);
    expect(pad).not.toContain('inv-key');
    expect(hintRows({ tansu: false, duo: false, pad: true })[0]![0]).toContain('<svg'); // 十字の 絵
  });
  it('つくる・やく の 帯: パッドは 一覧と せつめいの 中で かわる。キーは クリック', () => {
    const list = words({ tansu: false, duo: true, pad: true, kind: 'craft' });
    for (const w of ['えらぶ', 'きめる', 'とじる']) expect(list).toContain(w);
    expect(list).not.toContain('つくる');
    const detail = words({ tansu: false, duo: true, pad: true, kind: 'craft', where: 'detail' });
    for (const w of ['ページ', 'つくる', 'もどる']) expect(detail).toContain(w);
    expect(detail).not.toContain('とじる');
    expect(words({ tansu: false, duo: false, pad: true, kind: 'bake', where: 'detail' })).toContain('やく');
    expect(words({ tansu: false, duo: true, kind: 'craft' })).toContain('クリック');
  });
  it('2 人用の パッド（1P・2P とも）: 「1こ すてる」「ぜんぶ すてる」を 出す。drop=false の ときは 出さない', () => {
    const duo = words({ tansu: false, duo: true, pad: true });
    expect(duo).toContain('1こ すてる');
    expect(duo).toContain('ぜんぶ すてる');
    expect(words({ tansu: false, duo: true, pad: true, drop: false })).not.toContain('すてる');
  });
});

describe('2P が キーボードの とき（#507）', () => {
  const words = (o: Parameters<typeof hintRows>[0]) => hintRows(o).map(([a, b]) => `${a.replace(/<[^>]*>/g, '')}:${b}`);

  it('もちもの: 矢印・Enter・Q・Esc（パッドの 印と マウスは 出さない）', () => {
    const o = { tansu: false, duo: true, pad: true, keyboard2: true };
    expect(words(o)).toEqual(['↑↓←→:えらぶ', 'Enter:つかむ・おく', 'Q:1こ すてる', 'Shift＋Q:ぜんぶ すてる', 'Esc:とじる']);
    expect(hintRows(o).map(([a]) => a).join('')).not.toMatch(/pad-badge|mouse/);
  });

  it('つくる の 中: ←→ ページ・Enter つくる・Esc もどる', () => {
    expect(words({ tansu: false, duo: true, pad: true, keyboard2: true, kind: 'craft', where: 'detail' })).toEqual(['←→:ページ', 'Enter:つくる', 'Esc:もどる']);
  });
});
