import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BladeStepContext, BowStepContext, Vec3, YokaiTitle } from '../../contracts';
import { createW2Settings } from '../../contracts';
import { createBladeSystem } from '../../tools/blade/BladeSystem';
import { createBowSystem } from '../../tools/bow/BowSystem';
import { createYokaiHook } from '../hook';
import { YOKAI_STATS } from '../stats';
import { TITLE_RULES } from '../title';
import { AI_CONST, KIND_AI } from './config';
import { CENTER, FEET, KIND, REACT_STEPS, WALK, attackFrom, blocks, flat, flatWorld, rig, stepUntil, until, type Rig } from './momenTestKit';
import { SOAR_TUNING as T } from './soarTuning';

/**
 * MOMEN-1（docs/design/MOMEN-1.md §4.3・§6）PR1 の ユニット: AC3〜9・12・15・46（79・80・82・83 は momenWait.test.ts）。
 * 段は `m.soarInfo(id)` に 聞く（docs/tickets/MOMEN-1-contract.md）。
 */

const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const DIVE = ['windup', 'dive', 'overshoot', 'recover'];
const attack = (title: YokaiTitle) => (title === 'nushi' ? 6 : title === 'taisho' ? 5 : 4); // §4.3 の 表（M = 1）

/** 自然に 合図が 始まる（windup の step 0）まで */
function toWindup(r: Rig, id: number): void {
  expect(stepUntil(r, () => r.phase(id) === 'windup', 900), '合図が 始まる').toBeGreaterThan(0);
}
/** 影が 出たら、0.2 秒 おくれて dir へ 歩きつづける。隙まで 進める */
function walkAway(r: Rig, id: number, dir: 'side' | 'forward' | 'back'): void {
  let seen = 0;
  let ux = 0;
  let uz = 0;
  const n = stepUntil(r, () => r.phase(id) === 'recover', 600, () => {
    if (!seen && !r.soar(id)?.shadow) return;
    if (seen++ === 0) {
      const p = r.info(id).position;
      const d = flat(p, r.player.position);
      const tx = (p.x - r.player.position.x) / d;
      const tz = (p.z - r.player.position.z) / d;
      [ux, uz] = dir === 'side' ? [-tz, tx] : dir === 'forward' ? [tx, tz] : [-tx, -tz];
    }
    if (seen <= REACT_STEPS) return;
    r.player.position.x += (ux * WALK) / 60;
    r.player.position.z += (uz * WALK) / 60;
  });
  expect(n, '突進して 隙まで すすむ').toBeGreaterThan(0);
}

describe('飛ぶ動きの 数の 表（SOAR_TUNING）', () => {
  it('約束の 表と 同じ', () => {
    expect(T).toEqual({
      circleHeight: 12,
      circleRadius: 8,
      circleSlack: 2,
      minGroundGap: 4,
      climbMax: 4,
      noticeDy: 16,
      chaseDy: 24,
      circleMinSteps: 60,
      windupSteps: 60,
      aimLockStep: 30,
      diveSpeed: 14,
      aimHeight: 0.9,
      hitMargin: 0.4,
      overshootSteps: 12,
      overshootDistance: 2,
      lowHeight: 0.5,
      recoverSteps: 120,
      recoverSway: 0.5,
      riseSpeed: 6,
      giveUpSteps: 600,
    });
  });
});

describe('窓口', () => {
  it('yokai.soar(id) は soarInfo と 同じ。空を 飛ばない 妖怪・いない id は null', () => {
    const r = rig();
    const id = r.spawn(30);
    r.step(1);
    const hook = createYokaiHook(r.m).yokai;
    expect(r.soar(id)).toMatchObject({ phase: 'idle', aim: null, shadow: null });
    expect(hook.soar(id)).toEqual(r.soar(id));
    const other = r.m.spawn('karakasa', 20.5, FEET, 20.5, { ai: false });
    expect(hook.soar(other)).toBeNull();
    expect(hook.soar(99999)).toBeNull();
  });

  it('attackNow の hitInSteps = 合図 ＋ 今の 場所からの 道のり', () => {
    for (const d of [6, 8, 10]) {
      const r = rig();
      const id = r.spawn(d);
      r.step(1);
      const p = r.info(id).position;
      const dist = Math.hypot(flat(p, r.player.position), p.y - (r.player.position.y + T.aimHeight));
      const got = r.m.attackNow(id)!.hitInSteps;
      expect(Math.abs(got - (T.windupSteps + (dist / T.diveSpeed) * 60)), `${d}`).toBeLessThanOrEqual(2);
      expect(r.phase(id)).toBe('windup');
    }
  });
});

describe('AC3: まわる', () => {
  for (const [name, d, h] of [['遠い 所から', 18, T.circleHeight], ['低い 所から', 8, 4], ['真上の 近くから', 2, T.circleHeight]] as const) {
    it(`${name}: 高さ 12（±0.5）・よこ 6〜10 で 60 ステップ以上 まわってから 合図`, () => {
      const r = rig();
      const id = r.spawn(d, h);
      let inRing = 0;
      let moved = 0;
      let prev = { ...r.info(id).position };
      const n = stepUntil(r, () => r.phase(id) === 'windup', 900, () => {
        const p = r.info(id).position;
        const dist = flat(p, r.player.position);
        const step = flat(p, prev);
        expect(step, 'よこの 速さは 5 まで').toBeLessThanOrEqual((YOKAI_STATS[KIND].speed / 60) * 1.05);
        const ok =
          Math.abs(p.y - r.player.position.y - T.circleHeight) <= 0.5 && dist >= T.circleRadius - T.circleSlack - 0.05 && dist <= T.circleRadius + T.circleSlack + 0.05;
        if (r.phase(id) === 'circle') {
          inRing = ok ? inRing + 1 : 0;
          moved = ok ? moved + step : 0;
        }
        prev = { ...p };
      });
      expect(n, '合図が 始まる').toBeGreaterThan(0);
      expect(inRing).toBeGreaterThanOrEqual(T.circleMinSteps);
      expect(moved, '止まらずに まわる').toBeGreaterThan(2);
      expect(r.info(id).state).toBe('attack');
    });
  }

  it('高さの 差が 16 までは 気づく。17 は 気づかない', () => {
    const near = rig();
    const a = near.spawn(8, T.noticeDy);
    near.step(10);
    expect(near.phase(a)).toBe('circle');
    expect(near.info(a).state).toBe('chase');
    const far = rig();
    const b = far.spawn(8, T.noticeDy + 1);
    far.step(120);
    expect(far.phase(b)).toBe('idle');
  });

  it('追って いる 間は 高さの 差が 大きく なっても（24 まで）見うしなわず、下へ 追う', () => {
    const drop = T.chaseDy - T.circleHeight - 1; // 差は chaseDy - 1（気づく 16 より 大きい）
    const r = rig({ player: { x: CENTER, y: FEET + drop, z: CENTER } });
    const id = r.m.spawn(KIND, CENTER + 8, FEET + drop + T.circleHeight, CENTER, { ai: true, yawDeg: 270 });
    r.step(10);
    expect(r.phase(id)).toBe('circle');
    const y0 = r.info(id).position.y;
    r.player.position.y = FEET;
    expect(y0 - FEET).toBeGreaterThan(T.noticeDy);
    r.step(30);
    expect(r.phase(id)).toBe('circle');
    expect(r.info(id).position.y).toBeLessThan(y0 - 1);
  });
});

describe('AC4: 合図と 突進', () => {
  it('合図は 60 ステップで 空に 止まる。影と ねらいは 30 ステップ目から。そのあと 動いても 変わらない', () => {
    const r = rig();
    const id = r.spawn();
    toWindup(r, id);
    const at = { ...r.info(id).position };
    let locked: { aim: Vec3; shadow: object } | null = null;
    let playerAtLock: Vec3 | null = null;
    for (let s = 0; s < T.windupSteps; s++) {
      const info = r.soar(id)!;
      expect(info).toMatchObject({ phase: 'windup', step: s, who: 1 });
      expect(r.info(id).state).toBe('attack');
      expect(flat(r.info(id).position, at), `${s}: 止まって ねじる`).toBeLessThan(0.05);
      if (s < T.aimLockStep) {
        expect([info.aim, info.shadow], `${s}`).toEqual([null, null]);
        r.player.position.z += WALK / 60; // 向きが 決まる 前は 追う
      } else {
        if (!locked) {
          locked = { aim: info.aim!, shadow: info.shadow! };
          playerAtLock = { ...r.player.position };
        }
        expect({ aim: info.aim, shadow: info.shadow }, `${s}`).toEqual(locked);
        r.player.position.z -= WALK / 60;
      }
      r.step(1);
    }
    expect(r.soar(id)).toMatchObject({ phase: 'dive', step: 0 });
    expect(locked!.aim.x).toBeCloseTo(playerAtLock!.x, 0);
    expect(Math.abs(locked!.aim.z - playerAtLock!.z)).toBeLessThan(0.15);
    expect(locked!.aim.y).toBeCloseTo(FEET + T.aimHeight, 3);
    const yaw = r.info(id).yawDeg;
    let prev = { ...r.info(id).position };
    const speeds: number[] = [];
    while (r.phase(id) === 'dive' && speeds.length < 200) {
      r.player.position.x -= WALK / 60; // 突進中に 動いても 追わない
      expect(r.soar(id)!.shadow).toEqual(locked!.shadow);
      expect(r.info(id).yawDeg).toBeCloseTo(yaw, 3);
      r.step(1);
      const p = r.info(id).position;
      if (r.phase(id) === 'dive') speeds.push(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
      prev = { ...p };
    }
    expect(speeds.length).toBeGreaterThan(40);
    for (const v of speeds.slice(1, -1)) expect(v).toBeCloseTo(T.diveSpeed / 60, 2);
  });

  for (const title of TITLES) {
    it(`${title}: 影の はば = 体の 半分 ＋ 0.4 の 2 倍。ねらいは 影の 中`, () => {
      const r = rig();
      const id = attackFrom(r, 8, title);
      expect(stepUntil(r, () => r.soar(id)?.shadow != null, T.windupSteps)).toBeGreaterThan(0);
      const { shadow, aim } = r.soar(id)!;
      expect(shadow!.width).toBeCloseTo(2 * (KIND_AI[KIND].radius * TITLE_RULES[title].bodyScale + T.hitMargin), 3);
      const a = (shadow!.yawDeg * Math.PI) / 180;
      const dx = aim!.x - shadow!.x;
      const dz = aim!.z - shadow!.z;
      expect(Math.abs(dx * Math.cos(a) + dz * Math.sin(a)), 'よこの ずれ').toBeLessThan(0.05);
      expect(Math.abs(dx * Math.sin(a) - dz * Math.cos(a)), '長さの 中').toBeLessThanOrEqual(shadow!.length / 2 + 1e-6);
    });

    it(`${title}: 動かない プレイヤーは 突進 1 回で 1 回だけ ${attack(title)} へる`, () => {
      const r = rig();
      const id = attackFrom(r, 8, title);
      until(r, id, 'recover');
      r.step(T.recoverSteps - 1);
      expect(r.hits).toEqual([{ amount: attack(title), by: KIND }]);
    });
  }

  it('M = 3 の ヌシでも 8 まで', () => {
    const r = rig();
    const id = r.spawn(8, T.circleHeight, { title: 'nushi', m: 3 });
    r.step(1);
    r.m.attackNow(id);
    until(r, id, 'recover');
    expect(r.hits).toEqual([{ amount: 8, by: KIND }]);
  });
});

describe('AC4: 当たる はば', () => {
  for (const title of ['none', 'nushi'] as const) {
    for (const [name, gap, n] of [['内がわは 当たる', -0.15, 1], ['外がわは 当たらない', 0.15, 0]] as const) {
      it(`${title}: 向きが 決まった あと、よこの ${name}`, () => {
        const r = rig();
        const id = attackFrom(r, 8, title);
        expect(stepUntil(r, () => r.soar(id)?.shadow != null, T.windupSteps)).toBeGreaterThan(0);
        const a = (r.soar(id)!.shadow!.yawDeg * Math.PI) / 180;
        // 体の 半分 ＋ ゆとり ＋ プレイヤーの 体の 半分
        const off = KIND_AI[KIND].radius * TITLE_RULES[title].bodyScale + T.hitMargin + AI_CONST.playerWidth / 2 + gap;
        r.player.position.x += Math.cos(a) * off;
        r.player.position.z += Math.sin(a) * off;
        until(r, id, 'recover');
        expect(r.hits.length).toBe(n);
      });
    }
  }
});

describe('AC5: 歩けば よけられる', () => {
  for (const title of TITLES) {
    for (const d of [6, 10]) {
      it(`${title}・よこ ${d}: 横・前・後ろの どれでも 当たらない`, () => {
        for (const dir of ['side', 'forward', 'back'] as const) {
          const r = rig();
          const id = attackFrom(r, d, title);
          walkAway(r, id, dir);
          expect(r.hits, dir).toEqual([]);
        }
      });
    }
  }
});

describe('AC6: 行きすぎと 隙', () => {
  it('行きすぎ 12 ステップで 2 ブロック、隙 120 ステップは 高さ 1.0 以下で その場に いる', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    until(r, id, 'dive');
    const aim = { ...r.soar(id)!.aim! };
    until(r, id, 'overshoot');
    for (let s = 0; s < T.overshootSteps; s++) {
      expect(r.soar(id)).toMatchObject({ phase: 'overshoot', step: s });
      expect([r.soar(id)!.aim, r.soar(id)!.shadow !== null], '影は 行きすぎの おわりまで').toEqual([aim, true]);
      r.step(1);
    }
    expect(r.soar(id)).toMatchObject({ phase: 'recover', step: 0, aim: null, shadow: null });
    const start = { ...r.info(id).position };
    expect(Math.abs(flat(start, aim) - T.overshootDistance)).toBeLessThanOrEqual(0.2);
    r.player.position.x -= 10; // 体が ふれると 今の 決まりで 押される ので、はなれて 見る
    for (let s = 0; s < T.recoverSteps; s++) {
      expect(r.soar(id)).toMatchObject({ phase: 'recover', step: s });
      const p = r.info(id).position;
      expect(p.y - FEET, `${s}`).toBeLessThanOrEqual(1.0);
      expect(p.y - FEET, `${s}`).toBeGreaterThanOrEqual(0);
      expect(flat(p, start), `${s}: その場で ふらふら`).toBeLessThanOrEqual(2 * T.recoverSway + 0.05);
      expect(r.info(id).state).toBe('attack');
      r.step(1);
    }
    expect(r.phase(id)).toBe('rise');
  });

  it('隙の 子に 体を 重ねても へらない（押される のは 今の 決まりの とおり）', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    until(r, id, 'recover');
    const before = r.hits.length;
    for (let s = 0; s < T.recoverSteps; s++) {
      const p = r.info(id).position;
      r.player.position.x = p.x;
      r.player.position.z = p.z;
      r.step(1);
    }
    expect(r.hits.length).toBe(before);
    expect(r.phase(id)).toBe('rise');
  });

  it('まわって いる 体に ふれても へらない（体当たりは いつも なし）', () => {
    const r = rig();
    const id = r.spawn();
    for (let s = 0; s < 40; s++) {
      r.player.position = { ...r.info(id).position };
      r.step(1);
    }
    expect(r.hits).toEqual([]);
  });

  it('地面に 立って 刀の 突きが 当たる', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    walkAway(r, id, 'side');
    const target = r.info(id).position;
    r.player.position = { x: target.x - 1.8, y: FEET, z: target.z };
    const P = r.player.position;
    let tick = 0;
    const blade = createBladeSystem({ world: r.world, yokai: () => r.m, settings: createW2Settings(), weaponDamage: () => 4, onHit: () => {}, lunge: (x, z) => ({ x, z }), tick: () => tick });
    const ctx = (pressed: boolean): BladeStepContext =>
      ({
        item: 'katana', techPressed: pressed, techHeld: false, stancePressed: false, eye: { x: P.x, y: P.y + 1.62, z: P.z }, dir: { x: 1, y: 0, z: 0 },
        position: P, yawDeg: 90, active: true, body: { x: P.x, y: P.y + 1.4, z: P.z }, attackDirDeg: 90, attackTarget: null,
      }) as BladeStepContext;
    const hp = r.info(id).hp;
    for (let i = 0; i < 60; i++) {
      tick++;
      blade.update(ctx(i === 1));
    }
    expect(r.info(id).hp).toBeLessThan(hp);
  });

  it('隙の あと 速さ 6 で 高さ 12 へ 上がり、60 ステップは 合図しない', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    until(r, id, 'rise');
    const y0 = r.info(id).position.y;
    r.step(30);
    expect(r.info(id).position.y - y0).toBeCloseTo((T.riseSpeed * 30) / 60, 0);
    expect(r.info(id).state).toBe('chase');
    until(r, id, 'circle', 200);
    expect(r.info(id).position.y - FEET).toBeGreaterThanOrEqual(T.circleHeight - 0.5);
    let n = 0;
    while (r.phase(id) === 'circle' && n < 900) {
      r.step(1);
      n++;
    }
    expect(r.phase(id)).toBe('windup');
    expect(n).toBeGreaterThanOrEqual(T.circleMinSteps);
  });
});

/** 弓。pull 段目まで 引いて pitch で うち、矢が 消える まで 回して 当たったかを 返す */
function shoot(r: Rig, stage: 1 | 2 | 3, pitchDeg: number, target: Vec3): boolean {
  const settings = createW2Settings();
  let tick = 0;
  let prevHeld = false;
  let ya = 1;
  const bow = createBowSystem({
    world: r.world,
    yokai: () => r.m,
    settings,
    inventory: { count: () => ya, remove: (_i, n) => ((ya -= n), n), add: () => 0, canAdd: () => true },
    onShot: () => {},
    tick: () => tick,
  });
  const P = r.player.position;
  const h = Math.hypot(target.x - P.x, target.z - P.z);
  const p = (pitchDeg * Math.PI) / 180;
  const dir = { x: ((target.x - P.x) / h) * Math.cos(p), y: Math.sin(p), z: ((target.z - P.z) / h) * Math.cos(p) };
  const update = (held: boolean) => {
    const ctx: BowStepContext = { item: 'yumi', pressed: held && !prevHeld, held, eye: { x: P.x, y: P.y + 1.62, z: P.z }, dir, position: P, active: true };
    prevHeld = held;
    bow.update(ctx);
    tick++;
  };
  for (let i = 0; i < settings.bowStageTicks[stage - 1]!; i++) update(true);
  update(false);
  expect(bow.peekEvents().find((e) => e.type === 'arrowShot')).toMatchObject({ stage });
  for (let i = 0; i < 700 && bow.arrows().length > 0; i++) update(false);
  return bow.peekEvents().some((e) => e.type === 'arrowHit');
}
const anyPitch = (r: Rig, stage: 1 | 2 | 3, target: Vec3, from = -30): boolean => {
  for (let p = from; p <= 89.5; p += 0.5) if (shoot(r, stage, p, target)) return true;
  return false;
};

describe('AC7: 弓', () => {
  const high = () => {
    const r = rig();
    const id = r.spawn(8, T.circleHeight, { ai: false });
    r.m.setHp(id, 9999);
    const p = r.info(id).position;
    expect(p.y).toBe(FEET + T.circleHeight);
    return { r, target: { ...p } };
  };
  it('高さ 12・よこ 8 の 体に、いっぱいに 引いた 矢は 当たる', () => {
    const { r, target } = high();
    expect(anyPitch(r, 3, target)).toBe(true);
  });
  it('1・2 段目の 矢は どの 角度でも 当たらない', () => {
    const { r, target } = high();
    expect(anyPitch(r, 1, target)).toBe(false);
    expect(anyPitch(r, 2, target)).toBe(false);
  });
  it('隙の あいだは 1 段目でも 当たる', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    walkAway(r, id, 'side');
    const target = { ...r.info(id).position };
    r.player.position = { x: target.x - 5, y: FEET, z: target.z };
    expect(anyPitch(r, 1, target)).toBe(true);
  });
});

describe('AC8: 屋根・壁・水', () => {
  it('屋根の下の プレイヤーには 突進を 始めない（attackNow も null）', () => {
    const w = flatWorld();
    w.fill(40, FEET + 3, 40, 56, FEET + 3, 56, 'stone');
    const r = rig();
    const id = r.spawn();
    r.step(5);
    expect(r.phase(id), '屋根の 前に 気づく').toBe('circle');
    r.world.fill(40, FEET + 3, 40, 56, FEET + 3, 56, 'stone');
    r.m.takeHookEvents();
    const why: (string | undefined)[] = [];
    for (let i = 0; i < T.giveUpSteps + 200; i++) {
      r.step(1);
      expect(r.phase(id) === 'windup', `${i}`).toBe(false);
      for (const e of r.m.takeHookEvents()) if (e.type === 'leave') why.push(e.why);
    }
    expect(why, '攻撃を 始められない まま 去る').toEqual(['forget']);
    const r2 = rig({ world: w });
    const id2 = r2.spawn();
    r2.step(1);
    expect(r2.m.attackNow(id2)).toBeNull();
    expect(r.hits).toEqual([]);
  });

  it('気づいた あとで 屋根の下に 入ると、まわって 600 ステップで 去る', () => {
    const r = rig();
    const id = r.spawn();
    r.step(10);
    expect(r.phase(id)).toBe('circle');
    r.world.fill(40, FEET + 3, 40, 56, FEET + 3, 56, 'stone');
    r.m.takeHookEvents();
    let why: string | null = null as string | null;
    const n = stepUntil(r, () => why !== null, T.giveUpSteps + 200, () => {
      expect(r.soar(id)?.phase === 'windup').toBe(false);
      for (const e of r.m.takeHookEvents()) if (e.type === 'leave') why = e.why ?? null;
    });
    expect(why).toBe('forget');
    expect(n).toBeGreaterThanOrEqual(T.giveUpSteps - 60);
    expect(n).toBeLessThanOrEqual(T.giveUpSteps + 60);
  });

  it('とちゅうの 壁の 手前で 止まり、下へ 落ちて 隙。ブロックは 変わらない', () => {
    const r = rig();
    const id = attackFrom(r, 8);
    expect(stepUntil(r, () => r.soar(id)?.shadow != null, T.windupSteps)).toBeGreaterThan(0);
    r.world.fill(51, FEET, 40, 51, FEET + 7, 56, 'stone');
    const before = blocks(r);
    const seen: string[] = [];
    const n = stepUntil(r, () => r.phase(id) === 'recover', 600, () => {
      const p = r.phase(id)!;
      if (seen[seen.length - 1] !== p) seen.push(p);
      expect(r.info(id).position.x, '壁を こえない').toBeGreaterThan(52);
    });
    expect(n).toBeGreaterThan(0);
    expect(seen).toContain('fall');
    expect(r.info(id).position.y - FEET).toBeLessThanOrEqual(1.0);
    expect(r.info(id).position.y - FEET).toBeGreaterThanOrEqual(0);
    r.step(T.recoverSteps);
    expect(r.phase(id)).toBe('rise');
    expect(r.hits).toEqual([]);
    expect(blocks(r)).toBe(before);
  });

  it('水の上では 水に 入らない（水面の 上で 隙）', () => {
    const w = flatWorld();
    w.fill(0, FEET - 4, 0, 95, FEET - 1, 95, 'water');
    const r = rig({ world: w });
    const id = attackFrom(r, 8);
    const before = blocks(r);
    const n = stepUntil(r, () => r.phase(id) === 'rise', 600, () => {
      expect(r.info(id).position.y).toBeGreaterThanOrEqual(FEET - 1e-6);
    });
    expect(n).toBeGreaterThan(0);
    expect(blocks(r)).toBe(before);
  });
});

describe('AC9: パリィ', () => {
  it('体力は へらず、高さ 0.5 まで 落ちて よろけ 90 ステップ・次の 1 回が 2 倍。隙は 足さず 上がる', () => {
    const r = rig({ extra: { parry: { hit: () => ({ result: 'success', amount: 0 }) } } });
    const id = attackFrom(r, 8);
    expect(stepUntil(r, () => r.m.stagger(id) !== null, 300), 'よろける').toBeGreaterThan(0);
    const staggerTicks = createW2Settings().staggerTicks;
    expect(staggerTicks).toBe(90);
    expect(r.m.stagger(id)!.ticksLeft).toBeGreaterThanOrEqual(staggerTicks - 2);
    expect(r.m.stagger(id)!.double).toBe(true);
    expect(r.hits).toEqual([]);
    expect(r.m.damage(id, 1, r.player.position)).toBe(2);
    expect(r.m.damage(id, 1, r.player.position)).toBe(1);
    let low = Infinity;
    const seen = new Set<string>();
    const n = stepUntil(r, () => r.phase(id) === 'rise', staggerTicks + 120, () => {
      low = Math.min(low, r.info(id).position.y - FEET);
      seen.add(r.phase(id)!);
    });
    expect(n).toBeGreaterThan(0);
    expect(low).toBeLessThanOrEqual(1.0);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(seen.has('recover'), '隙は 足さない').toBe(false);
    expect(r.hits).toEqual([]);
  });
});

describe('AC12: 朝（二つ名つきは 帰る。二つ名なしは momenDay.test.ts）', () => {
  const leaves = (r: Rig) => r.m.takeHookEvents().filter((e) => e.type === 'leave');

  it('まわって いる 二つ名の 子は 朝に 帰る', () => {
    const r = rig();
    const id = r.spawn(8, T.circleHeight, { title: 'oyabun' });
    r.step(5);
    r.m.takeHookEvents();
    r.clock.phase = 'dawn';
    r.step(r.m.config.yokaiLeaveTicks);
    const ev = leaves(r);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ id, why: 'dawn' });
  });

  it('二つ名の 子が 合図〜隙の とちゅうなら、隙が 終わってから 帰る', () => {
    const r = rig();
    const id = attackFrom(r, 8, 'oyabun');
    r.clock.phase = 'dawn';
    r.m.takeHookEvents();
    const whys: (string | undefined)[] = [];
    const take = () => {
      const got = leaves(r);
      for (const e of got) if (e.type === 'leave') whys.push(e.why);
      return got.length;
    };
    let early = 0;
    for (let i = 0; i < 600 && DIVE.includes(r.phase(id)!); i++) {
      r.step(1);
      const n = take();
      if (DIVE.includes(r.soar(id)?.phase ?? '')) early += n;
    }
    expect(early, '隙が 終わる までは 帰らない').toBe(0);
    r.step(r.m.config.yokaiLeaveTicks);
    take();
    expect(whys).toEqual(['dawn']);
  });
});

describe('AC15: 2 人プレイ', () => {
  for (const who of [1, 2] as const) {
    it(`${who}P を ねらったら 隙の おわりまで 変えず、もう 1 人は へらない`, () => {
      const hurt: number[] = [];
      const p2 = { position: { x: CENTER - 14, y: FEET, z: CENTER }, targetable: true, hurt: (n: number) => (n > 0 && hurt.push(n), n > 0) };
      const r = rig({ extra: { partner: () => p2 } });
      // ねらわれる 人が CENTER、もう 1 人は 遠く
      const victim = who === 1 ? r.player.position : p2.position;
      const other = who === 1 ? p2.position : r.player.position;
      victim.x = CENTER;
      other.x = CENTER - 14;
      const id = r.m.spawn(KIND, CENTER + 8, FEET + T.circleHeight, CENTER, { ai: true, yawDeg: 270 });
      r.step(1);
      expect(r.m.attackNow(id)).not.toBeNull();
      expect(r.soar(id)!.who).toBe(who);
      other.x = CENTER + 8; // いちばん 近く なっても かえない
      for (let i = 0; i < 600 && DIVE.includes(r.phase(id)!); i++) {
        expect(r.soar(id)!.who, `${i}`).toBe(who);
        if (r.soar(id)!.aim) Object.assign(other, victim); // 影の 中に 立っても 当たらない
        r.step(1);
      }
      expect(r.phase(id)).toBe('rise');
      expect([r.hits.map((h) => h.amount), hurt]).toEqual(who === 1 ? [[4], []] : [[], [4]]);
    });
  }
});

describe('AC46: 突進の あいだの 描く 数', () => {
  function stats(root: THREE.Object3D) {
    let tris = 0;
    let draws = 0;
    root.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && !o.userData.focusHull) {
        const g = o.geometry;
        const k = o instanceof THREE.InstancedMesh ? o.count : 1;
        tris += ((g.index ? g.index.count : g.attributes.position!.count) / 3) * k;
        draws += k === 0 ? 0 : Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
      }
    });
    return { tris, draws };
  }
  it('1 体 252・21 以下。影などの ふえは ＋100・＋6 以下。いなくなると ＋0', () => {
    const r = rig();
    const empty = stats(r.m.group);
    const id = r.spawn();
    r.step(1);
    const one = stats(r.m.group);
    expect(one.tris - empty.tris).toBeGreaterThan(0);
    expect(one.tris - empty.tris).toBeLessThanOrEqual(252);
    expect(one.draws - empty.draws).toBeLessThanOrEqual(21);
    expect(r.m.attackNow(id)).not.toBeNull();
    r.step(T.aimLockStep - 1);
    expect(r.soar(id)!.shadow).toBeNull();
    const before = stats(r.m.group);
    r.step(2);
    expect(r.soar(id)!.shadow).not.toBeNull();
    expect(stats(r.m.group).draws, '影が 画面に 出る').toBeGreaterThan(before.draws);
    let tris = 0;
    let draws = 0;
    for (let i = 0; i < 600 && DIVE.includes(r.phase(id)!); i++) {
      r.step(1);
      const s = stats(r.m.group);
      tris = Math.max(tris, s.tris);
      draws = Math.max(draws, s.draws);
    }
    expect(r.phase(id)).toBe('rise');
    expect(tris - one.tris).toBeLessThanOrEqual(100);
    expect(draws - one.draws).toBeLessThanOrEqual(6);
    r.m.clear();
    expect(stats(r.m.group)).toEqual(empty);
  });
});
