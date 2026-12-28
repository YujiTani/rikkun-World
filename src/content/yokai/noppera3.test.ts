import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../../achievements/defs';
import type { YokaiKind, YokaiTitle } from '../../contracts';
import { damaForAchievement } from '../../dama/achieveDama';
import { LEVEL_DEFAULTS } from '../../level/config';
import { MARK_KINDS, markPixels, type MarkKind } from '../../ui/medalArt';
import { COUNTRY_TABLE } from '../../world/gen/countryTable';
import { buildNickMarks } from '../../yokai/nickMarks';
import { STRENGTH_LEVELS, YOKAI_STATS, yokaiStats, yokaiStrength } from '../../yokai/stats';
import { CIRCLING_YOKAI_IDS } from './ids';
import { YOKAI_DEFS } from './registry';

/** NOPPERA-1 PR3（docs/design/NOPPERA-1.md §4.1・§4.2・§4.5・§4.7）: AC1・2・3・28・37。約束は docs/tickets/NOPPERA-1-contract.md「PR3」 */

const TSURU = 'noppera_tsurutsuru' as YokaiKind;
const KAZE = 'noppera_kazekiri' as YokaiKind;
const OOWA = 'noppera_oowaraji' as YokaiKind;
const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const M = [1, 1.5, 2.25, 3];
const def = (k: YokaiKind) => YOKAI_DEFS[k];

/** 二つ名 4 つの [体力, 攻撃力, 経験値, 速さ] */
const table = (k: YokaiKind) =>
  TITLES.map((t) => {
    const s = yokaiStrength(k, 1, t);
    return [s.hp, s.attack, s.xp, Math.round(yokaiStats(k, t).speed * 100) / 100];
  });

describe('AC1: 強さ', () => {
  it.each([
    [KAZE, 'かぜきりこぞう', 10, 4, 8, 2.5, 5.2],
    [OOWA, 'おおわらじこぞう', 16, 2, 6, 2, 4.0],
  ] as const)('%s: 名前・体力・攻撃力・経験値・強さ・速さ・合計＋次まで 4.8 秒 未満', (k, name, hp, attack, xp, strength, speed) => {
    expect(def(k).name).toBe(name);
    expect(yokaiStrength(k)).toMatchObject({ hp, attack, xp, strength });
    expect(YOKAI_STATS[k].speed).toBe(speed);
    expect(LEVEL_DEFAULTS.xp[k]).toBe(xp);
    expect(YOKAI_STATS[k].attackSeconds + YOKAI_STATS[k].cooldownSeconds).toBeLessThan(4.8);
  });

  it('かぜきり（PR3b）: 合図 0.35・当てた ときの 長さ 2.1・次まで 0.5・始める 距離 7〜8・背 1.8・半分の はば 0.4・わざは ダッシュ', () => {
    const d = def(KAZE);
    expect(d.motion).toEqual({ hitSeconds: 0.35, attackSeconds: 2.1, reach: 8, speed: 5.2, cooldownSeconds: 0.5, avoidsWater: true });
    expect(d.ai).toMatchObject({ height: 1.8, radius: 0.4, stepUp: 1, flies: false });
    expect(d.sense).toEqual({ sight: 18, giveUp: 24, shinobi: true });
    expect(d.circle!.attackRangeMin).toBe(7);
    // ぜんぶ そのまま（古い turnLockStep・nushiTurnLockStep は なくす）
    expect(d.circle!.strike).toEqual({
      kind: 'dash',
      halfWidth: 1.2, // 左右（プレイヤーの 中心まで）
      halfDepth: 1.0, // 前後
      distance: 9,
      dashSteps: 45,
      countMax: 3,
      gapSteps: 30,
      hopSteps: 18,
      hopDistance: 5,
      curveDegPerSec: 30,
      rollDistance: 1,
      rollSteps: 27,
      recoverSteps: 180,
      hitStopSteps: 60,
      knockbackDistance: 6,
    });
    expect(d.titleSpeedFixed).toBe(true);
    expect(d.attackCap).toEqual({ normal: 6, nushi: 8 });
  });

  it('大わらじ: 合図 0.8・合計 3.5・次まで 1.0・前 2.2・はば 1.6・背 1.6・半分の はば 0.55', () => {
    const d = def(OOWA);
    expect(d.motion).toEqual({ hitSeconds: 0.8, attackSeconds: 3.5, reach: 2.2, speed: 4.0, cooldownSeconds: 1.0, avoidsWater: true });
    expect(d.ai).toMatchObject({ height: 1.6, radius: 0.55, stepUp: 1, flies: false });
    expect(d.sense).toEqual({ sight: 18, giveUp: 24, shinobi: true });
    expect(d.circle).toMatchObject({ strike: { kind: 'swipe', width: 1.6 } });
    expect(d.titleSpeedFixed).toBeFalsy();
    expect(d.attackCap).toBeUndefined();
  });

  it('2 種とも 回りこむ 妖怪', () => {
    for (const k of [KAZE, OOWA]) {
      expect(CIRCLING_YOKAI_IDS as readonly string[]).toContain(k);
      expect(def(k).traits?.circles).toBe(true);
    }
  });
});

describe('AC2: 二つ名の 数', () => {
  it('かぜきり: どの 二つ名でも 5.2', () => {
    expect(table(KAZE)).toEqual([
      [10, 4, 8, 5.2],
      [15, 4, 16, 5.2],
      [20, 5, 24, 5.2],
      [30, 6, 40, 5.2],
    ]);
  });
  it('大わらじ', () => {
    expect(table(OOWA)).toEqual([
      [16, 2, 6, 4.0],
      [24, 2, 12, 4.0],
      [32, 3, 18, 4.4],
      [48, 4, 30, 4.8],
    ]);
  });
  it('3 種とも 追う 速さは 5.6 未満', () => {
    for (const k of [TSURU, KAZE, OOWA]) for (const t of TITLES) expect(yokaiStats(k, t).speed, `${k} ${t}`).toBeLessThan(5.6);
  });
});

describe('AC3: 安全のきまりの 例外は §4.2 の 太字だけ', () => {
  it('かぜきり = 速さ・やられる 回数（5）・合図 0.35、大わらじ = 速さ・すでの 回数（16）', () => {
    const hits = (k: YokaiKind, t: YokaiTitle = 'none') => Math.ceil(20 / yokaiStrength(k, 1, t).attack);
    expect(yokaiStrength(KAZE).hp).toBeLessThanOrEqual(12);
    expect(hits(KAZE)).toBe(5);
    expect(yokaiStrength(OOWA).hp).toBe(16);
    expect(hits(OOWA)).toBeGreaterThanOrEqual(8);
    for (const k of [KAZE, OOWA]) {
      expect(hits(k, 'nushi')).toBeGreaterThanOrEqual(4);
      if (k === KAZE) expect(YOKAI_STATS[k].hitSeconds).toBe(0.35); // §4.2 の 例外（オーナー決定 2026-12-28）
      else expect(YOKAI_STATS[k].hitSeconds).toBeGreaterThanOrEqual(0.5);
      expect(YOKAI_STATS[k].attackSeconds).toBeGreaterThanOrEqual(2);
      for (const m of M) for (const t of TITLES) expect(yokaiStrength(k, m, t).attack).toBeLessThanOrEqual(16);
    }
  });
});

describe('AC37: かぜきりの 攻撃力の 上限', () => {
  it('16 マス（M 4 つ × 二つ名 4 つ）の 攻撃力と やられる 回数', () => {
    const got = M.map((m) => TITLES.map((t) => yokaiStrength(KAZE, m, t).attack));
    expect(got).toEqual([
      [4, 4, 5, 6],
      [5, 5, 6, 7],
      [6, 6, 6, 8],
      [6, 6, 6, 8],
    ]);
    expect(got.map((r) => r.map((a) => Math.ceil(20 / a)))).toEqual([
      [5, 5, 4, 4],
      [4, 4, 4, 3],
      [4, 4, 4, 3],
      [4, 4, 4, 3],
    ]);
  });
  it('つよさ 3 つの どれでも 6（ヌシは 8）を こえない', () => {
    for (const level of STRENGTH_LEVELS) for (const m of M) for (const t of TITLES) expect(yokaiStrength(KAZE, m, t, level).attack, `${level} ${m} ${t}`).toBeLessThanOrEqual(t === 'nushi' ? 8 : 6);
    expect(yokaiStrength(TSURU, 1).attack).toBe(2);
  });
});

describe('出方・ごほうび・図鑑まわり（AC24・AC28）', () => {
  it.each([
    [KAZE, 0.1],
    [OOWA, 0.15],
  ] as const)('%s: 国の 重みは 0。わらじ 1 足と はやてわらじ（ヌシは かならず）。ようかいダマ 3〜7', (k, chance) => {
    expect(def(k).country.base).toBe(0);
    for (const r of COUNTRY_TABLE) expect(r.yokai[k] ?? 0, r.kind).toBe(0);
    expect(def(k).drops).toEqual([
      { item: 'waraji', chance: 1, max: 1 },
      { item: 'hayate_waraji', chance, max: 1, nushiSure: true },
    ]);
    expect(def(k).dama).toEqual({ min: 3, max: 7 });
  });

  it.each([KAZE, OOWA])('%s: 色ちがい 2 段・はちまき・かんむり・「たおした」実績（段と ダマは タコはちまきと 同じ）', (k) => {
    for (const stage of [2, 3] as const) {
      const map = Object.entries(def(k).colors[stage]);
      expect(map.length, `段階 ${stage}`).toBeGreaterThan(0);
      for (const [from, to] of map) expect(to).not.toBe(Number(from));
    }
    expect(buildNickMarks(k, 'taisho')?.kind).toBe('hachimaki');
    expect(buildNickMarks(k, 'nushi')?.kind).toBe('crown');
    const of = (s: string) => ACHIEVEMENT_DEFS.filter((d) => d.series === `defeat.${s}`);
    expect(of(k).map((d) => d.goal)).toEqual(of('tako_hachimaki').map((d) => d.goal));
    expect(of(k).map((d) => damaForAchievement(d.id))).toEqual(of('tako_hachimaki').map((d) => damaForAchievement(d.id)));
    expect(of(k)[0]!.name).toContain(def(k).name);
  });

  it('メダルの 絵は 3 種で 別', () => {
    const kinds = [TSURU, KAZE, OOWA] as unknown as MarkKind[];
    for (const k of kinds) expect(MARK_KINDS as readonly string[]).toContain(k);
    expect(new Set(kinds.map((k) => JSON.stringify(markPixels(k)))).size).toBe(3);
  });
});
