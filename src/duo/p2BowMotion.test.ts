import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createW2Settings } from '../contracts';
import * as p2 from './p2Legend';

/**
 * NOPPERA-1 PR2 AC26「1P と 2P は 同じ」: 2P も 弓を 引く あいだ おそくなり、ジャンプ できない（1P の step.ts と 同じ かけ合わせ）。
 * 約束は docs/tickets/NOPPERA-1-contract.md「PR2」。
 */

const S = createW2Settings();
const jumpLocked = (parry: boolean, legend: boolean, hammer: boolean, bow: boolean): boolean =>
  (p2 as unknown as { p2JumpLocked(p: boolean, l: boolean, h: boolean, b: boolean): boolean }).p2JumpLocked(parry, legend, hammer, bow);

describe('2P の 弓の 動きの 制限', () => {
  it('p2SpeedMul の 6 つ目 = 弓の 倍率が かかる（パリィ・わざとも かけ算）', () => {
    const mul = p2.p2SpeedMul as (...a: unknown[]) => number;
    expect(mul(1, 1, S, 'yumi', null, S.bowMoveMul)).toBeCloseTo(S.bowMoveMul, 9);
    expect(mul(0.8, 0.5, S, 'yumi', null, S.bowMoveMul)).toBeCloseTo(0.4 * S.bowMoveMul, 9);
  });

  it('p2JumpLocked: 弓だけでも 止まる。どれも なければ 跳べる', () => {
    expect(jumpLocked(false, false, false, true)).toBe(true);
    expect(jumpLocked(true, false, false, false)).toBe(true);
    expect(jumpLocked(false, true, false, false)).toBe(true);
    expect(jumpLocked(false, false, true, false)).toBe(true);
    expect(jumpLocked(false, false, false, false)).toBe(false);
  });
});

// つなぎ込み（duoPlay・step）は ゲーム 全体が ないと 動かせない ので、渡し忘れは ソースを 読んで 落とす
describe('つなぎ込み', () => {
  const read = (path: string): string => readFileSync(path, 'utf8');

  it('duoPlay の preYokai は 2P の 弓の motion と 足の 装備を 渡す', () => {
    const src = read('src/game/wire/duoPlay.ts');
    const body = src.slice(src.indexOf('function preYokai'), src.indexOf('shared.preYokai = preYokai'));
    expect(body).toContain('tools.bow().motion()');
    expect(body).toContain('p2JumpLocked(');
    expect(body).toContain("equipped('legs')");
  });

  it('duoPlay の preYokai は 2P の 刀の motion（歩く 倍率・ジャンプ止め）も かける（1P と 同じ）', () => {
    const src = read('src/game/wire/duoPlay.ts');
    const body = src.slice(src.indexOf('function preYokai'), src.indexOf('shared.preYokai = preYokai'));
    expect(body).toContain('l.blade.motion()');
    expect(body).toMatch(/speedMul = [^;]*bm\.speedMul/);
    expect(body).toMatch(/jumpLocked = [^;]*bm\.jumpLocked/);
  });

  it('1P の step.ts は moveMulOf（手と 足の 大きい ほう）を 使う', () => {
    expect(read('src/game/step.ts')).toContain('moveMulOf(');
  });
});
