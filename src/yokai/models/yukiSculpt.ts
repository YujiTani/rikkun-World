/**
 * ゆきじじいの 形を 作る 道具（オーナー OK の 見本 yuki/v2 の 写し）: 節（関節）ごとに 面を 1 つの メッシュに まとめる。
 * 1 体 = 絵 1 枚・描画 = 節の 数。色の かげは 頂点の 色に 焼きこむ。
 */
import * as THREE from 'three';

const DEG = Math.PI / 180;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export type V3 = readonly [number, number, number];

/** ドット絵 1 枚 */
/** 雪の けっしょうの 印（大・小） */
const FLAKE_BIG = ['....#.#....', '.#...#...#.', '..#..#..#..', '...#.#.#...', '#...###...#', '.#########.', '#...###...#', '...#.#.#...', '..#..#..#..', '.#...#...#.', '....#.#....'];
const FLAKE_SMALL = ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...'];

export class Art {
  readonly px: Int32Array;
  constructor(readonly w: number, readonly h: number, f: number | ((x: number, y: number) => number)) {
    this.px = new Int32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.px[y * w + x] = typeof f === 'number' ? f : f(x, y);
  }
  set(x: number, y: number, c: number): this {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: number): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  /** 中心 (cx, cy) に 雪の けっしょうを 描く（r が 5 以上なら 大きい 方） */
  crystal(cx: number, cy: number, r: number, c: number): this {
    const rows = r >= 5 ? FLAKE_BIG : FLAKE_SMALL;
    const h = (rows.length - 1) / 2;
    return this.stamp(rows, Math.round(cx - h), Math.round(cy - h), { '#': c });
  }
  stamp(rows: readonly string[], x: number, y: number, pal: Record<string, number>, flip = false): this {
    rows.forEach((r, j) => {
      const s = flip ? [...r].reverse().join('') : r;
      [...s].forEach((ch, i) => {
        if (ch !== '.' && ch !== ' ') this.set(x + i, y + j, pal[ch]!);
      });
    });
    return this;
  }
}

/** 色を `recolor` で 作りかえて テクスチャに する（ほかの 体も 使うので dispose しない = userData.shared） */
export function packTexture(w: number, h: number, px: Int32Array, recolor?: (c: number) => number): THREE.DataTexture {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const raw = px[y * w + x]!;
      const c = recolor ? recolor(raw) : raw;
      const i = ((h - 1 - y) * w + x) * 4;
      d[i] = (c >> 16) & 255;
      d[i + 1] = (c >> 8) & 255;
      d[i + 2] = c & 255;
      d[i + 3] = 255;
    }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  t.needsUpdate = true;
  return t;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 絵を 1 枚に ならべる（size = 1 辺の ドット数） */
export class Atlas {
  readonly px: Int32Array;
  private x = 0;
  private y = 0;
  private row = 0;
  private readonly seen = new Map<Art | number, Rect>();
  constructor(readonly size: number, bg = 0xff00ff) {
    this.px = new Int32Array(size * size).fill(bg);
  }
  rect(a: Art | number): Rect {
    const old = this.seen.get(a);
    if (old) return old;
    const art = typeof a === 'number' ? new Art(2, 2, a) : a;
    if (this.x + art.w > this.size) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    const r = { x: this.x, y: this.y, w: art.w, h: art.h };
    if (r.y + r.h > this.size) throw new Error('Atlas: 絵が 入らない');
    for (let y = 0; y < art.h; y++) for (let x = 0; x < art.w; x++) this.px[(r.y + y) * this.size + r.x + x] = art.px[y * art.w + x]!;
    this.x += art.w;
    this.row = Math.max(this.row, art.h);
    this.seen.set(a, r);
    return r;
  }
}

export type Paint = Art | number;
export interface Ring {
  y: number;
  w: number;
  d: number;
  c?: number;
  x?: number;
  z?: number;
}
export interface LoftOpt {
  rings: Ring[];
  paint: Paint;
  side?: Paint;
  back?: Paint;
  top?: Paint;
  bottom?: Paint;
  at?: V3;
  rot?: V3;
  capT?: boolean;
  capB?: boolean;
  warm?: boolean;
  order?: THREE.EulerOrder;
  /** 前・後ろの 絵の 横の 長さ（省くと 輪の はば。絵の 中心を そろえる） */
  absU?: number;
  /** 作らない 面の 向き（f fc s bc b を 空白区切り） */
  skip?: string;
}

const LIGHT = new THREE.Vector3(0.32, 0.72, -0.62).normalize();
const COOL: V3 = [0.72, 0.82, 0.97];
const WARM: V3 = [0.88, 0.76, 0.72];

/** 節 1 つぶんの 面 */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  tris = 0;
  /** atlas = null は 面ごとに 絵 1 枚を まるごと はる（顔） */
  constructor(private readonly atlas: Atlas | null) {}

  private face(v: THREE.Vector3[], uv: [number, number][], paint: Paint, warm: boolean, out: THREE.Vector3): void {
    const r = this.atlas ? this.atlas.rect(paint) : { x: 0, y: 0, w: 1, h: 1 };
    const N = this.atlas ? this.atlas.size : 1;
    const n = new THREE.Vector3().crossVectors(v[1]!.clone().sub(v[0]!), v[2]!.clone().sub(v[0]!));
    if (n.lengthSq() < 1e-12 && v[3]) n.crossVectors(v[2]!.clone().sub(v[0]!), v[3].clone().sub(v[0]!));
    n.normalize();
    // 面の 表を 外へ そろえる（ふちどりの 裏面 表示に 要る）
    const flip = n.dot(out) < 0;
    if (flip) n.negate();
    const t = clamp01((0.5 + 0.5 * n.dot(LIGHT)) * 1.28);
    const S = warm ? WARM : COOL;
    const put = (i: number): void => {
      this.pos.push(v[i]!.x, v[i]!.y, v[i]!.z);
      const e = 0.02;
      const u = clamp01(uv[i]![0]);
      const w = clamp01(uv[i]![1]);
      this.uv.push((r.x + lerp(e, r.w - e, u)) / N, 1 - (r.y + lerp(e, r.h - e, w)) / N);
      for (let k = 0; k < 3; k++) this.col.push(lerp(S[k]!, 1, t));
    };
    const tri = (a: number, b: number, c: number): void => {
      if (v[a]!.distanceToSquared(v[b]!) < 3e-5 || v[b]!.distanceToSquared(v[c]!) < 3e-5 || v[a]!.distanceToSquared(v[c]!) < 3e-5) return;
      put(a);
      put(flip ? c : b);
      put(flip ? b : c);
      this.tris++;
    };
    tri(0, 1, 2);
    if (v.length > 3) tri(0, 2, 3);
  }

  /** 上から 下へ 輪を つないだ 形。c = かどを 落とす 大きさ */
  loft(o: LoftOpt): this {
    const rot = (o.rot ?? [0, 0, 0]).map((q) => q * DEG) as [number, number, number];
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, o.order ?? 'XYZ')),
      new THREE.Vector3(1, 1, 1),
    );
    const nm = new THREE.Matrix3().setFromMatrix4(m);
    const ch = o.rings.some((r) => (r.c ?? 0) > 0);
    const y0 = o.rings[0]!.y;
    const y1 = o.rings[o.rings.length - 1]!.y;
    const pts = o.rings.map((r) => {
      const a = r.w / 2;
      const b = r.d / 2;
      const c = ch ? Math.max(1e-4, Math.min(r.c ?? 0, a * 0.95, b * 0.95)) : 0;
      const p: [number, number][] = ch
        ? [[a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c], [-a + c, b], [a - c, b], [a, b - c], [a, -b + c]]
        : [[a, -b], [-a, -b], [-a, b], [a, b]];
      return p.map(([x, z]) => ({ x, z, v: new THREE.Vector3(x + (r.x ?? 0), r.y, z + (r.z ?? 0)).applyMatrix4(m) }));
    });
    const kinds = ch ? ['f', 'fc', 's', 'bc', 'b', 'bc', 's', 'fc'] : ['f', 's', 'b', 's'];
    const n = kinds.length;
    const total = Math.abs(y1 - y0) || 1;
    const skip = o.skip ? o.skip.split(' ') : [];
    for (let i = 0; i + 1 < o.rings.length; i++)
      for (let k = 0; k < n; k++) {
        const kind = kinds[k]!;
        if (skip.includes(kind)) continue;
        const q = (k + 1) % n;
        const A = pts[i]!;
        const B = pts[i + 1]!;
        const ra = o.rings[i]!;
        const rb = o.rings[i + 1]!;
        const kd = kind[0]!;
        const paint = kd === 'f' ? o.paint : kd === 'b' ? (o.back ?? o.side ?? o.paint) : (o.side ?? o.paint);
        const U = (p: { x: number; z: number }, r: Ring): number => {
          const w = o.absU ?? r.w;
          return kd === 'f' ? 0.5 - p.x / (w || 1) : kd === 'b' ? 0.5 + p.x / (w || 1) : 0.5 - p.z / (r.d || 1);
        };
        const va = Math.abs(ra.y - y0) / total;
        const vb = Math.abs(rb.y - y0) / total;
        const out = new THREE.Vector3(kind === 's' ? (k === (ch ? 2 : 1) ? -1 : 1) : 0, 0, kd === 'f' ? -1 : kd === 'b' ? 1 : 0);
        if (kind === 'fc' || kind === 'bc') out.x = k === 1 || k === 3 ? -1 : 1;
        out.applyMatrix3(nm);
        this.face(
          [A[k]!.v, A[q]!.v, B[q]!.v, B[k]!.v],
          [[U(A[k]!, ra), va], [U(A[q]!, ra), va], [U(B[q]!, rb), vb], [U(B[k]!, rb), vb]],
          paint,
          o.warm === true,
          out,
        );
      }
    const cap = (idx: number, up: number, paint: Paint): void => {
      const P = pts[idx]!;
      const r = o.rings[idx]!;
      if (r.w < 0.012 || r.d < 0.004) return;
      const uv = (p: { x: number; z: number }): [number, number] => [0.5 - p.x / r.w, 0.5 + p.z / r.d];
      const out = new THREE.Vector3(0, up, 0).applyMatrix3(nm);
      for (let k = 1; k + 1 < P.length; k += 2) {
        const L = [P[0]!, P[k]!, P[k + 1]!];
        if (k + 2 < P.length) L.push(P[k + 2]!);
        this.face(L.map((q) => q.v), L.map(uv), paint, o.warm === true, out);
      }
    };
    if (o.capT !== false) cap(0, 1, o.top ?? o.paint);
    if (o.capB !== false) cap(o.rings.length - 1, -1, o.bottom ?? o.side ?? o.paint);
    return this;
  }

  /** ふつうの 箱（まん中が at） */
  box(w: number, h: number, d: number, at: V3, paint: Paint, o: Partial<LoftOpt> = {}): this {
    return this.loft({ rings: [{ y: h / 2, w, d }, { y: -h / 2, w, d }], paint, at, ...o });
  }

  /** とがった 房。at から rot の 向き（-Y）へ。bend = とちゅうの ふくらみ [x, z] */
  lock(at: V3, rot: V3, w: number, d: number, len: number, paint: Paint, o: Partial<LoftOpt> & { bend?: readonly [number, number]; mid?: number; end?: readonly [number, number] } = {}): this {
    const [bx, bz] = o.bend ?? [0, 0];
    const [ex, ez] = o.end ?? [0, 0];
    const rings: Ring[] = [{ y: 0, w, d }];
    if (o.mid !== 0) rings.push({ y: -len * 0.5, w: w * (o.mid ?? 0.85), d: d * (o.mid ?? 0.85), x: bx, z: bz });
    rings.push({ y: -len, w: 0.004, d: 0.003, x: ex, z: ez });
    return this.loft({ rings, paint, at, rot, capT: false, capB: false, ...o });
  }

  /** 向かい合う とがり（宝石） */
  gem(at: V3, w: number, up: number, down: number, paint: Paint, rot: V3 = [0, 0, 0], d = w): this {
    return this.loft({ rings: [{ y: up, w: 0.004, d: 0.004 }, { y: 0, w, d }, { y: -down, w: 0.004, d: 0.004 }], paint, at, rot, capT: false, capB: false });
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingBox();
    return g;
  }
}
