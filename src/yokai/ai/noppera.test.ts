import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { YOKAI_STATS } from '../stats';
import { CIRCLE_TUNING } from './circleTuning';
import { KIND_AI } from './config';
import { CENTER, FEET, KIND, flatWorld, rig, stepUntil, type Rig } from './nopperaTestKit';

/**
 * NOPPERA-1（docs/design/NOPPERA-1.md §4.3・§4.4・§6）PR1 の ユニット: AC4〜11・13・14・22・34。
 * 回りこみの 段は `m.circleInfo(id)` に 聞く（docs/tickets/NOPPERA-1-contract.md）。
 */

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const DEG = 180 / Math.PI;

const wrap = (d: number): number => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
const angleOf = (p: Vec3, c: Vec3): number => Math.atan2(p.z - c.z, p.x - c.x) * DEG;
const flatDist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);
const phaseOf = (r: Rig, id: number) => r.m.circleInfo(id)?.phase ?? null;
const attacking = (r: Rig, id: number) => r.info(id).state === 'attack';

/** 次の 攻撃が 始まるまで 進め、「まわる」の あいだの 角度の 合計（符号つき）と 距離を 集める */
function watchOrbit(r: Rig, id: number, max: number) {
  let prev = { ...r.info(id).position };
  let total = 0;
  let onRing = false;
  const ringDists: number[] = [];
  const n = stepUntil(r, () => attacking(r, id), max, () => {
    const p = r.info(id).position;
    if (phaseOf(r, id) === 'circle') {
      total += wrap(angleOf(p, r.player.position) - angleOf(prev, r.player.position));
      const d = flatDist(p, r.player.position);
      if (d <= CIRCLE_TUNING.ringRadius + CIRCLE_TUNING.ringSlack) onRing = true;
      if (onRing) ringDists.push(d);
    }
    prev = { ...p };
  });
  return { steps: n, total, ringDists };
}

describe('§4.3 追い方の 数の 表（CIRCLE_TUNING）', () => {
  it('仕様書の 数と 同じ', () => {
    expect(CIRCLE_TUNING).toMatchObject({
      approachAngleDeg: 20, // ア: ななめの 角度
      enterDistance: 6, // ア → イ
      ringRadius: 5,
      ringSlack: 1,
      leaveDistance: 8, // イ → ア
      sweepMinDeg: 90,
      sweepMaxDeg: 180,
      orbitMaxSteps: 240,
      pounceMaxSteps: 120,
      blockedSteps: 15,
      straightSteps: 180,
      giveUpSteps: 600,
      ignoreSteps: 180,
      reachDy: 2.5,
    });
  });
});

describe('AC4: 回りこみ', () => {
  it('ア: 近づく ときは プレイヤーへの 線から 20 度 ななめに 走る', () => {
    const r = rig();
    const id = r.spawn();
    expect(stepUntil(r, () => phaseOf(r, id) === 'approach', 120)).toBeGreaterThan(0);
    r.step(2);
    const a = { ...r.info(id).position };
    r.step(1);
    const b = r.info(id).position;
    const move = Math.atan2(b.z - a.z, b.x - a.x) * DEG;
    const toPlayer = Math.atan2(r.player.position.z - a.z, r.player.position.x - a.x) * DEG;
    expect(Math.abs(wrap(move - toPlayer))).toBeCloseTo(20, 0);
  });

  it('12 ブロック先から 最初の 合図までに 90 度 以上 まわり、輪に ついてからは 4〜6 ブロック。20 シードで 右まわりと 左まわりの 両方', () => {
    const signs = new Set<number>();
    for (const seed of SEEDS) {
      const r = rig({ seed });
      const id = r.spawn();
      const o = watchOrbit(r, id, 900);
      expect(o.steps, `seed ${seed}: 攻撃を 始める`).toBeGreaterThan(0);
      expect(Math.abs(o.total), `seed ${seed}: まわった 角度`).toBeGreaterThanOrEqual(90 - 2);
      expect(o.ringDists.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const d of o.ringDists) {
        expect(d, `seed ${seed}: 輪の 距離`).toBeGreaterThanOrEqual(4 - 0.05);
        expect(d, `seed ${seed}: 輪の 距離`).toBeLessThanOrEqual(6 + 0.05);
      }
      expect(flatDist(r.info(id).position, r.player.position), `seed ${seed}: 攻撃を 始める 距離`).toBeLessThanOrEqual(YOKAI_STATS[KIND].reach + 0.1);
      signs.add(Math.sign(o.total));
    }
    expect([...signs].sort()).toEqual([-1, 1]);
  });
});

describe('AC5: 隙の あとは 反対まわり', () => {
  it('2 回目の 回りこみは 1 回目と 反対（シード 8 こ）。次の 攻撃は 「隙のあと 1.5 秒」より あと', () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const r = rig({ seed });
      const id = r.spawn();
      const first = watchOrbit(r, id, 900);
      expect(first.steps, `seed ${seed}`).toBeGreaterThan(0);
      expect(stepUntil(r, () => !attacking(r, id), 300), `seed ${seed}: 攻撃が おわる`).toBeGreaterThan(0);
      const second = watchOrbit(r, id, 900);
      expect(second.steps, `seed ${seed}: 2 回目`).toBeGreaterThanOrEqual(90);
      expect(Math.sign(second.total), `seed ${seed}: 反対まわり`).toBe(-Math.sign(first.total));
    }
  });
});

/** 輪の 片がわ（z が プレイヤー +3 より 先）を ふさぐ 地形 */
const BAND = Math.floor(CENTER) + 3;
function blocked(kind: 'wall' | 'water' | 'cliff') {
  const w = flatWorld();
  const x0 = Math.floor(CENTER) - 10;
  const x1 = Math.floor(CENTER) + 10;
  if (kind === 'wall') w.fill(x0, FEET, BAND, x1, FEET + 1, BAND, 'stone'); // 2 段の 段差
  if (kind === 'water') w.fill(x0, FEET - 4, BAND, x1, FEET - 1, BAND + 8, 'water');
  if (kind === 'cliff') w.fill(x0, FEET - 4, BAND, x1, FEET - 1, BAND + 8, 'air'); // 4 段の 落差
  return w;
}

describe('AC6: まわる 道が ふさがったら', () => {
  for (const kind of ['wall', 'water', 'cliff'] as const) {
    it(`${kind}: 体は 入らない・おりない。反対まわりは 「まわる」1 回に つき 1 回だけ。攻撃まで 行ける`, () => {
      let flipped = 0;
      for (const seed of SEEDS) {
        const r = rig({ seed, world: blocked(kind) });
        const id = r.spawn();
        const rad = KIND_AI[KIND].radius;
        let prev = { ...r.info(id).position };
        let sign = 0;
        let flips = 0;
        let inCircle = false;
        const n = stepUntil(r, () => attacking(r, id), 1500, () => {
          const p = r.info(id).position;
          expect(p.z + rad * 0.99, `seed ${seed}: ふさいだ 所に 入らない`).toBeLessThanOrEqual(BAND + 1e-6);
          expect(p.y, `seed ${seed}: おりない`).toBeGreaterThanOrEqual(FEET - 1e-6);
          if (phaseOf(r, id) === 'circle') {
            if (!inCircle) (flips = 0), (sign = 0);
            const d = wrap(angleOf(p, r.player.position) - angleOf(prev, r.player.position));
            const s = Math.abs(d) > 0.2 ? Math.sign(d) : 0;
            if (s !== 0 && sign !== 0 && s !== sign) {
              flips++;
              flipped++;
              expect(flips, `seed ${seed}: 反対まわりは 1 回だけ`).toBeLessThanOrEqual(1);
            }
            if (s !== 0) sign = s;
            inCircle = true;
          } else inCircle = false;
          prev = { ...p };
        });
        expect(n, `seed ${seed}: 攻撃を 始める`).toBeGreaterThan(0);
      }
      expect(flipped, '反対まわりに 変えた シードが ある').toBeGreaterThan(0);
    });
  }

  it('1 段の 段差は のぼって まわり続ける', () => {
    let climbed = 0;
    for (const seed of SEEDS.slice(0, 10)) {
      const w = flatWorld();
      w.fill(Math.floor(CENTER) - 10, FEET, BAND, Math.floor(CENTER) + 10, FEET, BAND + 8, 'stone');
      const r = rig({ seed, world: w });
      const id = r.spawn();
      let top = FEET as number;
      const n = stepUntil(r, () => attacking(r, id), 900, () => void (top = Math.max(top, r.info(id).position.y)));
      expect(n, `seed ${seed}`).toBeGreaterThan(0);
      if (top >= FEET + 1 - 1e-6) climbed++;
    }
    expect(climbed, '段の 上を 通った シードが ある').toBeGreaterThan(0);
  });
});

describe('AC7: せまい 坑道では まっすぐ 近づく', () => {
  it('はば 3・高さ 3 の 長い 坑道: 600 ステップ 以内に 攻撃を 始める（「まっすぐ」の 段を 通る）', () => {
    const cz = Math.floor(CENTER);
    const w = flatWorld();
    w.fill(16, FEET, cz - 2, 80, FEET + 2, cz - 2, 'stone');
    w.fill(16, FEET, cz + 2, 80, FEET + 2, cz + 2, 'stone');
    w.fill(16, FEET + 3, cz - 2, 80, FEET + 3, cz + 2, 'stone'); // 天井
    const r = rig({ world: w });
    const id = r.spawn(CENTER + 12, CENTER);
    let straight = false;
    const n = stepUntil(r, () => attacking(r, id), 600, () => void (straight ||= phaseOf(r, id) === 'straight'));
    expect(n).toBeGreaterThan(0);
    expect(straight).toBe(true);
  });
});

describe('AC8: とどかない 所に いる プレイヤー', () => {
  it('高さ 4 の 柱の 上: 攻撃せず、気づいてから 600 ステップで 「さがす」。そのあと 180 ステップは 気づかず、また 追う', () => {
    const w = flatWorld();
    w.fill(Math.floor(CENTER), FEET, Math.floor(CENTER), Math.floor(CENTER), FEET + 3, Math.floor(CENTER), 'stone');
    const r = rig({ world: w, player: { x: CENTER, y: FEET + 4, z: CENTER } });
    const id = r.spawn();
    let attacks = 0;
    const count = () => void (attacking(r, id) && attacks++);
    expect(stepUntil(r, () => r.info(id).state === 'chase', 120)).toBeGreaterThan(0);
    const gaveUp = stepUntil(r, () => r.info(id).state === 'search', 700, count);
    expect(gaveUp, '気づいてから あきらめるまで').toBeGreaterThanOrEqual(595);
    expect(gaveUp).toBeLessThanOrEqual(605);
    const again = stepUntil(r, () => r.info(id).state === 'chase', 400, count);
    expect(again, 'あきらめた あと 3 秒は 気づかない').toBeGreaterThanOrEqual(180 - 1);
    expect(again, '3 秒の あとは 今と 同じ（また 気づく）').toBeLessThanOrEqual(180 + 60);
    expect(attacks).toBe(0);
  });
});

describe('AC9: 見失う・はなれる', () => {
  it('壁で かくれて 60 ステップで 「さがす」', () => {
    const r = rig();
    const id = r.spawn();
    expect(stepUntil(r, () => r.info(id).state === 'chase', 120)).toBeGreaterThan(0);
    const c = Math.floor(CENTER);
    r.world.fill(c - 1, FEET, c - 1, c + 1, FEET + 2, c + 1, 'stone');
    r.world.fill(c, FEET, c, c, FEET + 1, c, 'air');
    const n = stepUntil(r, () => r.info(id).state === 'search', 200);
    expect(n).toBeGreaterThanOrEqual(55);
    expect(n).toBeLessThanOrEqual(65);
  });
  it('24 ブロックより 遠いと あきらめる', () => {
    const r = rig();
    const id = r.spawn();
    expect(stepUntil(r, () => r.info(id).state === 'chase', 120)).toBeGreaterThan(0);
    r.player.position.x = r.info(id).position.x - 25;
    r.step(2);
    expect(r.info(id).state).toBe('search');
  });
});

/** 攻撃を 始めた ステップで 止める */
function untilAttack(r: Rig, id: number): void {
  expect(stepUntil(r, () => attacking(r, id), 900), '攻撃を 始める').toBeGreaterThan(0);
}

describe('AC10・AC11: 当たる 時と 隙', () => {
  it('合図の おわり（36 ステップ目）に 1 回だけ 当たり、体力 2', () => {
    const r = rig();
    const id = r.spawn();
    untilAttack(r, id);
    r.m.takeHookEvents();
    const tickAtHit: number[] = [];
    let seen = 0;
    stepUntil(r, () => !attacking(r, id), 300, () => {
      for (const e of r.m.takeHookEvents()) if (e.type === 'attackHit') seen++;
      if (seen && !tickAtHit.length) tickAtHit.push(r.info(id).attackTick);
    });
    expect(tickAtHit).toEqual([36]);
    expect(seen).toBe(1);
    expect(r.hits).toEqual([{ amount: 2, by: KIND }]);
  });

  it('隙 120 ステップ: 歩かない・向きが 同じ・ふれても 体力が へらない・たたくと へる。攻撃の 合計 2.8 秒', () => {
    const r = rig();
    const id = r.spawn();
    untilAttack(r, id);
    expect(stepUntil(r, () => r.info(id).attackTick >= 48, 100)).toBeGreaterThan(0);
    const at = { ...r.info(id).position };
    const yaw = r.info(id).yawDeg;
    const hitsBefore = r.hits.length;
    let still = 0;
    let last = r.info(id).attackTick;
    stepUntil(r, () => !attacking(r, id), 300, () => {
      if (!attacking(r, id)) return;
      still++;
      last = r.info(id).attackTick;
      const e = r.info(id);
      expect(flatDist(e.position, at)).toBeLessThan(1e-9);
      expect(e.yawDeg).toBeCloseTo(yaw, 9);
      if (still === 20) r.player.position = { x: at.x + 3, y: FEET, z: at.z + 3 }; // 後ろへ 回りこんでも 向かない
    });
    expect(last, '攻撃の さいごの ステップ（2.8 秒 = 168）').toBeGreaterThanOrEqual(167);
    expect(last).toBeLessThanOrEqual(168);
    expect(still).toBeGreaterThanOrEqual(119);
    expect(r.hits.length).toBe(hitsBefore);
  });

  it('隙の あいだは ふれても 体力が へらない（体当たりなし）。たたくと 体力が へる', () => {
    const r = rig();
    const id = r.spawn();
    untilAttack(r, id);
    stepUntil(r, () => r.info(id).attackTick >= 60, 100);
    const before = r.hits.length;
    const p = r.info(id).position;
    r.player.position = { x: p.x, y: FEET, z: p.z };
    r.step(30);
    expect(attacking(r, id)).toBe(true);
    expect(r.hits.length).toBe(before);
    const hp = r.info(id).hp;
    expect(r.m.damage(id, 1, { x: p.x + 1, y: FEET, z: p.z })).toBe(1);
    expect(r.info(id).hp).toBe(hp - 1);
  });

  it('合図・隙の あいだに たたいても わざの 長さは かわらない', () => {
    const r = rig();
    const id = r.spawn();
    untilAttack(r, id);
    let last = 0;
    let n = 0;
    stepUntil(r, () => !attacking(r, id), 300, () => {
      n++;
      if (attacking(r, id)) last = r.info(id).attackTick;
      if (n === 10 || n === 100) r.m.damage(id, 1, { x: CENTER, y: FEET, z: CENTER });
    });
    expect(last).toBeGreaterThanOrEqual(167);
    expect(last).toBeLessThanOrEqual(168);
  });
});

describe('AC13: 真後ろへ 歩くと 当たらない', () => {
  it('合図の あいだに 4.0 ブロック/秒で はなれる（シード 6 こ）', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const r = rig({ seed });
      const id = r.spawn();
      untilAttack(r, id);
      const e = r.info(id).position;
      const d = flatDist(r.player.position, e);
      const ux = (r.player.position.x - e.x) / d;
      const uz = (r.player.position.z - e.z) / d;
      stepUntil(r, () => r.info(id).attackTick >= 48, 100, () => {
        r.player.position.x += (ux * 4) / 60;
        r.player.position.z += (uz * 4) / 60;
      });
      expect(r.hits, `seed ${seed}`).toEqual([]);
    }
  });
});

describe('AC14: パリィ', () => {
  it('成功: 体力が へらない・攻撃が 取り消される・よろけ 90 ステップ・次の 1 回が 2 倍', () => {
    const r = rig({ extra: { parry: { hit: () => ({ result: 'success', amount: 0 }) } } });
    const id = r.spawn();
    untilAttack(r, id);
    const cancelled = stepUntil(r, () => !attacking(r, id), 100);
    expect(cancelled).toBeGreaterThan(0);
    expect(cancelled).toBeLessThanOrEqual(36);
    expect(r.hits).toEqual([]);
    expect(r.m.stagger(id)).toMatchObject({ double: true });
    expect(r.m.stagger(id)!.ticksLeft).toBeGreaterThanOrEqual(89);
    const hp = r.info(id).hp;
    r.m.damage(id, 1, { x: CENTER, y: FEET, z: CENTER });
    expect(r.info(id).hp).toBe(hp - 2);
    // よろけが おわったら 「はなれる」から
    r.step(95);
    expect(phaseOf(r, id)).toBe('leave');
  });
});

describe('AC22: 2 人プレイの ねらい', () => {
  function duo(seed = 1) {
    const p2 = { position: { x: 5, y: FEET, z: 5 }, targetable: true, hurt: () => true };
    const r = rig({ seed, extra: { partner: () => p2 } });
    return { r, p2 };
  }
  it('まわって いる とちゅうで より 近い 人に かわる（角度の 数えは 0 に もどらない）。攻撃中は かわらない。たおれたら もう 1 人へ', () => {
    const { r, p2 } = duo();
    const id = r.spawn();
    expect(stepUntil(r, () => phaseOf(r, id) === 'circle' && r.m.circleInfo(id)!.swept > 30, 600)).toBeGreaterThan(0);
    expect(r.m.circleInfo(id)!.who).toBe(1);
    const swept = r.m.circleInfo(id)!.swept;
    const e = r.info(id).position;
    // 妖怪から 3（1P は 4〜6）の 所へ 2P が 来る
    p2.position = { x: e.x + 3, y: FEET, z: e.z };
    r.step(1);
    expect(r.m.circleInfo(id)!.who).toBe(2);
    expect(r.m.circleInfo(id)!.swept).toBeGreaterThanOrEqual(swept);
    expect(stepUntil(r, () => attacking(r, id), 900)).toBeGreaterThan(0);
    const who = r.m.circleInfo(id)!.who;
    const q = r.info(id).position;
    const other = who === 2 ? r.player : p2;
    other.position = { x: q.x + 0.8, y: FEET, z: q.z };
    r.step(20);
    expect(r.m.circleInfo(id)!.who, '攻撃中は かわらない').toBe(who);
  });

  it('ねらった 2P が たおれると 1P へ', () => {
    const { r, p2 } = duo();
    p2.position = { x: CENTER + 8, y: FEET, z: CENTER };
    const id = r.spawn(CENTER + 14, CENTER);
    expect(stepUntil(r, () => r.m.circleInfo(id)?.who === 2, 120)).toBeGreaterThan(0);
    p2.targetable = false;
    r.step(2);
    expect(r.m.circleInfo(id)!.who).toBe(1);
  });
});

describe('AC34: 重さ（ブロックを 見る 回数）', () => {
  it('1 体 → 3 体で 1 ステップあたり 3.6 倍 以下', () => {
    const measure = (n: number): number => {
      const world = flatWorld();
      let calls = 0;
      const get = world.getBlock.bind(world);
      const solid = world.isSolid.bind(world);
      world.getBlock = (x, y, z) => (calls++, get(x, y, z));
      world.isSolid = (x, y, z) => (calls++, solid(x, y, z));
      const r = rig({ world });
      for (let i = 0; i < n; i++) r.spawn(CENTER + 12 * Math.cos(i * 2.1), CENTER + 12 * Math.sin(i * 2.1));
      calls = 0;
      r.step(600);
      return calls / 600;
    };
    const one = measure(1);
    expect(one).toBeGreaterThan(0);
    expect(measure(3)).toBeLessThanOrEqual(one * 3.6);
  });
});
