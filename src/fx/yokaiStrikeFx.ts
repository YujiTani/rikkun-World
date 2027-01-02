import * as THREE from 'three';
import type { StrikeFxQueue } from '../yokai/ai/strikes';
import { FxBatch, FxView, hash, makePts, rgbOf } from './fxPaint';
import { CLOD_CELL, CRACK_CELLS, PLAIN_U, PUFF_CELLS, STAR_CELLS, WHITE, makeStrikeAtlas, type Cell } from './yokaiStrikeFxAtlas';
import { StrikeFxModel, burstOut, type Band, type Clod, type Decal, type Line, type Puff, type Ring } from './yokaiStrikeFxModel';
import { STRIKE_FX_COLORS as C, STRIKE_FX_MAX } from './yokaiStrikeFxTable';

/**
 * 妖怪の わざの エフェクトの 絵（#529）。土けむり・土くれは 十字の ドット絵の 板（DESIGN §17）、ひび・星は 地面に ねかせた ドット絵、輪と 風の 筋は 色の 形。
 * ぜんぶ 1 つの 形に 書く = 出て いる 間は 描画 1 回・何も ないときは 0 回。
 */

const DUST = rgbOf(C.dust);
const RING_CORE = rgbOf(C.ringCore);
const RING_EDGE = rgbOf(C.ringEdge);
const CLOD_COLOR = rgbOf(C.clod);
const WIND_CORE = rgbOf(C.windCore);
const WIND_TAIL = rgbOf(C.windTail);
const WIND_EDGE = rgbOf(C.windEdge);
const GLINT = rgbOf(C.glint);

const DT = 1 / 60;
/** 土くれの 重さ（ブロック/秒²） */
const GRAVITY = 24;
/** 輪の 分けかた・風の 筋の 点の 数 */
const RING_SEGMENTS = 32;
const BAND_POINTS = 24;
const LINE_POINTS = 4;
/** 地面の 物を うかせる 高さ（ブロック） */
const LIFT = 0.04;
/** 上限まで 出た ときの 頂点の 数 */
const MAX_VERTS =
  (STRIKE_FX_MAX.puffs + STRIKE_FX_MAX.clods) * 12 +
  STRIKE_FX_MAX.decals * 6 +
  STRIKE_FX_MAX.rings * RING_SEGMENTS * 12 +
  STRIKE_FX_MAX.lines * 2 * (LINE_POINTS - 1) * 6 +
  STRIKE_FX_MAX.bands * 3 * 5 * (BAND_POINTS - 1) * 6;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 風の 筋の 1 点ずつの 色（うしろ = 水色 → 先 = 白） */
const WIND_COLORS = Array.from({ length: BAND_POINTS }, (_, i) => WIND_TAIL.map((v, c) => lerp(v, WIND_CORE[c]!, clamp01((i / (BAND_POINTS - 1) - 0.35) / 0.45))));
/** ほそい 糸（筋の 上と 下） */
const STRANDS = [1, -1] as const;

export class YokaiStrikeFx {
  readonly model = new StrikeFxModel();
  private readonly batch: FxBatch;
  private readonly view = new FxView();
  private readonly quad = new Float32Array(12);
  private readonly pts = makePts(BAND_POINTS);
  private readonly width = new Float32Array(BAND_POINTS);
  private readonly core = new Float32Array(BAND_POINTS);
  private readonly alpha = new Float32Array(BAND_POINTS);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    this.batch = new FxBatch(scene, { additive: false, map: makeStrikeAtlas(), depthTest: true, renderOrder: 8, singlePass: true, maxVerts: MAX_VERTS, plainU: PLAIN_U });
  }

  /** 読みこみ中に 描画の プログラムと 絵を 先に 作る */
  warmUp(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    this.batch.warmUp(renderer, camera, scene);
  }

  /** 1 ステップに 1 回 */
  step(queue: StrikeFxQueue, reduced: boolean): void {
    this.model.step(queue, reduced);
    this.view.update(this.camera);
    this.batch.begin();
    // 地面の 物 → 立って いる 物の 順（半透明の かさなり）
    for (const d of this.model.decals) if (d.live && d.kind === 'crack') this.crack(d);
    for (const r of this.model.rings) if (r.live) this.ring(r);
    for (const d of this.model.decals) if (d.live && d.kind === 'star') this.star(d);
    for (const p of this.model.puffs) if (p.live && p.age >= 0) this.puff(p);
    for (const c of this.model.clods) if (c.live) this.clod(c);
    for (const l of this.model.lines) if (l.live) this.line(l);
    for (const b of this.model.bands) if (b.live) this.band(b);
    this.batch.end();
  }

  /** 出て いる 三角形の 数（テスト・動画用） */
  triangles(): number {
    return this.batch.triangles();
  }

  /** 十字の 板 */
  private cross(x: number, y: number, z: number, size: number, turn: number, cell: Cell, color: readonly number[], alpha: number): void {
    const q = this.quad;
    const h = size / 2;
    for (let i = 0; i < 2; i++) {
      const a = turn + (i * Math.PI) / 2;
      const dx = Math.cos(a) * h;
      const dz = Math.sin(a) * h;
      q[0] = q[9] = x - dx;
      q[2] = q[11] = z - dz;
      q[3] = q[6] = x + dx;
      q[5] = q[8] = z + dz;
      q[1] = q[4] = y - h;
      q[7] = q[10] = y + h;
      this.batch.face(q, color, alpha, cell[0], cell[1], cell[2], cell[3]);
    }
  }

  /** 地面に ねかせた 板 */
  private flat(d: Decal, y: number, size: number, cell: Cell, alpha: number): void {
    const q = this.quad;
    const c = (Math.cos(d.turn) * size) / 2;
    const s = (Math.sin(d.turn) * size) / 2;
    q[0] = d.x - c + s;
    q[2] = d.z - s - c;
    q[3] = d.x + c + s;
    q[5] = d.z + s - c;
    q[6] = d.x + c - s;
    q[8] = d.z + s + c;
    q[9] = d.x - c - s;
    q[11] = d.z - s + c;
    q[1] = q[4] = q[7] = q[10] = y;
    this.batch.face(q, WHITE, alpha, cell[0], cell[1], cell[2], cell[3]);
  }

  /** ひび: 3 ステップで 外へ 走り、あとは うすく・きれぎれに 消える */
  private crack(d: Decal): void {
    const u = d.age / d.life;
    const frame = d.age < 2 ? d.age : u < 0.62 ? 2 : 3;
    this.flat(d, d.y + LIFT * 0.6, d.size, CRACK_CELLS[frame]!, d.alpha * (1 - 0.25 * clamp01(u / 0.4)) * (1 - clamp01((u - 0.55) / 0.45)));
  }

  /** 星形の 光: 出た ステップに いちばん 大きく 光り、さいごの ステップは まん中が ぬける */
  private star(d: Decal): void {
    const left = d.life - 1 - d.age;
    this.flat(d, d.y + LIFT * 2, d.size * (d.age === 0 ? 0.85 : 1), STAR_CELLS[left === 0 ? 1 : 0]!, left === 0 ? 0.8 : 1);
  }

  /** 土けむり: 一気に 出て 止まり、ふくらんで、穴が あいて 消える */
  private puff(p: Puff): void {
    const u = p.age / p.life;
    const go = burstOut(p.drag, p.age + 1) * p.travel;
    const size = p.size * (0.6 + 0.4 * burstOut(p.drag, p.age + 1) + 0.2 * u);
    const frame = p.age < 2 ? 0 : u < 0.5 ? 1 : u < 0.76 ? 2 : 3;
    this.cross(p.x + p.dx * go, p.y + size * 0.4 + p.rise * easeOut(u), p.z + p.dz * go, size, p.turn, PUFF_CELLS[frame]!, DUST, 0.95 * (1 - 0.75 * clamp01((u - 0.6) / 0.4)));
  }

  /** 土くれ: 1 回 小さく はねて 消える */
  private clod(c: Clod): void {
    const t = c.age * DT;
    const land = (2 * c.vy) / GRAVITY;
    const far = t < land ? t : land + (t - land) * 0.4;
    const b = t - land;
    const y = t < land ? c.vy * t - (GRAVITY * t * t) / 2 : Math.max(0, c.vy * 0.35 * b - (GRAVITY * b * b) / 2);
    const end = clamp01((c.life - c.age) / 8); // さいごは ちいさく
    const size = c.size * end;
    this.cross(c.x + c.vx * far, c.y + y + size * 0.3, c.z + c.vz * far, size, t < land ? c.age * 0.3 : land * 18, CLOD_CELL, CLOD_COLOR, 1);
  }

  /** 地面の 丸い 帯（内 r0〜外 r1）。broken = きれぎれの わりあい（0〜1） */
  private annulus(x: number, y: number, z: number, r0: number, r1: number, color: readonly number[], alpha: number, broken = 0): void {
    const q = this.quad;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      if (broken > 0 && hash(i, 31) < broken) continue;
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      const b = ((i + 1) / RING_SEGMENTS) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      q[0] = x + ca * r0; q[2] = z + sa * r0;
      q[3] = x + ca * r1; q[5] = z + sa * r1;
      q[6] = x + cb * r1; q[8] = z + sb * r1;
      q[9] = x + cb * r0; q[11] = z + sb * r0;
      q[1] = q[4] = q[7] = q[10] = y;
      this.batch.face(q, color, alpha, PLAIN_U, 0.4, PLAIN_U, 0.6);
    }
  }

  private ring(r: Ring): void {
    const u = r.age / r.life;
    const y = r.y + LIFT;
    if (r.shock) {
      // はやく 広がって、当たる 半径で 止まって 消える
      const out = r.radius * (0.35 + 0.65 * easeOut(u * 1.6));
      const a = 1 - clamp01((u - 0.45) / 0.55);
      this.annulus(r.x, y + 0.03, r.z, Math.max(0, out - r.size * (1 - 0.7 * u)), out, WIND_CORE, 0.9 * a);
      return;
    }
    const out = r.radius * (0.55 + 0.45 * easeOut((r.age + 1) / 5));
    // はじめは こく、あとは 細く きれぎれ（もう 当たらない）
    const after = clamp01((u - 0.3) / 0.7);
    const a = r.alpha * (after > 0 ? 0.7 * (1 - after) : 1);
    const w = r.size * (1 - 0.6 * u);
    this.annulus(r.x, y, r.z, Math.max(0, out - w - 0.07), out, RING_EDGE, a * 0.75, after * 0.6);
    this.annulus(r.x, y + 0.01, r.z, Math.max(0, out - w), out - 0.05, RING_CORE, a, after * 0.6);
  }

  private line(l: Line): void {
    const u = l.age / l.life;
    let top: number;
    let bottom: number;
    if (l.fall) {
      // 先が さいごの ステップに 地面に つく
      bottom = l.height * (1 - (l.age + 1) / l.life);
      top = bottom + l.length;
    } else {
      top = l.height * easeOut(u * 1.6);
      bottom = l.height * easeOut((u - 0.25) / 0.75);
    }
    const p = this.pts;
    for (let i = 0; i < LINE_POINTS; i++) {
      const k = i / (LINE_POINTS - 1);
      p[i * 3] = l.x;
      p[i * 3 + 1] = l.y + bottom + (top - bottom) * k;
      p[i * 3 + 2] = l.z;
      // 落ちる 線は 先（下）が 太く、うしろ（上）が 細い
      this.width[i] = l.size * (l.fall ? 1 - 0.85 * k : 1);
      this.core[i] = this.width[i]! * 0.5;
    }
    const a = l.fall ? 1 : 1 - clamp01((u - 0.5) / 0.5);
    this.batch.ribbon(this.view, p, LINE_POINTS, this.width, WIND_EDGE, 0.8 * a);
    this.batch.ribbon(this.view, p, LINE_POINTS, this.core, WIND_CORE, a);
  }

  /** らせんの 弧の 点を pts に 書く。head = 先の 角度・arc = 長さ（ラジアン。うしろへ）・y0/y1 = うしろと 先の 高さ・r0/r1 = 半径 */
  private helix(b: Band, head: number, arc: number, y0: number, y1: number, r0: number, r1: number): void {
    const p = this.pts;
    for (let i = 0; i < BAND_POINTS; i++) {
      const k = i / (BAND_POINTS - 1); // 0 = うしろの はし・1 = 先
      const a = head - arc * (1 - k);
      const r = lerp(r0, r1, k);
      p[i * 3] = b.x + Math.cos(a) * r;
      p[i * 3 + 1] = b.y + Math.max(LIFT * 2, lerp(y0, y1, k));
      p[i * 3 + 2] = b.z + Math.sin(a) * r;
    }
  }

  private band(b: Band): void {
    const w = b.recipe.swirl!;
    const grow = easeOut((b.age + 1) / 8);
    // 当たりの あとは うすく 細く（もう 当たらない）。さいごは 外へ ほどける
    const after = clamp01((b.age - b.hit - 4) / 10);
    const loose = clamp01((b.age - (b.steps - w.unravel)) / w.unravel);
    const alpha = (1 - 0.35 * after) * (1 - loose) ** 0.7;
    const thick = w.width * b.scale * (1 - 0.3 * after) * (1 - 0.75 * loose);
    const count = b.thin ? 2 : w.radii.length;
    const spin = b.age * DT * w.turnsPerSecond * Math.PI * 2;
    const arc = ((w.arcDeg * Math.PI) / 180) * (0.25 + 0.75 * grow) * (1 - 0.35 * loose);
    for (let n = 0; n < count; n++) {
      const radius = b.radius * w.radii[n]! * (0.6 + 0.4 * grow) * (1 + w.spread * easeOut(loose));
      const head = spin + (n / count) * Math.PI * 2;
      const y1 = (w.heights[n]! + w.climb * (b.age / b.steps)) * b.scale;
      const y0 = y1 - w.slope * b.scale;
      this.helix(b, head, arc, y0, y1, radius * (1 - 0.06 * loose), radius);
      for (let i = 0; i < BAND_POINTS; i++) {
        const k = i / (BAND_POINTS - 1);
        // 先の すぐ うしろが いちばん 太く、うしろへ 細く なる
        const body = k ** 1.7 * Math.min(1, (1 - k) / 0.08 + 0.12);
        this.width[i] = thick * body + 0.03;
        this.core[i] = thick * body * 0.58;
        this.alpha[i] = alpha * clamp01(k / 0.45);
      }
      this.batch.band(this.view, this.pts, BAND_POINTS, this.width, 0, WIND_EDGE, this.alpha);
      this.batch.band(this.view, this.pts, BAND_POINTS, this.core, 0, WIND_COLORS, this.alpha);
      if (b.thin) continue;
      // うしろから ほどける 細い 糸
      for (const side of STRANDS) {
        const away = side * (0.13 + 0.22 * loose) * b.scale;
        this.helix(b, head - 0.35 - 0.25 * hash(n, side + 2), arc * 1.08, y0 + away * 1.5, y1 + away * 0.5, radius * (1 + 0.07 * side + 0.08 * loose), radius);
        for (let i = 0; i < BAND_POINTS; i++) {
          const k = i / (BAND_POINTS - 1);
          this.width[i] = 0.065 * b.scale * Math.sin(Math.PI * k);
          this.alpha[i] = 0.9 * alpha * clamp01(k / 0.3);
        }
        this.batch.band(this.view, this.pts, BAND_POINTS, this.width, 0, WIND_COLORS, this.alpha);
      }
    }
    const g = b.recipe.glint;
    if (!g || b.thin || b.age >= g.life) return;
    // まわり始めの 細い 光: かさの ふちを ひと回り 走る
    const u = (b.age + 1) / g.life;
    this.helix(b, spin + Math.PI * 2 * u, Math.PI * 1.9 * easeOut(u * 1.5), g.height * b.scale, g.height * b.scale, b.radius * (0.55 + 0.4 * u), b.radius * (0.55 + 0.45 * u));
    for (let i = 0; i < BAND_POINTS; i++) this.width[i] = g.width * b.scale * Math.sin(Math.PI * Math.min(0.97, 0.05 + (0.95 * i) / (BAND_POINTS - 1)));
    this.batch.ribbon(this.view, this.pts, BAND_POINTS, this.width, GLINT, 1 - 0.5 * u);
  }

  dispose(): void {
    this.batch.dispose(this.scene);
  }
}
