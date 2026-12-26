// 地上から 見えない 地下は 描かない（#405）。かくすのは 画面の ためだけ（影の 地図は かくした 分も 描く）
import type { PerspectiveCamera } from 'three';

/**
 * 描く直前に game.camera で かくす 計算を する。区画を わけて 描く コマは しない
 * （区画ごとに その カメラで 計算しなおすので 結果が すてられる。wire/duo.ts の beforePane。PERF-DUO-1 A2）
 */
export function wireCaveView(
  game: { readonly camera: PerspectiveCamera; drawsPanes(): boolean; onBeforeRender(fn: () => void): void },
  renderer: { applyView(cam: PerspectiveCamera): unknown },
): void {
  game.onBeforeRender(() => {
    if (!game.drawsPanes()) renderer.applyView(game.camera);
  });
}
