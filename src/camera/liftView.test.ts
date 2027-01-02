import { describe, expect, it } from 'vitest';
import { clearDistance } from './clearance';
import { LiftView } from './liftView';

/** MOMEN-1: 乗り降りの 間、後ろの 葉で カメラが 体に 寄りすぎる ときは 上から 見る */
const S = { x: 10.5, y: 10.5, z: 10.5 };
/** 後ろ（西）2 ブロックに 葉の かべ（高さ y < 13） */
const leaves = (x: number, y: number) => x === 8 && y >= 8 && y < 13;
const open = () => false;
const EAST = Math.PI / 2;
const clear = (solid: (x: number, y: number, z: number) => boolean, pitch: number) =>
  clearDistance(solid, S.x, S.y, S.z, -Math.cos(pitch), -Math.sin(pitch), 0, 7);

function run(v: LiftView, solid: (x: number, y: number, z: number) => boolean, keep: number, n = 120): number {
  let p = 0;
  for (let i = 0; i < n; i++) p = v.pitch(solid, S, EAST, 0, 7, keep, 1 / 60);
  return p;
}

describe('LiftView', () => {
  it('じゃまが なければ 向きは そのまま', () => {
    expect(run(new LiftView(), open, 3.5)).toBe(0);
  });
  it('後ろの 葉で 近くなる ときは 上から 見て keep 以上 はなれる', () => {
    expect(clear(leaves, 0)).toBeLessThan(2);
    const p = run(new LiftView(), leaves, 3.5);
    expect(p).toBeLessThan(0);
    expect(clear(leaves, p)).toBeGreaterThanOrEqual(3.5);
  });
  it('keep = 0（歩いて いる）は 何も しない。おわったら 少しずつ もどる', () => {
    const v = new LiftView();
    expect(run(v, leaves, 0)).toBe(0);
    const up = run(v, leaves, 3.5);
    const first = v.pitch(leaves, S, EAST, 0, 7, 0, 1 / 60);
    expect(first).toBeGreaterThan(up);
    expect(first).toBeLessThan(0);
    expect(run(v, leaves, 0)).toBe(0);
  });
});
