import { describe, expect, it } from 'vitest';

/** MOMEN-1 PR 3（AC73・§3.4）: 乗る 手がかりと 操作の絵の 決まり。約束は docs/tickets/MOMEN-1-contract.md「PR 3」 */
const files = import.meta.glob<Record<string, unknown>>('./momenRideHint.ts', { eager: true });
function part(name: string): (i: Record<string, unknown>) => any {
  const f = files['./momenRideHint.ts']?.[name];
  expect(f, `momenRideHint.ts の ${name}`).toBeDefined();
  return f as (i: Record<string, unknown>) => any;
}

const base = { pinned: true, aimed: true, dist: 3, gauge: 7200, minGauge: 7200, pad: false };

describe('AC73: 乗る 手がかり', () => {
  const hint = (o: Partial<typeof base>) => part('momenRideHint')({ ...base, ...o });

  it('固定の 間だけ 出る。ねらって 乗れる 時だけ はっきり', () => {
    expect(hint({})).toEqual({ show: true, strong: true, icon: 'ride', button: 'mouse' });
    expect(hint({ pinned: false }).show).toBe(false);
    expect(hint({ aimed: false })).toMatchObject({ show: true, strong: false, icon: 'ride' });
    expect(hint({ dist: 5 })).toMatchObject({ show: true, strong: false });
  });

  it('ゲージが 足りないと ねむい目。パッドは L2', () => {
    expect(hint({ gauge: 7199 })).toMatchObject({ show: true, strong: false, icon: 'sleepy' });
    expect(hint({ pad: true }).button).toBe('l2');
  });
});

describe('操作の絵（はじめの 3 回・300 ステップ）', () => {
  const fly = (o: Record<string, unknown>) => part('momenFlyHint')({ seat: 'front', rides: 1, step: 0, pad: false, ...o });

  it('前の 人に うえ・した・おりる。使っている 機械の 絵', () => {
    expect(fly({})).toEqual({ items: ['up', 'down', 'off'], device: 'key' });
    expect(fly({ rides: 3, step: 299, pad: true })).toEqual({ items: ['up', 'down', 'off'], device: 'pad' });
  });

  it.each([{ step: 300 }, { rides: 4 }, { seat: 'back' }])('%j は 出ない', (o) => {
    expect(fly(o)).toBeNull();
  });
});
