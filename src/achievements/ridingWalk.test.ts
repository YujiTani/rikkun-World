import { describe, expect, it } from 'vitest';
import { M6_SETTING_DEFAULTS } from '../contracts';
import { AchievementSystem, type StepContext } from './AchievementSystem';

/** MOMEN-1: 乗って 飛んだ 分（と 降りる ぴょん）は 「あるいた」「ジャンプ」に 数えない */
const ctx = (o: Partial<StepContext>): StepContext => ({
  tick: 0, day: 0, mode: 'play', screenSteps: 1, position: { x: 0, y: 10, z: 0 }, velocityY: 0, onGround: true, inWater: false, dead: false, yokai: [], level: 1, armor: [null, null, null, null], regions: null, ...o,
});

describe('乗っている 間の 実績', () => {
  it('飛んだ 距離は あるいた に 入らない。降りたら 数える', () => {
    const a = new AchievementSystem(() => M6_SETTING_DEFAULTS);
    let x = 0;
    const go = (n: number, riding: boolean) => {
      for (let i = 0; i < n; i++) a.update(ctx({ position: { x: (x += 0.5), y: 10, z: 0 }, riding }));
    };
    a.update(ctx({}));
    go(20, true);
    a.update(ctx({ position: { x, y: 11, z: 0 }, riding: true, onGround: false, velocityY: 3 }));
    expect(a.stats()['walk'] ?? 0).toBe(0);
    expect(a.stats()['jump'] ?? 0).toBe(0);
    a.update(ctx({ position: { x, y: 10, z: 0 } }));
    go(20, false);
    expect(a.stats()['walk']).toBe(10);
  });
});
