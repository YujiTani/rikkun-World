import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import { damaForAchievement } from '../../dama/achieveDama';
import { DamaService } from '../../dama/dama';
import { DAMA } from '../../dama/damaTuning';
import { LEVEL_DEFAULTS } from '../../level/config';
import { MARK_KINDS } from '../../ui/medalArt';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { createYokai } from '../../yokai';
import { applyDollBrightness } from '../../yokai/ai/brightness';
import { buildNickMarks } from '../../yokai/nickMarks';
import { ATTACK_CAP, FEAR_RULES, STRENGTH_LEVELS, YOKAI_NAME, YOKAI_STATS, yokaiStats, yokaiStrength } from '../../yokai/stats';
import { YOKAI_DEFS } from './registry';

/** MOMEN-1 PR1（docs/design/MOMEN-1.md §4.1・§4.3・§4.11、約束は docs/tickets/MOMEN-1-contract.md）: AC1・2・14 */

const KIND = 'ittan_momen' as const;
const TITLES = ['none', 'oyabun', 'taisho', 'nushi'] as const;
const M = [1, 1.5, 2.25, 3] as const;
const def = () => YOKAI_DEFS[KIND];

describe('AC1: 強さ', () => {
  it('名前・体力 16・攻撃力 4・経験値 12・強さ 4。特ちょう 2 つ（×2）で こわさ 2', () => {
    expect(YOKAI_NAME[KIND]).toBe('いったんもめん');
    expect(yokaiStrength(KIND)).toMatchObject({ hp: 16, attack: 4, xp: 12, strength: 4, fear: 2 });
    expect(LEVEL_DEFAULTS.xp[KIND]).toBe(12);
    expect(def().basis).toMatchObject({ target: 4, attack: 4, xp: 12, fromFar: true, outOfReach: true });
    expect(def().basis.projectile ?? false, 'たまを 飛ばす 印は 使わない').toBe(false);
    expect(FEAR_RULES).toMatchObject({ fromFar: 2, outOfReach: 2 });
  });

  it('二つ名 4 つの 体力・攻撃力・経験値（§4.3 の 表）。速さは 全部 5.0', () => {
    const got = TITLES.map((t) => {
      const s = yokaiStrength(KIND, 1, t);
      return [s.hp, s.attack, s.xp, s.speedMul, yokaiStats(KIND, t).speed];
    });
    expect(got).toEqual([
      [16, 4, 12, 1, 5],
      [24, 4, 24, 1, 5],
      [32, 5, 36, 1, 5],
      [48, 6, 60, 1, 5],
    ]);
    expect(def().titleSpeedFixed).toBe(true);
  });

  it('ほかの 妖怪は 前と 同じ（二つ名の 速さの 倍率も かわらない）', () => {
    const want = { karakasa: [8, 2, 3], chochin: [5, 2, 2], nurikabe: [40, 16, 6], rokurokubi: [12, 2, 3], tako_hachimaki: [8, 2, 3], noppera_tsurutsuru: [8, 2, 3] } as const;
    for (const [k, v] of Object.entries(want) as [keyof typeof want, readonly number[]][]) {
      const s = yokaiStrength(k);
      expect([s.hp, s.attack, s.xp], k).toEqual(v);
      expect(yokaiStrength(k, 1, 'nushi').speedMul, k).toBeGreaterThan(1);
    }
    expect(yokaiStrength(KIND, 1, 'nushi').speedMul, '速さを かえないのは 一反木綿だけ').toBe(1);
  });

  it('動き・AI・感知・ドロップ・ダマ・印の 値（約束の 表）', () => {
    const d = def();
    expect(d.motion).toEqual({ hitSeconds: 1.9, attackSeconds: 6, cooldownSeconds: 1, reach: 10, speed: 5, avoidsWater: false });
    expect(d.ai).toMatchObject({ stepUp: 0, radius: 0.5, height: 1.0, flies: true });
    expect(d.sense).toEqual({ sight: 24, giveUp: 32, shinobi: true });
    expect(d.drops).toContainEqual({ item: 'cloth', chance: 0.7, max: 3 });
    expect(d.dama).toEqual({ min: 3, max: 7 });
    expect(d.country.base).toBe(0);
    expect(d.achievement.name).toBe('いったんもめん');
    expect(d.traits).toMatchObject({ soars: true, contactMul: 0 });
  });
});

describe('AC2: 攻撃力の 上限と 安全のきまり', () => {
  it('M 4 つ × つよさ 3 つ でも ふつう〜たいしょう 6・ヌシ 8 を こえない。上限には とどく', () => {
    const cap = def().attackCap!;
    expect(cap).toEqual({ normal: 6, nushi: 8 });
    for (const m of M)
      for (const lv of STRENGTH_LEVELS)
        for (const t of TITLES) expect(yokaiStrength(KIND, m, t, lv).attack, `${m} ${lv} ${t}`).toBeLessThanOrEqual(t === 'nushi' ? cap.nushi : cap.normal);
    expect(yokaiStrength(KIND, 3, 'none', 'hard').attack).toBe(cap.normal);
    expect(yokaiStrength(KIND, 3, 'nushi', 'hard').attack).toBe(cap.nushi);
  });

  it('書かない 妖怪の 上限は 今の ATTACK_CAP の まま', () => {
    expect(ATTACK_CAP).toBe(16);
    expect(yokaiStrength('nurikabe', 3, 'nushi', 'hard').attack).toBe(ATTACK_CAP);
    expect(def().attackCap, '一反木綿は 自分の 上限を 書く').toBeDefined();
  });

  it('例外は 3 つだけ（速さ 2.0 こえ・すで 12 回 こえ・やられるまで 8 回 未満）。ほかの きまりは 守る', () => {
    const s = YOKAI_STATS[KIND];
    const hp = yokaiStrength(KIND).hp;
    expect(s.speed).toBeGreaterThan(2);
    expect(hp, 'すで（1）で たおす 回数').toBe(16);
    expect(Math.ceil(20 / yokaiStrength(KIND).attack), 'やられるまで').toBe(5);
    expect(Math.ceil(20 / yokaiStrength(KIND, 1, 'nushi').attack)).toBeGreaterThanOrEqual(4);
    expect(s.hitSeconds).toBeGreaterThanOrEqual(0.5);
    expect(s.attackSeconds + s.cooldownSeconds).toBeGreaterThanOrEqual(2);
    for (const m of M) for (const t of TITLES) expect(yokaiStrength(KIND, m, t).attack).toBeLessThanOrEqual(ATTACK_CAP);
  });
});

describe('AC14: ようかいダマ 3〜7', () => {
  const dama = (title: (typeof TITLES)[number], n: number): number[] => {
    const s = new DamaService({ joined: () => true }, 11);
    return Array.from({ length: n }, (_, i) => s.fromYokai({ id: i + 1, kind: KIND, title, hit1: true, hit2: false }));
  };
  it('1,000 回で 3〜7 だけが 出て、5 つの 数が すべて 出る', () => {
    const got = dama('none', 1000);
    expect([...new Set(got)].sort()).toEqual([3, 4, 5, 6, 7]);
    for (let v = 3; v <= 7; v++) expect(Math.abs(got.filter((x) => x === v).length / 1000 - 0.2), `${v}`).toBeLessThan(0.05);
  });
  it('二つ名は 今の 表（10・20・40）', () => {
    expect([DAMA.title.oyabun, DAMA.title.taisho, DAMA.title.nushi]).toEqual([10, 20, 40]);
    for (const t of ['oyabun', 'taisho', 'nushi'] as const) expect(dama(t, 3)).toEqual([DAMA.title[t], DAMA.title[t], DAMA.title[t]]);
  });
});

describe('ごほうび・メダルまわり（AC16 の 準備）', () => {
  it('国の表には 足さない（どこの国でも の 表から 出る）', () => {
    expect(def().country.base).toBe(0);
    for (const r of COUNTRY_TABLE) expect(r.yokai[KIND] ?? 0, r.kind).toBe(0);
  });
  it('メダルの 絵・「たおした」実績（段と ようかいダマは タコはちまきと 同じ）・はちまき と かんむり', () => {
    expect(MARK_KINDS as readonly string[]).toContain(KIND);
    const of = (k: string) => ACHIEVEMENT_DEFS.filter((d) => d.series === `defeat.${k}`);
    const mine = of(KIND);
    const tako = of('tako_hachimaki');
    expect(mine.map((d) => d.goal)).toEqual(tako.map((d) => d.goal));
    expect(mine.map((d) => damaForAchievement(d.id))).toEqual(tako.map((d) => damaForAchievement(d.id)));
    expect(mine[0]!.name).toContain('いったんもめん');
    expect(buildNickMarks(KIND, 'taisho')?.kind).toBe('hachimaki');
    expect(buildNickMarks(KIND, 'nushi')?.kind).toBe('crown');
  });
  it('色ちがい 2・3 に 色が 1 つ以上 ある', () => {
    for (const stage of [2, 3] as const) expect(Object.keys(def().colors[stage]).length, `${stage}`).toBeGreaterThan(0);
  });
  it('夜の 布と 目は 暗くしない（glowColors の 色は 暗い 所でも のこる）', () => {
    const glow = def().traits!.glowColors!;
    expect(glow.length).toBeGreaterThan(0);
    const model = createYokai(KIND);
    applyDollBrightness(model, KIND, 0.3, 1);
    const shown = new Set<number>();
    model.root.traverse((o) => {
      const mat = (o as unknown as { material?: { color?: { getHex(): number } } | { color?: { getHex(): number } }[] }).material;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) if (x.color) shown.add(x.color.getHex());
    });
    expect(glow.some((c) => shown.has(c))).toBe(true);
    model.dispose();
  });
});
