import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { craftPlace, padPage, PAD_PAGE } from './craftPadFlow';
import { handleMenuDir } from './menu/focusNav';
import { PadNav } from './menu/padNav';
import { ScreenController } from '../screen/ScreenController';
import { InventoryScreen } from './inventoryScreen';

/** DOM を 作らない 要素: classList・closest・dispatchEvent だけ */
function fakeEl(classes: string[], inside: string[] = []) {
  const pages: number[] = [];
  const el = {
    classList: { contains: (c: string) => classes.includes(c) },
    closest: (sel: string) => (inside.includes(sel) ? el : null),
    dispatchEvent: (e: CustomEvent<number>) => (e.type === PAD_PAGE && pages.push(e.detail), true),
  };
  return { el: el as unknown as HTMLElement, pages };
}

describe('「つくる」ボタンの 上の 十字 左右 = ページ送り', () => {
  it('左右だけ。上下・ほかの 要素は 今まで どおり', () => {
    const b = fakeEl(['cp-press']);
    expect(padPage(b.el, 'left')).toBe(true);
    expect(padPage(b.el, 'right')).toBe(true);
    expect(padPage(b.el, 'up')).toBe(false);
    expect(padPage(fakeEl(['cp-tile']).el, 'left')).toBe(false);
    expect(padPage(null, 'left')).toBe(false);
    expect(b.pages).toEqual([-1, 1]);
  });
  it('1P: handleMenuDir は フォーカスを 動かさない', () => {
    const b = fakeEl(['cp-press']);
    const root = { contains: () => true, querySelectorAll: () => { throw new Error('フォーカス移動は しない'); } };
    vi.stubGlobal('document', { activeElement: b.el });
    (b.el as unknown as { closest: () => null }).closest = () => null;
    handleMenuDir(root as unknown as ParentNode, 'right');
    vi.unstubAllGlobals();
    expect(b.pages).toEqual([1]);
  });
  it('2P: PadNav.move は えらびを 動かさない', () => {
    const b = fakeEl(['cp-press']);
    const move = vi.fn();
    const state = { collect: () => undefined, currentEl: () => b.el, focus: { move }, paint: () => undefined, boxes: [] };
    (PadNav.prototype.move as (this: unknown, d: string) => void).call(state, 'left');
    expect(b.pages).toEqual([-1]);
    expect(move).not.toHaveBeenCalled();
  });
});

describe('コントローラーの ○□（もどる）', () => {
  it('えらびの 場所: せつめいの 中・一覧・ほか', () => {
    expect(craftPlace(fakeEl([], ['.cp-detail']).el)).toBe('detail');
    expect(craftPlace(fakeEl([], ['.cp-left']).el)).toBe('list');
    expect(craftPlace(fakeEl([]).el)).toBeNull();
  });
  function back(focus: HTMLElement, pad = true, nav = false) {
    const tile = { focus: vi.fn(), classList: { contains: (c: string) => c === 'cp-tile' }, dataset: { id: 'x' }, getAttribute: () => null, closest: () => null };
    const select = vi.fn(() => true);
    const state = { open: true, padNow: () => pad, craftPanel: { selectedTileEl: () => tile }, padFocusEl: () => focus, nav: nav ? { select } : null };
    return { result: InventoryScreen.prototype.padBack.call(state as never), tile, select };
  }
  it('せつめいの 中 → えらんだ マスへ（1P は focus、2P は PadNav）。マスでは とじる', () => {
    const inDetail = fakeEl([], ['.cp-detail']).el;
    const p1 = back(inDetail);
    expect(p1.result).toBe(true);
    expect(p1.tile.focus).toHaveBeenCalled();
    const p2 = back(inDetail, true, true);
    expect(p2.result).toBe(true);
    expect(p2.select).toHaveBeenCalledWith('tile:x');
    expect(back(fakeEl([], ['.cp-left']).el).result).toBe(false);
    expect(back(inDetail, false).result, 'キーの Esc は 今まで どおり とじる').toBe(false);
  });
  it('ScreenController: onBack が true なら とじない', () => {
    let press: (a: string) => void = () => undefined;
    const closed = vi.fn();
    const c = new ScreenController({} as never, {} as never, { onPress: (f: (a: string) => void) => (press = f) } as never, {} as never, {} as never);
    c.closeToGuide = closed;
    (c as unknown as { open: boolean }).open = true;
    c.onBack = () => true;
    press('closeMenu');
    expect(closed).not.toHaveBeenCalled();
    c.onBack = () => false;
    press('closeMenu');
    expect(closed).toHaveBeenCalledTimes(1);
  });
  it('2P の とじるは padBack を 先に きく', () => {
    const src = readFileSync(new URL('../game/wire/duo.ts', import.meta.url), 'utf8');
    expect(src).toContain('if (!screen.padBack()) inv2?.setOpen(false)');
  });
});
