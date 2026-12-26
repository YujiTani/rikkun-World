import { describe, expect, it } from 'vitest';
import { lodSortKey, sectionSortKey, stableOpaqueSort, type SortItem } from './drawOrder';

const item = (o: Partial<SortItem> & { id: number }): SortItem => ({
  groupOrder: 0,
  renderOrder: 0,
  material: { id: 0 },
  materialVariant: 0,
  z: 0,
  object: { userData: {} },
  ...o,
});

describe('描く順番（機械の速さで 変わらない）', () => {
  it('材料の番号・作った順（id）が ちがっても、同じ鍵の組みなら 同じ並び', () => {
    const keyed = (key: number, mat: number, id: number) => item({ id, material: { id: mat }, object: { userData: { sortKey: key } } });
    const a = [keyed(5, 10, 1), keyed(2, 11, 2), keyed(9, 12, 3)];
    const b = [keyed(9, 3, 7), keyed(5, 2, 9), keyed(2, 1, 8)]; // 作った順がちがう
    const keys = (xs: SortItem[]) => [...xs].sort(stableOpaqueSort).map((x) => x.object.userData.sortKey);
    expect(keys(a)).toEqual([2, 5, 9]);
    expect(keys(b)).toEqual([2, 5, 9]);
  });

  it('グループ・renderOrder が 先。鍵のない物は 鍵のある物のあと（これまでの順）', () => {
    const k = item({ id: 3, object: { userData: { sortKey: 1 } } });
    const plain = item({ id: 1 });
    const later = item({ id: 2, renderOrder: 1, object: { userData: { sortKey: 0 } } });
    const grouped = item({ id: 4, groupOrder: -1 });
    expect([k, plain, later, grouped].sort(stableOpaqueSort).map((x) => x.id)).toEqual([4, 3, 1, 2]);
  });

  it('鍵のない物どうしは 材料→近さ→id（three の ふつうの順と同じ）', () => {
    const a = item({ id: 1, material: { id: 2 }, z: 1 });
    const b = item({ id: 2, material: { id: 1 }, z: 5 });
    const c = item({ id: 3, material: { id: 1 }, z: 2 });
    expect([a, b, c].sort(stableOpaqueSort).map((x) => x.id)).toEqual([3, 2, 1]);
  });

  it('セクションの鍵は 場所ごとに ちがい、種類（小ブロック・絵・水）でも ちがう', () => {
    const keys = new Set<number>();
    for (let cx = 0; cx < 8; cx++) for (let cz = 0; cz < 8; cz++) for (let sy = 0; sy < 12; sy++) for (const kind of [0, 1, 2] as const) keys.add(sectionSortKey(cx, sy, cz, kind));
    expect(keys.size).toBe(8 * 8 * 12 * 3);
  });
});

describe('手前から 描く（PERF-DUO-1 A1）', () => {
  const at = (id: number, z: number, key?: number) => item({ id, z, object: { userData: key === undefined ? {} : { sortKey: key } } });
  const order = (xs: SortItem[]) => [...xs].sort(stableOpaqueSort).map((x) => x.id);

  it('セクションは 近い 順、LOD は セクションの あと（近い 順）、鍵なしは その あと', () => {
    const farSec = at(1, 0.9, sectionSortKey(0, 0, 0, 0));
    const nearSec = at(2, 0.5, sectionSortKey(9, 3, 9, 0));
    const nearLod = at(3, 0.1, lodSortKey(0, 9, false));
    const farLod = at(4, 0.99, lodSortKey(0, 0, false));
    const plain = at(5, -1);
    expect(order([plain, farLod, farSec, nearLod, nearSec])).toEqual([2, 1, 3, 4, 5]);
  });

  it('近さが 同じなら 鍵の 順。入力の 並びを かえても 同じ 結果', () => {
    const xs = [at(1, 0.4, 30), at(2, 0.4, 10), at(3, 0.4, 20), at(4, 0.9, lodSortKey(2, 0, false)), at(5, 0.9, lodSortKey(1, 0, false))];
    const want = [2, 3, 1, 5, 4];
    expect(order(xs)).toEqual(want);
    expect(order([...xs].reverse())).toEqual(want);
    expect(order([xs[3]!, xs[0]!, xs[4]!, xs[2]!, xs[1]!])).toEqual(want);
  });

  it('PERF-DUO-1 A1: 中心が カメラの うしろの セクション（z が 1 を こえる。足もと）は いちばん先', () => {
    const at = (key: number, z: number) => item({ id: key, z, object: { userData: { sortKey: key } } });
    expect([at(1, 0.9), at(2, 1.4), at(3, 0.5), at(4, 1.03)].sort(stableOpaqueSort).map((x) => x.id)).toEqual([2, 4, 3, 1]);
  });
});
