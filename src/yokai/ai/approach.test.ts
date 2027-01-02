import { describe, expect, it } from 'vitest';
import { YOKAI_IDS } from '../../content/yokai/ids';
import { YOKAI_DEFS } from '../../content/yokai/registry';

/** 追いかけ方の 表の そろい（#529）: まっすぐ 来る 妖怪（泳ぐ・飛ぶ・回りこむ いがい）は approach を 書く */
describe('追いかけ方の 表', () => {
  it.each([...YOKAI_IDS])('%s', (kind) => {
    const { approach: a, traits, moves, strikes } = YOKAI_DEFS[kind];
    const straight = !traits?.swims && !traits?.soars && !traits?.circles;
    expect(a !== undefined).toBe(straight);
    if (!a) return;
    // 攻撃の えらび方は、わざの 表（moves・strikes）か attack の どちらか 一方
    expect(a.attack !== undefined).toBe(moves === undefined && strikes === undefined);
    if (a.retreat) {
      expect(a.retreat.until).toBeGreaterThanOrEqual(a.retreat.below);
      expect(a.hold).toBeGreaterThanOrEqual(a.retreat.until);
    }
  });
});
