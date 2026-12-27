// WORLD-1 AC10・AC11: 数える 時・撮れる 画面
import { describe, expect, it } from 'vitest';
import { canShoot, countsAsPlay, type ShotScreen } from './playGate';

describe('AC10 遊んだ 時間に 数える', () => {
  it('案内画面・本・じゅんびちゅうは 数えない', () => {
    expect(countsAsPlay(true, false, false)).toBe(true);
    expect(countsAsPlay(false, false, false)).toBe(false);
    expect(countsAsPlay(true, true, false)).toBe(false);
    expect(countsAsPlay(true, false, true)).toBe(false);
  });
});

describe('AC11 撮れる 画面', () => {
  const play: ShotScreen = { worldReady: true, mode: 'play', panel1: false, panel2: false, bookOpen: false, houseFrozen: false, dead: false, p2Down: false };
  it('遊びの 画面は 撮れる', () => expect(canShoot(play)).toBe(true));
  it.each([
    { worldReady: false },
    { mode: 'inventory' },
    { mode: 'guide' },
    { panel1: true },
    { panel2: true },
    { bookOpen: true },
    { houseFrozen: true },
    { dead: true },
    { p2Down: true },
  ] satisfies Partial<ShotScreen>[])('%o は 待つ', (o) => expect(canShoot({ ...play, ...o })).toBe(false));
});
