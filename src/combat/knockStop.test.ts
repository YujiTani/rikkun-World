import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { P2Life } from '../duo/p2Life';
import { createP2Partner } from '../duo/p2Partner';
import { CENTER, FEET as YFEET, KAZEKIRI, flatWorld, rig as yokaiRig } from '../yokai/ai/nopperaTestKit';
import { createKnockdownWatch, noKnockdownOf, noMoveInputFor } from './knockStop';
import { START, rig, type Knock } from './knockbackTestKit';

/**
 * NOPPERA-1 PR3b（§4.10・AC45・46）: 入力止め・ふっとばない 条件・だっこ と たこ の 共通の 純関数と、その 1P・2P の つなぎ。
 * 約束は docs/tickets/NOPPERA-1-contract.md「PR3b」。
 */

const rig2 = (o: Parameters<typeof rig>[0] = {}) => rig({ ...o, noMoveInput: (c) => noMoveInputFor(2, c) });
const west = (p: { x: number; y: number; z: number }) => ({ x: p.x - 1, y: p.y, z: p.z });

/** 押しっぱなしで まえ（-z）へ 歩けた 長さ */
function walked(r: ReturnType<typeof rig>, n: number): number {
  const z0 = r.st.position.z;
  r.actions.press('moveForward');
  r.step(n);
  r.actions.release('moveForward');
  return z0 - r.st.position.z;
}

describe('入力止め（1P・2P 共通の 純関数）', () => {
  const c = (flinch: number, knocked: boolean) => ({ flinchTicks: () => flinch, knockedDown: () => knocked });

  it('1P は 怯みでも ふっとばしでも 止まる。2P は ふっとばし だけ（今の 怯みで 歩ける のは 変えない）', () => {
    expect([noMoveInputFor(1, c(0, false)), noMoveInputFor(1, c(10, false)), noMoveInputFor(1, c(10, true))]).toEqual([false, true, true]);
    expect([noMoveInputFor(2, c(0, false)), noMoveInputFor(2, c(10, false)), noMoveInputFor(2, c(10, true))]).toEqual([false, false, true]);
  });

  it('2P: 今の 怯み中は 歩ける。ふっとび〜起き上がりは 歩けず、起きたら 歩ける', () => {
    const a = rig2();
    a.combat.damage(1, 'chochin', west(a.st.position));
    expect(walked(a, 15)).toBeGreaterThan(0.5);

    const b = rig2();
    b.hit();
    b.step(35);
    expect(Math.abs(walked(b, 60))).toBeLessThan(0.01);
    b.step(10);
    expect(walked(b, 30)).toBeGreaterThan(1);
  });

  it.each([
    ['src/game/step.ts', 1],
    ['src/game/wire/duoPlay.ts', 2],
  ])('%s は noMoveInput に noMoveInputFor(%i, …) を 入れて いる', (file, who) => {
    expect(readFileSync(file, 'utf8')).toMatch(new RegExp(`noMoveInput\\s*=\\s*noMoveInputFor\\(\\s*${who}\\b`));
  });
});

describe('AC45: ふっとばない 条件（乗る・ロープ・うかぶ・運ばれる）', () => {
  const none = { riding: false, onRope: false, hoverY: null, carried: false };

  it('どれも なければ ふっとぶ', () => {
    expect(noKnockdownOf(none)).toBe(false);
  });

  it.each([
    ['一反木綿に 乗って いる', { riding: true }],
    ['ロープ・はしご', { onRope: true }],
    ['体が ういて いる（高さ 0 も ふくむ）', { hoverY: 0 }],
    ['ガシャドクロに 運ばれて いる', { carried: true }],
  ])('%s: ダメージと 怯みだけで 位置は 変わらない', (_name, on) => {
    expect(noKnockdownOf({ ...none, ...on })).toBe(true);
    const r = rig({ deps: { noKnockdown: () => noKnockdownOf({ ...none, ...on }) } });
    r.hit();
    expect(r.combat.hp()).toBe(19);
    expect(r.state().phase).toBe('none');
    expect(r.combat.flinchTicks()).toBe(24);
    r.step(40);
    expect(r.st.position.x).toBeCloseTo(START.x, 2);
  });

  it('じっさいに ロープに つかまって いる 体: onRope() で ふっとばない', () => {
    const r = rig();
    r.world.fill(Math.floor(START.x), START.y, Math.floor(START.z), Math.floor(START.x), START.y + 3, Math.floor(START.z), 'rope');
    r.step(2);
    expect(r.controller.onRope()).toBe(true);
    expect(noKnockdownOf({ ...none, onRope: r.controller.onRope() })).toBe(true);
  });

  it.each(['src/game/wire/combat.ts', 'src/game/wire/duoPlay.ts'])('%s は noKnockdownOf に 4 つとも 渡して いる', (file) => {
    const src = readFileSync(file, 'utf8');
    const call = /noKnockdownOf\(\{([\s\S]*?)\}\)/.exec(src)?.[1] ?? '';
    for (const key of ['riding', 'onRope', 'hoverY', 'carried']) expect(call, key).toContain(key);
    expect(call).toContain('onRope()');
  });
});

describe('AC45: だっこは そっと おろす・たこは おりる', () => {
  it('ふっとんだ ステップに 1 回だけ。今の 怯みでは 呼ばない', () => {
    let knocked = false;
    const got = { drop: 0, kite: 0 };
    const w = createKnockdownWatch({ knocked: () => knocked, dropCarried: () => got.drop++, lowerKite: () => got.kite++ });
    w.step();
    expect(got).toEqual({ drop: 0, kite: 0 });
    knocked = true;
    w.step();
    w.step();
    expect(got).toEqual({ drop: 1, kite: 1 });
    knocked = false;
    w.step();
    knocked = true;
    w.step();
    expect(got).toEqual({ drop: 2, kite: 2 });
  });

  it.each(['src/game/step.ts', 'src/game/wire/duoPlay.ts'])('%s は createKnockdownWatch を 使って いる', (file) => {
    expect(readFileSync(file, 'utf8')).toContain('createKnockdownWatch(');
  });
});

describe('AC46: 同じ 世界の 当たって いない 人は 変わらない', () => {
  it('かぜきりが 2P を ふっとばしても、となりの 1P の 体力・位置・入力は そのまま', () => {
    const world = flatWorld();
    const at2 = { x: CENTER, y: YFEET, z: CENTER };
    const at1 = { x: CENTER, y: YFEET, z: CENTER + 14 };
    const p1 = rig({ world, at: at1, noMoveInput: (c) => noMoveInputFor(1, c) });
    const p2 = rig2({ world, at: at2 });
    p1.step(20);
    p2.step(20);
    const life = new P2Life({ combat: p2.combat, p1Down: () => false });
    const partner = createP2Partner({ position: () => p2.st.position, targetable: () => true, life, armor: { equipped: () => null } });
    const got: (Knock | undefined)[] = [];
    const hurt = partner.hurt as unknown as (...a: unknown[]) => boolean;
    const spy = { position: partner.position, targetable: true, armor: partner.armor, hurt: (...a: unknown[]) => (got.push(a[4] as Knock), hurt(...a)) };
    Object.defineProperty(spy, 'position', { get: () => p2.st.position });
    const y = yokaiRig({ world, extra: { combat: p1.combat, getPlayer: () => p1.st, partner: () => spy } });
    const id = y.m.spawn(KAZEKIRI, CENTER + 12, YFEET, CENTER, { ai: true, yawDeg: 270 });
    const tick = () => {
      y.step(1);
      p1.step(1);
      p2.step(1);
    };
    let n = 0;
    while (p2.state().phase === 'none' && n++ < 1500) tick();
    expect(p2.state().phase, '2P が 当たる').toBe('fly');
    expect(y.info(id)).toBeDefined();
    expect(got[0]?.distance).toBe(6);
    y.m.clear();
    expect(p1.combat.hp()).toBe(20);
    expect(p1.combat.flinching()).toBe(false);
    expect(p1.state().phase).toBe('none');
    expect(p1.st.position.x).toBeCloseTo(at1.x, 3);
    expect(p1.st.position.z).toBeCloseTo(at1.z, 3);
    expect(walked(p1, 30)).toBeGreaterThan(1);
  });
});
