// 動く形の 影: 影用の 材料に 入れかえて 描き、もどす（ShadowSystem の 動く物の 地図）。
import * as THREE from 'three';

export function drawCaster(
  r: THREE.WebGLRenderer,
  root: THREE.Object3D,
  cam: THREE.Camera,
  depth: THREE.Material,
  /** 入れかえの 控え（使い回す） */
  swapped: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][],
  /** 影を 受ける 差し込みも する（3D の キャラ。形は あとから 読めるので 描く ときに） */
  receive?: (mat: THREE.Material) => void,
): { calls: number; triangles: number } {
  swapped.length = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    receive?.(mat);
    swapped.push([m, m.material, m.visible]);
    // 透明・うら面・光る部品は 影にしない
    if (Array.isArray(m.material) || mat.transparent || mat.side === THREE.BackSide || (mat as THREE.MeshBasicMaterial).fog === false) m.visible = false;
    else m.material = depth;
  });
  try {
    r.render(root, cam);
    return { calls: r.info.render.calls, triangles: r.info.render.triangles };
  } finally {
    for (const [m, mat, vis] of swapped) {
      m.material = mat;
      m.visible = vis;
    }
    swapped.length = 0;
  }
}
