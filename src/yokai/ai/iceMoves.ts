/**
 * ゆきおんなの 氷の わざの 当たり（YUKI-1 §4.4）の 係: こおりの いき（おうぎ形）・つらら おとし（影 3 つ）・まわりを こおらせる。
 * 毎ステップ 攻撃中の 子を 見る。当てるのは ねらって いる 人だけ・1 回の 攻撃で 1 回だけ。数は content の moves と yukiTuning.ts。
 */
import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { ChillEffect, VoxelWorld } from '../../contracts';
import type { Ent, YokaiField } from './entity';
import { lineOfSight } from './geometry';
import type { IceWalls } from './iceWall';
import type { MoveState, YokaiStrikeName } from './moves';
import { YUKI_TUNING as Y } from './yukiTuning';

interface IceDeps {
  world: Pick<VoxelWorld, 'isSolid'>;
  f: YokaiField;
  walls: Pick<IceWalls, 'ray' | 'any'>;
  /** パリィ・出来事・ダメージ（contact.ts の iceStrike） */
  strike: (e: Ent, move: YokaiStrikeName, effect?: ChillEffect) => void;
}

/** 地面の 影（つららが 落ちる 所） */
export interface IcicleShadow {
  owner: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface ShadowPosed {
  setShadows(list: readonly { x: number; y: number; z: number }[], count: number): void;
}

export class YokaiIceMoves {
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly dir = { x: 0, y: 0, z: 0 };

  constructor(private readonly d: IceDeps) {}

  tick(e: Ent): void {
    const s = e.moves;
    if (!s) return;
    switch (s.name) {
      case 'breath':
        return this.breath(e, s);
      case 'icicle':
        return this.icicle(e, s);
      case 'freeze':
        return this.freeze(e, s);
      case 'staff':
      case 'snowball':
      case 'wall':
        return;
      default: {
        const unreachable: never = s.name;
        throw new Error(`YokaiIceMoves.tick: 知らない わざ ${String(unreachable)}`);
      }
    }
  }

  private breath(e: Ent, s: MoveState): void {
    const m = YOKAI_DEFS[e.kind].moves!.breath!;
    const n = e.attackSteps;
    if (s.struck || n < m.hitStep || n > m.windup + m.active) return;
    const { f } = this.d;
    const fx = Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const dx = f.px - e.x;
    const dz = f.pz - e.z;
    const along = dx * fx + dz * fz;
    const reach = Math.min(m.length, (m.length * (n - m.windup)) / m.extendSteps);
    if (along <= 0 || along > reach + Y.breathPad || Math.abs(f.py - e.y) >= Y.breathDy) return;
    if (Math.abs(dz * fx - dx * fz) > along * Math.tan((m.halfAngleDeg * Math.PI) / 180) + Y.breathPad) return;
    if (!this.seen(e) || this.walled(e)) return;
    s.struck = true;
    this.d.strike(e, 'breath', 'slow');
  }

  private icicle(e: Ent, s: MoveState): void {
    const m = YOKAI_DEFS[e.kind].moves!.icicle!;
    const n = e.attackSteps;
    if (n === m.shadowStep) this.cast(e, s);
    const i = m.fallSteps.indexOf(n);
    if (i < 0 || i >= s.shadowCount || s.struck) return;
    const { f } = this.d;
    const at = s.shadows[i]!;
    if (Math.hypot(f.px - at.x, f.pz - at.z) >= m.radius + Y.iciclePad || f.py < at.y - 1 || f.py > at.y + m.headroom) return;
    s.struck = true;
    this.d.strike(e, 'icicle');
  }

  /** 影を 決める: 1 つ目は 足もと。2・3 つ目は 足もとから spread、あいだは 120 度（向きは 乱数）。床の ない 影は 出さない */
  private cast(e: Ent, s: MoveState): void {
    const m = YOKAI_DEFS[e.kind].moves!.icicle!;
    const { f } = this.d;
    const turn = s.rng() * Math.PI * 2;
    s.shadowCount = 0;
    for (let i = 0; i < m.fallSteps.length; i++) {
      const a = turn + ((i - 1) * Math.PI * 2) / 3;
      const r = i === 0 ? 0 : m.spread;
      const x = f.px + Math.cos(a) * r;
      const z = f.pz + Math.sin(a) * r;
      const y = this.floorAt(x, f.py, z);
      if (Number.isNaN(y)) continue;
      const out = s.shadows[s.shadowCount++]!;
      out.x = x;
      out.y = y;
      out.z = z;
    }
    (e.model as Partial<ShadowPosed>).setShadows?.(s.shadows, s.shadowCount);
  }

  private floorAt(x: number, feet: number, z: number): number {
    const { world } = this.d;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const top = Math.floor(feet + 0.5);
    for (let y = top; y >= top - Y.shadowDown; y--) if (world.isSolid(ix, y - 1, iz) && !world.isSolid(ix, y, iz)) return y;
    return NaN;
  }

  private freeze(e: Ent, s: MoveState): void {
    const m = YOKAI_DEFS[e.kind].moves!.freeze!;
    if (s.struck || e.attackSteps !== m.hitStep) return;
    const { f } = this.d;
    if (Math.hypot(f.px - e.x, f.pz - e.z) > m.radius || Math.abs(f.py - e.y) >= m.maxDy || !this.seen(e)) return;
    s.struck = true;
    this.d.strike(e, 'freeze', 'freeze');
  }

  /** ねらって いる 人の 体が 見えるか（固い ブロックが あいだに ない） */
  private seen(e: Ent): boolean {
    const { f, world } = this.d;
    return lineOfSight(world, e.x, e.y + Y.mouthY, e.z, f.px, f.py + Y.bodyY, f.pz);
  }

  private walled(e: Ent): boolean {
    const { f, walls } = this.d;
    if (!walls.any()) return false;
    const o = this.from;
    const d = this.dir;
    o.x = e.x;
    o.y = e.y + Y.mouthY;
    o.z = e.z;
    d.x = f.px - o.x;
    d.y = f.py + Y.bodyY - o.y;
    d.z = f.pz - o.z;
    return walls.ray(o, d, Math.hypot(d.x, d.y, d.z)) !== null;
  }

  /** 出て いる つららの 影（6 ステップ目から、さいごの 1 本が 落ちるまで）。テスト窓口・画面用の 写し */
  shadows(): IcicleShadow[] {
    const out: IcicleShadow[] = [];
    for (const e of this.d.f.ents) {
      const s = e.moves;
      if (e.state !== 'attack' || !s || s.name !== 'icicle') continue;
      const m = YOKAI_DEFS[e.kind].moves!.icicle!;
      if (e.attackSteps >= m.fallSteps[m.fallSteps.length - 1]!) continue;
      for (let i = 0; i < s.shadowCount; i++) out.push({ owner: e.id, ...s.shadows[i]!, radius: m.radius });
    }
    return out;
  }
}
