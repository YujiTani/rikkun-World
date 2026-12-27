/**
 * 箱で ない 形（節ごとに 面を まとめた メッシュ）の ねらいの ふちどり。外わくの 中心から 拡大すると
 * 中の 部品の 裏面が 手まえに 出て 体が 黄色く なるので、面の 向きに そって ふくらませる。
 */
import * as THREE from 'three';

/** とがった 角で ふくらみが のびすぎない ための 下限（向きの 内積） */
const MIN_MITER = 0.5;
/** 同じ 場所の 頂点を まとめる こまかさ（1 ブロックを いくつに 分けるか） */
const WELD = 4096;
/** 画面から 外れた 判定の 球に 足す 余り（形の 座標の 長さ） */
const SPHERE_PAD = 0.5;

/** ふちを 奥へ ずらす きょり（ブロック）。画面の 位置は そのままで、中の 部品の ふちは 体の 面の 後ろに かくれる */
const PUSH_BACK = 0.6;

const cache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** 同じ 形を 共有し、morph の つよさ = ふちの 太さ（その 形の 座標の 長さ）で ふくらむ 形を 返す */
export function shellGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(src);
  if (g) return g;
  const pos = src.getAttribute('position');
  const index = src.getIndex();
  const count = index ? index.count : pos.count;
  const keys = Array.from({ length: pos.count }, (_, i) => `${Math.round(pos.getX(i) * WELD)},${Math.round(pos.getY(i) * WELD)},${Math.round(pos.getZ(i) * WELD)}`);
  const faces = new Map<string, THREE.Vector3[]>();
  const tri = new THREE.Triangle();
  for (let f = 0; f + 2 < count; f += 3) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(f + k) : f + k));
    tri.a.fromBufferAttribute(pos, ids[0]!);
    tri.b.fromBufferAttribute(pos, ids[1]!);
    tri.c.fromBufferAttribute(pos, ids[2]!);
    const n = tri.getNormal(new THREE.Vector3());
    if (n.lengthSq() === 0) continue;
    for (const i of ids) {
      const list = faces.get(keys[i]!) ?? [];
      // 同じ 向きの 面（四角形の 2 枚の 三角形）は 1 回だけ 数える
      if (!list.some((m) => m.dot(n) > 0.99)) list.push(n);
      faces.set(keys[i]!, list);
    }
  }
  const offset = new Float32Array(pos.count * 3);
  const sum = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const list = faces.get(keys[i]!);
    if (!list) continue;
    sum.set(0, 0, 0);
    for (const n of list) sum.add(n);
    if (sum.lengthSq() === 0) continue;
    sum.normalize();
    const miter = Math.max(MIN_MITER, Math.min(...list.map((n) => n.dot(sum))));
    sum.divideScalar(miter).toArray(offset, i * 3);
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', pos);
  g.setIndex(index);
  g.morphAttributes.position = [new THREE.BufferAttribute(offset, 3)];
  g.morphTargetsRelative = true;
  // 大きさは もとの 形の まま（three は morph を 足した 外わくを 作るので、大きさの 表が くるう）。球は ふちの ぶんだけ 広げる
  if (!src.boundingBox) src.computeBoundingBox();
  if (!src.boundingSphere) src.computeBoundingSphere();
  g.boundingBox = src.boundingBox!.clone();
  g.boundingSphere = src.boundingSphere!.clone();
  g.boundingSphere.radius += SPHERE_PAD;
  cache.set(src, g);
  return g;
}

/** ふちどりの 材料を もとに、奥へ ずらして 描く 材料を 作る */
export function shellMaterial(base: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  const m = base.clone();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      mvPosition.xyz *= 1.0 + ${PUSH_BACK.toFixed(2)} / max( length( mvPosition.xyz ), 0.001 );
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  return m;
}
