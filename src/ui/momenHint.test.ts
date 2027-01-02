import { describe, expect, it } from 'vitest';

/** MOMEN-1 PR 2（AC72・§3.4）: 「たこを あげる」の 手がかり。`ui/momenHint.ts` の `momenKiteHint`（約束「PR 2」） */
interface In {
  /** 昼の 子までの よこの きょり（いなければ null） */
  dist: number | null;
  night: boolean;
  flying: boolean;
  hasFriend: boolean;
  kite: 'hand' | 'hotbar' | 'none';
}
interface Out {
  bubble: boolean;
  button: boolean;
  slot: boolean;
}
const NONE: Out = { bubble: false, button: false, slot: false };
const BASE: In = { dist: 12, night: false, flying: false, hasFriend: false, kite: 'none' };

async function hint(change: Partial<In>): Promise<Out> {
  const path = './momenHint';
  const m = (await import(/* @vite-ignore */ path)) as { momenKiteHint(i: In): Out };
  return m.momenKiteHint({ ...BASE, ...change });
}

describe('AC72: たこの 手がかり', () => {
  it.each([
    ['手に 持つ', 'hand', { bubble: true, button: true, slot: false }],
    ['持ち物の 列に ある', 'hotbar', { bubble: true, button: false, slot: true }],
    ['持って いない', 'none', { bubble: true, button: false, slot: false }],
  ] as const)('%s', async (_n, kite, out) => {
    expect(await hint({ kite })).toEqual(out);
  });

  it.each([
    ['たこを あげて いる', { flying: true }],
    ['友だちが いる', { hasFriend: true }],
    ['13 ブロック', { dist: 13 }],
    ['昼の 子が いない', { dist: null }],
    ['夜', { night: true }],
  ] as const)('%s では 出ない', async (_n, change) => {
    expect(await hint({ kite: 'hand', ...change })).toEqual(NONE);
  });
});
