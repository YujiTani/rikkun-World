import type { PlayerState, Vec3, VoxelWorld } from '../contracts';
import { isMagma } from '../world/blocks/magma';
import { isWater } from '../world/blocks/water';
import { BODY_HALF, BODY_HEIGHT, type CombatConfig } from './config';

/**
 * ふっとばし（NOPPERA-1 §4.10。プレイヤー共通。1P・2P 同じ部品）: ふっとび → 落ちる → ダウン → 起き上がり。
 * ここは 区間と 体の 動きだけ。ダメージ・むてき・怯みは PlayerCombat、入力の 止めは knockStop.ts。数は combat/config.ts。
 */
export type KnockPhase = 'none' | 'fly' | 'fall' | 'down' | 'getup';

/** 横の 動きを 調べる 細かさ（ブロック） */
const SUBSTEP = 0.05;
const EPS = 1e-4;

export interface KnockdownDeps {
  world: VoxelWorld;
  player: { get(): PlayerState; set(v: { position?: Vec3; velocity?: Vec3 }): void };
  config: CombatConfig;
}

export class Knockdown {
  private now: KnockPhase = 'none';
  /** 当たってからの ステップ・ダウンと 起き上がりの のこり */
  private t = 0;
  private count = 0;
  private dx = 0;
  private dz = 0;
  /** 当たってから まだ 一度も 着地していない（落下ダメージ 0） */
  private airborne = false;

  constructor(private readonly d: KnockdownDeps) {}

  phase(): KnockPhase {
    return this.now;
  }
  active(): boolean {
    return this.now !== 'none';
  }

  /** 今の 区間の のこり ステップ */
  left(): number {
    const c = this.d.config;
    switch (this.now) {
      case 'none':
        return 0;
      case 'fly':
        return c.knockFlyTicks - this.t;
      case 'fall':
        return c.knockAirMaxTicks - this.t;
      case 'down':
      case 'getup':
        return this.count;
      default: {
        const unreachable: never = this.now;
        throw new Error(`knockdown: 知らない 区間 ${String(unreachable)}`);
      }
    }
  }

  /** (dirx, dirz) へ distance ブロック ふっとぶ */
  start(dirx: number, dirz: number, distance: number): void {
    const c = this.d.config;
    const len = Math.hypot(dirx, dirz) || 1;
    this.dx = ((dirx / len) * distance) / c.knockFlyTicks;
    this.dz = ((dirz / len) * distance) / c.knockFlyTicks;
    this.now = 'fly';
    this.t = 0;
    this.airborne = true;
    this.d.player.set({ velocity: { x: 0, y: c.knockUp, z: 0 } });
  }

  clear(): void {
    this.now = 'none';
    this.airborne = false;
  }

  /** この ステップの 落下ダメージを 出さないか（当たってから 最初に 着地する まで） */
  fallFree(st: PlayerState): boolean {
    if (!this.airborne) return false;
    if (st.inWater || (st.onGround && this.t >= 2)) this.airborne = false;
    return true;
  }

  /** 1 ステップ進める。この ステップで おわったら true */
  update(): boolean {
    if (this.now === 'none') return false;
    const c = this.d.config;
    const st = this.d.player.get();
    this.t++;
    switch (this.now) {
      case 'fly':
        this.move(st);
        if (this.t < c.knockFlyTicks) return false;
        if (st.inWater) return this.end();
        return this.land(st);
      case 'fall':
        if (st.inWater || this.t >= c.knockAirMaxTicks) return this.end();
        return this.land(st);
      case 'down':
        if (--this.count > 0) return false;
        this.now = 'getup';
        this.count = c.knockGetupTicks;
        return false;
      case 'getup':
        return --this.count > 0 ? false : this.end();
      default: {
        const unreachable: never = this.now;
        throw new Error(`knockdown: 知らない 区間 ${String(unreachable)}`);
      }
    }
  }

  private land(st: PlayerState): boolean {
    if (!st.onGround) {
      this.now = 'fall';
      return false;
    }
    this.now = 'down';
    this.count = this.d.config.knockDownTicks;
    return false;
  }

  private end(): boolean {
    this.now = 'none';
    return true;
  }

  /** 横へ すすむ（水の 中は 半分）。壁・段差の 手前、がけ・マグマの 手前で その 軸を 止める。ブロックは こわさない */
  private move(st: PlayerState): void {
    const mul = st.inWater ? 0.5 : 1;
    const dx = this.dx * mul;
    const dz = this.dz * mul;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUBSTEP));
    const p = st.position;
    let x = p.x;
    let z = p.z;
    for (let i = 0; i < n; i++) {
      if (dx !== 0 && this.canStand(x + dx / n, p.y, z)) x += dx / n;
      if (dz !== 0 && this.canStand(x, p.y, z + dz / n)) z += dz / n;
    }
    if (x !== p.x || z !== p.z) this.d.player.set({ position: { x, y: p.y, z } });
  }

  /** 体が ブロックに 入らず、足もとの 下 knockCliffDepth 段の 落ちを こえない 所に 床か 水が あって、マグマで ない */
  private canStand(x: number, y: number, z: number): boolean {
    const w = this.d.world;
    const x0 = Math.floor(x - BODY_HALF + EPS);
    const x1 = Math.floor(x + BODY_HALF - EPS);
    const z0 = Math.floor(z - BODY_HALF + EPS);
    const z1 = Math.floor(z + BODY_HALF - EPS);
    const feet = Math.floor(y + EPS);
    const top = Math.floor(y + BODY_HEIGHT - EPS);
    const bottom = feet - this.d.config.knockCliffDepth - 1;
    let footing = false;
    for (let zz = z0; zz <= z1; zz++) {
      for (let xx = x0; xx <= x1; xx++) {
        for (let yy = feet; yy <= top; yy++) if (w.isSolidForPlayer ? w.isSolidForPlayer(xx, yy, zz) : w.isSolid(xx, yy, zz)) return false;
        for (let yy = feet; yy >= bottom; yy--) {
          const id = w.getBlock(xx, yy, zz);
          if (isMagma(id)) return false;
          if (yy < feet && (w.isSolid(xx, yy, zz) || isWater(id))) {
            footing = true;
            break;
          }
        }
      }
    }
    return footing;
  }
}
