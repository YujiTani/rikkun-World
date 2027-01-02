/**
 * 動きの「ためる・つぶれる・のびる・余韻」の 共通の 計算（#529 段階 1。どの 妖怪の 形からも 使える）。
 * どれも 数を 返すだけ（新しい 物を 作らない）。t は 秒。
 */
import type * as THREE from 'three';

export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
/** なめらかに 0 → 1 */
export const smooth = (x: number): number => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
/** はじめ 速く、だんだん ゆっくり 0 → 1 */
export const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;
/** 少し 行きすぎて もどる 0 → 1 */
export const overshoot = (x: number): number => {
  const u = clamp01(x) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
};
/** 余韻の ゆれ: 1 から 始まって ゆれながら 0 へ（hz = 1 秒の ゆれの 数・seconds = ほぼ 止まるまで） */
export const wobble = (t: number, hz: number, seconds: number): number => (t < 0 ? 0 : Math.cos(Math.PI * 2 * hz * t) * Math.exp((-4 * t) / seconds));

/** つぶす（k > 0。高さが k だけ へり、よこに ふくらむ）・のばす（k < 0）。足もとが 原点の グループに かける */
export function squash(o: THREE.Object3D, k: number): void {
  const y = Math.max(0.2, 1 - k);
  const xz = 1 / Math.sqrt(y);
  o.scale.set(xz, y, xz);
}
