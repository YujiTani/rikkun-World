import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CraftPanel } from './craftPanel';

/** DOM を 作らずに えらびの 決まりだけを 動かす（focusTile・tileClick は この 物しか 使わない） */
function fakePanel() {
  const log: string[] = [];
  const state = {
    selected_: { craft: 'a', bake: null } as Record<string, string | null>,
    chosen_: { craft: null, bake: null } as Record<string, string | null>,
    hovered_: null as string | null,
    dirty: false,
    d: { isOpen: () => true, onSelect: () => undefined, toPress: () => void log.push('toPress') },
    tileEls: new Map(),
    stationOf: () => 'craft',
    views: () => ({ craft: ['a', 'b'].map((id) => ({ id, glowing: true, materials: [{ have: 1 }] })), bake: [] }),
    currentRecipe: (id: string) => id,
    click: (id: string) => (log.push(`make:${id}`), { ok: true, reason: null }),
    sync: () => undefined,
    paintDetail: () => undefined,
  };
  const call = (name: 'focusTile' | 'tileClick', ...args: unknown[]): unknown => (CraftPanel.prototype[name] as (...a: unknown[]) => unknown).apply(state, args);
  return { state, log, focus: (id: string) => call('focusTile', id), press: (id: string, direct?: boolean) => call('tileClick', id, direct) };
}

describe('レシピの マスは コントローラーの 十字で 動ける', () => {
  it('makeTile が data-menu-item と tabIndex 0 を つける（もちものの マスと おなじ）', () => {
    const src = readFileSync(new URL('./craftPanel.tiles.ts', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf('export function makeTile'), src.indexOf('export function paintTile'));
    expect(body).toContain("root.classList.add('cp-tile')");
    expect(body).toContain("root.dataset.menuItem = ''");
    expect(body).toContain('root.tabIndex = 0');
  });

  it('マスに フォーカスが 来たら focus(id) で えらびと せつめいを 切りかえる（のこった マウスの hovered_ に まけない）。blur では 消さない', () => {
    const src = readFileSync(new URL('./craftPanel.ts', import.meta.url), 'utf8');
    const tiles = readFileSync(new URL('./craftPanel.tiles.ts', import.meta.url), 'utf8');
    const body = tiles.slice(tiles.indexOf('export function makeTile'), tiles.indexOf('export function paintTile'));
    expect(body).toContain("root.addEventListener('focus', () => on.focus(r.id))");
    // コントローラーの きめる（el.click()）は detail が 0。マウスの クリックは 1 以上
    expect(body).toContain('on.click(r.id, ev.detail === 0)');
    // マウス・十字・B の いちばん 最後が かつ: mouseenter / focus は どちらも hovered_ を 上書きし、mouseleave は 自分の マスの ときだけ 消す
    expect(body).toContain("root.addEventListener('mouseenter', () => on.hover(r.id))");
    expect(body).toContain("root.addEventListener('mouseleave', () => on.leave(r.id))");
    expect(src.slice(src.indexOf('private makeTile'), src.indexOf('// ---- 状態'))).toContain('if (this.hovered_ === id) this.hover(null)');
    expect(src.slice(src.indexOf('tileClick(id: string, direct = false): TileClickResult'), src.indexOf('detailPress(): CraftClickResult'))).toContain('this.hovered_ = id');
    expect(body).not.toContain("'blur'");
    expect(body).not.toContain("'focusout'");
  });

  it('せつめい パネルの 中の ボタン・えらべる 燃料チップは 十字で 動ける（menuItems に 入る）', () => {
    const src = readFileSync(new URL('./craftPanel.detail.ts', import.meta.url), 'utf8');
    expect(src).toContain("createButton({ text: 'つくる'");
    expect(src).toContain("createButton({ text: '' })"); // ページ送りの ▲
    const fuel = src.slice(src.indexOf("chip.classList.add('cp-fuelchip')"));
    expect(fuel.slice(0, 600)).toContain("chip.dataset.menuItem = ''");
    expect(fuel.slice(0, 600)).toContain('chip.tabIndex = 0');
  });
});

describe('十字の えらびと きめる（yuzu 2026-12-26）', () => {
  it('十字で マスに 来ると えらびも せつめいも その マスに うつる（まだ 作らない）', () => {
    const p = fakePanel();
    p.focus('b');
    expect(p.state.selected_.craft).toBe('b');
    expect(p.state.hovered_).toBe('b');
    expect(p.log).toEqual([]);
  });

  it('コントローラーの きめるは マスでは 作らず「つくる」ボタンへ えらびを 移す（何回 押しても）', () => {
    const p = fakePanel();
    p.focus('b');
    expect(p.press('b', true)).toMatchObject({ action: 'select', ok: true });
    expect(p.press('b', true)).toMatchObject({ action: 'select', ok: true });
    expect(p.log).toEqual(['toPress', 'toPress']);
  });

  it('1P の マウスは 1 回目の クリックは えらぶだけ（クリックで フォーカスが 先に 来ても）', () => {
    const p = fakePanel();
    p.focus('b');
    expect(p.press('b', false)).toMatchObject({ action: 'select', ok: true });
    expect(p.log).toEqual([]);
    expect(p.press('b', false)).toMatchObject({ action: 'make' });
    expect(p.log).toEqual(['make:b']);
  });
});
