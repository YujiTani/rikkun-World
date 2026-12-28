import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { PlayerCombatImpl } from '../../combat/PlayerCombat';
import { rig as playerRig } from '../../combat/knockbackTestKit';
import { YokaiManager } from './YokaiManager';
import { CENTER, FEET, OX, flatWorld, pairApi, pairRig, stepUntil, type PairRig } from './yukiPairTestKit';

/**
 * YUKI-1 PR3（docs/design/YUKI-1.md §4.3）の ペア: AC21〜AC24・AC38・AC39（実績の 知らせ）。
 * 出方は yukiSpawn.test.ts、重なった ときの よけ場所（AC20）は yukiDodge.test.ts。
 */

const SEEDS = Array.from({ length: 10 }, (_, i) => i + 1);

describe('AC21: 非同期', () => {
  it.each(SEEDS)('シード %i: 7,200 ステップで 2 人とも 攻撃して いる ステップが ある', (seed) => {
    const r = pairRig({ seed });
    const { jijii, onna } = r.pair();
    let both = 0;
    for (let k = 0; k < 7200; k++) {
      r.step(1);
      if (r.attacking(jijii) && r.attacking(onna)) both++;
    }
    expect(both).toBeGreaterThanOrEqual(1);
  });
  it.each(['recover', 'stagger'])('片方が %s でも、もう 片方の「次の 攻撃まで」は 止まらない', (how) => {
    const r = pairRig();
    const { jijii, onna } = r.pair({ aiJijii: true, aiOnna: false });
    // 雪じじいが 攻撃して、「次の 攻撃まで」を 数えはじめる ところ
    expect(stepUntil(r, () => r.attacking(jijii), 600)).toBeGreaterThan(0);
    expect(stepUntil(r, () => !r.attacking(jijii), 600)).toBeGreaterThan(0);
    if (how === 'recover') {
      r.m.attackNow(onna, 'breath' as never);
      r.step(1);
    } else expect(r.m.applyStagger(onna, 'parry')).toBe(true);
    const before = r.m.moveInfo(jijii)!.cool;
    expect(before).toBeGreaterThan(5);
    r.step(5);
    expect(r.m.moveInfo(jijii)!.cool).toBe(before - 5);
  });
});

describe('AC22: 続けては やられない', () => {
  /** 本物の プレイヤーの 体力・当たらない 時間で ペアと 戦う（動かない） */
  function fight(seed: number) {
    const p = playerRig();
    expect(p.combat).toBeInstanceOf(PlayerCombatImpl);
    const feet = p.st.position.y;
    const home = { ...p.st.position };
    const m = new YokaiManager({
      world: p.world,
      time: { phase: () => 'night', brightness: () => 1, dollBrightness: () => 1, onPhaseChange: () => () => {} } as never,
      getPlayer: () => p.st,
      combat: p.combat,
      inventory: { add: () => 0, count: () => 0 } as never,
      seed,
    });
    m.config.yokaiAutoSpawn = false;
    pairApi(m).spawnPair({ x: home.x - 4, y: feet, z: home.z }, { x: home.x - 4, y: feet, z: home.z + 2.5 }, {});
    const frozen = () => (p.combat as unknown as { frozen(): boolean }).frozen();
    const losses: { at: number; afterFreeze: boolean }[] = [];
    let longest = 0;
    let run = 0;
    let wasFrozen = false;
    for (let k = 1; k <= 3600; k++) {
      p.st.position = { ...home };
      const hp = p.combat.hp();
      p.step(1);
      m.update(1 / 60);
      const f = frozen();
      run = f ? run + 1 : 0;
      longest = Math.max(longest, run);
      if (p.combat.hp() < hp) {
        losses.push({ at: k, afterFreeze: wasFrozen });
        wasFrozen = false;
        p.combat.setHp(p.combat.maxHp());
      }
      if (f) wasFrozen = true;
    }
    return { losses, longest };
  }
  it.each([1, 2, 3])('シード %i: へる 間かくは 90 以上（こおった あとは 120 以上）・こおるのは 60 まで', (seed) => {
    const { losses, longest } = fight(seed);
    expect(losses.length).toBeGreaterThan(3);
    for (let i = 1; i < losses.length; i++) expect(losses[i]!.at - losses[i - 1]!.at, `${i} 回目`).toBeGreaterThanOrEqual(losses[i]!.afterFreeze ? 120 : 90);
    expect(longest).toBeLessThanOrEqual(60);
  });
});

/** 弓で 雪女を ねらう ペアの 場面。雪じじいだけ ai */
function coverScene(seed: number, o: { gap?: number; who?: 1 | 2 } = {}) {
  let aiming = false;
  let onnaId = -1;
  const rr: { r?: PairRig } = {};
  const who = o.who ?? 1;
  const second = { position: { x: OX - 7, y: FEET, z: CENTER }, targetable: true, hurt: () => true };
  const aimer = (): Vec3 => (who === 2 ? second.position : rr.r!.player.position);
  const bowAim = (w: 1 | 2) => {
    if (!aiming || w !== who) return null;
    const p = rr.r!.m.list().find((e) => e.id === onnaId)!.position;
    const e = { x: aimer().x, y: aimer().y + 1.6, z: aimer().z };
    const d = { x: p.x - e.x, y: p.y + 0.75 - e.y, z: p.z - e.z };
    const n = Math.hypot(d.x, d.y, d.z);
    return { origin: e, dir: { x: d.x / n, y: d.y / n, z: d.z / n } };
  };
  const r = pairRig({ seed, player: { x: OX + 7, y: FEET, z: CENTER }, extra: { bowAim, ...(who === 2 ? { partner: () => second as never } : {}) } });
  rr.r = r;
  const { jijii, onna } = r.pair({ aiJijii: true, aiOnna: false }, r.at(OX, CENTER + (o.gap ?? 3)), r.at(OX, CENTER));
  onnaId = onna;
  const onnaPos = () => r.m.list().find((e) => e.id === onna)!.position;
  return { ...r, jijii, onna, onnaPos, aimer, aim: () => (aiming = true) };
}
/** 100 ステップの あいだに 出た 壁（なければ null） */
function wallWithin(t: ReturnType<typeof coverScene>, n = 100) {
  t.aim();
  for (let k = 0; k < n; k++) {
    t.step(1);
    const w = t.m.iceWalls()[0];
    if (w) return w;
  }
  return null;
}

describe('AC23: かばう', () => {
  it.each([0, 25, 50, 75])('シード %i から 25 こ: 70% 前後で 雪女の 1.5 前に 壁', (first) => {
    let n = 0;
    for (let seed = first + 1; seed <= first + 25; seed++) {
      const t = coverScene(seed);
      const w = wallWithin(t);
      if (!w) continue;
      n++;
      const cx = (w.box.min.x + w.box.max.x) / 2;
      const cz = (w.box.min.z + w.box.max.z) / 2;
      const p = t.onnaPos();
      expect(Math.hypot(cx - (p.x + 1.5), cz - p.z), `seed ${seed}`).toBeLessThanOrEqual(0.75);
    }
    // 25 こずつなので ゆるめ（100 こで 70 ±15 は 下の 合計で）
    expect(n).toBeGreaterThanOrEqual(10);
  });
  it('100 こ あわせて 70 ±15', () => {
    let n = 0;
    for (let seed = 1; seed <= 100; seed++) if (wallWithin(coverScene(seed))) n++;
    expect(n).toBeGreaterThanOrEqual(55);
    expect(n).toBeLessThanOrEqual(85);
  });
  it('雪女の 体力が へった ときも かばう（当てた 人の 方へ）', () => {
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const t = coverScene(seed);
      t.m.damage(t.onna, 1, { ...t.player.position });
      for (let k = 0; k < 100; k++) {
        t.step(1);
        const w = t.m.iceWalls()[0];
        if (!w) continue;
        n++;
        expect((w.box.min.x + w.box.max.x) / 2, `seed ${seed}`).toBeGreaterThan(t.onnaPos().x);
        break;
      }
    }
    expect(n).toBeGreaterThanOrEqual(12);
  });
  it('雪女の 隙の 間は 出さない', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const t = coverScene(seed);
      t.m.attackNow(t.onna, 'breath' as never);
      expect(stepUntil(t, () => t.m.moveInfo(t.onna)?.phase === 'recover', 200)).toBeGreaterThan(0);
      expect(wallWithin(t, 100), `seed ${seed}`).toBeNull();
    }
  });
  it('雪女の よろけの 間は 出さない', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const t = coverScene(seed);
      expect(t.m.applyStagger(t.onna, 'parry')).toBe(true);
      t.aim();
      for (let k = 0; k < 80 && t.m.stagger(t.onna); k++) {
        t.step(1);
        expect(t.m.iceWalls(), `seed ${seed}`).toHaveLength(0);
      }
    }
  });
  it('2 人が 8 より 遠いと 出さない', () => {
    for (let seed = 1; seed <= 30; seed++) expect(wallWithin(coverScene(seed, { gap: 10 }), 60), `seed ${seed}`).toBeNull();
  });
  it('2 人プレイ: 雪じじいが 1P を 追って いても、2P が ねらうと 壁は 2P の 方', () => {
    let n = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const t = coverScene(seed, { who: 2 });
      t.player.position = { x: OX + 3, y: FEET, z: CENTER + 3 };
      const w = wallWithin(t);
      if (!w) continue;
      n++;
      expect((w.box.min.x + w.box.max.x) / 2, `seed ${seed}`).toBeLessThan(t.onnaPos().x);
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('AC24: のこされた とき', () => {
  /** 生き残りが 1 回 攻撃を 終えた 直後に、相手を たおす */
  function widow(dead: 'jijii' | 'onna', seed: number) {
    const r = pairRig({ seed, player: { x: OX + (dead === 'jijii' ? 4.5 : 6), y: FEET, z: CENTER } });
    const ids = r.pair({ aiJijii: dead === 'onna', aiOnna: dead === 'jijii' });
    const alive = dead === 'jijii' ? ids.onna : ids.jijii;
    expect(stepUntil(r, () => r.attacking(alive), 600)).toBeGreaterThan(0);
    expect(stepUntil(r, () => !r.attacking(alive), 600)).toBeGreaterThan(0);
    r.kill(ids[dead]);
    return { r, alive };
  }
  for (const dead of ['jijii', 'onna'] as const) {
    it(`${dead} を たおすと、のこった 方は 90 動かず 攻撃せず、そのあと 24〜36 で 攻撃。ダメージは 2 倍に ならない`, () => {
      for (const seed of [1, 2, 3, 4, 5]) {
        const { r, alive } = widow(dead, seed);
        const info = () => r.m.list().find((e) => e.id === alive)!;
        r.step(1);
        const p = { ...info().position };
        const hp = info().hp;
        r.m.damage(alive, 1, { ...r.player.position });
        expect(info().hp).toBe(hp - 1);
        let at = 1;
        while (!r.attacking(alive) && at < 400) {
          r.step(1);
          at++;
          if (at < 85) expect(Math.hypot(info().position.x - p.x, info().position.z - p.z), `seed ${seed}`).toBeLessThan(0.3);
        }
        expect(at, `seed ${seed}`).toBeGreaterThanOrEqual(90 + 24 - 1);
        expect(at, `seed ${seed}`).toBeLessThanOrEqual(90 + 36 + 3);
      }
    });
    it(`${dead} を たおすと、のこった 方の 攻撃の 途中なら 取り消す`, () => {
      const r = pairRig({ player: { x: OX + 3, y: FEET, z: CENTER } });
      const ids = r.pair({ aiJijii: false, aiOnna: false });
      const alive = dead === 'jijii' ? ids.onna : ids.jijii;
      r.m.attackNow(alive, (dead === 'jijii' ? 'breath' : 'staff') as never);
      r.step(20);
      r.kill(ids[dead]);
      r.step(2);
      expect(r.attacking(alive)).toBe(false);
      r.step(200);
      expect(r.hits).toEqual([]);
    });
  }
  it('雪女が たおれると、まだ 落ちて いない つららは 消える', () => {
    const r = pairRig();
    const { onna } = r.pair({ aiJijii: false, aiOnna: false });
    r.m.attackNow(onna, 'icicle' as never);
    r.step(10);
    const shadows = () => (r.m as unknown as { icicleShadows(): unknown[] }).icicleShadows();
    expect(shadows().length).toBeGreaterThan(0);
    r.kill(onna);
    r.step(1);
    expect(shadows()).toEqual([]);
    r.step(200);
    expect(r.hits).toEqual([]);
  });
  it('雪じじいを たおすと 30 ステップ以内に 壁が 消える', () => {
    const r = pairRig();
    const { jijii } = r.pair({ aiJijii: false, aiOnna: false });
    r.m.attackNow(jijii, 'wall');
    r.step(100);
    expect(r.m.iceWalls()).toHaveLength(1);
    r.kill(jijii);
    r.step(31);
    expect(r.m.iceWalls()).toEqual([]);
  });
  it('同じ ステップで 2 人 たおすと 何も 起きない', () => {
    const r = pairRig();
    const { jijii, onna } = r.pair({ aiJijii: false, aiOnna: false });
    r.kill(jijii);
    r.kill(onna);
    r.step(200);
    expect(r.m.list()).toEqual([]);
    expect(r.hits).toEqual([]);
  });
  it('相手が 遠くで 消えた ときは ひるまず、次の 攻撃は 36〜60 のまま', () => {
    const r = pairRig({ world: flatWorld(256, 96), player: { x: OX + 6, y: FEET, z: CENTER } });
    const { jijii, onna } = r.pair({ aiJijii: true, aiOnna: true }, r.at(OX), r.at(OX + 150));
    expect(stepUntil(r, () => r.attacking(jijii), 70)).toBeGreaterThan(0);
    expect(r.m.list().find((e) => e.id === onna), '遠いので 消えた').toBeUndefined();
    expect(stepUntil(r, () => !r.attacking(jijii), 600)).toBeGreaterThan(0);
    const next = stepUntil(r, () => r.attacking(jijii), 400);
    expect(next).toBeGreaterThanOrEqual(36 - 1);
    expect(next).toBeLessThanOrEqual(60 + 2);
  });
});

describe('AC39: 実績「ゆきの ふたり」の 知らせ（onPairDefeat）', () => {
  function scene() {
    const got: unknown[] = [];
    const r = pairRig({ extra: { onPairDefeat: (i: unknown) => got.push(i) } as never });
    const ids = r.pair({ aiJijii: false, aiOnna: false });
    return { ...r, ...ids, got };
  }
  it('2 人目を たおした ときに 1 回だけ', () => {
    const t = scene();
    t.kill(t.jijii);
    t.step(100);
    expect(t.got).toEqual([]);
    t.kill(t.onna);
    t.step(100);
    expect(t.got).toEqual([{ hit1: true, hit2: false }]);
  });
  it('2P が 1 体、1P が もう 1 体 → 2 人とも 当てた 知らせ', () => {
    const t = scene();
    t.m.damage(t.jijii, 9999, { ...t.player.position }, undefined, 'player', 2);
    t.kill(t.onna);
    t.step(10);
    expect(t.got).toEqual([{ hit1: true, hit2: true }]);
  });
  it('片方が 遠くで 消えた あと、もう 片方を たおしても 0 回', () => {
    const got: unknown[] = [];
    const r = pairRig({ world: flatWorld(256, 96), player: { x: OX + 6, y: FEET, z: CENTER }, extra: { onPairDefeat: (i: unknown) => got.push(i) } as never });
    const { jijii, onna } = r.pair({ aiJijii: false, aiOnna: false }, r.at(OX), r.at(OX + 150));
    r.step(5);
    expect(r.m.list().find((e) => e.id === onna), '遠いので 消えた').toBeUndefined();
    r.kill(jijii);
    r.step(100);
    expect(got).toEqual([]);
  });
  it('1 人ずつ 出した 2 体は ペアと 数えない', () => {
    const got: unknown[] = [];
    const r = pairRig({ extra: { onPairDefeat: (i: unknown) => got.push(i) } as never });
    const a = r.spawn({});
    const b = r.spawn({ kind: 'yuki_onna' as never, x: OX, z: CENTER + 2.5 });
    r.kill(a);
    r.kill(b);
    r.step(10);
    expect(got).toEqual([]);
  });
});

describe('AC38: 重さ', () => {
  function looks(pairs: number): number {
    const world = flatWorld();
    let n = 0;
    for (const name of ['getBlock', 'isSolid'] as const) {
      const w = world as unknown as Record<string, ((...a: number[]) => unknown) | undefined>;
      const f = w[name]!.bind(world);
      w[name] = (...a: number[]) => (n++, f(...a));
    }
    const r = pairRig({ world, player: { x: OX + 6, y: FEET, z: CENTER } });
    for (let i = 0; i < pairs; i++) r.pair({}, r.at(OX, CENTER + i * 8), r.at(OX, CENTER + i * 8 + 2.5));
    n = 0;
    r.step(1800);
    return n;
  }
  it('ペア 2 組は 1 組の 2.4 倍 以下', () => {
    const one = looks(1);
    expect(one).toBeGreaterThan(0);
    expect(looks(2)).toBeLessThanOrEqual(one * 2.4);
  });
});
