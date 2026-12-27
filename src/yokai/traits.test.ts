import { describe, expect, it } from 'vitest';
import { CIRCLING_YOKAI_IDS, YOKAI_IDS } from '../content/yokai/ids';
import { YOKAI_DEFS } from '../content/yokai/registry';
import { KIND_TRAITS, isCircler } from './traits';

/** 回りこむ 妖怪は 一覧（ids.ts）・印（traits.circles）・わざと 当たりの 箱（circle）の 3 つが そろう（NOPPERA-1） */
describe('回りこむ 妖怪の そろい', () => {
  it.each([...YOKAI_IDS])('%s', (kind) => {
    const listed = (CIRCLING_YOKAI_IDS as readonly string[]).includes(kind);
    expect(isCircler(kind)).toBe(listed);
    expect(KIND_TRAITS[kind].circles).toBe(listed);
    expect(YOKAI_DEFS[kind].circle !== undefined).toBe(listed);
  });
});
