import type { StrikeFxQueue, StrikeFxEvent } from '../yokai/ai/strikes';
import { hash } from './fxPaint';
import { STRIKE_FX, STRIKE_FX_MAX, type PuffGroup, type StrikeFxRecipe } from './yokaiStrikeFxTable';

/**
 * 妖怪の わざの エフェクトの つぶ・輪・ひび・風の 数の 係（絵は yokaiStrikeFx.ts）。
 * 出た 所は ワールドに 固定（体が 動いても ついて いかない。まわる 帯だけは 毎ステップの 知らせの 場所）。
 * 入れ物は はじめに 作って 使いまわす。乱数は 出た 順の 番号から（同じ 順なら 同じ 見た目）。
 */
interface Part {
  live: boolean;
  /** 出てからの ステップ（マイナス = まだ 出て いない）・寿命 */
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  size: number;
}
/** 土けむり: (dx, dz) の 向きへ travel すすみ（drag で 急に 止まる）、rise 上がる */
export interface Puff extends Part {
  drag: number;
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
/** 風の 線: 上へ のびる（fall = false）・上から 地面へ 落ちる（true。length = 線の 長さ） */
export interface Line extends Part {
  height: number;
  fall: boolean;
  length: number;
}
/** 地面に ねかせる ドット絵（size = さしわたし） */
export interface Decal extends Part {
  kind: 'crack' | 'star';
  turn: number;
  alpha: number;
}
export interface Band {
  live: boolean;
  recipe: StrikeFxRecipe;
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

/** 一気に 出て 急に 止まる すすみ方（0〜1）。steps = 出てからの ステップ・drag = ブレーキ（1/秒） */
export const burstOut = (drag: number, steps: number): number => 1 - Math.exp((-drag * Math.max(0, steps)) / 60);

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
  private readonly puffPool = new Pool<Puff>(STRIKE_FX_MAX.puffs, () => ({ ...part(), drag: 0, dx: 0, dz: 0, travel: 0, rise: 0, turn: 0 }));
  private readonly clodPool = new Pool<Clod>(STRIKE_FX_MAX.clods, () => ({ ...part(), vx: 0, vy: 0, vz: 0 }));
  private readonly ringPool = new Pool<Ring>(STRIKE_FX_MAX.rings, () => ({ ...part(), radius: 0, alpha: 1, shock: false }));
  private readonly linePool = new Pool<Line>(STRIKE_FX_MAX.lines, () => ({ ...part(), height: 0, fall: false, length: 0 }));
  private readonly decalPool = new Pool<Decal>(STRIKE_FX_MAX.decals, () => ({ ...part(), kind: 'crack', turn: 0, alpha: 1 }));
  readonly bands: Band[] = Array.from({ length: STRIKE_FX_MAX.bands }, () => ({ live: false, recipe: STRIKE_FX.spinWind, x: 0, y: 0, z: 0, radius: 0, scale: 1, age: 0, steps: 1, hit: 0, thin: false }));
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
  get decals(): readonly Decal[] {
    return this.decalPool.all;
  }

  counts(): { puffs: number; clods: number; rings: number; lines: number; decals: number; bands: number } {
    return {
      puffs: this.puffPool.count(),
      clods: this.clodPool.count(),
      rings: this.ringPool.count(),
      lines: this.linePool.count(),
      decals: this.decalPool.count(),
      bands: this.bands.reduce((n, b) => n + (b.live ? 1 : 0), 0),
    };
  }

  /** 1 ステップに 1 回。列は 読んだら 空に する */
  step(queue: StrikeFxQueue, reduced: boolean): void {
    this.puffPool.step();
    this.clodPool.step();
    this.ringPool.step();
    this.linePool.step();
    this.decalPool.step();
    for (const b of this.bands) b.live = false;
    let band = 0;
    for (let i = 0; i < queue.length; i++) {
      const e = queue.list[i]!;
      const r: StrikeFxRecipe = STRIKE_FX[e.fx];
      if (r.swirl && band < this.bands.length) this.band(this.bands[band++]!, e, r, reduced);
      if (r.dust && e.age % r.dust.every === 0) this.dust(e, r.dust);
      if (e.age === 0) this.burst(e, r, reduced);
    }
    queue.clear();
  }

  private rand(k: number): number {
    return hash(this.seed, k);
  }

  private between(k: number, range: readonly [number, number]): number {
    return range[0] + (range[1] - range[0]) * this.rand(k);
  }

  private band(b: Band, e: StrikeFxEvent, recipe: StrikeFxRecipe, reduced: boolean): void {
    b.live = true;
    b.recipe = recipe;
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

  /** つづく 物の 足もとの 砂ぼこり: 風の 先の 下から、まわる 向きと 外の あいだへ はき出される */
  private dust(e: StrikeFxEvent, d: NonNullable<StrikeFxRecipe['dust']>): void {
    this.seed++;
    const a = (e.age / d.every) * 2.4 + this.rand(1) * 0.6; // まわりに ばらける（黄金角）
    const r = e.radius * (0.55 + 0.2 * this.rand(2));
    const p = this.puffPool.take(e.x + Math.cos(a) * r, e.y, e.z + Math.sin(a) * r, this.between(3, d.size) * e.scale, Math.round(d.life * (0.7 + 0.6 * this.rand(5))));
    const go = a + 0.9;
    p.dx = Math.cos(go);
    p.dz = Math.sin(go);
    p.travel = d.travel * e.scale * (0.7 + 0.6 * this.rand(6));
    p.rise = 0.35 * this.rand(7);
    p.drag = d.drag;
    p.turn = this.rand(4) * TAU;
  }

  private smoke(e: StrikeFxEvent, g: PuffGroup, reduced: boolean): void {
    const k = e.scale;
    const n = reduced ? Math.ceil(g.count / 2) : g.count;
    for (let i = 0; i < n; i++) {
      this.seed++;
      const a = ((i + (this.rand(1) - 0.5) * 0.9) / n) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const p = this.puffPool.take(e.x + c * g.from * k, e.y, e.z + s * g.from * k, this.between(2, g.size) * k, Math.round(this.between(3, g.life)));
      p.age = -Math.floor(this.rand(7) * (g.delay + 1));
      p.dx = c;
      p.dz = s;
      p.travel = this.between(4, g.travel) * k;
      p.rise = this.between(5, g.rise) * k;
      p.drag = g.drag;
      p.turn = this.rand(6) * TAU;
    }
  }

  private decal(e: StrikeFxEvent, kind: Decal['kind'], size: number, life: number, alpha: number): void {
    this.seed++;
    const d = this.decalPool.take(e.x, e.y, e.z, size, life);
    d.kind = kind;
    d.alpha = alpha;
    d.turn = this.rand(1) * TAU;
  }

  /** はじめの 1 回。reduced（ゆれ・光を へらす 設定）では 星・衝撃・土くれ・線を 出さない */
  private burst(e: StrikeFxEvent, r: StrikeFxRecipe, reduced: boolean): void {
    const k = e.scale;
    if (r.puffs) for (let i = 0; i < r.puffs.length; i++) this.smoke(e, r.puffs[i]!, reduced);
    const ring = r.ring;
    const reach = e.radius > 0 ? e.radius : (ring?.radius ?? 1) * k;
    if (r.crack) this.decal(e, 'crack', reach * 2, r.crack.life, r.crack.alpha);
    if (ring) {
      const g = this.ringPool.take(e.x, e.y, e.z, ring.width, ring.life);
      g.radius = reach;
      g.alpha = ring.alpha;
      g.shock = false;
    }
    if (reduced) return;
    if (r.star) this.decal(e, 'star', r.star.size * k, r.star.life, 1);
    if (r.shock) {
      const g = this.ringPool.take(e.x, e.y, e.z, r.shock.width, r.shock.life);
      g.radius = reach;
      g.alpha = 1;
      g.shock = true;
    }
    const clods = r.clods;
    if (clods) {
      for (let i = 0; i < clods.count; i++) {
        this.seed++;
        const a = (i / clods.count) * TAU + this.rand(1);
        const v = clods.speed * (0.6 + 0.6 * this.rand(2));
        const p = this.clodPool.take(e.x + Math.cos(a) * 0.5 * k, e.y + 0.1, e.z + Math.sin(a) * 0.5 * k, clods.size * k * (0.6 + 0.8 * this.rand(3)), clods.life);
        p.vx = Math.cos(a) * v;
        p.vz = Math.sin(a) * v;
        p.vy = clods.up * (0.6 + 0.5 * this.rand(4));
      }
    }
    const lines = r.lines;
    if (lines) {
      for (let i = 0; i < lines.count; i++) {
        const l = this.line(e, (i / lines.count) * TAU, lines.radius * k * (0.7 + 0.5 * this.rand(2)), 0.1 + 0.5 * this.rand(3), lines.width, lines.life);
        l.height = lines.height * k * (0.6 + 0.5 * this.rand(4));
        l.fall = false;
      }
    }
    const fall = r.fall;
    if (fall) {
      for (let i = 0; i < fall.count; i++) {
        const l = this.line(e, (i / fall.count) * TAU, reach * this.between(2, fall.radius), 0, fall.width, fall.life);
        l.height = fall.height * k * (0.75 + 0.5 * this.rand(4));
        l.length = fall.length * k * (0.6 + 0.6 * this.rand(5));
        l.fall = true;
      }
    }
  }

  private line(e: StrikeFxEvent, angle: number, away: number, up: number, width: number, life: number): Line {
    this.seed++;
    const a = angle + this.rand(1) * 0.5;
    return this.linePool.take(e.x + Math.cos(a) * away, e.y + up, e.z + Math.sin(a) * away, width, life);
  }
}
