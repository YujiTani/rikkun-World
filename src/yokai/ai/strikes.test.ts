/** #529 段階 1: わざの 表（strikes）と ステップ */
import { describe, expect, it } from 'vitest';
import { KARAKASA, KARAKASA_STRIKES } from '../../content/yokai/karakasa';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { flatDist, stepUntil } from './nopperaTestKit';
import { CENTER, FEET, flatWorld, mindRig, px, run } from './mindTestKit';

const S = KARAKASA_STRIKES;

/** 決めた わざを 始めた ステップで 止める */
function begin(strike: keyof typeof S, d: number, world = flatWorld(), extra = {}) {
  const r = mindRig({ temper: 'bold', strike, d, world, extra });
  expect(stepUntil(r, () => r.info(r.id).state === 'attack', 600), '攻撃を 始める').toBeGreaterThan(0);
  expect(r.m.mind.info(r.id)!.strike).toBe(strike);
  r.hits.length = 0;
  r.m.takeHookEvents();
  return r;
}
const until = (r: ReturnType<typeof begin>, n: number) => r.step(n - r.info(r.id).attackTick);

describe('わざの 表', () => {
  it('どの わざも 合図 0.5 秒 以上・当たりは 合図の あと・全体は 当たりより 長い', () => {
    for (const d of Object.values(YOKAI_DEFS)) {
      for (const [name, s] of Object.entries(d.strikes ?? {})) {
        expect(s.cueSteps, name).toBeGreaterThanOrEqual(30);
        expect(s.hitStep, name).toBeGreaterThanOrEqual(s.cueSteps);
        expect(s.totalSteps, name).toBeGreaterThan(s.hitStep);
        expect(s.range.max, name).toBeGreaterThan(s.range.min);
      }
    }
    expect(S.bigJump.cueSteps).toBe(48);
    expect(S.bigJump.totalSteps - S.bigJump.hitStep).toBeGreaterThanOrEqual(90);
  });

  it('ふみつけは 今のまま（30 ステップ目に 当たり・72 で 終わる・攻撃力 2）', () => {
    const r = begin('stomp', 2);
    const beats = run(r, 29);
    expect(beats).toEqual([{ t: 29, type: 'attackHit', hit: true, strike: 'stomp' }]);
    expect(r.hits[0]).toMatchObject({ amount: 2, knock: undefined });
    r.step(42 - 1);
    expect(r.info(r.id).state).toBe('attack');
    r.step(1);
    expect(r.info(r.id).state).not.toBe('attack');
  });

  it('強気に ふみつけを 指定すれば、どの seed でも 5 秒 以内に ふみつけで 始める（E2E の 準備の やり方）', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = mindRig({ seed, temper: 'bold', strike: 'stomp', d: 3 });
      expect(stepUntil(r, () => r.info(r.id).state === 'attack', 300), `seed ${seed}`).toBeGreaterThan(0);
      expect(r.m.mind.info(r.id)!.strike).toBe('stomp');
    }
  });

  it('かさ回し: 半径 2 の まわり 全部に 1 回だけ。2 より 外は 当たらない', () => {
    for (const [dx, dz, want] of [[1.9, 0, 1], [-1.9, 0, 1], [0, 1.9, 1], [0, -1.9, 1], [2.1, 0, 0], [0, -2.1, 0]] as const) {
      const r = begin('spin', 1.8);
      const e = r.info(r.id).position;
      r.player.position = { x: e.x + dx, y: FEET, z: e.z + dz };
      r.step(60);
      expect(r.hits.length, `${dx},${dz}`).toBe(want);
    }
  });
});

describe('大ジャンプ', () => {
  it('合図の 間は 動かず、跳び始めの 相手の 所へ 体が うつり、もどらない。攻撃力 2 倍・4 ブロック ふきとぶ', () => {
    const r = begin('bigJump', 6);
    const from = { ...r.info(r.id).position };
    until(r, 47);
    expect(flatDist(from, r.info(r.id).position)).toBeLessThan(1e-6);
    let top = 0;
    for (let i = 0; i < 43; i++) {
      r.step(1);
      top = Math.max(top, r.info(r.id).position.y - FEET);
    }
    expect(top).toBeGreaterThan(3.6);
    expect(top).toBeLessThan(4.3);
    const land = { ...r.info(r.id).position };
    expect(r.info(r.id).attackTick).toBe(90);
    expect(land.y).toBeCloseTo(FEET, 5);
    expect(flatDist(land, r.player.position)).toBeCloseTo(S.bigJump.leap.short, 1); // 体が 重ならない よう 少し 手前
    expect(r.hits).toHaveLength(1);
    expect(r.hits[0]!.amount).toBe(4);
    expect(r.hits[0]!.knock).toMatchObject({ distance: 4 });
    r.player.position = px(20);
    until(r, 180);
    expect(r.info(r.id).state).toBe('attack');
    expect(flatDist(land, r.info(r.id).position)).toBeLessThan(1);
  });

  it('跳んだ あとに にげれば 当たらない。落ちる 所は 変わらず、影が そこに ある', () => {
    const r = begin('bigJump', 6);
    until(r, 50);
    const mark = r.m.mind.info(r.id)!.landing!;
    expect(flatDist(mark, r.player.position)).toBeCloseTo(S.bigJump.leap.short, 2);
    r.player.position = px(6, 5);
    until(r, 80);
    expect(r.m.mind.info(r.id)!.landing).toEqual(mark);
    until(r, 90);
    expect(flatDist(r.info(r.id).position, mark)).toBeLessThan(0.01);
    expect(r.hits).toHaveLength(0);
    expect(r.m.mind.info(r.id)!.landing).toBeNull();
  });

  it('1 回 使ったら 9 秒 使わない', () => {
    const r = mindRig({ seed: 2, temper: 'timid', d: 5 });
    const at = run(r, 6000).filter((b) => b.type === 'attackStart' && b.strike === 'bigJump').map((b) => b.t);
    expect(at.length).toBeGreaterThan(2);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(S.bigJump.againSteps);
  });

  it('とちゅうで よろけても・たおれても 空中に のこらない', () => {
    const a = begin('bigJump', 6);
    until(a, 68);
    expect(a.info(a.id).position.y).toBeGreaterThan(FEET + 3);
    a.m.applyStagger(a.id, 'parry');
    a.step(40);
    expect(a.info(a.id).position.y).toBeCloseTo(FEET, 5);
    expect(a.hits).toHaveLength(0);
    expect(a.info(a.id).hp).toBe(a.info(a.id).maxHp);

    const b = begin('bigJump', 6);
    until(b, 68);
    b.m.damage(b.id, 999, b.player.position);
    b.step(40);
    expect(b.info(b.id).state).toBe('dying');
    expect(b.info(b.id).position.y).toBeCloseTo(FEET, 5);
  });

  it('とちゅうで 虹の はじきを 受けたら、空中で 落ちる エフェクトも 当たりも 出さない', () => {
    const r = begin('bigJump', 6);
    until(r, 68);
    r.m.mind.strikeFx.clear();
    r.m.config.contactDamage = 0; // わざの 当たりだけを 見る
    r.m.damage(r.id, 1, px(6, 0), { dist: 1, up: 6, heavy: true });
    const names: string[] = [];
    while (r.info(r.id).state === 'attack') {
      // 当たりの ステップには 体の まん中に 立つ（当たり判定が のこって いれば 当たる）
      const p = r.info(r.id).position;
      r.player.position = { x: p.x, y: p.y, z: p.z };
      r.step(1);
      const q = r.m.mind.strikeFx;
      for (const e of q.list.slice(0, q.length)) names.push(e.fx);
      q.clear();
    }
    expect(names).toEqual([]);
    expect(r.hits).toHaveLength(0);
  });

  it('とちゅうで ふつうに たたかれても 着地点は ずれない', () => {
    const r = begin('bigJump', 6);
    until(r, 60);
    r.m.damage(r.id, 1, px(6, 6));
    until(r, 90);
    expect(flatDist(r.info(r.id).position, r.player.position)).toBeCloseTo(S.bigJump.leap.short, 1);
    expect(r.hits).toHaveLength(1);
  });

  const blocked: [string, (w: ReturnType<typeof flatWorld>) => void][] = [
    ['壁', (w) => w.fill(CENTER + 2.5, FEET, CENTER - 8.5, CENTER + 2.5, FEET + 7, CENTER + 8.5, 'stone')],
    ['ひくい 天井', (w) => w.fill(CENTER - 20.5, FEET + 3, CENTER - 20.5, CENTER + 20.5, FEET + 3, CENTER + 20.5, 'stone')],
    ['落とし穴', (w) => w.fill(CENTER + 2.5, 8, CENTER - 20.5, CENTER + 3.5, FEET - 1, CENTER + 20.5, 'air')],
    ['水', (w) => w.fill(CENTER + 2.5, FEET - 1, CENTER - 20.5, CENTER + 3.5, FEET - 1, CENTER + 20.5, 'water')],
  ];
  it.each(blocked)('%s が あれば 始めない', (_n, build) => {
    const world = flatWorld();
    build(world);
    const r = mindRig({ temper: 'bold', strike: 'bigJump', d: 6, world });
    for (let t = 0; t < 900; t++) {
      r.step(1);
      const i = r.m.mind.info(r.id)!;
      expect(r.info(r.id).state === 'attack' && i.strike === 'bigJump').toBe(false);
    }
  });

  it('合図の 間に 相手が 穴の むこうへ 行ったら、穴の 手前に 落ちる', () => {
    const world = flatWorld();
    world.fill(CENTER + 5.5, 8, CENTER - 20.5, CENTER + 6.5, FEET - 1, CENTER + 20.5, 'air');
    const r = begin('bigJump', 4, world);
    r.player.position = px(7);
    until(r, 180);
    const p = r.info(r.id).position;
    expect(p.y).toBeCloseTo(FEET, 5);
    expect(p.x).toBeLessThan(CENTER + 5);
  });

  it('パリィに なれば 当たらず、よろける', () => {
    const r = begin('bigJump', 6, flatWorld(), { parry: { hit: () => ({ result: 'success', amount: 0 }) } });
    until(r, 89);
    r.step(1);
    expect(r.hits).toHaveLength(0);
    expect(r.m.stagger(r.id)).not.toBeNull();
  });

  it('2P を ねらって いれば 2P に 当たる', () => {
    const hurt: number[] = [];
    const mate = { position: px(6), targetable: true, hurt: (n: number) => (hurt.push(n), true) };
    const r = mindRig({ temper: 'bold', strike: 'bigJump', d: -15, extra: { partner: () => mate } });
    run(r, 300);
    expect(hurt[0]).toBe(4);
    expect(r.hits).toHaveLength(0);
  });
});

describe('エフェクトの 知らせ', () => {
  /** 攻撃の 間の 知らせを 集める */
  function fx(r: ReturnType<typeof begin>, n: number) {
    const out: { name: string; t: number; x: number; y: number; z: number; radius: number }[] = [];
    const q = r.m.mind.strikeFx;
    q.clear();
    for (let i = 0; i < n; i++) {
      r.step(1);
      for (const e of q.list.slice(0, q.length)) out.push({ name: e.fx, t: r.info(r.id).attackTick, x: e.x, y: e.y, z: e.z, radius: e.radius });
      q.clear();
    }
    return out;
  }

  it('大ジャンプ: 合図の おわりに 飛び上がり、当たりの ステップに 着地（半径は 当たりと 同じ・地面の 上）', () => {
    const r = begin('bigJump', 6);
    const from = { ...r.info(r.id).position };
    const got = fx(r, 150);
    expect(got.map((g) => [g.name, g.t])).toEqual([['jumpOff', 48], ['slamFall', 86], ['slamLand', 90]]);
    expect(flatDist(got[0]!, from)).toBeLessThan(0.01);
    // 落ちる 風の 線も、着地の 前から 落ちる 所の 地面に 出る
    for (const g of got.slice(1)) {
      expect(flatDist(g, r.info(r.id).position)).toBeLessThan(0.01);
      expect(g.y).toBeCloseTo(FEET, 5);
      expect(g.radius).toBe(S.bigJump.shape.radius);
    }
  });

  it('ふみつけ: 着地の 知らせは 体が 着いた 所（root は 動かない）', () => {
    const r = begin('stomp', 2);
    const got = fx(r, 70);
    expect(got.map((g) => [g.name, g.t])).toEqual([['hopOff', 12], ['hopLand', 30]]);
    expect(flatDist(got[1]!, r.player.position)).toBeLessThan(0.3);
  });

  it('かさ回し: 風は まわる 間 毎ステップ。よろけたら そこで 止まる', () => {
    const r = begin('spin', 1.8);
    expect(fx(r, 40).map((g) => g.t)).toEqual(Array.from({ length: 16 }, (_, i) => 26 + i));
    r.m.applyStagger(r.id, 'parry');
    expect(fx(r, 40)).toEqual([]);
  });
});

describe('ステップ', () => {
  it('1 回 約 0.3 秒・2 ブロックまで・1 秒に 1 回。1 秒の 平均は 2.0 以下。斜め・横・うしろにも ふむ', () => {
    const def = KARAKASA.steps!;
    expect((def.distance * 60) / def.periodSteps).toBeLessThanOrEqual(2);
    const dirs = { front: 0, side: 0, back: 0 };
    for (let seed = 1; seed <= 8; seed++) {
      const r = mindRig({ seed, temper: 'trickster', d: 9 });
      let prev = { ...r.info(r.id).position };
      let len = 0;
      let total = 0;
      let n = 0;
      let from = prev;
      for (let t = 0; t < 1500; t++) {
        r.step(1);
        const i = r.info(r.id);
        const p = { ...i.position };
        const d = i.state === 'attack' ? 0 : flatDist(p, prev);
        if (d > 1e-6) {
          if (len === 0) from = prev;
          len++;
          total += d;
        } else if (len > 3 && flatDist(from, r.player.position) > 1.5) {
          expect(len).toBeLessThanOrEqual(def.hopSteps);
          expect(flatDist(from, prev)).toBeLessThanOrEqual(def.distance + 1e-6);
          const before = flatDist(from, r.player.position);
          const gain = (before - flatDist(prev, r.player.position)) / flatDist(from, prev);
          if (gain > 0.7) dirs.front++;
          else if (gain < -0.4) dirs.back++;
          else dirs.side++;
          len = 0;
        } else len = 0;
        if (i.state !== 'attack') n++;
        prev = p;
      }
      expect((total / n) * 60).toBeLessThanOrEqual(2);
      expect((total / n) * 60).toBeGreaterThan(0.2);
    }
    for (const [k, v] of Object.entries(dirs)) expect(v, k).toBeGreaterThan(3);
  });
});
