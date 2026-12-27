import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import { damaForAchievement } from '../../dama/achieveDama';
import { LEVEL_DEFAULTS } from '../../level/config';
import { MARK_KINDS } from '../../ui/medalArt';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { EVERYWHERE_SPAWN } from '../../yokai/everywhere';
import { buildNickMarks } from '../../yokai/nickMarks';
import { STRENGTH_LEVELS, STRENGTH_MUL, YOKAI_STATS, yokaiMoveAttack, yokaiStats, yokaiStrength } from '../../yokai/stats';
import { YOKAI_DEFS } from './registry';

/** YUKI-1 PR1（docs/design/YUKI-1.md §4.1・§4.7）: AC1・AC2（表の 値）・AC39 の ゆきじじい */

const KIND = 'yuki_jijii' as const;
const TITLES = ['none', 'oyabun', 'taisho', 'nushi'] as const;

describe('AC1: 強さ', () => {
  it('名前・体力 24・攻撃力 3（杖 4）・経験値 27・速さ 1.2・強さ 9', () => {
    expect(YOKAI_DEFS[KIND].name).toBe('ゆきじじい');
    expect(yokaiStrength(KIND)).toMatchObject({ hp: 24, attack: 3, xp: 27, strength: 9 });
    expect(yokaiMoveAttack(KIND, 'staff')).toBe(4);
    expect(yokaiMoveAttack(KIND, 'snowball')).toBe(3);
    expect(YOKAI_STATS[KIND].speed).toBe(1.2);
    expect(LEVEL_DEFAULTS.xp[KIND]).toBe(27);
  });
  it('§4.7 の 表: 二つ名ごとの 体力・攻撃力・経験値・速さ（M = 1）', () => {
    const got = TITLES.map((t) => {
      const s = yokaiStrength(KIND, 1, t);
      return [s.hp, s.attack, yokaiMoveAttack(KIND, 'staff', 1, t), s.xp, Math.round(yokaiStats(KIND, t).speed * 100) / 100];
    });
    expect(got).toEqual([
      [24, 3, 4, 27, 1.2],
      [36, 3, 4, 54, 1.2],
      [48, 4, 5, 81, 1.32],
      [72, 5, 6, 135, 1.44],
    ]);
  });
  it('§4.7 の 表: M ごとの 攻撃力（上限 6・ヌシ 8 で 止まる）', () => {
    // [M, 3 の わざ（なし・おやぶん / たいしょう / ヌシ）, 杖（同じ 並び）]
    const table = [
      [1, [3, 4, 5], [4, 5, 6]],
      [1.5, [4, 5, 6], [5, 6, 7]],
      [2.25, [5, 6, 7], [6, 6, 8]],
      [3, [6, 6, 8], [6, 6, 8]],
    ] as const;
    for (const [m, three, staff] of table) {
      TITLES.forEach((t) => {
        const col = t === 'taisho' ? 1 : t === 'nushi' ? 2 : 0;
        expect(yokaiStrength(KIND, m, t).attack, `M${m} ${t}`).toBe(three[col]);
        expect(yokaiMoveAttack(KIND, 'snowball', m, t), `M${m} ${t} 雪玉`).toBe(three[col]);
        expect(yokaiMoveAttack(KIND, 'staff', m, t), `M${m} ${t} 杖`).toBe(staff[col]);
      });
    }
  });
  it('つよさ 3 つの どれでも 上限（二つ名なし・おやぶん・たいしょう 6、ヌシ 8）を こえない', () => {
    expect(STRENGTH_LEVELS.length).toBe(Object.keys(STRENGTH_MUL).length);
    for (const lv of STRENGTH_LEVELS) {
      for (const m of [1, 1.5, 2.25, 3]) {
        for (const t of TITLES) {
          const cap = t === 'nushi' ? 8 : 6;
          expect(yokaiStrength(KIND, m, t, lv).attack).toBeLessThanOrEqual(cap);
          for (const move of ['staff', 'snowball'] as const) expect(yokaiMoveAttack(KIND, move, m, t, lv)).toBeLessThanOrEqual(cap);
        }
      }
    }
  });
  it('BALANCE の 例外は §4.1 の 太字だけ: すで 24 回・杖で 5 回。ヌシでも 4 回・速さ 2.0 以下・攻撃力は ひかえめ', () => {
    expect(yokaiStrength(KIND).hp).toBe(24);
    expect(Math.ceil(20 / yokaiStrength(KIND).attack)).toBe(7);
    expect(Math.ceil(20 / yokaiMoveAttack(KIND, 'staff'))).toBe(5);
    expect(Math.ceil(20 / yokaiStrength(KIND, 1, 'nushi').attack)).toBeGreaterThanOrEqual(4);
    expect(Math.ceil(20 / yokaiMoveAttack(KIND, 'staff', 1, 'nushi'))).toBeGreaterThanOrEqual(4);
    for (const t of TITLES) expect(yokaiStats(KIND, t).speed).toBeLessThanOrEqual(2);
    expect(YOKAI_STATS[KIND].hitSeconds).toBeGreaterThanOrEqual(0.5);
  });
});

describe('AC2: わざの 表', () => {
  it('合図・攻撃・隙・当たる ステップ・届く 所（§3.2・§4.4）', () => {
    expect(YOKAI_DEFS[KIND].moves).toEqual({
      staff: { windup: 60, active: 12, recover: 120, attack: 4, range: { min: 0, max: 2.2 }, hitStep: 60, forward: 2.4, width: 1.2 },
      snowball: { windup: 63, active: 9, recover: 120, attack: 3, range: { min: 3, max: 10 }, hitStep: 63, aimLockStep: 42, speed: 7, distance: 10, size: 1.0, releaseHeight: 1.2, releaseForward: 0.6 },
      wall: { windup: 30, active: 12, recover: 60, hitStep: 30 },
    });
    const m = YOKAI_DEFS[KIND].moves!;
    for (const [name, v] of Object.entries(m)) {
      if (name === 'wall') continue;
      expect(v.windup, name).toBeGreaterThanOrEqual(54);
      expect(v.recover, name).toBeGreaterThanOrEqual(120);
    }
  });
  it('体の 当たり・感知・次の 攻撃まで（§4.1）', () => {
    const d = YOKAI_DEFS[KIND];
    expect(d.ai).toMatchObject({ radius: 0.6, height: 1.8, stepUp: 1, flies: false });
    expect(d.sense).toEqual({ sight: 18, giveUp: 24, shinobi: true });
    expect(d.motion.avoidsWater).toBe(true);
    expect(d.cooldownSteps).toEqual({ min: 36, max: 60 });
    expect(d.attackCap).toEqual({ normal: 6, nushi: 8 });
    expect(d.basis.ranged).toBe(true);
    expect(d.basis.projectile ?? false).toBe(false);
  });
});

describe('PR1 では 自動で 出さない（§7）', () => {
  it('国の 土台は 0・国の表にも どこの国でも の 表にも ない', () => {
    expect(YOKAI_DEFS[KIND].country.base).toBe(0);
    for (const r of COUNTRY_TABLE) expect(r.yokai[KIND] ?? 0, r.kind).toBe(0);
    expect(EVERYWHERE_SPAWN.weights[KIND] ?? 0).toBe(0);
    expect(YOKAI_DEFS[KIND].drops).toEqual([]);
  });
});

describe('AC39: 図鑑まわり', () => {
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
    expect(mine[0]!.name).toContain('ゆきじじい');
  });
});
