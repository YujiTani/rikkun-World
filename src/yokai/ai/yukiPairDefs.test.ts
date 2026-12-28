import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import { damaForAchievement } from '../../dama/achieveDama';
import { YOKAI_DEFS } from '../../content/yokai/registry';

/** YUKI-1 PR3（§4.8・§4.10）: ようかいダマの 表と 実績「ゆきの ふたり」 */
describe('ゆきの 2 人の 表', () => {
  it('ようかいダマは 2 人とも 3〜7', () => {
    for (const k of ['yuki_jijii', 'yuki_onna']) expect((YOKAI_DEFS as Record<string, { dama?: unknown } | undefined>)[k]?.dama, k).toEqual({ min: 3, max: 7 });
  });
  it('実績「ゆきの ふたり」: 1 段・ようかいダマの 表に ある', () => {
    const mine = ACHIEVEMENT_DEFS.filter((d) => d.series === 'yuki.pair');
    expect(mine.map((d) => [d.id, d.goal, d.stat])).toEqual([['yuki.pair.1', 1, 'yukiPair']]);
    expect(mine[0]!.name.replace(/<[^>]+>/g, '')).toContain('ゆきの ふたり');
    expect(damaForAchievement('yuki.pair.1')).toBeGreaterThan(0);
  });
});
