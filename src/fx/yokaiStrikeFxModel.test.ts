/** #529: 妖怪の わざの エフェクトの 数の 係（絵は 作らない） */
import { describe, expect, it } from 'vitest';
import type { StrikeFxName } from '../content/yokai/mindTypes';
import { StrikeFxQueue } from '../yokai/ai/strikes';
import { StrikeFxModel } from './yokaiStrikeFxModel';
import { STRIKE_FX, STRIKE_FX_MAX } from './yokaiStrikeFxTable';

const push = (q: StrikeFxQueue, fx: StrikeFxName, o: Partial<StrikeFxQueue['list'][number]> = {}) =>
  Object.assign(q.next()!, { fx, id: 1, x: 10, y: 11, z: 10, radius: 0, scale: 1, age: 0, steps: 1, hit: 0, ...o });
const count = (m: StrikeFxModel) => m.counts();

describe('わざの エフェクト', () => {
  it('読んだ 列は 空に なり、寿命が くれば ぜんぶ 消える', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    push(q, 'slamLand', { radius: 1.6 });
    m.step(q, false);
    expect(q.length).toBe(0);
    expect(count(m).puffs).toBe(STRIKE_FX.slamLand.puffs.count);
    expect(count(m).clods).toBe(STRIKE_FX.slamLand.clods.count);
    expect(count(m).rings).toBe(2); // 地面の 輪 ＋ 衝撃の 輪
    for (let i = 0; i < 40; i++) m.step(q, false);
    expect(count(m)).toEqual({ puffs: 0, clods: 0, rings: 0, lines: 0, bands: 0 });
  });

  it('輪は 当たる 半径に 合わせる（丸で ない わざは 表の 半径）', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    push(q, 'slamLand', { radius: 1.6 });
    push(q, 'hopLand');
    m.step(q, false);
    expect(m.rings.filter((r) => r.live).map((r) => r.radius).sort()).toEqual([STRIKE_FX.hopLand.ring.radius, 1.6, 1.6]);
  });

  it('強さの 差: 大ジャンプ > かさ回し > ふみつけ（出る 数 × 大きさ）', () => {
    const amount = (fx: StrikeFxName, steps: number) => {
      const m = new StrikeFxModel();
      const q = new StrikeFxQueue();
      let sum = 0;
      const seen = new Set<object>();
      for (let age = 0; age < steps; age++) {
        push(q, fx, { radius: 2, age, steps });
        m.step(q, false);
        for (const p of m.puffs) if (p.live && p.age === 0) seen.add(p), (sum += p.size * p.size);
      }
      return sum;
    };
    expect(amount('slamLand', 1)).toBeGreaterThan(amount('spinWind', 38));
    expect(amount('spinWind', 38)).toBeGreaterThan(amount('hopLand', 1));
  });

  it('まわる 風は 知らせが 来た ステップだけ（止まれば すぐ 消える）', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    for (let age = 0; age < 6; age++) {
      push(q, 'spinWind', { radius: 2, age, steps: 38 });
      m.step(q, false);
      expect(count(m).bands).toBe(1);
    }
    m.step(q, false);
    expect(count(m).bands).toBe(0);
  });

  it('数には 上限が ある', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    for (let i = 0; i < 20; i++) push(q, 'slamLand', { radius: 1.6 });
    m.step(q, false);
    expect(count(m).puffs).toBeLessThanOrEqual(STRIKE_FX_MAX.puffs);
    expect(count(m).clods).toBeLessThanOrEqual(STRIKE_FX_MAX.clods);
    expect(count(m).rings).toBeLessThanOrEqual(STRIKE_FX_MAX.rings);
  });
});
