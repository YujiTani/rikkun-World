import * as THREE from 'three';
import { boxGeo } from '../common';
import { clamp01, lerp } from './nopperaBase';

/**
 * のっぺら小僧の 演出（ひっかきの 光・合図の キラッ・あせ・目が まわる 星・ささった 土）。見本 v2 の 写し。
 * どれも はじめに 作って、出ない 間は 隠す。夜でも 暗くしない（userData.skip）。
 */
function fxMaterial(p: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial(p);
  m.userData = { base: m.color.getHex(), skip: true };
  return m;
}

export interface SlashSet {
  center: [number, number, number];
  r: number;
  from: number;
  to: number;
  roll: number;
  delay?: number;
}

const SEG = 12;
/** 1 つの すじが 出て いる 長さ（秒） */
const SLASH_SECONDS = 0.34;

/** ひっかきの 光: 1 組 3 本の すじ（きなり〜黄。赤くしない） */
export class SlashFx {
  readonly group = new THREE.Group();
  private readonly streaks: { holder: THREE.Group; geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial; delay: number }[] = [];

  constructor(sets: readonly SlashSet[], width = 0.055, colors: [number, number] = [0xfff8dc, 0xffd65a], lines = 3) {
    const c0 = new THREE.Color(colors[0]);
    const c1 = new THREE.Color(colors[1]);
    for (const s of sets)
      for (let k = 0; k < lines; k++) {
        const pos: number[] = [];
        const col: number[] = [];
        const idx: number[] = [];
        const R = s.r + (k - (lines - 1) / 2) * 0.15;
        for (let i = 0; i <= SEG; i++) {
          const u = i / SEG;
          const a = lerp(s.from, s.to, u);
          const w = width * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.08)));
          for (const e of [-1, 1]) {
            pos.push(Math.sin(a) * (R + e * w), e * w * 0.8, -Math.cos(a) * (R + e * w));
            const c = e < 0 ? c1 : c0;
            col.push(c.r, c.g, c.b);
          }
          if (i < SEG) {
            const b = i * 2;
            idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        const mat = fxMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
        const holder = new THREE.Group();
        holder.position.set(...s.center);
        holder.rotation.z = s.roll;
        holder.visible = false;
        holder.add(new THREE.Mesh(geo, mat));
        this.group.add(holder);
        this.streaks.push({ holder, geo, mat, delay: s.delay ?? 0 });
      }
  }

  /** t = ふりはじめてからの 秒（出さない ときは 負の 数） */
  update(t: number): void {
    for (const s of this.streaks) {
      const a = t - s.delay;
      const on = t >= 0 && a > 0 && a < SLASH_SECONDS;
      s.holder.visible = on;
      if (!on) continue;
      const n = Math.max(1, Math.round(clamp01(a / 0.08) * SEG));
      const tail = Math.min(n - 1, Math.round(clamp01((a - 0.14) / 0.2) * SEG));
      s.geo.setDrawRange(tail * 6, Math.max(0, n - tail) * 6);
      s.mat.opacity = a < 0.14 ? 1 : 1 - (a - 0.14) / 0.2;
    }
  }

  dispose(): void {
    for (const s of this.streaks) {
      s.geo.dispose();
      s.mat.dispose();
    }
  }
}

/** 合図の キラッ（1 回だけ・点滅しない）。たての 4 つ星を 2 まい 十字に して、どこから 見ても 分かる */
export class SparkleFx {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat = fxMaterial({ color: 0xfff4b0, side: THREE.DoubleSide, depthTest: false, transparent: true });

  constructor(len = 0.42, half = 0.06) {
    const pos: number[] = [];
    // 星 = たての ひしがた ＋ よこの ひしがた。xy の 面と zy の 面の 2 まい
    for (const side of [0, 1]) {
      for (const [x, y] of [[0, len], [-half, 0], [half, 0], [0, -len], [len, 0], [0, -half], [0, half], [-len, 0]] as const) pos.push(side ? 0 : x, y, side ? x : 0);
    }
    const idx: number[] = [];
    for (let q = 0; q < 4; q++) {
      const b = q * 4;
      idx.push(b, b + 1, b + 2, b + 3, b + 2, b + 1);
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  /** u = 0〜1 の すすみ（はんいの 外は 出ない）。at = 出す 場所（親から 見た） */
  update(u: number, at: THREE.Vector3): void {
    this.mesh.visible = u > 0 && u < 1;
    if (!this.mesh.visible) return;
    this.mesh.position.copy(at);
    this.mesh.rotation.set(0, Math.PI / 4, u * 0.8);
    this.mesh.scale.setScalar(Math.max(0.01, Math.sin(Math.PI * u)));
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** あせ 4 つぶ（頭の 左右に とぶ） */
export class SweatFx {
  readonly group = new THREE.Group();
  private readonly mat = fxMaterial({ color: 0x59c8f5 });

  constructor(private readonly s: number) {
    for (let i = 0; i < 4; i++) this.group.add(new THREE.Mesh(boxGeo(0.09, 0.14, 0.09), this.mat));
    this.group.visible = false;
  }

  /** t = 時計（秒）。at = 頭の 場所（親から 見た） */
  update(on: boolean, t: number, at: THREE.Vector3): void {
    this.group.visible = on;
    if (!on) return;
    const s = this.s;
    for (let i = 0; i < 4; i++) {
      const m = this.group.children[i]!;
      const u = (t * 1.3 + (i % 2) * 0.5 + (i >> 1) * 0.12) % 1;
      const sd = i % 2 ? 1 : -1;
      m.position.set(at.x + sd * s * (0.34 + (0.3 + 0.12 * (i >> 1)) * u), at.y + s * (0.55 * u - 0.9 * u * u + 0.1 * (i >> 1)), at.z);
      m.scale.setScalar(s * (u < 0.8 ? 1 : (1 - u) * 5));
    }
  }

  dispose(): void {
    this.mat.dispose();
  }
}

/** 星の 形（半径 r の 5 つ星。三角形 8） */
function starGeo(r: number): THREE.ShapeGeometry {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const q = i % 2 ? r * 0.45 : r;
    if (i) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else sh.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  return new THREE.ShapeGeometry(sh);
}

/** 目が まわる 星 3 つ（頭の 上を まわる。「動きを へらす」の ときは 止めて 見せる） */
export class StarFx {
  readonly group = new THREE.Group();
  private readonly geo = starGeo(0.15);
  private readonly mat = fxMaterial({ color: 0xffd92e, side: THREE.DoubleSide });
  private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    for (let i = 0; i < 3; i++) this.group.add(new THREE.Mesh(this.geo, this.mat));
    this.group.visible = false;
  }

  /** k = 出ぐあい 0〜1・t = 時計（秒）・at = 輪の まん中（親から 見た） */
  update(k: number, t: number, at: THREE.Vector3): void {
    this.group.visible = k > 0.01;
    if (!this.group.visible) return;
    this.group.position.copy(at);
    for (let i = 0; i < 3; i++) {
      const s = this.group.children[i]!;
      const a = Math.PI * 2 * ((this.still ? 0 : t * 0.9) + i / 3);
      s.position.set(Math.cos(a) * 0.45, 0.05 * Math.sin(a * 2), Math.sin(a) * 0.45);
      s.scale.setScalar(Math.min(1, k));
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** 爪が ささった 土（もりあがる 土の かたまり 5 こ） */
export class DirtFx {
  readonly group = new THREE.Group();
  private readonly mat = fxMaterial({ color: 0xa8794a });

  constructor() {
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(boxGeo(0.14, 0.1, 0.14), this.mat);
      const a = (i / 5) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.24, 0.04 + 0.02 * (i % 2), Math.sin(a) * 0.18);
      m.rotation.set(0.3 * (i % 3), a, 0.25 * (i % 2 ? 1 : -1));
      this.group.add(m);
    }
    this.group.visible = false;
  }

  /** u = ささってからの 秒（負 = 出さない）・at = 爪の 先の 地面（親から 見た） */
  update(u: number, at: THREE.Vector3): void {
    this.group.visible = u >= 0;
    if (u < 0) return;
    this.group.position.set(at.x, 0, at.z);
    this.group.scale.setScalar(Math.max(0.01, Math.min(1, u / 0.1)));
  }

  dispose(): void {
    this.mat.dispose();
  }
}
