import type { StrikeFxQueue, StrikeFxEvent } from '../yokai/ai/strikes';
import { hash } from './fxPaint';
import { STRIKE_FX, STRIKE_FX_MAX, type StrikeFxRecipe } from './yokaiStrikeFxTable';

/**
 * 妖怪の わざの エフェクトの つぶ・輪・帯の 数の 係（絵は yokaiStrikeFx.ts）。
 * 出た 所は ワールドに 固定（体が 動いても ついて いかない。まわる 帯だけは 毎ステップの 知らせの 場所）。
 * 入れ物は はじめに 作って 使いまわす。乱数は 出た 順の 番号から（同じ 順なら 同じ 見た目）。
 */
interface Part {
  live: boolean;
  /** 出てからの ステップ・寿命 */
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  size: number;
}
/** 土けむり: (dx, dz) の 向きへ travel すすみ、rise 上がる */
export interface Puff extends Part {
  dx: number;
  dz: number;
  travel: number;
  rise: number;
  turn: number;
}
/** 土くれ: 放物線。速さは ブロック/秒 */
export interface Clod extends Part {
  vx: number;
  vy: number;
  vz: number;
}
export interface Ring extends Part {
  radius: number;
  alpha: number;
  /** true = 衝撃の 白い 輪 */
  shock: boolean;
}
export interface Line extends Part {
  height: number;
}
export interface Band {
  live: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  scale: number;
  age: number;
  steps: number;
  hit: number;
  thin: boolean;
}

const part = (): Part => ({ live: false, age: 0, life: 1, x: 0, y: 0, z: 0, size: 0 });
const TAU = Math.PI * 2;

/** 使いまわしの 入れ物。あきが なければ 順に 入れかえる */
class Pool<T extends Part> {
  readonly all: T[];
  private at = 0;

  constructor(n: number, make: () => T) {
    this.all = Array.from({ length: n }, make);
  }

  take(x: number, y: number, z: number, size: number, life: number): T {
    const n = this.all.length;
    let i = this.at;
    for (let k = 0; k < n && this.all[i]!.live; k++) i = (i + 1) % n;
    this.at = (i + 1) % n;
    const p = this.all[i]!;
    p.live = true;
    p.age = 0;
    p.life = life;
    p.x = x;
    p.y = y;
    p.z = z;
    p.size = size;
    return p;
  }

  step(): void {
    for (const p of this.all) if (p.live && ++p.age >= p.life) p.live = false;
  }

  count(): number {
    let n = 0;
    for (const p of this.all) if (p.live) n++;
    return n;
  }
}

export class StrikeFxModel {
  private readonly puffPool = new Pool<Puff>(STRIKE_FX_MAX.puffs, () => ({ ...part(), dx: 0, dz: 0, travel: 0, rise: 0, turn: 0 }));
  private readonly clodPool = new Pool<Clod>(STRIKE_FX_MAX.clods, () => ({ ...part(), vx: 0, vy: 0, vz: 0 }));
  private readonly ringPool = new Pool<Ring>(STRIKE_FX_MAX.rings, () => ({ ...part(), radius: 0, alpha: 1, shock: false }));
  private readonly linePool = new Pool<Line>(STRIKE_FX_MAX.lines, () => ({ ...part(), height: 0 }));
  readonly bands: Band[] = Array.from({ length: STRIKE_FX_MAX.bands }, () => ({ live: false, x: 0, y: 0, z: 0, radius: 0, scale: 1, age: 0, steps: 1, hit: 0, thin: false }));
  private seed = 0;

  get puffs(): readonly Puff[] {
    return this.puffPool.all;
  }
  get clods(): readonly Clod[] {
    return this.clodPool.all;
  }
  get rings(): readonly Ring[] {
    return this.ringPool.all;
  }
  get lines(): readonly Line[] {
    return this.linePool.all;
  }

  counts(): { puffs: number; clods: number; rings: number; lines: number; bands: number } {
    return {
      puffs: this.puffPool.count(),
      clods: this.clodPool.count(),
      rings: this.ringPool.count(),
      lines: this.linePool.count(),
      bands: this.bands.reduce((n, b) => n + (b.live ? 1 : 0), 0),
    };
  }

  /** 1 ステップに 1 回。列は 読んだら 空に する */
  step(queue: StrikeFxQueue, reduced: boolean): void {
    this.puffPool.step();
    this.clodPool.step();
    this.ringPool.step();
    this.linePool.step();
    for (const b of this.bands) b.live = false;
    let band = 0;
    for (let i = 0; i < queue.length; i++) {
      const e = queue.list[i]!;
      const r: StrikeFxRecipe = STRIKE_FX[e.fx];
      if (r.bands && band < this.bands.length) this.band(this.bands[band++]!, e, reduced);
      if (r.dust && e.age % r.dust.every === 0) this.dust(e, r.dust);
      if (e.age === 0) this.burst(e, r, reduced);
    }
    queue.clear();
  }

  private rand(k: number): number {
    return hash(this.seed, k);
  }

  private band(b: Band, e: StrikeFxEvent, reduced: boolean): void {
    b.live = true;
    b.x = e.x;
    b.y = e.y;
    b.z = e.z;
    b.radius = e.radius;
    b.scale = e.scale;
    b.age = e.age;
    b.steps = e.steps;
    b.hit = e.hit;
    b.thin = reduced;
  }

  /** つづく 物の 足もとの 砂ぼこり: 帯の 下を 追いかける ように まわりながら 出る */
  private dust(e: StrikeFxEvent, d: NonNullable<StrikeFxRecipe['dust']>): void {
    this.seed++;
    const a = e.age * 0.45 + this.rand(1);
    const r = e.radius * (0.7 + 0.28 * this.rand(2));
    const p = this.puffPool.take(e.x + Math.cos(a) * r, e.y, e.z + Math.sin(a) * r, d.size * (0.8 + 0.4 * this.rand(3)) * e.scale, d.life);
    // まわる 向き（上から 見て 時計まわり）へ 流れる
    p.dx = -Math.sin(a);
    p.dz = Math.cos(a);
    p.travel = 0.4;
    p.rise = 0.3;
    p.turn = this.rand(4) * TAU;
  }

  /** はじめの 1 回 */
  private burst(e: StrikeFxEvent, r: StrikeFxRecipe, reduced: boolean): void {
    const k = e.scale;
    const puffs = r.puffs;
    if (puffs) {
      const n = reduced ? Math.ceil(puffs.count / 2) : puffs.count;
      for (let i = 0; i < n; i++) {
        this.seed++;
        const a = (i / n) * TAU + (this.rand(1) - 0.5) * 0.4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const p = this.puffPool.take(e.x + c * puffs.from * k, e.y, e.z + s * puffs.from * k, puffs.size * k * (0.75 + 0.5 * this.rand(2)), Math.round(puffs.life * (0.8 + 0.3 * this.rand(3))));
        p.dx = c;
        p.dz = s;
        p.travel = puffs.travel * k;
        p.rise = puffs.rise * (0.6 + 0.8 * this.rand(4));
        p.turn = this.rand(5) * TAU;
      }
    }
    const ring = r.ring;
    if (ring) {
      const g = this.ringPool.take(e.x, e.y, e.z, ring.width, ring.life);
      g.radius = e.radius > 0 ? e.radius : ring.radius * k;
      g.alpha = ring.alpha;
      g.shock = false;
    }
    if (reduced) return;
    if (r.shock && ring) {
      const g = this.ringPool.take(e.x, e.y, e.z, r.shock.width, r.shock.life);
      g.radius = e.radius > 0 ? e.radius : ring.radius * k;
      g.alpha = 1;
      g.shock = true;
    }
    const clods = r.clods;
    if (clods) {
      for (let i = 0; i < clods.count; i++) {
        this.seed++;
        const a = (i / clods.count) * TAU + this.rand(1);
        const v = clods.speed * (0.6 + 0.6 * this.rand(2));
        const p = this.clodPool.take(e.x + Math.cos(a) * 0.5 * k, e.y + 0.1, e.z + Math.sin(a) * 0.5 * k, clods.size * k * (0.7 + 0.6 * this.rand(3)), clods.life);
        p.vx = Math.cos(a) * v;
        p.vz = Math.sin(a) * v;
        p.vy = clods.up * (0.6 + 0.5 * this.rand(4));
      }
    }
    const lines = r.lines;
    if (lines) {
      for (let i = 0; i < lines.count; i++) {
        this.seed++;
        const a = (i / lines.count) * TAU + this.rand(1) * 0.5;
        const d = lines.radius * k * (0.7 + 0.5 * this.rand(2));
        const p = this.linePool.take(e.x + Math.cos(a) * d, e.y + 0.1 + 0.5 * this.rand(3), e.z + Math.sin(a) * d, lines.width, lines.life);
        p.height = lines.height * k * (0.6 + 0.5 * this.rand(4));
      }
    }
  }
}
