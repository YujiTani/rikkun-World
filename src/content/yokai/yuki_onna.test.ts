import { describe, expect, it } from 'vitest';
import type { YokaiKind } from '../../contracts';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import { damaForAchievement } from '../../dama/achieveDama';
import { LEVEL_DEFAULTS } from '../../level/config';
import { MARK_KINDS } from '../../ui/medalArt';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { EVERYWHERE_SPAWN } from '../../yokai/everywhere';
import { buildNickMarks } from '../../yokai/nickMarks';
import { STRENGTH_LEVELS, YOKAI_STATS, yokaiMoveAttack, yokaiStats, yokaiStrength } from '../../yokai/stats';
import { YOKAI_DEFS } from './registry';

/** YUKI-1 PR2（docs/design/YUKI-1.md §4.1・§4.7）: AC1・AC2（表の 値）・AC39 の ゆきおんな */

const KIND = 'yuki_onna' as YokaiKind;
const TITLES = ['none', 'oyabun', 'taisho', 'nushi'] as const;

describe('AC1: ゆきおんなの 強さ', () => {
  it('名前・体力 16・攻撃力 3・経験値 18・速さ 1.6・強さ 6', () => {
    expect(YOKAI_DEFS[KIND].name).toBe('ゆきおんな');
    expect(yokaiStrength(KIND)).toMatchObject({ hp: 16, attack: 3, xp: 18, strength: 6 });
    expect(YOKAI_STATS[KIND].speed).toBe(1.6);
    expect(LEVEL_DEFAULTS.xp[KIND]).toBe(18);
  });
  it('§4.7 の 表: 二つ名ごとの 体力・攻撃力・経験値・速さ（M = 1）', () => {
    const got = TITLES.map((t) => {
      const s = yokaiStrength(KIND, 1, t);
      return [s.hp, s.attack, s.xp, Math.round(yokaiStats(KIND, t).speed * 100) / 100];
    });
    expect(got).toEqual([
      [16, 3, 18, 1.6],
      [24, 3, 36, 1.6],
      [32, 4, 54, 1.76],
      [48, 5, 90, 1.92],
    ]);
  });
  it('M ごとの 攻撃力は 3 つの わざとも 同じ。上限 6・ヌシ 8 は つよさ 3 つの どれでも こえない', () => {
    const table = [
      [1, [3, 4, 5]],
      [1.5, [4, 5, 6]],
      [2.25, [5, 6, 7]],
      [3, [6, 6, 8]],
    ] as const;
    for (const [m, want] of table) {
      for (const t of TITLES) {
        const col = t === 'taisho' ? 1 : t === 'nushi' ? 2 : 0;
        expect(yokaiStrength(KIND, m, t).attack, `M${m} ${t}`).toBe(want[col]);
        for (const move of ['breath', 'icicle', 'freeze'] as const) expect(yokaiMoveAttack(KIND, move as never, m, t), `${move} M${m} ${t}`).toBe(want[col]);
        for (const lv of STRENGTH_LEVELS) expect(yokaiStrength(KIND, m, t, lv).attack).toBeLessThanOrEqual(t === 'nushi' ? 8 : 6);
      }
    }
  });
});

describe('AC2: ゆきおんなの 表', () => {
  it('わざの 表（§3.2・§4.4）。壁を のぞく 合図は 54 以上・隙は 120', () => {
    expect(YOKAI_DEFS[KIND].moves).toEqual({
      breath: { windup: 54, active: 60, recover: 120, attack: 3, range: { min: 0, max: 5 }, hitStep: 55, length: 5, halfAngleDeg: 20, extendSteps: 18 },
      icicle: { windup: 66, active: 18, recover: 120, attack: 3, range: { min: 0, max: 10 }, hitStep: 76, shadowStep: 6, fallSteps: [76, 80, 84], radius: 0.6, spread: 2, headroom: 4 },
      freeze: { windup: 94, active: 38, recover: 120, attack: 3, range: { min: 0, max: 3 }, hitStep: 94, radius: 3, maxDy: 2, againSteps: 480 },
    });
  });
  it('体・感知・次の 攻撃まで・自動では 出さない', () => {
    const d = YOKAI_DEFS[KIND];
    expect(d.ai).toMatchObject({ radius: 0.35, height: 1.5, stepUp: 1, flies: false });
    expect(d.sense).toEqual({ sight: 18, giveUp: 24, shinobi: true });
    expect(d.cooldownSteps).toEqual({ min: 36, max: 60 });
    expect(d.attackCap).toEqual({ normal: 6, nushi: 8 });
    expect(d.basis).toMatchObject({ ranged: true });
    expect(d.basis.projectile ?? false).toBe(false);
    expect(d.country.base).toBe(0);
    for (const r of COUNTRY_TABLE) expect(r.yokai[KIND] ?? 0, r.kind).toBe(0);
    expect(EVERYWHERE_SPAWN.weights[KIND] ?? 0).toBe(0);
    expect(d.drops).toEqual([]);
  });
});

describe('AC39: ゆきおんなの 図鑑まわり', () => {
  it('色ちがい・はちまき・かんむり・メダル・「たおした」実績', () => {
    for (const stage of [2, 3] as const) expect(Object.keys(YOKAI_DEFS[KIND].colors[stage]).length, `段階 ${stage}`).toBeGreaterThan(0);
    expect(buildNickMarks(KIND, 'taisho')?.kind).toBe('hachimaki');
    expect(buildNickMarks(KIND, 'nushi')?.kind).toBe('crown');
    expect(MARK_KINDS as readonly string[]).toContain(KIND);
    const of = (k: string) => ACHIEVEMENT_DEFS.filter((d) => d.series === `defeat.${k}`);
    const mine = of(KIND);
    const tako = of('tako_hachimaki');
    expect(mine.map((d) => d.goal)).toEqual(tako.map((d) => d.goal));
    expect(mine.map((d) => damaForAchievement(d.id))).toEqual(tako.map((d) => damaForAchievement(d.id)));
  });
});
