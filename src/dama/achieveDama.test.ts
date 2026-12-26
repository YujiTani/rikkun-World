import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../achievements/defs';
import { ACHIEVE_DAMA, damaForAchievement } from './achieveDama';

/**
 * TOWN-1 1.7（§2.4 の 1・§4.1・AC4。決定 docs/decisions/2026-12-26-dama-by-difficulty.md）:
 * 実績の ようかいダマは むずかしさ 9 段。表 ACHIEVE_DAMA の 足し忘れ・二重・古い id を ここで 落とす。
 * 「全部で 何こ」は 書かない（表から 数える。#311）。
 */

/** 決定の 数（こ。少ない 段から） */
const DECIDED = [1, 2, 3, 5, 10, 20, 30, 50, 100];

const tableIds = ACHIEVE_DAMA.flatMap((t) => t.ids);
const defIds = new Set(ACHIEVEMENT_DEFS.map((d) => d.id));

describe('AC4（1.7）: 実績の ようかいダマの 段の 表', () => {
  it('段は 9 つ・数は 決定の とおりで 小さい 順', () => {
    expect(ACHIEVE_DAMA.map((t) => t.dama)).toEqual(DECIDED);
  });
  it('実績の ぜんぶの id が どれかの 段に ある（足し忘れは ここで 落ちる。src/dama/achieveDama.ts に 足す）', () => {
    const inTable = new Set(tableIds);
    expect(ACHIEVEMENT_DEFS.map((d) => d.id).filter((id) => !inTable.has(id))).toEqual([]);
  });
  it('表に 実績に ない id が ない', () => {
    expect(tableIds.filter((id) => !defIds.has(id))).toEqual([]);
  });
  it('同じ id は 1 回だけ（ちょうど 1 つの 段）', () => {
    expect(tableIds.filter((id, i) => tableIds.indexOf(id) !== i)).toEqual([]);
  });
  it('同じ シリーズ（stat）では 目標が 大きい ほうが 数が 少なく ならない', () => {
    const bad: string[] = [];
    for (const a of ACHIEVEMENT_DEFS) {
      for (const b of ACHIEVEMENT_DEFS) {
        if (a.stat === b.stat && a.goal < b.goal && damaForAchievement(a.id) > damaForAchievement(b.id)) bad.push(`${a.id} > ${b.id}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
