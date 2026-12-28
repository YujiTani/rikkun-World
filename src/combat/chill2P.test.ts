/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ArmorSlot } from '../contracts';
import { createP2Partner } from '../duo/p2Partner';
import { P2Life } from '../duo/p2Life';
import * as knockStop from './knockStop';
import { rig } from './knockbackTestKit';

/** YUKI-1 AC19・§4.6 の 2P の つなぎ: createP2Partner → P2Life → PlayerCombatImpl と、歩く 倍率・入力止め */

type Chill = { slow: number; frozen: number; noFreeze: number };
const chillMulOf = (c: unknown): number => (knockStop as unknown as { chillMulOf(c: unknown): number }).chillMulOf(c);

function p2Rig() {
  const r = rig({ noMoveInput: (c) => knockStop.noMoveInputFor(2, c) });
  const life = new P2Life({ combat: r.combat, p1Down: () => false });
  const partner = createP2Partner({ position: () => r.st.position, targetable: () => true, life, armor: { equipped: (_s: ArmorSlot) => null } });
  const combat = r.combat as unknown as { chill(): Chill; frozen(): boolean };
  const hurt = (effect?: 'slow' | 'freeze'): boolean =>
    (partner.hurt as unknown as (...a: unknown[]) => boolean)(3, 'yuki_onna', { x: r.st.position.x - 1, y: r.st.position.y, z: r.st.position.z }, 'normal', undefined, effect);
  /** game/wire/duoPlay.ts と 同じ 順: 歩く 倍率を かけてから 進める */
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      r.controller.motion.speedMul = chillMulOf(r.combat);
      r.step(1);
    }
  };
  const walked = (n: number): number => {
    const z = r.st.position.z;
    step(n);
    return Math.abs(r.st.position.z - z);
  };
  return { ...r, combat2: combat, hurt, step, walked };
}

describe('AC19: 2P の つなぎ', () => {
  it('息（slow）: 2P の 体力の 持ち主に おそいが つき、歩く 速さが 2.4', () => {
    const r = p2Rig();
    expect(r.hurt('slow')).toBe(true);
    expect(r.combat2.chill().slow).toBeGreaterThan(0);
    r.step(30);
    r.actions.press('moveForward');
    r.step(20);
    expect(r.walked(30) * 2).toBeCloseTo(2.4, 1);
    r.step(120);
    expect(r.walked(30) * 2).toBeCloseTo(4, 1);
  });
  it('輪（freeze）: 2P が こおり、60 ステップ 歩けず、そのあと 歩ける', () => {
    const r = p2Rig();
    expect(r.hurt('freeze')).toBe(true);
    expect(r.combat2.frozen()).toBe(true);
    r.actions.press('moveForward');
    expect(r.walked(58)).toBeLessThan(0.01);
    r.step(2);
    expect(r.walked(30)).toBeGreaterThan(1);
  });
  it('effect の ない 攻撃は つかない', () => {
    const r = p2Rig();
    r.hurt();
    expect(r.combat2.chill()).toMatchObject({ slow: 0, frozen: 0 });
  });
  it.each([
    ['../game/step.ts', /motion\.speedMul\s*\*?=[^;]*chillMulOf\(/],
    ['../game/wire/duoPlay.ts', /m\.speedMul\s*\*?=[^;]*chillMulOf\(/],
  ])('%s の 歩く 倍率の 式に chillMulOf が ある', (file, re) => {
    expect(readFileSync(new URL(file, import.meta.url), 'utf8')).toMatch(re);
  });
});
