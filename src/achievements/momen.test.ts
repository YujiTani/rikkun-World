import { describe, expect, it } from 'vitest';
import { M6_SETTING_DEFAULTS } from '../contracts';
import { damaForAchievement } from '../dama/achieveDama';
import { AchievementSystem } from './AchievementSystem';
import { ACHIEVEMENT_DEFS } from './defs';

/** MOMEN-1 PR 2（AC51・§4.11）: 実績「いったんもめんと なかよし」。5 ダマ */
const ID = 'momen.friend.1';

describe('いったんもめんと なかよし', () => {
  it('1 段だけ・名前・記録 momenFriend・5 ダマ', () => {
    const d = ACHIEVEMENT_DEFS.filter((x) => x.series === 'momen.friend');
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ id: ID, stat: 'momenFriend', goal: 1, name: 'いったんもめんと なかよし' });
    expect(damaForAchievement(ID)).toBe(5);
  });

  it('feedMomenFriend で 1 回だけ つく（2 人目でも もう つかない）', () => {
    const s = new AchievementSystem(() => ({ ...M6_SETTING_DEFAULTS, achieveCooldown: 0, achieveCooldownEarly: 0 })) as AchievementSystem & { feedMomenFriend?(): void };
    expect(s.feedMomenFriend, 'feedMomenFriend が ある').toBeDefined();
    const got = () => s.list().filter((x) => x.id === ID && x.unlocked).length;
    expect(got()).toBe(0);
    s.feedMomenFriend!();
    expect(got()).toBe(1);
    s.feedMomenFriend!();
    expect(got()).toBe(1);
  });
});
