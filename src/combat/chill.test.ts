import { describe, expect, it } from 'vitest';
import { MAGMA_TUNING } from '../world/blocks/liquids';
import { COMBAT_DEFAULTS, type CombatConfig } from './config';
import { noMoveInputFor } from './knockStop';
import { FEET, rig } from './knockbackTestKit';

/** YUKI-1 PR2（docs/design/YUKI-1.md §4.6）の プレイヤーの 側: AC15〜AC17・AC19（人ごと） */

type Chill = { slow: number; frozen: number; noFreeze: number };
type Extra = { frozen(): boolean; chill(): Chill; moveMul(): number };
const cfg = () => COMBAT_DEFAULTS as Readonly<CombatConfig & { slowTicks: number; slowMoveMul: number; freezeTicks: number; thawInvincibleTicks: number; noRefreezeTicks: number }>;

function chillRig(who: 1 | 2 = 1, o: Parameters<typeof rig>[0] = {}) {
  const r = rig({ ...o, noMoveInput: (c) => noMoveInputFor(who, c) });
  const c = r.combat as unknown as Extra;
  const hit = (effect?: 'slow' | 'freeze', amount = 3): boolean =>
    (r.combat.damage as unknown as (...a: unknown[]) => boolean).call(r.combat, amount, 'yuki_onna', { x: r.st.position.x - 1, y: r.st.position.y, z: r.st.position.z }, 'normal', undefined, effect);
  /** game/step.ts と 同じ: 歩く 倍率を かけてから 進める */
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      r.controller.motion.speedMul = c.moveMul();
      r.step(1);
    }
  };
  /** 押しつづけて 速くなった あとの 60 ステップで 進む 長さ（ブロック/秒） */
  const speed = (run = false): number => {
    r.actions.press('moveForward');
    if (run) r.actions.press('run');
    step(20);
    const z = r.st.position.z;
    step(30);
    const v = Math.abs(r.st.position.z - z) * 2;
    r.actions.release('moveForward');
    r.actions.release('run');
    step(20);
    r.st.position.z = 16.5;
    step(5);
    return v;
  };
  return { ...r, c, hit, step, speed };
}

describe('数（§4.6）', () => {
  it('おそい 2 秒・0.6 倍、こおる 1 秒・とけて 1 秒 当たらない・5 秒は もう こおらない', () => {
    expect(cfg()).toMatchObject({ slowTicks: 120, slowMoveMul: 0.6, freezeTicks: 60, thawInvincibleTicks: 60, noRefreezeTicks: 300 });
  });
});

describe('AC15: 足が おそい', () => {
  it('歩き 2.4・走り 3.36。120 ステップで もどる', () => {
    const r = chillRig();
    expect(r.speed()).toBeCloseTo(4, 1);
    expect(r.hit('slow')).toBe(true);
    r.step(5);
    expect(r.speed()).toBeCloseTo(2.4, 1);
    r.step(120);
    expect(r.speed()).toBeCloseTo(4, 1);
    r.step(100);
    r.hit('slow');
    r.step(30); // 当たった 怯み（24）が 終わって から 助走（走りの 加速が 計測に 入らない ように）
    expect(r.speed(true)).toBeCloseTo(3.36, 1);
  });
  it('のこり 60 で もう 1 回 → 足し算 せず 120 から', () => {
    const r = chillRig();
    r.hit('slow');
    r.step(100);
    expect(r.c.chill().slow).toBe(20);
    r.hit('slow');
    expect(r.c.chill().slow).toBe(120);
    expect(r.c.moveMul()).toBe(0.6);
    r.step(120);
    expect(r.c.moveMul()).toBe(1);
  });
  it('水の 中でも かけ算。ジャンプの 高さは 同じ', () => {
    const wet = () => {
      const r = chillRig();
      r.world.fill(0, FEET, 0, 39, FEET + 1, 39, 'water');
      r.step(10);
      return r;
    };
    const normal = wet().speed();
    const slow = wet();
    slow.hit('slow');
    slow.step(5);
    expect(slow.speed() / normal).toBeCloseTo(0.6, 1);
    const jump = (effect?: 'slow') => {
      const r = chillRig();
      if (effect) r.hit(effect);
      r.step(40);
      r.actions.press('jump');
      let top = 0;
      for (let i = 0; i < 40; i++) {
        r.step(1);
        top = Math.max(top, r.st.position.y - FEET);
      }
      return top;
    };
    expect(jump('slow')).toBeCloseTo(jump(), 6);
  });
});

describe('AC16: こおる', () => {
  for (const who of [1, 2] as const) {
    it(`${who}P: 60 ステップ 歩けない・ジャンプできない・たたけない。見まわせる。とけた 次から 歩ける`, () => {
      const r = chillRig(who);
      const p = { ...r.st.position };
      expect(r.hit('freeze')).toBe(true);
      expect(r.c.frozen()).toBe(true);
      expect(r.combat.blocksInput()).toBe(true);
      expect(noMoveInputFor(who, r.combat as never)).toBe(true);
      r.actions.press('moveForward');
      r.actions.press('jump');
      r.st.yawDeg = 0;
      r.step(59);
      expect(r.c.frozen()).toBe(true);
      expect(r.st.position, '押されない・歩けない・とばない').toEqual(p);
      r.st.yawDeg = 40;
      r.step(1);
      expect(r.st.yawDeg).toBe(40);
      expect(r.c.frozen()).toBe(false);
      r.step(10);
      expect(Math.hypot(r.st.position.x - p.x, r.st.position.z - p.z)).toBeGreaterThan(0.1);
    });
  }
  it('こおって いる 間と とけてから 60 ステップは 妖怪の 攻撃で へらず、61 ステップ目から へる', () => {
    const r = chillRig();
    r.hit('freeze');
    const hp = r.combat.hp();
    r.step(30);
    expect(r.hit()).toBe(false);
    r.step(30 + cfg().thawInvincibleTicks - 2);
    expect(r.hit()).toBe(false);
    expect(r.combat.hp()).toBe(hp);
    r.step(3);
    expect(r.hit()).toBe(true);
  });
  it('高さ 10 から 落ちて こおって いる 間に 着地しても へらない', () => {
    const r = chillRig();
    r.st.position.y = FEET + 10;
    r.st.onGround = false;
    r.step(1);
    r.hit('freeze');
    const hp = r.combat.hp();
    r.step(cfg().freezeTicks - 2);
    expect(r.st.position.y, '着地した').toBeCloseTo(FEET, 3);
    r.step(5);
    expect(r.combat.hp()).toBe(hp);
  });
  it('マグマの 中でも こおって いる 間は へらない', () => {
    const inMagma = (freeze: boolean) => {
      const r = chillRig();
      r.world.fill(0, FEET, 0, 39, FEET, 39, 'magma');
      if (freeze) r.hit('freeze');
      const hp = r.combat.hp();
      r.step(cfg().freezeTicks - 1);
      return hp - r.combat.hp();
    };
    expect(MAGMA_TUNING.heatInvincibleTicks).toBeGreaterThan(0);
    expect(inMagma(false), '対照: ふつうは へる').toBeGreaterThan(0);
    expect(inMagma(true)).toBe(0);
  });
});

describe('AC17: 重ならない', () => {
  it('おそい ときに こおると、とけた あとは ふつうの 速さ', () => {
    const r = chillRig();
    r.hit('slow');
    r.step(95);
    r.hit('freeze');
    expect(r.c.chill().slow).toBe(0);
    r.step(61);
    expect(r.speed()).toBeCloseTo(4, 1);
  });
  for (const [after, again] of [
    [298, false],
    [302, true],
  ] as const) {
    it(`とけてから ${after} ステップは ${again ? 'また こおる' : '体力が へるだけ'}`, () => {
      const r = chillRig();
      r.hit('freeze');
      r.step(cfg().freezeTicks + after);
      const hp = r.combat.hp();
      expect(r.hit('freeze', 1)).toBe(true);
      expect(r.combat.hp()).toBe(hp - 1);
      expect(r.c.frozen()).toBe(again);
    });
  }
  it('当たらない 時間に ふれても、おそい・こおるは つかない', () => {
    const r = chillRig();
    r.hit();
    r.step(10);
    expect(r.hit('freeze')).toBe(false);
    expect(r.hit('slow')).toBe(false);
    expect(r.c.chill()).toMatchObject({ slow: 0, frozen: 0 });
  });
  it('体力 3 で 当たると こおらず やられ、復活した あとは ふつうに 動ける', () => {
    const r = chillRig();
    r.combat.debugDamage(r.combat.hp() - 3);
    r.step(120);
    expect(r.hit('freeze')).toBe(true);
    expect(r.combat.dead()).toBe(true);
    expect(r.c.frozen()).toBe(false);
    for (let i = 0; i < 600 && r.combat.dead(); i++) r.step(1);
    expect(r.c.chill()).toEqual({ slow: 0, frozen: 0, noFreeze: 0 });
    expect(r.speed()).toBeCloseTo(4, 1);
  });
  it('AC19: 人ごとに べつ（片方が こおっても もう 片方は そのまま）', () => {
    const a = chillRig(1);
    const b = chillRig(2);
    a.hit('freeze');
    expect([a.c.frozen(), b.c.frozen(), b.c.moveMul(), b.combat.blocksInput()]).toEqual([true, false, 1, false]);
  });
});
