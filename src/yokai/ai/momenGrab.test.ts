import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerCombat, YokaiTitle } from '../../contracts';
import { PlayerCombatImpl } from '../../combat/PlayerCombat';
import { InventoryImpl } from '../../inventory/Inventory';
import { CRAFT_DEFAULTS } from '../../craft/config';
import { ArmorSystemImpl } from '../../craft/ArmorSystem';
import { CENTER, FEET, KIND, WALK, flat, flatWorld, rig, blocks, type Rig } from './momenTestKit';
import * as tuning from './soarTuning';

/**
 * MOMEN-1 PR5 まきつき落とし（docs/design/MOMEN-1.md §4.12・AC55〜AC64・AC68、1.9 版）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 5」。つかまった人の場所は `grabInfo().hold` を ゲームと同じに 置く。
 */

const G = (): any => (tuning as any).GRAB_TUNING;
const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const grab = (r: Rig): any => (r.m as any).grabInfo();
const press = (r: Rig, who: 1 | 2 = 1): void => (r.m as any).grabPress(who);
const soar = (r: Rig, id: number): any => r.m.soarInfo(id);
const startGrab = (r: Rig, id: number): unknown => r.m.attackNow(id, 'grab' as never);

let chance = 0.4;
beforeEach(() => {
  chance = G()?.chance ?? 0.4;
});
afterEach(() => {
  if (G()) G().chance = chance;
});

/** 1 ステップ進めて、つかまって いれば 足の 場所を hold に 置く */
function tick(r: Rig, n = 1): void {
  for (let i = 0; i < n; i++) {
    r.step(1);
    const g = grab(r);
    if (g && g.who === 1) r.player.position = { ...g.hold };
  }
}
function run(r: Rig, cond: () => boolean, max: number, each?: () => void): number {
  for (let i = 1; i <= max; i++) {
    tick(r);
    each?.();
    if (cond()) return i;
  }
  return -1;
}
/** よこ d に 出して、まきつきの 合図を 始める */
function grabFrom(r: Rig, d = 8, title: YokaiTitle = 'none', h = 12): number {
  const id = r.spawn(d, h, { title });
  r.step(1);
  expect(startGrab(r, id), 'まきつきの 合図を 始められる').toBeTruthy();
  expect(soar(r, id)).toMatchObject({ phase: 'windup', move: 'grab' });
  return id;
}
/** 動かないで つかまる まで */
function caught(r: Rig, d = 8): number {
  const id = grabFrom(r, d);
  expect(run(r, () => grab(r) !== null, 260), 'つかまる').toBeGreaterThan(0);
  return id;
}

describe('数の 表（GRAB_TUNING）', () => {
  it('約束の 表と 同じ', () => {
    expect(G()).toEqual({
      chance: 0.4, windupSteps: 90, downSteps: 60, aimLockStep: 60, speed: 7, reach: 1.5, flashSteps: 18,
      overshootSteps: 17, overshootDistance: 2, missRecoverSteps: 150, wrapSteps: 27, liftSteps: 120, liftHeight: 8,
      topSteps: 30, mashCount: 4, mashGapSteps: 6, cooldownSteps: 1200, headroom: 10, releaseSearch: 8,
    });
  });
});

describe('AC55: 出方', () => {
  it('くじ: 1 回目と まきつきの 次は 突進。突進の 次は 数が 40% 未満なら まきつき', async () => {
    const path = './grab';
    const { nextMove } = await import(/* @vite-ignore */ path);
    for (let i = 0; i < 1000; i++) {
      const x = i / 1000;
      expect(nextMove(null, x)).toBe('dive');
      expect(nextMove('grab', x)).toBe('dive');
      expect(nextMove('dive', x)).toBe(x < 0.4 ? 'grab' : 'dive');
    }
  });

  it('自然に: 1 回目は 突進・まきつきは 続かない・つかまった あと 1,200 ステップは 始めない', () => {
    const r = rig();
    G().chance = 1;
    const id = r.spawn();
    const moves: { move: string; at: number }[] = [];
    const catches: number[] = [];
    let prev = '';
    let held = false;
    for (let t = 0; t < 5000; t++) {
      tick(r);
      const s = soar(r, id);
      if (s.phase === 'windup' && prev !== 'windup') moves.push({ move: s.move, at: t });
      prev = s.phase;
      if (grab(r) && !held) catches.push(t);
      held = grab(r) !== null;
    }
    expect(moves[0]?.move).toBe('dive');
    expect(catches.length, 'つかまる').toBeGreaterThanOrEqual(1);
    expect(moves.filter((m) => m.move === 'grab').length, 'まきつきが 2 回以上 出る').toBeGreaterThanOrEqual(2);
    for (let i = 1; i < moves.length; i++) {
      if (moves[i]!.move !== 'grab') continue;
      expect(moves[i - 1]!.move, `${i}: まきつきは 続かない`).toBe('dive');
      for (const c of catches) if (c < moves[i]!.at) expect(moves[i]!.at - c).toBeGreaterThanOrEqual(1200);
    }
  });

  it('chance 0 なら 出ない', () => {
    const r = rig();
    expect(G(), 'GRAB_TUNING が ある').toBeTruthy();
    G().chance = 0;
    const id = r.spawn();
    let windups = 0;
    let prev = '';
    for (let t = 0; t < 2000; t++) {
      tick(r);
      const s = soar(r, id);
      if (s.phase === 'windup' && prev !== 'windup') {
        windups++;
        expect(s.move).toBe('dive');
      }
      prev = s.phase;
    }
    expect(windups).toBeGreaterThanOrEqual(2);
  });
});

describe('AC56: 合図', () => {
  it('90 ステップ。60 ステップ目に 高さ 3 で 点の道が 出て、向きが 変わらない', () => {
    const r = rig();
    const id = grabFrom(r);
    for (let s = 0; s < 90; s++) {
      const i = soar(r, id);
      expect(i).toMatchObject({ phase: 'windup', step: s, move: 'grab' });
      if (s < 60) expect(i.shadow, `${s}`).toBeNull();
      else {
        expect(i.shadow.kind).toBe('dots');
        expect(Math.abs(r.info(id).position.y - FEET - 3), `${s}: 高さ 3`).toBeLessThanOrEqual(0.3);
      }
      const yaw = r.info(id).yawDeg;
      r.player.position.z += WALK / 60;
      tick(r);
      if (s > 60) expect(r.info(id).yawDeg, `${s}`).toBeCloseTo(yaw, 3);
    }
    expect(soar(r, id).phase).toBe('dive');
  });

  it('青い フラッシュは まきつきの 合図の はじめ 18 ステップだけ。突進には ない', () => {
    /** 布（絵の ある 面）の 色の 青さ（青 − 赤）を 合図の 始めから n ステップ後に 見る */
    const blueness = (move: 'dive' | 'grab', n: number) => {
      const r = rig();
      const id = r.spawn();
      r.step(1);
      expect(r.m.attackNow(id, move === 'grab' ? ('grab' as never) : undefined)).toBeTruthy();
      r.step(n);
      const out: number[] = [];
      r.m.group.traverseVisible((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (o instanceof THREE.Mesh && !o.userData.focusHull && mat?.map) out.push(mat.color.b - mat.color.r);
      });
      expect(out.length).toBeGreaterThan(0);
      return { flash: soar(r, id).blueFlash as boolean, out };
    };
    const plain = blueness('dive', 5);
    const flash = blueness('grab', 5);
    const after = blueness('grab', 30);
    expect([plain.flash, flash.flash, after.flash]).toEqual([false, true, false]);
    flash.out.forEach((v, i) => expect(v - plain.out[i]!, '青く なる').toBeGreaterThan(0.2));
    after.out.forEach((v, i) => expect(Math.abs(v - plain.out[i]!), 'もどる').toBeLessThan(0.05));
    for (const s of [0, 17, 18, 89]) {
      const r = rig();
      const id = grabFrom(r);
      r.step(s);
      expect(soar(r, id).blueFlash, `${s}`).toBe(s < 18);
    }
  });
});

describe('AC57: よけられる・つかむ 所・パリィできない', () => {
  for (const title of TITLES) {
    for (const d of [6, 10]) {
      it(`${title}・よこ ${d}: 向きが 決まって 40 ステップ 止まってから 横へ 歩くと つかまらない。隙 150`, () => {
        const r = rig();
        const id = grabFrom(r, d, title);
        let locked = 0;
        const n = run(r, () => soar(r, id).phase === 'recover', 400, () => {
          expect(grab(r)).toBeNull();
          if (!soar(r, id).shadow && !locked) return;
          if (locked++ > 40) r.player.position.z += WALK / 60; // 一反木綿は 東から 来る
        });
        expect(n).toBeGreaterThan(0);
        for (let s = 0; s < 150; s++) {
          expect(soar(r, id)).toMatchObject({ phase: 'recover', step: s });
          expect(r.info(id).position.y - FEET).toBeLessThanOrEqual(1.0);
          tick(r);
        }
        expect(soar(r, id).phase).toBe('rise');
        expect(r.hits).toEqual([]);
      });
    }
  }

  for (const d of [6, 10]) {
    it(`よこ ${d}: 顔の前（よこ 1.5 ±0.25）で つかむ。向きが 決まって 65 ステップ以上 あと`, () => {
      const r = rig();
      const id = grabFrom(r, d);
      const at = { ...r.player.position };
      let since = 0;
      expect(run(r, () => grab(r) !== null, 260, () => void (since += soar(r, id).shadow || since ? 1 : 0))).toBeGreaterThan(0);
      expect(since).toBeGreaterThanOrEqual(65);
      expect(Math.abs(flat(r.info(id).position, at) - 1.5)).toBeLessThanOrEqual(0.25);
      expect(r.hits, 'つかまった 時は いたくない').toEqual([]);
    });
  }

  it('パリィの 入力が 成功でも つかまる（よろけない）', () => {
    const r = rig({ extra: { parry: { hit: () => ({ result: 'success', amount: 0 }) } } });
    const id = caught(r);
    expect(r.m.stagger(id)).toBeNull();
    expect(soar(r, id).phase).toBe('hold');
  });

  it('むてきの 人は すりぬける', () => {
    const combat: PlayerCombat = { hp: () => 20, maxHp: () => 20, dead: () => false, invincibleTicks: () => 60, damage: () => false, heal: () => 0, drainEvents: () => [] };
    const r = rig({ extra: { combat } });
    const id = grabFrom(r);
    expect(run(r, () => soar(r, id).phase === 'recover', 300, () => expect(grab(r)).toBeNull())).toBeGreaterThan(0);
  });

  it('道に 壁が あると 手前で 止まって 隙 150。ブロックは 変わらない', () => {
    const r = rig();
    const id = grabFrom(r);
    expect(run(r, () => soar(r, id).shadow !== null, 90)).toBeGreaterThan(0);
    r.world.fill(52, FEET, 44, 52, FEET + 6, 52, 'stone');
    const before = blocks(r);
    expect(run(r, () => soar(r, id).phase === 'recover', 300, () => expect(grab(r)).toBeNull())).toBeGreaterThan(0);
    tick(r, 149);
    expect(soar(r, id).phase).toBe('recover');
    tick(r, 2);
    expect(soar(r, id).phase).toBe('rise');
    expect(blocks(r)).toBe(before);
  });
});

describe('AC58: 押さないと', () => {
  it('まきつく 27 → 空へ 120（高さ 8）→ てっぺん 30 → はなす → 着地で 3。隙なしで すぐ 上がる', () => {
    const r = rig();
    const id = caught(r);
    const count: Record<string, number> = { wrap: 0, lift: 0, top: 0, fall: 0, land: 0 };
    const phases = new Set<string>();
    let released: { phase: string; height: number } | null = null;
    let topY = 0;
    for (let i = 0; i < 400 && grab(r); i++) {
      const g = grab(r);
      count[g.stage]!++;
      if (g.stage === 'top') topY = g.hold.y;
      if (g.releaseHeight !== null && !released) released = { phase: soar(r, id).phase, height: g.releaseHeight };
      phases.add(soar(r, id).phase);
      tick(r);
    }
    expect([count.wrap, count.lift, count.top, count.land]).toEqual([27, 120, 30, 1]);
    expect(count.fall).toBeLessThanOrEqual(90);
    expect(Math.abs(topY - FEET - 8)).toBeLessThanOrEqual(0.1);
    expect(released!.phase, 'はなした ステップから 上がる').toBe('rise');
    expect(Math.abs(released!.height - 8)).toBeLessThanOrEqual(0.1);
    expect(phases.has('recover') || phases.has('fall')).toBe(false);
    expect(r.hits).toEqual([{ amount: 3, by: KIND }]);
    expect(r.player.position.y).toBeCloseTo(FEET, 2);
    expect(run(r, () => soar(r, id).phase === 'windup', 500), 'そのまま 次の 攻撃へ').toBeGreaterThan(0);
    expect(soar(r, id).move).toBe('dive');
  });
});

describe('AC59: れんだで ほどく', () => {
  function mash(r: Rig, n: number, gap: number): void {
    for (let i = 0; i < n; i++) {
      press(r);
      tick(r, gap);
    }
  }
  it('4 回目で ほどける。ほどけた ステップから 上がり（隙なし）、90 ステップ以内に 着地', () => {
    const r = rig();
    const id = caught(r);
    tick(r, 30);
    mash(r, 3, 7);
    expect(grab(r)).toMatchObject({ presses: 3, releaseHeight: null });
    press(r);
    tick(r);
    expect(grab(r).releaseHeight).not.toBeNull();
    expect(soar(r, id).phase).toBe('rise');
    expect(run(r, () => grab(r) === null, 91)).toBeGreaterThan(0);
    expect(r.player.position.y).toBeCloseTo(FEET, 2);
  });

  it('6 ステップより 短い 間の 押しは 1 回。3 回では ほどけない。もう 1 人の 押しは 数えない', () => {
    const r = rig();
    caught(r);
    mash(r, 4, 1);
    expect(grab(r).presses).toBe(1);
    tick(r, 7);
    mash(r, 2, 7);
    for (let i = 0; i < 4; i++) {
      press(r, 2);
      tick(r, 7);
    }
    expect(grab(r)).toMatchObject({ presses: 3, releaseHeight: null });
  });
});

describe('AC60: いたみ', () => {
  it('はなれた 高さで 0・1・2・3。体力 1 は のこる。落ちても いたくない 装備は 0', async () => {
    const path = './grab';
    const { grabDamage } = await import(/* @vite-ignore */ path);
    expect([3.9, 4, 6, 8, 20].map((h) => grabDamage(h, 20, false))).toEqual([0, 1, 2, 3, 3]);
    expect([1, 2, 3].map((hp) => grabDamage(8, hp, false))).toEqual([0, 1, 2]);
    expect(grabDamage(8, 20, true)).toBe(0);
  });
});

describe('AC62: 始めない とき', () => {
  const tryGrab = (r: Rig): unknown => {
    const id = r.spawn(8, 3);
    r.step(1);
    return startGrab(r, id);
  };
  /** 頭の 上の 空きが gap ブロックの 屋根 */
  const roofed = (gap: number) => {
    const w = flatWorld();
    w.fill(47, FEET + gap, 47, 49, FEET + gap, 49, 'stone');
    return rig({ world: w });
  };
  it('空き 10 なら 始める', () => {
    const r = roofed(10);
    expect(tryGrab(r)).toBeTruthy();
    expect(r.m.list().map((e) => soar(r, e.id).move)).toEqual(['grab']);
  });
  it('空き 9 なら 始めない（突進は できる）', () => {
    const r = roofed(9);
    expect(tryGrab(r)).toBeNull();
    expect(r.m.attackNow(r.m.list()[0]!.id), '突進は できる').toBeTruthy();
    expect(soar(r, r.m.list()[0]!.id).move).toBe('dive');
  });
  it('grabAllowed が false（画面・ロープ）', () => {
    const r = rig({ extra: { grabAllowed: () => false } as never });
    expect(tryGrab(r)).toBeNull();
    expect(r.m.attackNow(r.m.list()[0]!.id), '突進は できる').toBeTruthy();
  });
  it('水の 中', () => {
    const w = flatWorld();
    w.fill(47, FEET, 47, 49, FEET, 49, 'water');
    const r = rig({ world: w });
    expect(tryGrab(r)).toBeNull();
    expect(r.m.attackNow(r.m.list()[0]!.id), '突進は できる').toBeTruthy();
  });
  it('8 ブロックに はなす所が ない（まわりが 葉）', () => {
    const w = flatWorld();
    w.fill(38, FEET - 1, 38, 58, FEET - 1, 58, 'leaves');
    const r = rig({ world: w });
    expect(tryGrab(r)).toBeNull();
    expect(r.m.attackNow(r.m.list()[0]!.id), '突進は できる').toBeTruthy();
  });
});

describe('AC62: 自然の 抽選でも 始めない', () => {
  /** いつも まきつきに なる くじで 2,400 ステップ。始まった 攻撃の 種類 */
  function natural(r: Rig): string[] {
    expect(G(), 'GRAB_TUNING が ある').toBeTruthy();
    G().chance = 1;
    const id = r.spawn();
    const moves: string[] = [];
    let prev = '';
    for (let t = 0; t < 2400; t++) {
      tick(r);
      const s = soar(r, id);
      if (s.phase === 'windup' && prev !== 'windup') moves.push(s.move);
      prev = s.phase;
    }
    return moves;
  }
  const world = (f: (w: ReturnType<typeof flatWorld>) => void) => {
    const w = flatWorld();
    f(w);
    return rig({ world: w });
  };
  const cases: [string, () => Rig][] = [
    ['空き 9', () => world((w) => w.fill(47, FEET + 9, 47, 49, FEET + 9, 49, 'stone'))],
    ['水の 中', () => world((w) => w.fill(47, FEET, 47, 49, FEET, 49, 'water'))],
    ['はなす所が ない', () => world((w) => w.fill(38, FEET - 1, 38, 58, FEET - 1, 58, 'leaves'))],
    ['grabAllowed が false', () => rig({ extra: { grabAllowed: () => false } as never })],
  ];
  it('対照: 平らな 所では 2 回目が まきつき', () => {
    expect(natural(rig()).slice(0, 2)).toEqual(['dive', 'grab']);
  });
  for (const [name, make] of cases) {
    it(`${name}: ずっと 突進`, () => {
      const moves = natural(make());
      expect(moves.length).toBeGreaterThanOrEqual(3);
      expect(new Set(moves)).toEqual(new Set(['dive']));
    });
  }
});

describe('AC63: 着地は 安全な 地面', () => {
  it('とちゅうで 下が 水に なったら、ほかの 地面へ すべり降ろして いたみ 0', () => {
    const r = rig();
    caught(r);
    tick(r, 100);
    const p = r.player.position;
    const x = Math.floor(p.x);
    const z = Math.floor(p.z);
    r.world.fill(x - 2, FEET - 1, z - 2, x + 2, FEET - 1, z + 2, 'water');
    for (let i = 0; i < 4; i++) {
      press(r);
      tick(r, 7);
    }
    expect(run(r, () => grab(r) === null, 200)).toBeGreaterThan(0);
    const l = r.player.position;
    expect(l.y).toBeCloseTo(FEET, 2);
    expect(r.world.getBlock(Math.floor(l.x), FEET - 1, Math.floor(l.z))).toBe('stone');
    expect(r.hits).toEqual([]);
  });

  it('天井を 置くと 手前で はなす。ブロックは 変わらない', () => {
    const r = rig();
    caught(r);
    tick(r, 30);
    r.world.fill(40, FEET + 6, 40, 56, FEET + 6, 56, 'stone');
    const before = blocks(r);
    let height: number | null = null;
    expect(run(r, () => grab(r) === null, 300, () => {
      const g = grab(r);
      if (g) {
        expect(g.hold.y + 1.8).toBeLessThanOrEqual(FEET + 6);
        height ??= g.releaseHeight;
      }
    })).toBeGreaterThan(0);
    expect(height).not.toBeNull();
    expect(height!).toBeLessThan(6);
    expect(r.hits.reduce((n, h) => n + h.amount, 0)).toBeLessThanOrEqual(1);
    expect(blocks(r)).toBe(before);
  });
});

describe('AC64: もう 1 人の 助け', () => {
  it('2P の 1 回で そのステップに ほどける。隙なし', () => {
    const r = rig();
    const id = caught(r);
    tick(r, 40);
    r.m.damage(id, 1, { x: CENTER, y: FEET, z: CENTER }, undefined, 'player', 2);
    tick(r);
    expect(grab(r).releaseHeight).not.toBeNull();
    expect(soar(r, id).phase).toBe('rise');
    expect(run(r, () => grab(r) === null, 91)).toBeGreaterThan(0);
    expect(r.hits, '1P の 体力は 武器では へらない（低いので 落ちても 0）').toEqual([]);
  });

  it('たおしても ほどけて いたみ 0', () => {
    const r = rig();
    const id = caught(r);
    tick(r, 150);
    r.m.damage(id, 999, { x: CENTER, y: FEET, z: CENTER }, undefined, 'player', 2);
    expect(run(r, () => grab(r) === null, 200)).toBeGreaterThan(0);
    expect(r.hits).toEqual([]);
    expect(r.player.position.y).toBeCloseTo(FEET, 2);
  });
});

describe('AC68: 描く 数', () => {
  it('まきつきの 間の ふえは ＋48・＋4 以下（点の道 こみ）', () => {
    const stats = (root: THREE.Object3D) => {
      let tris = 0;
      let draws = 0;
      root.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh) || o.userData.focusHull) return;
        const g = o.geometry;
        const k = o instanceof THREE.InstancedMesh ? o.count : 1;
        tris += ((g.index ? g.index.count : g.attributes.position!.count) / 3) * k;
        draws += k === 0 ? 0 : Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
      });
      return { tris, draws };
    };
    const r = rig();
    const id = r.spawn();
    r.step(1);
    const one = stats(r.m.group);
    expect(startGrab(r, id)).toBeTruthy();
    let tris = 0;
    let draws = 0;
    let held = false;
    for (let i = 0; i < 600 && soar(r, id).phase !== 'rise'; i++) {
      tick(r);
      held ||= grab(r) !== null;
      const s = stats(r.m.group);
      tris = Math.max(tris, s.tris);
      draws = Math.max(draws, s.draws);
    }
    expect(held).toBe(true);
    expect(tris - one.tris).toBeLessThanOrEqual(48);
    expect(draws - one.draws).toBeLessThanOrEqual(4);
  });
});


/** 4 回 押して ほどき、着地まで 進める */
function untie(r: Rig, who: 1 | 2 = 1): void {
  for (let i = 0; i < 4; i++) {
    press(r, who);
    tick(r, 7);
  }
  run(r, () => grab(r) === null, 200);
  expect(grab(r), '着地した').toBeNull();
}

describe('AC63: 下が あぶない とき（低い 高さ・高い 高さ）', () => {
  /** つかまった 後で 下を 書きかえる */
  const ground: [string, (r: Rig, x: number, z: number) => void][] = [
    ['水', (r, x, z) => r.world.fill(x - 2, FEET - 1, z - 2, x + 2, FEET - 1, z + 2, 'water')],
    ['葉', (r, x, z) => r.world.fill(x - 2, FEET - 1, z - 2, x + 2, FEET - 1, z + 2, 'leaves')],
    ['マグマ', (r, x, z) => r.world.fill(x - 2, FEET - 1, z - 2, x + 2, FEET - 1, z + 2, 'magma')],
    ['穴・がけ（深さ 5）', (r, x, z) => r.world.fill(x - 2, FEET - 5, z - 2, x + 2, FEET - 1, z + 2, 'air')],
  ];
  for (const [name, change] of ground) {
    for (const wait of [0, 70, 130]) {
      it(`${name}・まきつきから ${wait} ステップで ほどく: 安全な 地面に 着地して いたみ 0`, () => {
        const r = rig();
        caught(r);
        tick(r, wait);
        change(r, Math.floor(r.player.position.x), Math.floor(r.player.position.z));
        untie(r);
        const p = r.player.position;
        expect(p.y).toBeCloseTo(FEET, 2);
        expect(r.world.getBlock(Math.floor(p.x), FEET - 1, Math.floor(p.z))).toBe('stone');
        expect(r.hits).toEqual([]);
      });
    }
  }

  it('はなす所が どこにも なくなったら、つかまった所へ もどして そっと 降ろす', () => {
    const r = rig();
    caught(r);
    const at = { ...r.player.position };
    tick(r, 100);
    r.world.fill(0, FEET - 1, 0, 95, FEET - 1, 95, 'leaves');
    untie(r);
    expect(flat(r.player.position, at)).toBeLessThanOrEqual(0.5);
    expect(r.player.position.y).toBeCloseTo(FEET, 1);
    expect(r.hits).toEqual([]);
  });
});

describe('AC60: マネージャ経由（M・二つ名・つよさで ふえない）', () => {
  for (const title of TITLES) {
    it(`${title}: M 1・3、つよさ 3 つの どれでも 3`, () => {
      for (const m of [1, 3]) {
        for (const strength of ['easy', 'normal', 'hard'] as const) {
          const r = rig({ extra: { strength } });
          const id = r.spawn(8, 12, { title, m });
          r.step(1);
          expect(startGrab(r, id)).toBeTruthy();
          expect(run(r, () => grab(r) !== null, 260)).toBeGreaterThan(0);
          expect(run(r, () => grab(r) === null, 400)).toBeGreaterThan(0);
          expect(r.hits, `${m} ${strength}`).toEqual([{ amount: 3, by: KIND }]);
        }
      }
    });
  }
});

describe('AC58・AC60・AC61: 本物の PlayerCombat', () => {
  function real(o: { legs?: 'ninja_tabi'; cut?: number; noFall?: boolean } = {}) {
    const state = { velocity: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 0, onGround: true, inWater: false, moving: false, facingDeg: 0, running: false };
    let r!: Rig;
    const player = () => Object.assign(state, { position: r.player.position });
    const inventory = new InventoryImpl();
    const armor = new ArmorSystemImpl(inventory, { armorValue: CRAFT_DEFAULTS.armorValue });
    if (o.legs) armor.set(null, null, null, o.legs as never);
    if (o.cut) armor.cut = () => o.cut!;
    const world = flatWorld();
    const combat = new PlayerCombatImpl({
      world,
      inventory,
      armor,
      player: { get: () => player() as never, set: (v) => void (v.position && (r.player.position = { ...v.position })) },
      yokai: () => r.m,
      spawn: () => ({ x: CENTER, y: FEET, z: CENTER, yawDeg: 0, pitchDeg: 0 }),
      noFall: () => o.noFall ?? false,
    });
    r = rig({ world, extra: { combat } });
    /** ゲームと 同じ 順: 妖怪 → プレイヤーの 場所 → 戦い */
    const step = (): void => {
      tick(r);
      const g = grab(r);
      state.onGround = !g || g.stage === 'land';
      combat.update();
    };
    const until = (cond: () => boolean, max = 600): void => {
      for (let i = 0; i < max && !cond(); i++) step();
      expect(cond()).toBe(true);
    };
    const catchIt = (): void => {
      grabFrom(r);
      until(() => grab(r) !== null);
      step();
    };
    const land = (): void => until(() => grab(r) === null);
    return { r: () => r, combat, step, until, catchIt, land };
  }
  const from = { x: CENTER, y: FEET, z: CENTER };

  it('つかまって いる 間は むてき。着地は 3 だけ（落下と 二重に ならない）。そのあと 90 ステップ むてき', () => {
    const t = real();
    t.catchIt();
    for (let i = 0; i < 400 && grab(t.r()); i++) {
      if (grab(t.r()).stage !== 'land') {
        expect(t.combat.damage(5, 'karakasa', from), `${i}`).toBe(false);
        t.combat.debugDamage(5);
        expect(t.combat.hp()).toBe(20);
      }
      t.step();
    }
    expect(grab(t.r())).toBeNull();
    expect(t.combat.hp()).toBe(17);
    expect(t.combat.invincibleTicks()).toBeGreaterThanOrEqual(88);
    expect(t.combat.damage(5, 'karakasa', from)).toBe(false);
    for (let i = 0; i < 90; i++) t.combat.update();
    expect(t.combat.hp(), '落下の ダメージは 足されない').toBe(17);
    expect(t.combat.damage(5, 'karakasa', from)).toBe(true);
  });

  it('まもりでは へらない', () => {
    const t = real({ cut: 2 });
    t.catchIt();
    t.land();
    expect(t.combat.hp()).toBe(17);
  });

  for (const [name, o] of [['忍びの 足袋', { legs: 'ninja_tabi' }], ['落ちても いたくない 物（noFall）', { noFall: true }]] as const) {
    it(`${name}なら 0（むてきは つく）`, () => {
      const t = real(o);
      t.catchIt();
      t.land();
      expect(t.combat.hp()).toBe(20);
      expect(t.combat.invincibleTicks()).toBeGreaterThan(0);
    });
  }

  it('体力 1〜3 でも 1 より 下に ならない', () => {
    for (const hp of [1, 2, 3]) {
      const t = real();
      t.combat.setHp(hp);
      t.catchIt();
      t.land();
      expect([t.combat.hp(), t.combat.dead()], `${hp}`).toEqual([1, false]);
    }
  });
});

describe('AC59・AC64: 2 人プレイ', () => {
  /** 2P が ねらわれる。1P は other の 場所 */
  function duo() {
    const hits: number[] = [];
    const held: boolean[] = [];
    const p2 = {
      position: { x: CENTER, y: FEET, z: CENTER },
      targetable: true,
      hurt: (n: number) => (n > 0 && hits.push(n), n > 0),
      setGrabbed: (on: boolean) => void held.push(on),
      grabLand: (n: number) => (n > 0 && hits.push(n), n),
    };
    const r = rig({ player: { x: CENTER - 14, y: FEET, z: CENTER }, extra: { partner: () => p2 } });
    const id = r.m.spawn(KIND, CENTER + 8, FEET + 12, CENTER, { ai: true, yawDeg: 270 });
    r.step(1);
    expect(startGrab(r, id)).toBeTruthy();
    expect(soar(r, id).who).toBe(2);
    const step = (n = 1): void => {
      for (let i = 0; i < n; i++) {
        r.step(1);
        const g = grab(r);
        if (g?.who === 2) p2.position = { ...g.hold };
      }
    };
    const until = (cond: () => boolean, max = 600): void => {
      for (let i = 0; i < max && !cond(); i++) step();
      expect(cond()).toBe(true);
    };
    return { r, id, p2, hits, held, step, until };
  }

  it('2P が つかまる。道の上の 1P は 体力も 場所も 変わらない', () => {
    const d = duo();
    d.until(() => soar(d.r, d.id).shadow !== null);
    const path = { x: CENTER + 3, y: FEET, z: CENTER };
    d.r.player.position = { ...path };
    d.until(() => grab(d.r) !== null);
    expect(grab(d.r).who).toBe(2);
    d.until(() => grab(d.r) === null);
    expect(d.hits).toEqual([3]);
    expect([d.held[0], d.held.at(-1)]).toEqual([true, false]);
    expect(d.r.hits).toEqual([]);
    expect(d.r.player.position).toEqual(path);
  });

  it('2P の 押し 4 回で ほどける。1P の 押しと、本人の 当たりでは ほどけない', () => {
    const d = duo();
    d.until(() => grab(d.r) !== null);
    for (let i = 0; i < 4; i++) {
      press(d.r, 1);
      d.step(7);
    }
    d.r.m.damage(d.id, 1, d.p2.position, undefined, 'player', 2);
    d.step();
    expect(grab(d.r)).toMatchObject({ who: 2, presses: 0, releaseHeight: null });
    for (let i = 0; i < 4; i++) {
      press(d.r, 2);
      d.step(7);
    }
    expect(grab(d.r).releaseHeight).not.toBeNull();
    expect(soar(d.r, d.id).phase).toBe('rise');
  });

  it('1P の 1 回の 当たりで 2P が ほどける', () => {
    const d = duo();
    d.until(() => grab(d.r) !== null);
    d.step(40);
    d.r.m.damage(d.id, 1, d.r.player.position, undefined, 'player', 1);
    d.step();
    expect(grab(d.r).releaseHeight).not.toBeNull();
  });
});

describe('AC59・AC65: つなぎ込みの 部品（createGrabControl）', () => {
  type In = { stage: 'wrap' | 'lift' | 'top' | 'fall' | 'land' | null; jump: boolean; primary: boolean; secondary: boolean; screenOpen: boolean };
  const make = async () => {
    const path = './grabControls';
    const { createGrabControl } = await import(/* @vite-ignore */ path);
    const c = createGrabControl();
    return (i: Partial<In> = {}): any => c.step({ stage: null, jump: false, primary: false, secondary: false, screenOpen: false, ...i });
  };
  const none = { jump: false, primary: false, secondary: false };

  it('つかまって いない ときは そのまま', async () => {
    const step = await make();
    expect(step({ jump: true, primary: true, secondary: true })).toEqual({ press: false, jump: true, primary: true, secondary: true, cameraExtra: 0 });
  });

  it('ジャンプ・たたく・まぜて: 押した 瞬間だけ 1 回。ゲームには わたらない', async () => {
    const step = await make();
    const presses = [
      step({ stage: 'wrap', jump: true }),
      step({ stage: 'wrap', jump: true }),
      step({ stage: 'lift' }),
      step({ stage: 'lift', primary: true }),
      step({ stage: 'lift' }),
      step({ stage: 'top', jump: true, primary: true }),
      step({ stage: 'top', secondary: true }),
    ];
    expect(presses.map((o) => o.press)).toEqual([true, false, false, true, false, true, false]);
    for (const o of presses) expect(o).toMatchObject(none);
  });

  it('画面を 開いて いる 間と、はなれた あと（fall・land）は 数えない', async () => {
    const step = await make();
    expect(step({ stage: 'lift', jump: true, screenOpen: true }).press).toBe(false);
    step({ stage: 'lift' });
    expect(step({ stage: 'fall', jump: true }).press).toBe(false);
    step({ stage: 'fall' });
    expect(step({ stage: 'land', primary: true }).press).toBe(false);
  });

  it('着地の あと 30 ステップは 出ない。おしっぱなしは はなすまで 効かない', async () => {
    const step = await make();
    step({ stage: 'land' });
    for (let i = 0; i < 30; i++) expect(step({ jump: true, primary: true, secondary: true }), `${i}`).toMatchObject(none);
    for (let i = 0; i < 10; i++) expect(step({ jump: true, primary: true, secondary: true }), `おしっぱなし ${i}`).toMatchObject(none);
    step();
    expect(step({ jump: true, primary: true, secondary: true })).toMatchObject({ jump: true, primary: true, secondary: true });
  });

  it('カメラ: 30 ステップで ＋2、着地して 30 ステップで 0。1 ステップの 変わりは 0.25 以下', async () => {
    const step = await make();
    let prev = 0;
    const see = (v: number) => {
      expect(Math.abs(v - prev)).toBeLessThanOrEqual(0.25);
      prev = v;
    };
    for (let i = 0; i < 30; i++) see(step({ stage: 'lift' }).cameraExtra);
    expect(prev).toBeCloseTo(2, 1);
    step({ stage: 'land' });
    for (let i = 0; i < 30; i++) see(step().cameraExtra);
    expect(prev).toBeCloseTo(0, 1);
  });
});
