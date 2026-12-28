/**
 * 氷の 壁の 見た目（見本 yuki/v2 の fx.ts の iceWall の 写し）: マスごとの 氷の 箱＋上の とがり（描画 1 回）・ひび（描画 1 回）・かけら。
 * 当たりの 大きさは ai/iceWall.ts が 持つ。ここは 絵だけ。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../../contracts';
import { ICE_WALL_TUNING as T } from '../ai/iceWallTuning';
import { Burst, shadedBox } from './yukiFx';
import { packTexture } from './yukiSculpt';

const OPACITY = 0.78;
/** 見た目の 厚さ（板の 当たりより ほんの少し 厚い） */
const DEPTH = 0.42;

let iceTex: THREE.Texture | null = null;
function iceTexture(): THREE.Texture {
  if (iceTex) return iceTex;
  const px = new Int32Array(16 * 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const shine = ((x + y) % 11 === 3 && x > 2 && x < 11 && y > 2 && y < 11) || ((x + y) % 11 === 4 && x > 2 && x < 9);
      px[y * 16 + x] = x === 0 || y === 0 ? 0xeafaff : x === 15 || y === 15 ? 0x62bfe9 : shine ? 0xeafaff : 0xa5e4fb;
    }
  return (iceTex = packTexture(16, 16, px));
}

/** 上の とがり（四角すい・面 4 つ） */
function spike(w: number, h: number): THREE.BufferGeometry {
  const a = w / 2;
  const b = 0.17;
  const top = [0, h, 0];
  const c = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]];
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < 4; i++) {
    pos.push(...c[(i + 1) % 4]!, ...c[i]!, ...top);
    uv.push(1, 0, 0, 0, 0.5, 1);
    const k = i % 2 ? 0.86 : 1;
    for (let v = 0; v < 3; v++) col.push(k, k, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export interface IceWallMesh {
  readonly group: THREE.Group;
  /** 出てから age ステップ: のびて 出る・おわりに とける */
  update(age: number): void;
  /** n 回 たたかれた ひび */
  crack(n: number): void;
  dispose(): void;
}

/** boxes = 列ごとの 当たりの 箱（下の はし = box.min.y）。faces = 板が 向く じく */
export function createIceWallMesh(boxes: readonly { min: Vec3; max: Vec3 }[], faces: 'x' | 'z'): IceWallMesh {
  const base = boxes[0]!.min.y;
  const along = faces === 'x' ? 'z' : 'x';
  const origin = { x: boxes[0]!.min.x, z: boxes[0]!.min.z };
  const mid = (b: { min: Vec3; max: Vec3 }, k: 'x' | 'z'): number => (b.min[k] + b.max[k]) / 2 - origin[k];
  const parts: THREE.BufferGeometry[] = [];
  /** 列の まん中に 置く（幅の じくが along に なる ように 回す） */
  const place = (g: THREE.BufferGeometry, b: (typeof boxes)[number], y: number, off: number, side: number): void => {
    if (faces === 'x') g.rotateY(Math.PI / 2);
    g.translate(mid(b, 'x') + (along === 'x' ? side : off), y, mid(b, 'z') + (along === 'z' ? side : off));
    g.deleteAttribute('normal');
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  boxes.forEach((b, i) => {
    for (let h = 0; h < T.height; h++) place(shadedBox(0.99, 0.99, DEPTH), b, h + 0.5, (i + h) % 2 ? 0.04 : -0.04, 0);
  });
  // 上の とがり 4 本（2 列なら 3 本）。[列の 番号, 列の まん中からの ずれ, 高さ]
  const spikes: readonly (readonly [number, number, number])[] = [[0, -0.15, 0.3], [1, -0.2, 0.5], [2, -0.25, 0.38], [1, 0.3, 0.2]];
  for (const [i, side, h] of spikes) if (boxes[i]) place(spike(0.44, h), boxes[i]!, T.height, 0, side);
  const mat = new THREE.MeshBasicMaterial({ map: iceTexture(), vertexColors: true, transparent: true, opacity: OPACITY });
  const body = new THREE.Mesh(mergeGeometries(parts)!, mat);
  // ひび: 両側の 面に はる 細い 線（1 段 ＝ 線 2 本）
  const cracks: THREE.BufferGeometry[] = [];
  const center = boxes[Math.floor(boxes.length / 2)]!;
  for (const [u, v, len, turn] of [[-0.15, 1.1, 0.9, 0.7], [0.2, 0.8, 0.7, -0.6], [0.55, 1.35, 0.8, -0.9], [-0.6, 0.6, 0.7, 0.5]] as const) {
    for (const face of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.05, len).rotateZ(turn);
      if (face < 0) g.rotateY(Math.PI);
      g.translate(face < 0 ? -u : u, v, face * (DEPTH / 2 + 0.05));
      if (faces === 'x') g.rotateY(Math.PI / 2);
      g.translate(mid(center, 'x'), 0, mid(center, 'z'));
      cracks.push(g);
    }
  }
  const lines = new THREE.Mesh(mergeGeometries(cracks)!, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lines.visible = false;
  const group = new THREE.Group();
  group.position.set(origin.x, base, origin.z);
  group.add(body, lines);
  return {
    group,
    update(age) {
      const rise = Math.min(1, age / 8);
      const melt = Math.max(0, Math.min(1, (age - (T.lifeSteps - T.meltSteps)) / T.meltSteps));
      group.scale.y = Math.max(0.01, rise * (1 - melt));
    },
    crack(n) {
      lines.visible = n > 0;
      // 1 回目は 半分の 線、2 回目で 全部（面の 順: 線ごとに 両側 2 枚 = index 12）
      lines.geometry.setDrawRange(0, n >= 2 ? Infinity : 24);
    },
    dispose() {
      body.geometry.dispose();
      mat.dispose();
      lines.geometry.dispose();
      (lines.material as THREE.Material).dispose();
    },
  };
}

/** われた・とけた ときの 氷の かけら */
export class IceChips extends Burst {
  constructor() {
    super(8, 0.5, 1.4, 0.2);
  }
}
