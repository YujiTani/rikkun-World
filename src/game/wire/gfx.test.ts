import { describe, expect, it, vi } from 'vitest';
import { wireGfx } from './gfx';

describe('PERF-DUO-1 D: せってい で 値を 変えたら 世界を 描きなおす', () => {
  it('どこまで みえるか・おもさ を 押すと、値を 入れた あとで redrawWorld', () => {
    const config = { viewDist: 80, microRadius: 12, paint: 1 };
    const seen: number[] = [];
    const redrawWorld = vi.fn(() => void seen.push(config.viewDist));
    const game = { redrawWorld, setResolution: () => {}, setAutoRes: () => {}, setResScaleGate: () => {} };
    const port = wireGfx({
      game,
      renderer: { config },
      store: null,
      weighted: { view: 80, ring: 2, res: 1.5, paint: 1, autoRes: false, shadowAllowed: false },
      weight: 'light',
      search: '',
      clock: 'real',
      worldReady: () => true,
      setShadow: () => {},
      shadowOn: () => false,
    } as unknown as Parameters<typeof wireGfx>[0]);
    port.setView(32);
    expect(seen).toEqual([32]);
    port.setWeight('min');
    expect(seen).toEqual([32, 48]);
  });
});
