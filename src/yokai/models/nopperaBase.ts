import * as THREE from 'three';
import type { YokaiKind } from '../../contracts';
import { DEG, YokaiBase, type YokaiPoseInput } from '../common';
import { variantColor, type VariantStage } from '../variants';

/**
 * のっぺら小僧（NOPPERA-1）の 3 種で 使う 土台。見本 v2（オーナー OK 2026-12-27）の 写し。前 = -Z、足もと = 原点。
 * 箱の くみ方（絵を はった 箱・足・爪）と、2 つの 決めポーズを まぜる しくみ。種類ごとの 形と 動きは 1 種 1 ファイル。
 */

export const TAU = Math.PI * 2;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const smooth = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 時間 → 値 の 表（あいだは なめらかに） */
export function kf(t: number, keys: readonly (readonly [number, number])[]): number {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const t1 = keys[i]![0];
    if (t < t1) {
      const [t0, v0] = keys[i - 1]!;
      return lerp(v0, keys[i]![1], smooth((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1]![1];
}

/** 色（3 種で 同じ はだ・爪・わらじ。服の 色は 種類の ファイル） */
export const SKIN = 0xffe6c8;
export const SKIN_SHADE = 0xeac5a0;
export const SKIN_LIGHT = 0xffffff;
const CLAW = 0xf23a26; // 漆の おもちゃの ような 明るい 朱色（先まで 同じ色。先だけ 赤く しない）
const CLAW_LIGHT = 0xff8a66;
const STRAW = 0xe8c56a;
const STRAW_WEAVE = 0xd3a94f;
const STRAW_DARK = 0xb98a3c;

// ---------- 1 枚の 絵を 6 つの 面に はる 箱（描画は 1 回の まま・三角形は 12 の まま） ----------
type Face16 = readonly string[];
export interface SkinDef {
  front: Face16;
  back: Face16;
  side: Face16;
  top: Face16;
  bottom?: Face16;
}
export const fill = (ch: string): string[] => Array.from({ length: 16 }, () => ch.repeat(16));
export function rows(f: (x: number, y: number) => string): string[] {
  return Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => f(x, y)).join(''));
}

/** 同じ 絵と 色の テクスチャは 1 まいを 使いまわす（中身で 引く = 種類・色ちがいごとに 1 まい。妖怪の dispose では 消さない） */
const texCache = new Map<string, THREE.DataTexture>();
function sharedSkinTexture(s: SkinDef, pal: Record<string, number>): THREE.DataTexture {
  const key = JSON.stringify([s, pal]);
  let tex = texCache.get(key);
  if (!tex) {
    texCache.set(key, (tex = skinTexture(s, pal)));
    tex.userData.shared = true;
  }
  return tex;
}

/** 面の 順は +x -x +y -y +z -z。横は 0.9 倍、うしろは 0.95 倍、下は 0.8 倍 暗くして 箱の 向きが 分かるように */
function skinTexture(s: SkinDef, pal: Record<string, number>): THREE.DataTexture {
  const mirror = (f: Face16): string[] => f.map((r) => [...r].reverse().join(''));
  const faces: [Face16, number][] = [[s.side, 0.9], [mirror(s.side), 0.9], [s.top, 1], [s.bottom ?? s.side, 0.8], [s.back, 0.95], [s.front, 1]];
  const W = 96;
  const data = new Uint8Array(W * 16 * 4);
  faces.forEach(([f, k], n) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = pal[f[y]![x]!]!;
        const i = ((15 - y) * W + n * 16 + x) * 4;
        data[i] = ((c >> 16) & 255) * k;
        data[i + 1] = ((c >> 8) & 255) * k;
        data[i + 2] = (c & 255) * k;
        data[i + 3] = 255;
      }
  });
  const tex = new THREE.DataTexture(data, W, 16, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 絵や 先ぼそりの ための 専用の 箱の 形は、大きさごとに 1 こ 作って 使いまわす */
const geoCache = new Map<string, THREE.BoxGeometry>();
function cachedGeo(key: string, make: () => THREE.BoxGeometry): THREE.BoxGeometry {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
}
/** 絵の 6 こまを 面ごとに わりあてた 箱 */
function skinGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  return cachedGeo(`skin|${w}|${h}|${d}`, () => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let n = 0; n < 6; n++)
      for (let v = 0; v < 4; v++) {
        const i = n * 4 + v;
        uv.setX(i, (n + lerp(0.002, 0.998, uv.getX(i))) / 6);
      }
    return geo;
  });
}
/** 爪の 箱: 先を ほそくして、すこし 前へ まげる（三角形の 数は 箱と 同じ 12） */
function clawGeo(w: number, len: number, d: number, tip: number): THREE.BoxGeometry {
  return cachedGeo(`claw|${w}|${len}|${d}|${tip}`, () => {
    const geo = skinGeo(w, len, d).clone();
    const v = geo.attributes.position as THREE.BufferAttribute;
    for (let q = 0; q < v.count; q++)
      if (v.getY(q) < 0) {
        v.setX(q, v.getX(q) * tip);
        v.setZ(q, v.getZ(q) * 0.35 - d * 0.35);
      }
    return geo;
  });
}

export interface Limb {
  hip: THREE.Group;
  knee: THREE.Group;
}
export interface Arm {
  arm: THREE.Group;
  wrist: THREE.Group;
  claws: THREE.Group;
}

interface Snap {
  node: THREE.Object3D;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: THREE.Vector3;
}
const tmpQ = new THREE.Quaternion();
/** しりもちの きょろきょろ（[1 まわりの 中の 位置 0〜1, 向き -1〜1]） */
const LOOK_KEYS = [[0, 0], [0.12, 1], [0.42, 1], [0.6, -1], [0.88, -1], [1, 0]] as const;

export abstract class Noppera extends YokaiBase {
  abstract override readonly id: YokaiKind;
  /** 種類ごとの 大きさ（背の 高さを 合わせる） */
  protected readonly sizer = this.group(this.rig);
  protected readonly body = this.group(this.sizer);
  protected readonly chest = this.group(this.body);
  protected readonly head = this.group(this.chest);
  protected abstract readonly legs: readonly Limb[];
  protected abstract readonly arms: readonly Arm[];
  /** 腰の 高さ（絵の 大きさ） */
  protected abstract readonly hipY: number;
  private readonly snaps: Snap[] = [];

  protected override headGroup(): THREE.Object3D {
    return this.head;
  }

  // ---------------------------------------------------------------- 部品

  protected skinned(p: THREE.Object3D, w: number, h: number, d: number, pos: readonly [number, number, number], s: SkinDef, pal: Record<string, number>): THREE.Mesh {
    const map = sharedSkinTexture(s, pal);
    const mat = new THREE.MeshBasicMaterial({ map });
    // 色ちがい: 絵の 中の 色も 表で 作りかえる（applyDollBrightness が 段階で 差しかえる）
    const staged = (st: VariantStage) => Object.fromEntries(Object.entries(pal).map(([k, c]) => [k, variantColor(this.kind(), st, c)]));
    if (Object.values(pal).some((c) => variantColor(this.kind(), 2, c) !== c)) mat.userData.stageMaps = { 1: map, 2: sharedSkinTexture(s, staged(2)), 3: sharedSkinTexture(s, staged(3)) };
    const mesh = this.addBox(p, w, h, d, pos, mat, 0xffffff);
    mesh.geometry = skinGeo(w, h, d);
    return mesh;
  }
  /** クラスの id は super() の あとで 入るので、部品を 作る ときに 読む */
  private kind(): YokaiKind {
    return this.id;
  }
  protected plain(p: THREE.Object3D, w: number, h: number, d: number, pos: readonly [number, number, number], c: number): THREE.Mesh {
    return this.addBox(p, w, h, d, pos, this.mat(c), c);
  }
  /** 足: もも・すね（わらじの ひも つき）・わらじ */
  protected leg(x: number, hipY: number, thigh: [number, number, number], thighColor: number, shin: [number, number, number], shinColor: number, sole: [number, number, number]): Limb {
    const hip = this.group(this.body, [x, hipY, 0]);
    this.plain(hip, ...thigh, [0, -thigh[1] / 2, 0], thighColor);
    const knee = this.group(hip, [0, -thigh[1], 0]);
    // すねの ひも: ばってんに あむ
    const lace = rows((lx, y) => (y >= 13 ? 'S' : (y % 6 === lx % 6 || (y + lx) % 6 === 5) && y > 3 ? 'L' : 'S'));
    this.skinned(knee, ...shin, [0, -shin[1] / 2, 0], { front: lace, back: lace, side: lace, top: fill('S') }, { S: shinColor, L: STRAW_DARK });
    const weave = rows((lx, y) => (((lx >> 1) + (y >> 1)) % 2 ? 'A' : 'B'));
    this.skinned(knee, ...sole, [0, -shin[1] - sole[1] / 2 + 0.02, -0.05], { front: weave, back: weave, side: weave, top: weave }, { A: STRAW, B: STRAW_WEAVE });
    return { hip, knee };
  }
  /** 手の 先に 爪を n 本。爪は うでの 向き（-Y）へ のびる。つやの すじ つき */
  protected claws(parent: THREE.Object3D, y: number, n: number, gap: number, w: number, len: number, d: number, spread: number, tip = 0.5): THREE.Group {
    const g = this.group(parent, [0, y, 0]);
    const gloss = rows((x, yy) => (x >= 3 && x <= 6 && yy >= 3 && yy <= 11 ? 'L' : 'R'));
    for (let i = 0; i < n; i++) {
      const u = i - (n - 1) / 2;
      const f = this.group(g, [u * gap, 0, 0]);
      f.rotation.z = u * spread;
      const m = this.skinned(f, w, len, d, [0, -len / 2, 0], { front: gloss, back: gloss, side: gloss, top: fill('R') }, { R: CLAW, L: CLAW_LIGHT });
      m.geometry = clawGeo(w, len, d, tip);
    }
    return g;
  }

  // ---------------------------------------------------------------- ポーズ

  /** 動かす 関節を まっすぐに もどす（まぜた あとの のこりを 消す） */
  protected resetJoints(): void {
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.scale.set(1, 1, 1);
    this.chest.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.head.scale.set(1, 1, 1);
    for (const l of this.legs) {
      l.hip.rotation.set(0, 0, 0, 'XYZ');
      l.knee.rotation.set(0, 0, 0);
    }
    for (const a of this.arms) {
      a.arm.rotation.set(0, 0, 0);
      a.wrist.rotation.set(0, 0, 0);
      a.claws.scale.setScalar(1);
    }
  }

  /** 部品を ぜんぶ 作った あとで 1 回: まぜる 相手の 入れ物を 作る */
  protected prepareBlend(): void {
    this.sizer.traverse((o) => {
      if (o !== this.sizer && !(o instanceof THREE.Mesh)) this.snaps.push({ node: o, p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() });
    });
  }
  /** いまの ポーズを 覚える */
  protected snapshot(): void {
    for (const n of this.snaps) {
      n.p.copy(n.node.position);
      n.q.copy(n.node.quaternion);
      n.s.copy(n.node.scale);
    }
  }
  /** 覚えた ポーズ → いまの ポーズ を k（0〜1）だけ すすめる */
  protected blendFromSnapshot(k: number): void {
    const e = clamp01(k);
    for (const n of this.snaps) {
      const o = n.node;
      o.position.lerpVectors(n.p, o.position, e);
      tmpQ.copy(o.quaternion);
      o.quaternion.copy(n.q).slerp(tmpQ, e);
      o.scale.lerpVectors(n.s, o.scale, e);
    }
  }

  /** 背の 高さ（ブロック）に 合わせる。立ちポーズを してから 呼ぶ */
  protected fit(height: number): void {
    this.sizer.scale.setScalar(1);
    this.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(this.rig);
    this.sizer.scale.setScalar(height / b.max.y);
  }

  /** しりもち。v = すわってからの 秒 */
  protected sit(time: number, v: number, seat = 0.1, splay = 30): void {
    const { legs, arms, body } = this;
    const bounce = v < 0.3 ? 0.16 * Math.sin((Math.PI * v) / 0.3) : 0;
    body.position.y = -(this.hipY - seat) + bounce;
    body.rotation.x = 16 * DEG;
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i]!;
      l.hip.rotation.order = 'YXZ';
      l.hip.rotation.set((74 + 5 * Math.sin(TAU * (time * 1.2 + i * 0.5))) * DEG, (i ? -splay : splay) * DEG, 0);
      l.knee.rotation.x = -6 * DEG;
    }
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i]!;
      a.arm.rotation.set(-34 * DEG, 0, (i ? 1 : -1) * 42 * DEG);
      a.wrist.rotation.x = 40 * DEG;
      a.claws.scale.setScalar(1);
    }
    // きょろきょろ: 右 → 左 → 右（止まる 時間を 入れる）
    const u = (v / 0.9) % 1;
    this.head.rotation.y = 58 * DEG * kf(u, LOOK_KEYS);
    this.head.rotation.z = -0.22 * this.head.rotation.y;
    this.head.rotation.x = 4 * DEG;
  }

  protected runLegs(phase: number, runW: number, swing: number, bend: number): void {
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]!;
      const ph = phase + i * 0.5;
      leg.hip.rotation.x = runW * (swing * Math.sin(TAU * ph) + 8 * DEG);
      // 前へ ふる とちゅうで ひざを まげる
      leg.knee.rotation.x = -runW * (bend * (0.5 + 0.5 * Math.cos(TAU * ph)) + 6 * DEG);
    }
  }

  protected abstract override pose(p: YokaiPoseInput): void;
  protected poseDie(k: number): void {
    this.body.rotation.y = 720 * DEG * k;
  }
}
