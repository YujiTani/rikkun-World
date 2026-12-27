import { describe, expect, it } from 'vitest';
import type { ItemId, ItemStack, Vec3, YokaiKind, YokaiTitle } from '../../contracts';
import { createW2Settings } from '../../contracts';
import { createRng, type Rng } from '../../world/gen/random';
import { TITLE_RULES } from '../title';
import { YokaiDefeat } from './defeat';
import type { Ent } from './entity';
import { FEET, KAZEKIRI, KIND, OOWARAJI, rig } from './nopperaTestKit';

/** NOPPERA-1 PR2・PR3 AC24・AC25（docs/design/NOPPERA-1.md §4.7）: はやてわらじ の 落とし方。たおす係（YokaiDefeat）を じかに 呼ぶ（1 万回でも 軽い） */

const ID = 'hayate_waraji' as ItemId;
const settings = createW2Settings();
const legendIds = new Set<string>(settings.nushiDrops.map((r) => r.item));

function defeater(rng: Rng, kind = KIND as YokaiKind) {
  const got: ItemStack[] = [];
  const d = new YokaiDefeat({
    drops: { scatter: (_p: Vec3, stacks: ItemStack[]) => (got.push(...stacks), 0) },
    inventory: { add: () => 0 },
    stag: { remove: () => {} },
    events: { emit: () => {}, tick: () => 0 },
    opts: {},
    rng,
    nushiRng: createRng(99),
    settings,
  });
  /** 1 回 たおして、落ちた 物の こ数を 返す */
  const defeat = (title: YokaiTitle, byPlayer = true) => {
    got.length = 0;
    d.defeat(
      { id: 1, kind, title, x: 0, y: FEET, z: 0, xp: 1, m: 1, hit1: false, hit2: false, state: 'idle', model: { die: () => {} }, dropRolls: TITLE_RULES[title].dropRolls } as unknown as Ent,
      byPlayer,
    );
    const count = (f: (item: string) => boolean) => got.filter((s) => f(s.item)).reduce((n, s) => n + s.count, 0);
    return { hayate: count((i) => i === ID), waraji: count((i) => i === 'waraji'), legend: count((i) => legendIds.has(i)), all: count(() => true) };
  };
  return defeat;
}

describe('AC24: 5%（わらじとは 別に ひく）', () => {
  it('二つ名なしを 10,000 回: はやてわらじは 5%（±1）で 1 足ずつ。わらじは いつも 1 足。ほかは 落とさない', () => {
    const defeat = defeater(createRng(1));
    let hit = 0;
    for (let i = 0; i < 10_000; i++) {
      const r = defeat('none');
      expect(r.waraji).toBe(1);
      expect(r.hayate).toBeLessThanOrEqual(1);
      expect(r.all).toBe(1 + r.hayate);
      hit += r.hayate;
    }
    expect(hit / 10_000).toBeGreaterThanOrEqual(0.04);
    expect(hit / 10_000).toBeLessThanOrEqual(0.06);
  });
});

describe('AC25: ヌシは かならず 落とす', () => {
  it('ヌシを 1,000 回: 0 足の 回が ない。レジェンダリーは 1 本・わらじは 4 足の まま', () => {
    const defeat = defeater(createRng(2));
    let total = 0;
    for (let i = 0; i < 1000; i++) {
      const r = defeat('nushi');
      expect(r.hayate).toBeGreaterThanOrEqual(1);
      expect(r.legend).toBe(1);
      expect(r.waraji).toBe(4);
      total += r.hayate;
    }
    // 4 回 ひいて 0 の ときだけ 1 足 足す: へいきん 4 × 0.05 ＋ 0.95^4 ≒ 1.01（いつも 1 足 足すと 1.2 を こえる）
    expect(total / 1000).toBeLessThan(1.1);
  });

  it('4 回とも 外れたら ちょうど 1 足。4 回とも 当たったら 4 足（足さない）', () => {
    expect(defeater(() => 0.999)('nushi').hayate).toBe(1);
    expect(defeater(() => 0)('nushi').hayate).toBe(4);
  });

  it('おやぶん・たいしょうは 足さない。プレイヤーが たおして いない ヌシは 何も 落とさない', () => {
    const miss = defeater(() => 0.999);
    expect(miss('oyabun').hayate).toBe(0);
    expect(miss('taisho').hayate).toBe(0);
    expect(miss('nushi', false).all).toBe(0);
    expect(miss('nushi').hayate).toBe(1);
  });

  it('本物の 出現の 係（YokaiManager）で ヌシを たおしても 地面に はやてわらじが 出る', () => {
    const r = rig();
    for (let i = 0; i < 5; i++) {
      r.scattered.length = 0;
      const id = r.m.spawn(KIND, 40.5, FEET, 40.5, { ai: false, title: 'nushi', m: 1 });
      r.m.damage(id, 9999, { x: 39, y: FEET, z: 40.5 });
      r.step(130);
      expect(r.scattered.filter((s) => s.item === ID).length, `${i}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('AC24・AC25: かぜきり・大わらじ', () => {
  it.each([
    [KAZEKIRI, 0.1],
    [OOWARAJI, 0.15],
  ] as const)('%s: 10,000 回で 表の 割合（±1）。ヌシは 0 足が ない', (kind, chance) => {
    const defeat = defeater(createRng(4), kind);
    let hit = 0;
    for (let i = 0; i < 10_000; i++) {
      const r = defeat('none');
      expect(r.waraji).toBe(1);
      hit += r.hayate;
    }
    expect(Math.abs(hit / 10_000 - chance)).toBeLessThanOrEqual(0.01);
    for (let i = 0; i < 1000; i++) {
      const r = defeat('nushi');
      expect(r.hayate).toBeGreaterThanOrEqual(1);
      expect(r.legend).toBe(1);
    }
  });
});
