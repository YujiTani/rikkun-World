import * as THREE from 'three';
import { DEG } from '../common';
import { curlSpine, gatherBand, type ClothBend, type SpineShape } from './ittan_momenWrap';

/**
 * いったんもめん の 曲がる 布（MOMEN-1。見本 6 版の 写し。「妖怪は 箱で 作る」の 例外）。
 * まん中の 線を たどって 横 3 × たて 16 ますの 面と 手 2 本を、毎コマ 頂点を 書きかえて まげる。原点 = 首の 付け根、前 = -Z。
 * 作業用の 入れ物は はじめに ぜんぶ 作る（毎コマ 新しい 物を 作らない）。
 */

/** 布の 形を 決める 数（角度は 度）。lift = 手の 上がり、tip = 先の 曲がり、sweep = うしろへ なびく、aw = ひらひらの 大きさ */
export interface ClothPose {
  raise: number; amp: number; speed: number; twist: number; pinch: number; edge: number; bend: number; fold: number;
  flop: number; sway: number; k: number; lift: number; tip: number; sweep: number; aw: number;
}

const ROWS = 16;
const COLS = 3;
const NECK = 1.75; // ブロック: 首の 位置（布の 前の はしから）
const LENGTH = 5.6; // ブロック: 布の 長さ
const DS = LENGTH / ROWS;
const NECK_ROW = Math.round(NECK / DS);
/** ブロック: 手の 節の 長さ・はば・厚さ（根もと → 先） */
const HS = 1.65;
const HAND_L = [0.42 * HS, 0.17 * HS, 0.17 * HS] as const;
const HAND_W = [0.2 * HS, 0.16 * HS, 0.095 * HS, 0.024 * HS] as const;
const HAND_T = [0.075 * HS, 0.07 * HS, 0.06 * HS, 0.045 * HS] as const;
const HAND_QUADS = 13; // 片手の 面の 数（まわり 4 × 3 ＋ 先 1）
const HAND_BASE_QUADS = 4; // はじめの 節の 面 = 布の 色。のこりは こい 色
const CLOTH_QUADS = ROWS * COLS;
const QUADS = CLOTH_QUADS + 2 * HAND_QUADS;
/** ふちどりの 頂点: 布は 1 列に 上 4 ＋ 下 4、手は 片手 4 × 4 */
const HULL_ROW = 8;
const HULL_CLOTH = (ROWS + 1) * HULL_ROW;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const width = (s: number): number => lerp(1.85, 0.22, Math.pow(clamp01((s - 0.9) / 4.7), 0.86));
const wrap = (s: number): number => 0.46 * (1 - smooth((s - 0.7) / 1.5)) + 0.03;

const vecs = (n: number): THREE.Vector3[] => Array.from({ length: n }, () => new THREE.Vector3());
const LIGHT = new THREE.Vector3(0.35, 0.85, -0.4).normalize();
const UP = new THREE.Vector3(0, 1, 0);

/** 手の 面の 頂点（片手 13 面 × 4）が 輪の どの 点か（輪 i の 点 e = i * 4 + e） */
function handCorners(side: number): number[] {
  const out: number[] = [];
  const face = (a: number, b: number, c: number, d: number): void => {
    if (side > 0) out.push(a, b, c, d);
    else out.push(b, a, d, c);
  };
  for (let i = 0; i < 3; i++) for (let e = 0; e < 4; e++) face(i * 4 + e, (i + 1) * 4 + e, (i + 1) * 4 + ((e + 1) % 4), i * 4 + ((e + 1) % 4));
  face(12, 15, 14, 13);
  return out;
}
const HAND_CORNERS = [handCorners(-1), handCorners(1)] as const;

/** ふちどり（布を つつむ うすい 箱と 手）の 面の ならび。外向き */
function hullIndex(): number[] {
  const ix: number[] = [];
  const quad = (a: number, b: number, c: number, d: number): void => void ix.push(a, d, c, a, c, b);
  const at = (i: number, j: number, under: 0 | 1): number => i * HULL_ROW + under * 4 + j;
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < COLS; j++) {
      quad(at(i, j, 0), at(i, j + 1, 0), at(i + 1, j + 1, 0), at(i + 1, j, 0));
      quad(at(i, j + 1, 1), at(i, j, 1), at(i + 1, j, 1), at(i + 1, j + 1, 1));
    }
    quad(at(i, 0, 1), at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, 1));
    quad(at(i, COLS, 0), at(i, COLS, 1), at(i + 1, COLS, 1), at(i + 1, COLS, 0));
  }
  for (let j = 0; j < COLS; j++) {
    quad(at(0, j, 1), at(0, j + 1, 1), at(0, j + 1, 0), at(0, j, 0));
    quad(at(ROWS, j, 0), at(ROWS, j + 1, 0), at(ROWS, j + 1, 1), at(ROWS, j, 1));
  }
  for (let h = 0; h < 2; h++) {
    const c = HAND_CORNERS[h]!;
    const base = HULL_CLOTH + h * 16;
    for (let q = 0; q < HAND_QUADS; q++) quad(base + c[q * 4]!, base + c[q * 4 + 1]!, base + c[q * 4 + 2]!, base + c[q * 4 + 3]!);
  }
  return ix;
}

export class MomenCloth {
  /** おもて・うら（顔の ある がわ）・手の 根もと・手の 先（どれも 頂点を 分けあう）・ふちどり */
  readonly top = new THREE.BufferGeometry();
  readonly under = new THREE.BufferGeometry();
  readonly handBase = new THREE.BufferGeometry();
  readonly handTip = new THREE.BufferGeometry();
  readonly hull = new THREE.BufferGeometry();
  /** 回した あとの いちばん 低い 頂点の 高さ（原点から。ブロック） */
  minY = 0;
  /** 頭の 印を つける 場所と 向き */
  readonly crownPos = new THREE.Vector3();
  readonly crownQuat = new THREE.Quaternion();
  /** まきつき落としの 曲げ（ふだんは ぜんぶ 0） */
  readonly bend: ClothBend = { ring: 0, hold: 0, wind: 0 };

  private readonly pos = new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3);
  private readonly colT = new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3);
  private readonly colU = new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3);
  private readonly hullPos = new THREE.BufferAttribute(new Float32Array((HULL_CLOTH + 32) * 3), 3);
  private readonly c = vecs(ROWS + 1);
  private readonly x = vecs(ROWS + 1);
  private readonly n = vecs(ROWS + 1);
  private readonly t = vecs(ROWS + 1);
  private readonly v = vecs((ROWS + 1) * (COLS + 1));
  /** 手の 輪（左 16 点・右 16 点）と 輪の まん中 */
  private readonly ring = [vecs(16), vecs(16)] as const;
  private readonly mid = [vecs(4), vecs(4)] as const;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly quat = new THREE.Quaternion();
  private readonly basis = new THREE.Matrix4();
  private readonly t0 = new THREE.Vector3();
  private readonly t1 = new THREE.Vector3();
  private readonly t2 = new THREE.Vector3();
  private readonly t3 = new THREE.Vector3();
  private readonly t4 = new THREE.Vector3();
  private readonly quadV = vecs(4);
  /** 曲げる 係に 見せる まん中の 線と 頂点 */
  readonly shape: SpineShape = { rows: ROWS, neckRow: NECK_ROW, length: LENGTH, c: this.c, x: this.x, n: this.n, t: this.t, v: this.v };

  constructor() {
    const uv = new Float32Array(CLOTH_QUADS * 8);
    const top: number[] = [];
    const under: number[] = [];
    const base: number[] = [];
    const tip: number[] = [];
    for (let q = 0; q < QUADS; q++) {
      const b = q * 4;
      let list = top;
      if (q < CLOTH_QUADS) {
        const i = Math.floor(q / COLS);
        const j = q % COLS;
        const v0 = 1 - i / ROWS;
        const v1 = 1 - (i + 1) / ROWS;
        uv.set([j / COLS, v0, (j + 1) / COLS, v0, (j + 1) / COLS, v1, j / COLS, v1], b * 2);
        under.push(b, b + 2, b + 3, b, b + 1, b + 2); // うらは 逆まわり
      } else {
        list = (q - CLOTH_QUADS) % HAND_QUADS < HAND_BASE_QUADS ? base : tip;
      }
      list.push(b, b + 3, b + 2, b, b + 2, b + 1);
    }
    // 手は 絵を はらない（uv の ない 1 色）
    const uvAll = new Float32Array(QUADS * 8);
    uvAll.set(uv);
    const uvAttr = new THREE.BufferAttribute(uvAll, 2);
    for (const [g, col, ix] of [[this.top, this.colT, top], [this.under, this.colU, under], [this.handBase, this.colT, base], [this.handTip, this.colT, tip]] as const) {
      g.setAttribute('position', this.pos);
      g.setAttribute('uv', uvAttr);
      g.setAttribute('color', col);
      g.setIndex(ix);
    }
    this.hull.setAttribute('position', this.hullPos);
    this.hull.setIndex(hullIndex());
  }

  /** p の 形・波の 位相 wave で 頂点を 書きかえる。rot = 世界の 中の 布の 向き（面の かげが 世界の 光で 決まる） */
  deform(p: ClothPose, wave: number, rot: THREE.Quaternion): void {
    this.spine(p, wave);
    this.grid(p, wave);
    gatherBand(this.shape, this.bend.hold);
    this.minY = Infinity;
    for (let i = 0; i < ROWS; i++) {
      for (let j = 0; j < COLS; j++) {
        const a = i * (COLS + 1) + j;
        this.quad(i * COLS + j, this.v[a]!, this.v[a + 1]!, this.v[a + COLS + 2]!, this.v[a + COLS + 1]!, rot);
      }
    }
    this.hand(0, p, wave, rot);
    this.hand(1, p, wave, rot);
    this.pos.needsUpdate = this.colT.needsUpdate = this.colU.needsUpdate = true;
    // 頭の 印: 前の はしの 少し 下。上 = 布の 先の ほう、うしろ = 布の おもて
    this.crownPos.copy(this.c[1]!).addScaledVector(this.n[1]!, -wrap(DS) * 0.35);
    this.t0.copy(this.t[1]!).negate();
    this.basis.makeBasis(this.x[1]!, this.t0, this.n[1]!);
    this.crownQuat.setFromRotationMatrix(this.basis);
  }

  /** しっぽの 先の 少し 手まえ（友だちの リボンを つける 所。原点から） */
  tailInto(out: THREE.Vector3): void {
    out.copy(this.c[ROWS - 2]!);
  }

  /** まん中の 線と、その 向き（よこ x・おもて n・うしろ t） */
  private spine(p: ClothPose, w: number): void {
    for (let i = 0; i <= ROWS; i++) {
      const s = i * DS;
      const back = Math.max(0, s - NECK);
      const bk = back / (LENGTH - NECK); // 0 = 首 → 1 = うしろの はし
      const wv = p.amp * (0.35 + 0.95 * bk) * Math.sin(w - p.k * back) * smooth(back / 0.5 + 0.15);
      const fold = p.fold * 74 * Math.sin(back * 5.6 + 0.4) * smooth(back / 0.3) * (1 - 0.45 * bk);
      const up = p.raise * smooth((NECK + 0.3 - s) / 1.15) + p.flop * smooth((0.55 - s) / 0.5) + (s < NECK ? 5 * Math.sin(w - 0.6 + s * 2.2) * Math.min(1, p.amp / 12) : 0);
      const th = (-up + wv + fold) * DEG;
      const yaw = (p.bend * bk + 0.35 * p.amp * bk * Math.sin(w * 0.5 - back)) * DEG;
      const roll = (p.twist * smooth(bk * 1.05) + p.sway * smooth(bk * 1.4) * Math.sin(w * 0.62 - 1.25 * back) + p.fold * 26 * Math.sin(back * 3.1) * smooth(back)) * DEG;
      this.quat.setFromEuler(this.euler.set(-th, yaw, roll));
      this.x[i]!.set(1, 0, 0).applyQuaternion(this.quat);
      this.n[i]!.set(0, 1, 0).applyQuaternion(this.quat);
      this.t[i]!.set(0, 0, 1).applyQuaternion(this.quat);
    }
    curlSpine(this.shape, this.bend, w);
    this.c[NECK_ROW]!.set(0, 0, 0);
    for (let i = NECK_ROW; i < ROWS; i++) this.step(i, i + 1, DS);
    for (let i = NECK_ROW; i > 0; i--) this.step(i, i - 1, -DS);
  }

  private step(from: number, to: number, d: number): void {
    this.t0.copy(this.t[from]!).add(this.t[to]!).normalize();
    this.c[to]!.copy(this.c[from]!).addScaledVector(this.t0, d);
  }

  /** 布の 面の 頂点（列ごとに 4 点。ほほは うしろへ まわす） */
  private grid(p: ClothPose, w: number): void {
    for (let i = 0; i <= ROWS; i++) {
      const s = i * DS;
      const bk = clamp01((s - NECK) / (LENGTH - NECK));
      const wide = width(s) * (1 - (bk > 0 ? p.pinch * Math.sin(Math.PI * Math.pow(bk, 0.7)) : 0));
      for (let j = 0; j <= COLS; j++) {
        const u = -1 + (2 * j) / COLS;
        const outer = Math.abs(u) > 0.9;
        const calm = s < 1.3 ? 0.9 : 1;
        const off = p.edge * calm * (outer ? 1 : 0.12) * Math.sin(w * 1.45 - s * 4.6 + (u > 0 ? 1.9 : 0)) * (1 + bk) + wrap(s) * (u * u - 0.35);
        const cor = outer && s < 0.3 ? 0.12 * (1 - s / 0.3) : 0;
        this.v[i * (COLS + 1) + j]!
          .copy(this.c[i]!)
          .addScaledVector(this.x[i]!, u * wide * 0.5 * (1 + cor * 0.3))
          .addScaledVector(this.n[i]!, off - cor * 1.4 + (i === 0 ? 0.1 * Math.sin(u * 5 + w * 0.8) : 0))
          .addScaledVector(this.t[i]!, cor * 1.7);
      }
    }
  }

  /** 面 q の 4 頂点と、面ごとの 5 段の かげ */
  private quad(q: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, rot: THREE.Quaternion): void {
    this.corner(q * 4, a, rot);
    this.corner(q * 4 + 1, b, rot);
    this.corner(q * 4 + 2, c, rot);
    this.corner(q * 4 + 3, d, rot);
    this.t0.copy(c).sub(a);
    this.t1.copy(b).sub(d);
    const l = this.t0.cross(this.t1).normalize().applyQuaternion(rot).dot(LIGHT);
    this.shade(this.colT, q, l);
    this.shade(this.colU, q, -l);
  }

  private corner(i: number, z: THREE.Vector3, rot: THREE.Quaternion): void {
    this.pos.setXYZ(i, z.x, z.y, z.z);
    this.minY = Math.min(this.minY, this.t0.copy(z).applyQuaternion(rot).y);
  }

  private shade(col: THREE.BufferAttribute, q: number, l: number): void {
    const k = lerp(0.66, 1.06, Math.round(clamp01(0.5 + 0.62 * l) * 5) / 5);
    const r = Math.min(1.05, k * k * 0.97);
    const g = Math.min(1.05, Math.pow(k, 1.8));
    const b = Math.min(1.08, Math.pow(k, 1.35));
    for (let i = 0; i < 4; i++) col.setXYZ(q * 4 + i, r, g, b);
  }

  /** 手（h = 0 左・1 右）: 顔の 下の 横から 出て、根もと → 先へ おくれて ひらひら */
  private hand(h: 0 | 1, p: ClothPose, w: number, rot: THREE.Quaternion): void {
    const sd = h ? 1 : -1;
    const ib = 4;
    const col = h ? COLS : 0;
    const ph = h ? 0 : 0.5;
    const root = this.t4.copy(this.v[ib * (COLS + 1) + col]!).lerp(this.v[(ib + 1) * (COLS + 1) + col]!, 0.2).addScaledVector(this.x[ib]!, -sd * 0.1);
    const l0 = p.lift + p.aw * 16 * Math.sin(w * 1.4 + ph);
    const l1 = l0 + p.tip + p.aw * 24 * Math.sin(w * 1.4 - 0.8 + ph);
    const l2 = l1 + p.tip * 0.5 + p.aw * 22 * Math.sin(w * 1.4 - 1.5 + ph);
    const roll = (34 + p.aw * 14 * Math.sin(w * 1.4 - 0.5 + ph)) * DEG;
    const sw = p.sweep * DEG;
    const out = this.t2.set(sd * Math.cos(sw), 0, Math.sin(sw));
    const ring = this.ring[h];
    for (let i = 0; i < 4; i++) {
      const f = (i === 0 ? l0 : i === 1 ? (l0 + l1) / 2 : i === 2 ? (l1 + l2) / 2 : l2) * DEG;
      const fwd = this.t3.set(-sd * Math.sin(sw), 0, Math.cos(sw));
      const nn = this.t0.copy(UP).multiplyScalar(Math.cos(f)).addScaledVector(out, -Math.sin(f));
      const wx = this.t1.copy(fwd).multiplyScalar(Math.cos(roll)).addScaledVector(nn, Math.sin(roll));
      const nx = nn.multiplyScalar(Math.cos(roll)).addScaledVector(fwd, -Math.sin(roll));
      const hw = HAND_W[i]! / 2;
      const ht = HAND_T[i]! / 2;
      this.mid[h][i]!.copy(root);
      for (let e = 0; e < 4; e++) {
        const a = e === 1 || e === 2 ? 1 : -1;
        const b = e < 2 ? 1 : -1;
        ring[i * 4 + e]!.copy(root).addScaledVector(wx, a * hw).addScaledVector(nx, b * ht);
      }
      if (i < 3) {
        const ang = (i === 0 ? l0 : i === 1 ? l1 : l2) * DEG;
        root.addScaledVector(out, Math.cos(ang) * HAND_L[i]!).addScaledVector(UP, Math.sin(ang) * HAND_L[i]!);
      }
    }
    const corners = HAND_CORNERS[h];
    for (let q = 0; q < HAND_QUADS; q++) {
      for (let k = 0; k < 4; k++) this.quadV[k]!.copy(ring[corners[q * 4 + k]!]!);
      this.quad(CLOTH_QUADS + h * HAND_QUADS + q, this.quadV[0]!, this.quadV[1]!, this.quadV[2]!, this.quadV[3]!, rot);
    }
  }

  /** 今の 形を 太さ d（ブロック）だけ ふくらませた ふちどりを 書く（ねらわれて いる 間だけ 呼ぶ） */
  writeHull(d: number): void {
    for (let i = 0; i <= ROWS; i++) {
      const end = i === 0 ? -d : i === ROWS ? d : 0;
      for (let under = 0; under < 2; under++) {
        for (let j = 0; j <= COLS; j++) {
          const side = j === 0 ? -d : j === COLS ? d : 0;
          const z = this.t0
            .copy(this.v[i * (COLS + 1) + j]!)
            .addScaledVector(this.n[i]!, under ? -d : d)
            .addScaledVector(this.x[i]!, side)
            .addScaledVector(this.t[i]!, end);
          this.hullPos.setXYZ(i * HULL_ROW + under * 4 + j, z.x, z.y, z.z);
        }
      }
    }
    for (let h = 0; h < 2; h++) {
      for (let k = 0; k < 16; k++) {
        const mid = this.mid[h as 0 | 1][k >> 2]!;
        const z = this.t0.copy(this.ring[h as 0 | 1][k]!).sub(mid);
        z.setLength(z.length() + d * 1.4).add(mid);
        if (k >= 12) z.addScaledVector(this.t1.copy(mid).sub(this.mid[h as 0 | 1][2]!).normalize(), d);
        this.hullPos.setXYZ(HULL_CLOTH + h * 16 + k, z.x, z.y, z.z);
      }
    }
    this.hullPos.needsUpdate = true;
  }

  dispose(): void {
    this.top.dispose();
    this.under.dispose();
    this.handBase.dispose();
    this.handTip.dispose();
    this.hull.dispose();
  }
}
