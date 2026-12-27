import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import { damaForAchievement } from '../../dama/achieveDama';
import { LEVEL_DEFAULTS } from '../../level/config';
import { MARK_KINDS } from '../../ui/medalArt';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { buildNickMarks } from '../../yokai/nickMarks';
import { YOKAI_STATS, yokaiStats, yokaiStrength } from '../../yokai/stats';
import { YOKAI_DEFS } from './registry';

/** NOPPERA-1 PR1（docs/design/NOPPERA-1.md §4.1・§4.2・§4.5・§4.9）: AC1・2・3・28 の つるつるこぞう */

const KIND = 'noppera_tsurutsuru' as const;
const TITLES = ['none', 'oyabun', 'taisho', 'nushi'] as const;

describe('AC1: 強さ', () => {
  it('名前・体力 8・攻撃力 2・経験値 3・速さ 4.4・強さ 1', () => {
    expect(YOKAI_DEFS[KIND].name).toBe('つるつるこぞう');
    expect(yokaiStrength(KIND)).toMatchObject({ hp: 8, attack: 2, xp: 3, strength: 1 });
    expect(YOKAI_STATS[KIND].speed).toBe(4.4);
    expect(LEVEL_DEFAULTS.xp[KIND]).toBe(3);
  });
  it('合図 0.6 秒・攻撃の合計 2.8 秒・次まで 1.5 秒（合計 ＋ 次まで は 4.8 秒 未満）', () => {
    const s = YOKAI_STATS[KIND];
    expect(s.hitSeconds).toBe(0.6);
    expect(s.attackSeconds).toBe(2.8);
    expect(s.cooldownSeconds).toBe(1.5);
    expect(s.attackSeconds + s.cooldownSeconds).toBeLessThan(4.8);
  });
  it('背の高さ 1.08・体の半分のはば 0.35・気づく 18・あきらめる 24・忍び装束で 半分・水は 苦手・のぼる 1 段', () => {
    const d = YOKAI_DEFS[KIND];
    expect(d.ai).toMatchObject({ height: 1.08, radius: 0.35, stepUp: 1, flies: false });
    expect(d.sense).toEqual({ sight: 18, giveUp: 24, shinobi: true });
    expect(d.motion.avoidsWater).toBe(true);
    expect(d.traits?.circles).toBe(true);
    // 攻撃を 始める 距離・当たる 前の 長さは motion.reach の 1 か所（値は registry.test.ts）。circle には 書かない
    expect(d.circle).toMatchObject({ strike: { kind: 'swipe', width: 1.6 } });
    expect(d.circle).not.toHaveProperty('attackRange');
    expect(d.circle?.strike).not.toHaveProperty('forward');
  });
});

describe('AC2: 二つ名の 数（つるつる 16 こ）', () => {
  it('体力・攻撃力・経験値・速さ。どの 二つ名・M でも 速さは 5.6 未満', () => {
    const got = TITLES.map((t) => {
      const s = yokaiStrength(KIND, 1, t);
      return [s.hp, s.attack, s.xp, Math.round(yokaiStats(KIND, t).speed * 100) / 100];
    });
    expect(got).toEqual([
      [8, 2, 3, 4.4],
      [12, 2, 6, 4.4],
      [16, 3, 9, 4.84],
      [24, 4, 15, 5.28],
    ]);
    for (const t of TITLES) expect(yokaiStats(KIND, t).speed).toBeLessThan(5.6);
  });
});

describe('AC3: 安全のきまりの 例外は 速さだけ', () => {
  it('すで 12 回 以下・やられる 8 回 以上・ヌシでも 4 回 以上・合図 0.5 秒 以上・攻撃力 16 以下', () => {
    expect(yokaiStrength(KIND).hp).toBeLessThanOrEqual(12);
    expect(Math.ceil(20 / yokaiStrength(KIND).attack)).toBeGreaterThanOrEqual(8);
    expect(Math.ceil(20 / yokaiStrength(KIND, 1, 'nushi').attack)).toBeGreaterThanOrEqual(4);
    for (const m of [1, 1.5, 2.25, 3]) for (const t of TITLES) expect(yokaiStrength(KIND, m, t).attack).toBeLessThanOrEqual(16);
    expect(YOKAI_STATS[KIND].speed).toBeGreaterThan(2); // 例外（§4.2）
  });
});

describe('出方・ごほうび・図鑑まわり（AC24・AC28）', () => {
  it('国の 重みの 土台は 0 で、国の表の どの行にも 重みが なく、負の 重みも ない', () => {
    expect(YOKAI_DEFS[KIND].country.base).toBe(0);
    for (const r of COUNTRY_TABLE) {
      expect(r.yokai[KIND] ?? 0, r.kind).toBe(0);
      for (const v of Object.values(r.yokai)) expect(v, r.kind).toBeGreaterThanOrEqual(0);
    }
  });
  it('ドロップに わらじ 100% 1 足（はやてわらじ の 行は registry.test.ts）。ようかいダマは 3〜7', () => {
    expect(YOKAI_DEFS[KIND].drops).toContainEqual({ item: 'waraji', chance: 1, max: 1 });
    expect(YOKAI_DEFS[KIND].dama).toEqual({ min: 3, max: 7 });
  });
  it('色ちがい 段階 2・3 に 色が 1 つ 以上 あり、もとの 色と ちがう', () => {
    for (const stage of [2, 3] as const) {
      const map = Object.entries(YOKAI_DEFS[KIND].colors[stage]);
      expect(map.length, `段階 ${stage}`).toBeGreaterThan(0);
      for (const [from, to] of map) expect(to, `段階 ${stage}`).not.toBe(Number(from));
    }
  });
  it('たいしょうの はちまき・ヌシの かんむりが ある', () => {
    expect(buildNickMarks(KIND, 'taisho')?.kind).toBe('hachimaki');
    expect(buildNickMarks(KIND, 'nushi')?.kind).toBe('crown');
  });
  it('メダルの 絵・「たおした」実績（段と ようかいダマは タコはちまきと 同じ）', () => {
    expect(MARK_KINDS as readonly string[]).toContain(KIND);
    const of = (k: string) => ACHIEVEMENT_DEFS.filter((d) => d.series === `defeat.${k}`);
    const mine = of(KIND);
    const tako = of('tako_hachimaki');
    expect(mine.map((d) => d.goal)).toEqual(tako.map((d) => d.goal));
    expect(mine.map((d) => damaForAchievement(d.id))).toEqual(tako.map((d) => damaForAchievement(d.id)));
    expect(mine[0]!.name).toContain('つるつるこぞう');
  });
});
