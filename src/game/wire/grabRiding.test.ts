import { describe, expect, it } from 'vitest';
import { grabAllowedFor } from './grab';

/** MOMEN-1 §4.6: 乗っている 人は つかまれない（乗る 前に 始まった 急降下でも） */
describe('まきつきの 許し', () => {
  const deps = (stage: 'fly' | 'off' | null) => ({
    shared: { yokaiManager: { momenRide: () => (stage ? { stage } : null) } as never, gashaCarried: () => false },
    body: { onRope: () => false, motion: { hoverY: null } },
    down: () => false,
  });
  it('乗っている 人は false。降りたら true', () => {
    expect(grabAllowedFor(1, deps('fly'), () => false)).toBe(false);
    expect(grabAllowedFor(2, deps('fly'), () => false)).toBe(false);
    expect(grabAllowedFor(1, deps('off'), () => false)).toBe(true);
    expect(grabAllowedFor(1, deps(null), () => false)).toBe(true);
  });
});
