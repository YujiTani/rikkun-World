/** #529: 妖怪の わざの エフェクトの 数の 係（絵は 作らない） */
import { describe, expect, it } from 'vitest';
import type { StrikeFxName } from '../content/yokai/mindTypes';
import { StrikeFxQueue } from '../yokai/ai/strikes';
import { KARAKASA_STRIKES } from '../content/yokai/karakasa';
import { StrikeFxModel, burstOut } from './yokaiStrikeFxModel';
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
    expect(count(m).puffs).toBe(STRIKE_FX.slamLand.puffs.reduce((n, g) => n + g.count, 0));
    expect(count(m).decals).toBe(2); // ひび ＋ 星形の 光
    expect(count(m).clods).toBe(STRIKE_FX.slamLand.clods.count);
    expect(count(m).rings).toBe(2); // 地面の 輪 ＋ 衝撃の 輪
    for (let i = 0; i < 80; i++) m.step(q, false);
    expect(count(m)).toEqual({ puffs: 0, clods: 0, rings: 0, lines: 0, decals: 0, bands: 0 });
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
        for (const p of m.puffs) if (p.live && p.age <= 0 && !seen.has(p)) seen.add(p), (sum += p.size * p.size);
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
    expect(count(m).decals).toBeLessThanOrEqual(STRIKE_FX_MAX.decals);
  });

  it('ひびは 当たる 半径の 中で、約 1 秒 のこる。星形の 光は 2〜4 コマ（ゆれ・光を へらす 設定では 光らない）', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    push(q, 'slamLand', { radius: 1.6 });
    push(q, 'hopLand');
    m.step(q, false);
    const live = m.decals.filter((d) => d.live);
    const crack = live.filter((d) => d.kind === 'crack');
    expect(crack).toHaveLength(1); // ふみつけは われない
    expect(crack[0]!.size).toBeCloseTo(3.2);
    expect(crack[0]!.life).toBeGreaterThanOrEqual(50);
    expect(crack[0]!.life).toBeLessThanOrEqual(70);
    const [big, small] = live.filter((d) => d.kind === 'star');
    expect(big!.size).toBeGreaterThan(small!.size * 1.3);
    for (const d of [big!, small!]) {
      expect(d.life).toBeGreaterThanOrEqual(2);
      expect(d.life).toBeLessThanOrEqual(4);
    }
    const calm = new StrikeFxModel();
    push(q, 'slamLand', { radius: 1.6 });
    calm.step(q, true);
    expect(calm.decals.filter((d) => d.live).map((d) => d.kind)).toEqual(['crack']);
  });

  it('土けむりは 大小と 出る 時間が ばらばらで、一気に 出て 急に 止まる', () => {
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    push(q, 'slamLand', { radius: 1.6 });
    m.step(q, false);
    const live = m.puffs.filter((p) => p.live);
    const sizes = live.map((p) => p.size);
    expect(Math.max(...sizes)).toBeGreaterThan(Math.min(...sizes) * 2);
    expect(new Set(live.map((p) => p.age)).size).toBeGreaterThan(1);
    for (const p of live) {
      expect(burstOut(p.drag, 6)).toBeGreaterThan(0.6); // 0.1 秒で 6 割
      expect(burstOut(p.drag, p.life)).toBeLessThanOrEqual(1);
      // 止まる 所は 当たる 半径を 大きく こえない
      expect(Math.hypot(p.x - 10, p.z - 10) + p.travel).toBeLessThan(1.6 * 1.25);
    }
  });

  it('落ちる 風の 線は 当たりの ステップで 地面に つく', () => {
    const { bigJump } = KARAKASA_STRIKES;
    const fall = bigJump.fx.find((c) => c.fx === 'slamFall')!;
    expect(Number(fall.at) + STRIKE_FX.slamFall.fall.life - 1).toBe(bigJump.hitStep);
    expect(STRIKE_FX.slamFall.fall.life).toBeLessThanOrEqual(5);
    const m = new StrikeFxModel();
    const q = new StrikeFxQueue();
    push(q, 'slamFall', { radius: 1.6 });
    m.step(q, false);
    for (const l of m.lines) if (l.live) expect(l.fall && Math.hypot(l.x - 10, l.z - 10) <= 1.6).toBe(true);
  });
});
