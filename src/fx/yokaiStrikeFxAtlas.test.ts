/** #529: わざの エフェクトの ドット絵（ひび・星）。絵に する 前の 数だけ 見る */
import { describe, expect, it } from 'vitest';
import { CRACK_FRAMES, DECAL_DOTS, STAR_FRAMES, crackDots, starDots } from './yokaiStrikeFxAtlas';

const far = (rows: Uint8Array): number => {
  let max = 0;
  rows.forEach((v, i) => {
    if (v) max = Math.max(max, Math.hypot((i % DECAL_DOTS) + 0.5 - DECAL_DOTS / 2, Math.floor(i / DECAL_DOTS) + 0.5 - DECAL_DOTS / 2));
  });
  return max;
};
const filled = (rows: Uint8Array): number => rows.reduce((n, v) => n + (v ? 1 : 0), 0);

describe('ひびの 絵', () => {
  it('外へ のび、丸（当たる 半径）から 出ない。さいごは 細く きれぎれ', () => {
    const f = Array.from({ length: CRACK_FRAMES }, (_, i) => crackDots(i));
    expect(far(f[0]!)).toBeLessThan(far(f[1]!));
    expect(far(f[1]!)).toBeLessThan(far(f[2]!));
    for (const rows of f) expect(far(rows)).toBeLessThanOrEqual(DECAL_DOTS / 2);
    expect(far(f[2]!)).toBeGreaterThan(DECAL_DOTS / 2 - 4);
    expect(filled(f[CRACK_FRAMES - 1]!)).toBeLessThan(filled(f[2]!) * 0.8);
  });
});

describe('星の 絵', () => {
  it('はじめは まん中まで 光り、消える コマは まん中が ぬける', () => {
    const mid = (DECAL_DOTS / 2) * DECAL_DOTS + DECAL_DOTS / 2;
    expect(starDots(0)[mid]).toBeGreaterThan(0);
    expect(starDots(STAR_FRAMES - 1)[mid]).toBe(0);
    for (let i = 0; i < STAR_FRAMES; i++) expect(far(starDots(i))).toBeLessThanOrEqual(DECAL_DOTS / 2);
  });
});
