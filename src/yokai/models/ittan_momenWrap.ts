/**
 * いったんもめん の まきつき落とし（MOMEN-1 §4.12。オーナー OK の 見本の 曲げ方の 写し）: 布の まん中の 線を 輪に まるめる・胴に まきつける。
 * 頭の 上の「！」と 目を回す 星も ここ。作業用の 入れ物は はじめに ぜんぶ 作る（毎コマ 新しい 物を 作らない）。
 */
import * as THREE from 'three';
import { DEG, makePixelTexture } from '../common';

/** 輪に まるめる わりあい・胴に まく 形の わりあい・まきついた わりあい（どれも 0〜1） */
export interface ClothBend {
  ring: number;
  hold: number;
  wind: number;
}

/** 布の たての ますと、首の 列（ittan_momenCloth.ts と 同じ） */
export interface SpineShape {
  readonly rows: number;
  readonly neckRow: number;
  readonly length: number;
  readonly c: THREE.Vector3[];
  readonly x: THREE.Vector3[];
  readonly n: THREE.Vector3[];
  readonly t: THREE.Vector3[];
  readonly v: THREE.Vector3[];
}

/** ブロック: まきつきの 半径（内 → 外）・帯の はば（首 → 先）・1 まわりで 下がる 高さ */
const WRAP = { r0: 0.38, r1: 0.43, band0: 0.62, band1: 0.4, drop: 0.34 } as const;
/** 首の うしろで たてから 横へ 折れる 列（ここから あとが まきつく） */
const TURN = 7;
/** ラジアン: 折れる 間に もう まわって いる 角度（頭が 人の まうしろに 来る） */
const PHI0 = 62 * DEG;

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const mat = new THREE.Matrix4();
const q = new THREE.Quaternion();
const h = new THREE.Quaternion();
const a = new THREE.Quaternion();
const tmp = new THREE.Vector3();

/** まん中の 線の 向き（x・n・t）を 曲げる。w = 波の 位相。このあと 呼ぶ 側が c を たどりなおす */
export function curlSpine(s: SpineShape, b: ClothBend, w: number): void {
  if (b.ring <= 0 && b.hold <= 0) return;
  const ds = s.length / s.rows;
  const free = (s.rows - TURN) * ds; // まきつきに 使える 長さ
  let phi = 0;
  for (let i = 0; i <= s.rows; i++) {
    q.setFromRotationMatrix(mat.makeBasis(s.x[i]!, s.n[i]!, s.t[i]!));
    if (b.hold > 0 && i >= s.neckRow - 1) {
      // たて（頭の つづき）→ 面の 中で 90 度 折れる → 胴の まわりへ。まだ まいて いない 先は まっすぐ のびる
      const turn = smooth((i - s.neckRow + 1) / (TURN - s.neckRow + 1));
      const along = Math.max(0, i - TURN) * ds;
      const lim = b.wind * free;
      const r = lerp(WRAP.r0, WRAP.r1, along / free);
      if (i > TURN) phi += Math.max(0, Math.min(ds, lim - (along - ds))) / r;
      const loose = clamp01((along - lim) / 0.8);
      const flap = loose * 16 * Math.sin(w * 1.3 - along * 2.2) * DEG;
      const slope = -Math.atan2(WRAP.drop, TAU * r) * turn;
      h.setFromAxisAngle(Y, phi + PHI0 * turn * smooth(b.wind / 0.3) + flap)
        .multiply(a.setFromAxisAngle(Z, 90 * DEG * turn + slope))
        .multiply(a.setFromAxisAngle(X, 90 * DEG));
      q.slerp(h, b.hold);
    }
    if (b.ring > 0) q.slerp(a.setFromAxisAngle(X, -(((i * ds - 1.4) * TAU) / (s.length * 1.02))), b.ring);
    s.x[i]!.copy(X).applyQuaternion(q);
    s.n[i]!.copy(Y).applyQuaternion(q);
    s.t[i]!.copy(Z).applyQuaternion(q);
  }
}

/** まく 所だけ、布を よせて ほそい 帯に する（面の 数は 変えない） */
export function gatherBand(s: SpineShape, hold: number): void {
  if (hold <= 0) return;
  for (let i = s.neckRow - 1; i <= s.rows; i++) {
    const along = clamp01((i - TURN) / (s.rows - TURN));
    const now = s.v[i * 4]!.distanceTo(s.v[i * 4 + 3]!);
    const want = lerp(WRAP.band0, WRAP.band1, along);
    const g = hold * smooth((i - s.neckRow + 1.4) / 2.2);
    const f = lerp(1, Math.min(1, want / now), g) - 1;
    for (let j = 0; j < 4; j++) {
      const v = s.v[i * 4 + j]!;
      const d = tmp.copy(v).sub(s.c[i]!).dot(s.x[i]!);
      v.addScaledVector(s.x[i]!, f * d);
    }
  }
}

/** まきつきの じく（体の 中の 場所）を out に */
export function wrapAxis(s: SpineShape, wind: number, out: THREE.Vector3): THREE.Vector3 {
  const angle = PHI0 * smooth(wind / 0.3);
  return out.copy(s.c[TURN]!).addScaledVector(tmp.set(Math.sin(angle), 0, Math.cos(angle)), -WRAP.r0);
}

/** 輪の まん中（体の 中の 場所）を out に */
export function ringCenter(s: SpineShape, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const v of s.c) out.add(v);
  return out.multiplyScalar(1 / s.c.length);
}

// ---------------------------------------------------------------- 「！」と 目を回す 星（絵は 仮）

const BANG_ROWS = [
  '.....KKKKKK.....', '.....KYYYYK.....', '.....KYYYYK.....', '.....KYYYYK.....', '.....KYYYYK.....', '.....KYYYYK.....', '.....KYYYYK.....', '......KYYK......',
  '......KYYK......', '......KKKK......', '................', '......KKKK......', '.....KYYYYK.....', '.....KYYYYK.....', '......KKKK......', '................',
];
const STAR_ROWS = [
  '.......KK.......', '......KYYK......', '......KYYK......', '.....KYYYYK.....', 'KKKKKKYYYYKKKKKK', 'KYYYYYYYYYYYYYYK', '.KYYYYYYYYYYYYK.', '..KYYYYYYYYYYK..',
  '...KYYYYYYYYK...', '...KYYYYYYYYK...', '..KYYYYYYYYYYK..', '..KYYYYKKYYYYK..', '.KYYYKK..KKYYYK.', '.KYKK......KKYK.', '.KK..........KK.', '................',
];

export class GrabMarks {
  private readonly bangTex = makePixelTexture(BANG_ROWS, { K: 0x1d2638, Y: 0xffe04a });
  private readonly starTex = makePixelTexture(STAR_ROWS, { K: 0x8a5a00, Y: 0xffe27a });
  private readonly bangMat = new THREE.SpriteMaterial({ map: this.bangTex, alphaTest: 0.4 });
  private readonly starGeo = new THREE.BufferGeometry();
  private readonly starPos = new THREE.BufferAttribute(new Float32Array(9), 3);
  private readonly starMat = new THREE.PointsMaterial({ map: this.starTex, size: 0.4, alphaTest: 0.4 });
  readonly bang = new THREE.Sprite(this.bangMat);
  readonly stars = new THREE.Points(this.starGeo, this.starMat);

  constructor(parent: THREE.Object3D) {
    this.starGeo.setAttribute('position', this.starPos);
    this.stars.frustumCulled = false;
    this.bang.visible = this.stars.visible = false;
    parent.add(this.bang, this.stars);
  }

  /** bang = 「！」の 大きさ 0〜1。at = その 場所（root の 中） */
  showBang(size: number, x: number, y: number, z: number): void {
    this.bang.visible = size > 0.01;
    this.bang.position.set(x, y, z);
    this.bang.scale.setScalar(0.7 * size);
  }

  /** 頭の まわりを まわる 3 つの 星（head = root の 中の 頭の 場所） */
  showStars(on: boolean, head: THREE.Vector3, sec: number): void {
    this.stars.visible = on;
    if (!on) return;
    for (let i = 0; i < 3; i++) {
      const t = sec * 3.4 + (i / 3) * TAU;
      this.starPos.setXYZ(i, head.x + 0.95 * Math.cos(t), head.y + 0.4 + 0.07 * Math.sin(t * 2), head.z + 0.55 * Math.sin(t));
    }
    this.starPos.needsUpdate = true;
  }

  dispose(): void {
    this.bangTex.dispose();
    this.starTex.dispose();
    this.bangMat.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
  }
}
