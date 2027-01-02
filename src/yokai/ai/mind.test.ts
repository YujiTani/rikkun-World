/** #529 段階 1: 妖怪の 心（性格・行動の くじ） */
import { describe, expect, it } from 'vitest';
import { KARAKASA } from '../../content/yokai/karakasa';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { flatDist } from './nopperaTestKit';
import { CENTER, FEET, MIND_KIND, mindRig, px, run } from './mindTestKit';
import { TEMPERS, TEMPER_TUNING, MIND_TUNING, type Temper } from './mindTuning';

const count = (title: 'none' | 'taisho' | 'nushi', n: number) => {
  const out: Record<Temper, number> = { bold: 0, careful: 0, timid: 0, fickle: 0 };
  const r = mindRig({ d: 40, seed: 3 });
  for (let i = 0; i < n; i++) {
    const id = r.m.spawn(MIND_KIND, CENTER, FEET, CENTER, { title });
    out[r.m.mind.info(id)!.temper]++;
    r.m.clear();
  }
  return out;
};

describe('性格', () => {
  it('強気 30・慎重 30・おくびょう 20・気まぐれ 20 の わりあい', () => {
    const n = 2000;
    const c = count('none', n);
    for (const t of TEMPERS) expect(Math.abs(c[t] / n - TEMPER_TUNING[t].share / 100), t).toBeLessThan(0.04);
    expect(TEMPERS.map((t) => TEMPER_TUNING[t].share)).toEqual([30, 30, 20, 20]);
  });

  it.each(['taisho', 'nushi'] as const)('%s に おくびょうは いない', (title) => {
    const c = count(title, 400);
    expect(c.timid).toBe(0);
    for (const t of ['bold', 'careful', 'fickle'] as const) expect(c[t]).toBeGreaterThan(50);
  });

  it('あとから ヌシに なった おくびょうも 別の 性格に なる', () => {
    const r = mindRig({ temper: 'timid' });
    r.m.setTitle(r.id, 'nushi');
    expect(r.m.mind.info(r.id)!.temper).not.toBe('timid');
  });

  it('同じ seed なら 性格も 動きも 同じ。とちゅうで かわらない', () => {
    const go = (seed: number) => {
      const r = mindRig({ seed, d: 6 });
      const first = r.m.mind.info(r.id)!.temper;
      const path: string[] = [];
      for (let t = 0; t < 600; t++) {
        r.step(1);
        if (t % 20 === 0) path.push(JSON.stringify(r.info(r.id).position));
        expect(r.m.mind.info(r.id)!.temper).toBe(first);
      }
      return first + path.join();
    };
    expect(go(5)).toBe(go(5));
    expect(go(5)).not.toBe(go(6));
  });

  it('1 体ずつ ±10% ちがい、気まぐれは 表の はばの 中', () => {
    const r = mindRig({ d: 40 });
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const id = r.m.spawn(MIND_KIND, CENTER, FEET, CENTER);
      const { temper, nature } = r.m.mind.info(id)!;
      const row = TEMPER_TUNING[temper];
      const slack = row.fixed ? 0.1 : 0;
      for (const k of ['attack', 'watch', 'flee', 'distance'] as const) {
        expect(nature[k]).toBeGreaterThanOrEqual(row[k][0] * (1 - slack) - 1e-9);
        expect(nature[k]).toBeLessThanOrEqual(row[k][1] * (1 + slack) + 1e-9);
      }
      seen.add(nature.attack);
      r.m.clear();
    }
    expect(seen.size).toBeGreaterThan(100);
  });

  it('心は 表の ある 妖怪だけ（今は からかさだけ）', () => {
    expect(Object.values(YOKAI_DEFS).filter((d) => d.mind)).toEqual([KARAKASA]);
    const r = mindRig();
    const id = r.m.spawn('chochin', CENTER + 3, FEET, CENTER);
    expect(r.m.mind.info(id)).toBeNull();
  });
});

describe('行動の くじ', () => {
  it.each(TEMPERS)('%s: 同じ 行動は 3 回 つづかない', (temper) => {
    for (let seed = 1; seed <= 6; seed++) {
      const r = mindRig({ seed, temper, d: 8 });
      run(r, 1800, (t) => (r.player.position = px(5 + 3 * Math.sin(t / 90), 2 * Math.cos(t / 70))));
      const log = r.m.mind.info(r.id)!.log;
      expect(log.length).toBeGreaterThan(5);
      for (let i = 2; i < log.length; i++) expect(log[i] === log[i - 1] && log[i] === log[i - 2], `${i}: ${log.join()}`).toBe(false);
    }
  });

  it('次の 攻撃までは 1.6〜2.8 秒で 毎回 ちがい、攻撃の 始まりどうしは 2 秒 以上', () => {
    const gaps: number[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const r = mindRig({ seed, temper: 'bold', d: 2 });
      let was = 'idle';
      let start = -1;
      for (let t = 1; t <= 1800; t++) {
        r.step(1);
        const s = r.info(r.id).state;
        if (was !== 'attack' && s === 'attack') {
          if (start >= 0) gaps.push(t - start);
          start = t;
        }
        if (was === 'attack' && s !== 'attack') {
          const cool = r.m.mind.info(r.id)!.cool;
          expect(cool).toBeGreaterThanOrEqual(96);
          expect(cool).toBeLessThanOrEqual(168);
        }
        was = s;
      }
    }
    expect(gaps.length).toBeGreaterThan(20);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(120);
    expect(new Set(gaps).size).toBeGreaterThan(8);
  });

  it('強気は 動く 相手を ねらって 慎重より 多く 外し、止まった 相手には 当てる', () => {
    const tally = (temper: Temper, moving: boolean) => {
      let miss = 0;
      let hit = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const r = mindRig({ seed, temper, d: 4 });
        const beats = run(r, 1500, (t) => {
          if (!moving) return;
          const e = r.info(r.id).position;
          const a = (t / 60) * 1.3; // まわりを 近く・遠く（1.8〜5.2 ブロック）に なりながら 走る
          const d = 3.5 + 1.7 * Math.sin(t / 50);
          r.player.position = { x: e.x + d * Math.cos(a), y: FEET, z: e.z + d * Math.sin(a) };
        });
        for (const b of beats) if (b.type === 'attackHit') b.hit ? hit++ : miss++;
      }
      return { miss, hit };
    };
    const bold = tally('bold', true);
    const careful = tally('careful', true);
    expect(bold.miss).toBeGreaterThan(careful.miss * 1.5);
    const still = tally('bold', false);
    expect(still.hit).toBeGreaterThan(20);
    expect(still.miss).toBe(0);
  });

  it('おくびょう: にげるのは 180 ステップまで。そのあと 60 ステップ 以上 ふるえて 止まる', () => {
    let fled = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = mindRig({ seed, temper: 'timid', d: 3 });
      let flee = 0;
      let shake = 0;
      for (let t = 1; t <= 1500; t++) {
        const e = r.info(r.id).position;
        const d = flatDist(e, r.player.position) || 1;
        // うしろから おいかける（3 ブロックより 近くへは 行かない）
        if (d > 3) r.player.position = { x: r.player.position.x + ((e.x - r.player.position.x) / d) * 0.05, y: FEET, z: r.player.position.z + ((e.z - r.player.position.z) / d) * 0.05 };
        r.step(1);
        const i = r.m.mind.info(r.id)!;
        if (i.intent === 'flee' && !i.trembling) {
          expect(shake === 0 || shake >= MIND_TUNING.trembleMinSteps).toBe(true);
          shake = 0;
          flee++;
        } else {
          if (flee > 0) {
            fled++;
            expect(flee).toBeLessThanOrEqual(180);
            expect(i.trembling).toBe(true);
          }
          flee = 0;
          if (i.trembling) {
            shake++;
            expect(flatDist(r.info(r.id).position, e)).toBeLessThan(1e-6);
          } else if (shake > 0) {
            expect(shake).toBeGreaterThanOrEqual(60);
            shake = 0;
          }
        }
      }
    }
    expect(fled).toBeGreaterThan(5);
  });

  it('強気は にげない', () => {
    const r = mindRig({ temper: 'bold', d: 2 });
    run(r, 2000);
    expect(r.m.mind.info(r.id)!.log).not.toContain('flee');
  });
});

describe('だるまさんが ころんだ', () => {
  it('背中を 向けて いる 間に 近づき、ふりむくと 18 ステップ あとに 固まって、1.5 秒 までで 動く', () => {
    let frozen = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = mindRig({ seed, temper: 'careful', d: 11 });
      const facing = r.player as unknown as { facingDeg: number };
      facing.facingDeg = 90; // 東 = からかさに 背中
      run(r, 150);
      expect(flatDist(r.info(r.id).position, r.player.position)).toBeLessThan(10);
      facing.facingDeg = 270; // ふりむく
      let first = -1;
      let len = 0;
      for (let t = 1; t <= 240; t++) {
        const before = r.info(r.id).position;
        r.step(1);
        if (!r.m.mind.info(r.id)!.frozen) continue;
        if (first < 0) first = t;
        len++;
        expect(flatDist(before, r.info(r.id).position)).toBeLessThan(1e-6);
      }
      if (first < 0) continue;
      frozen++;
      expect(first).toBeGreaterThanOrEqual(18);
      expect(first).toBeLessThanOrEqual(18 + 20); // 跳んで いる とちゅうなら 着地まで
      expect(len).toBeLessThanOrEqual(90);
    }
    expect(frozen).toBeGreaterThanOrEqual(4);
  });
});
