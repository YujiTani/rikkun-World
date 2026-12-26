import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { halfBounds, padTipTarget, placeBeside, type TipBox } from './padTip';
import { InventoryScreen } from './inventoryScreen';

const css = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8');
const covers = (p: { x: number; y: number }, w: number, h: number, a: TipBox): boolean => p.x < a.r && p.x + w > a.l && p.y < a.b && p.y + h > a.t;

describe('説明ポップアップの 置き場', () => {
  it('半分から はみ出さず、えらんだ マスに かぶらない', () => {
    for (const who of [1, 2] as const) {
      const b = halfBounds(who, 1024, 700);
      for (const x of [b.l, b.l + 200, b.r - 48]) {
        for (const y of [100, 350, 640]) {
          const a = { l: x, t: y, r: x + 48, b: y + 48 };
          const p = placeBeside(a, 240, 220, b);
          expect(p.x).toBeGreaterThanOrEqual(b.l);
          expect(p.x + 240).toBeLessThanOrEqual(b.r);
          expect(p.y + 220).toBeLessThanOrEqual(b.b);
          expect(covers(p, 240, 220, a)).toBe(false);
          expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        }
      }
    }
  });
  it('対象: マス・そうび・たんす。2 人用の つくる／やく の ページは 出さない', () => {
    expect(padTipTarget('slot:3', false)).toBe(3);
    expect(padTipTarget('equip:head', false)).toBe('head');
    expect(padTipTarget('tansu:5', false)).toBe('tansu:5');
    expect(padTipTarget('tile:a', false)).toBe('card:a');
    expect(padTipTarget('tile:a', true)).toBeNull();
    expect(padTipTarget('tab:items', false)).toBeNull();
  });
  it('2P: PadNav の えらびで 出る', () => {
    const el = { classList: { contains: (c: string) => c === 'inv-slot' }, dataset: { index: '2' } };
    const hover = vi.fn();
    const state = { tooltip: { hover }, padNow: () => true, padFocusEl: () => el, layoutNow: 'duo', pageNow: 'items', padTipKey: null };
    (InventoryScreen.prototype as unknown as { syncPadTip(this: unknown): void }).syncPadTip.call(state);
    expect(hover).toHaveBeenCalledWith(2, el);
  });
});

describe('手に 持った 物の 札は にじまない', () => {
  it('ふちの 影を 受けつがず、translateX(-50%) を 使わない', () => {
    const src = css('./inventoryScreen.css');
    expect(src).toMatch(/\.inv-cursor-name,\s*\.inv-cursor-name rt \{\s*text-shadow: none;/);
    expect(src.slice(src.indexOf('.inv-cursor-name {'), src.indexOf('.inv-cursor-name,'))).not.toContain('translateX(-50%);\n');
  });
  it('位置は 整数 px に 丸める', () => {
    expect(css('./inventoryCursor.ts')).toContain('translate(${Math.round(x)}px, ${Math.round(y)}px)');
    expect(css('./inventoryDuo.ts')).toContain('this.x = Math.round(');
    expect(css('./tooltip.ts')).toContain('translate(${Math.round(x)}px, ${Math.round(y)}px)');
  });
});
