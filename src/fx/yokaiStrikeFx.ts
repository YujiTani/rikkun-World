import * as THREE from 'three';
import type { StrikeFxQueue } from '../yokai/ai/strikes';
import { FxBatch, FxView, makePts, rgbOf } from './fxPaint';
import { StrikeFxModel, type Band, type Clod, type Line, type Puff, type Ring } from './yokaiStrikeFxModel';
import { STRIKE_FX, STRIKE_FX_COLORS as C, STRIKE_FX_MAX } from './yokaiStrikeFxTable';

/**
 * 妖怪の わざの エフェクトの 絵（#529）。土けむり・土くれは 十字の ドット絵の 板（DESIGN §17）、輪と 風の 帯は 色の 形。
 * ぜんぶ 1 つの 形に 書く = 出て いる 間は 描画 1 回・何も ないときは 0 回。
 */

/** 絵の 1 こまの 大きさ（ドット）。こまは よこに [土けむり, 土くれ, 無地] */
const CELL = 12;
const CELLS = 3;
const PUFF = [
  '............',
  '....oooo....',
  '...oWWWWo...',
  '..oWWWWWWoo.',
  '.oWWWWWWWWWo',
  'oWWWWWWWWWWo',
  'oWWWWWWWWgWo',
  'oWWWWWWWggWo',
  '.oWgWWWgggo.',
  '..ogggoggo..',
  '...ooo.oo...',
  '............',
];
const CLOD = [
  '............',
  '............',
  '...oooooo...',
  '..oWWWWWWo..',
  '..oWWWWWgo..',
  '..oWWWWWgo..',
  '..oWWWWggo..',
  '..oWWWgggo..',
  '..oggggggo..',
  '...oooooo...',
  '............',
  '............',
];
/** 絵の 色（頂点の 色に かかる。o = ふち・g = かげ） */
const SHADE: Record<string, number> = { W: 255, g: 216, o: 128 };

function makeAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = CELL * CELLS;
  c.height = CELL;
  const g = c.getContext('2d')!;
  [PUFF, CLOD].forEach((rows, n) => {
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const v = SHADE[ch];
        if (v === undefined) return;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(n * CELL + x, y, 1, 1);
      });
    });
  });
  g.fillStyle = '#fff';
  g.fillRect(2 * CELL, 0, CELL, CELL);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const DUST = rgbOf(C.dust);
const RING_CORE = rgbOf(C.ringCore);
const RING_EDGE = rgbOf(C.ringEdge);
const CLOD_COLOR = rgbOf(C.clod);
const WIND_CORE = rgbOf(C.windCore);
const WIND_EDGE = rgbOf(C.windEdge);

const DT = 1 / 60;
/** 土くれの 重さ（ブロック/秒²） */
const GRAVITY = 24;
/** 輪の 分けかた・帯の 点の 数 */
const RING_SEGMENTS = 32;
const BAND_POINTS = 18;
const LINE_POINTS = 4;
/** 地面の 物を うかせる 高さ（ブロック） */
const LIFT = 0.04;
/** 上限まで 出た ときの 頂点の 数 */
const MAX_VERTS =
  (STRIKE_FX_MAX.puffs + STRIKE_FX_MAX.clods) * 12 +
  STRIKE_FX_MAX.rings * RING_SEGMENTS * 12 +
  STRIKE_FX_MAX.lines * 2 * (LINE_POINTS - 1) * 6 +
  STRIKE_FX_MAX.bands * 3 * 2 * (BAND_POINTS - 1) * 6;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;

export class YokaiStrikeFx {
  readonly model = new StrikeFxModel();
  private readonly batch: FxBatch;
  private readonly view = new FxView();
  private readonly quad = new Float32Array(12);
  private readonly pts = makePts(BAND_POINTS);
  private readonly width = new Float32Array(BAND_POINTS);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    this.batch = new FxBatch(scene, { additive: false, map: makeAtlas(), depthTest: true, renderOrder: 8, singlePass: true, maxVerts: MAX_VERTS, plainU: 2.5 / CELLS });
  }

  /** 1 ステップに 1 回 */
  step(queue: StrikeFxQueue, reduced: boolean): void {
    this.model.step(queue, reduced);
    this.view.update(this.camera);
    this.batch.begin();
    // 地面の 物 → 立って いる 物の 順（半透明の かさなり）
    for (const r of this.model.rings) if (r.live) this.ring(r);
    for (const p of this.model.puffs) if (p.live) this.puff(p);
    for (const c of this.model.clods) if (c.live) this.clod(c);
    for (const l of this.model.lines) if (l.live) this.line(l);
    for (const b of this.model.bands) if (b.live) this.band(b);
    this.batch.end();
  }

  /** 出て いる 三角形の 数（テスト・動画用） */
  triangles(): number {
    return this.batch.triangles();
  }

  /** 十字の 板（絵の こま cell） */
  private cross(x: number, y: number, z: number, size: number, turn: number, cell: number, color: readonly number[], alpha: number): void {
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
      this.batch.face(q, color, alpha, cell / CELLS, 0, (cell + 1) / CELLS, 1);
    }
  }

  private puff(p: Puff): void {
    const u = p.age / p.life;
    const go = easeOut(u) * p.travel;
    const size = p.size * (0.55 + 0.65 * easeOut(u * 2)) * (1 - 0.3 * u);
    this.cross(p.x + p.dx * go, p.y + size * 0.38 + p.rise * easeOut(u), p.z + p.dz * go, size, p.turn, 0, DUST, 0.95 * (1 - clamp01((u - 0.45) / 0.55)));
  }

  private clod(c: Clod): void {
    const t = c.age * DT;
    const y = c.y + c.vy * t - (GRAVITY * t * t) / 2;
    if (y < c.y - 0.15) return; // 地面に 落ちた
    this.cross(c.x + c.vx * t, y, c.z + c.vz * t, c.size, c.age * 0.3, 1, CLOD_COLOR, 1);
  }

  /** 地面の 丸い 帯（内 r0〜外 r1） */
  private annulus(x: number, y: number, z: number, r0: number, r1: number, color: readonly number[], alpha: number): void {
    const q = this.quad;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      const b = ((i + 1) / RING_SEGMENTS) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      q[0] = x + ca * r0; q[2] = z + sa * r0;
      q[3] = x + ca * r1; q[5] = z + sa * r1;
      q[6] = x + cb * r1; q[8] = z + sb * r1;
      q[9] = x + cb * r0; q[11] = z + sb * r0;
      q[1] = q[4] = q[7] = q[10] = y;
      this.batch.face(q, color, alpha, 2 / CELLS + 0.1, 0.4, 2 / CELLS + 0.2, 0.6);
    }
  }

  private ring(r: Ring): void {
    const u = r.age / r.life;
    const y = r.y + LIFT;
    if (r.shock) {
      // はやく 広がって、当たる 半径で 止まって 消える
      const out = r.radius * (0.25 + 0.75 * easeOut(u * 1.3));
      const a = 1 - clamp01((u - 0.5) / 0.5);
      this.annulus(r.x, y + 0.03, r.z, Math.max(0, out - r.size), out, WIND_CORE, 0.9 * a);
      return;
    }
    const out = r.radius * (0.4 + 0.6 * easeOut(u * 4));
    // はじめは こく、あとは うすく のこる（もう 当たらない）
    const a = r.alpha * (u < 0.3 ? 1 : 0.5 * (1 - clamp01((u - 0.3) / 0.7)));
    const w = r.size * (1 - 0.5 * u);
    this.annulus(r.x, y, r.z, Math.max(0, out - w - 0.07), out, RING_EDGE, a * 0.75);
    this.annulus(r.x, y + 0.01, r.z, Math.max(0, out - w), out - 0.05, RING_CORE, a);
  }

  private line(l: Line): void {
    const u = l.age / l.life;
    const top = l.y + l.height * easeOut(u * 1.6);
    const bottom = l.y + l.height * easeOut((u - 0.25) / 0.75);
    const p = this.pts;
    for (let i = 0; i < LINE_POINTS; i++) {
      const k = i / (LINE_POINTS - 1);
      p[i * 3] = l.x;
      p[i * 3 + 1] = bottom + (top - bottom) * k;
      p[i * 3 + 2] = l.z;
    }
    const a = 1 - clamp01((u - 0.5) / 0.5);
    this.batch.ribbon(this.view, p, LINE_POINTS, l.size, WIND_EDGE, 0.8 * a);
    this.batch.ribbon(this.view, p, LINE_POINTS, l.size * 0.45, WIND_CORE, a);
  }

  private band(b: Band): void {
    const recipe = STRIKE_FX.spinWind.bands;
    const grow = easeOut((b.age + 1) / 7);
    // 当たりの あとは 細く うすく（もう 当たらない）
    const after = clamp01((b.age - b.hit) / 8);
    const end = clamp01((b.steps - b.age) / 10);
    const alpha = (1 - 0.6 * after) * end;
    const count = b.thin ? 2 : recipe.radii.length;
    const p = this.pts;
    const w = this.width;
    const arc = (recipe.arcDeg * Math.PI) / 180;
    for (let n = 0; n < count; n++) {
      const radius = b.radius * recipe.radii[n]! * (0.55 + 0.45 * grow);
      const head = b.age * DT * recipe.turnsPerSecond * Math.PI * 2 + (n / count) * Math.PI * 2;
      for (let i = 0; i < BAND_POINTS; i++) {
        const k = i / (BAND_POINTS - 1); // 0 = うしろの はし・1 = 先
        const a = head - arc * (1 - k);
        p[i * 3] = b.x + Math.cos(a) * radius;
        p[i * 3 + 1] = b.y + recipe.heights[n]! * b.scale + 0.12 * Math.sin(a * 2);
        p[i * 3 + 2] = b.z + Math.sin(a) * radius;
        w[i] = recipe.width * b.scale * Math.sin(Math.PI * Math.min(0.95, 0.08 + 0.87 * k)) * (1 - 0.4 * after);
      }
      this.batch.ribbon(this.view, p, BAND_POINTS, w, WIND_EDGE, 0.85 * alpha);
      for (let i = 0; i < BAND_POINTS; i++) w[i] = w[i]! * 0.5;
      this.batch.ribbon(this.view, p, BAND_POINTS, w, WIND_CORE, alpha);
    }
  }

  dispose(): void {
    this.batch.dispose(this.scene);
  }
}
