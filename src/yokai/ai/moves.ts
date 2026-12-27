/**
 * わざの 表（content の `moves`）を 持つ 妖怪の 係（YUKI-1 §4.3・§4.4）: わざを えらぶ・始める・向きを きめる・
 * 「次の 攻撃まで」・氷の 壁の きっかけ。乱数は 1 体ずつ べつの 列。数は content/yokai/<kind>.ts と iceWallTuning.ts。
 */
import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { Vec3, VoxelWorld } from '../../contracts';
import { createRng, type Rng } from '../../world/gen/random';
import { yokaiMoveAttack } from '../stats';
import { boxesOf } from './body';
import { AI_CONST } from './config';
import type { Ent, YokaiField } from './entity';
import { lineOfSight, rayObb, yawToward, type OBox } from './geometry';
import type { IceWalls } from './iceWall';
import { ICE_WALL_TUNING as W } from './iceWallTuning';
import type { YokaiManagerOptions } from './managerTypes';

export type YokaiMoveName = 'staff' | 'snowball' | 'wall';
type YokaiMovePhase = 'windup' | 'active' | 'recover';

export interface MoveState {
  /** 今の（最後の）わざ。攻撃して いる かは Ent.state で 見る */
  name: YokaiMoveName;
  readonly rng: Rng;
  /** 弓の ねらいが 続けて 当たって いる ステップ数 */
  aimSteps: number;
  lastHp: number;
  /** 壁を えらばなかった あと、この ステップ（YokaiField.steps）まで きっかけを 見ない */
  retryAt: number;
  /** さいごに 壁を 出した ステップ */
  wallAt: number;
  /** 壁の 場所は 始めた ときに 決める: 守る 相手の 足もと（x, y, z）と 向ける 先（ねらって いる 人） */
  wall: { x: number; y: number; z: number; tx: number; tz: number };
}

export interface MoveInfo {
  move: YokaiMoveName | null;
  phase: YokaiMovePhase | null;
  step: number;
  cool: number;
  who: 1 | 2;
}

/** 攻撃を 始める 高さの 差の 上限（ブロック） */
const STAFF_DY = 2.5;
const SNOW_DY = 2;
/** 雪玉の 前に 壁が ないかを 見る 目の 高さ（足もとから。ブロック） */
const SIGHT_Y = 1.2;

interface MovesDeps {
  world: Pick<VoxelWorld, 'isSolid'>;
  f: YokaiField;
  opts: Pick<YokaiManagerOptions, 'bowAim' | 'strength' | 'seed'>;
  walls: Pick<IceWalls, 'place' | 'ray' | 'any'>;
  startAttack: (e: Ent) => void;
}

export class YokaiMoves {
  private readonly boxList: OBox[] = [];

  constructor(private readonly d: MovesDeps) {}

  has(e: Ent): boolean {
    return YOKAI_DEFS[e.kind].moves !== undefined;
  }

  private state(e: Ent): MoveState {
    return (e.moves ??= {
      name: 'staff',
      rng: createRng(((this.d.opts.seed ?? 20240612) ^ 0x5a1d) + Math.imul(e.id, 0x9e3779b1)),
      aimSteps: 0,
      lastHp: e.hp,
      retryAt: 0,
      wallAt: -Infinity,
      wall: { x: 0, y: 0, z: 0, tx: 0, tz: 0 },
    });
  }

  /** わざを 始める（壁の 場所と 向きは このとき 決める） */
  start(e: Ent, name: YokaiMoveName, tx = this.d.f.px, tz = this.d.f.pz): void {
    const s = this.state(e);
    s.name = name;
    s.wall.x = e.x;
    s.wall.y = e.y;
    s.wall.z = e.z;
    s.wall.tx = tx;
    s.wall.tz = tz;
    s.aimSteps = 0;
    e.model.setMove(name);
    this.d.startAttack(e);
  }

  /** `attackNow` で わざを 書かない とき（乱数を 使わない。壁は えらばない） */
  pickNow(e: Ent, dist: number): 'staff' | 'snowball' | null {
    const m = YOKAI_DEFS[e.kind].moves!;
    if (m.snowball && (!m.staff || dist >= m.snowball.range.min)) return 'snowball';
    return m.staff ? 'staff' : null;
  }

  /** ふだんの えらび方（今 始められる わざ。なければ 近づく = null） */
  pick(e: Ent, dist: number, dy: number): 'staff' | 'snowball' | null {
    const m = YOKAI_DEFS[e.kind].moves!;
    const ady = Math.abs(dy);
    if (m.staff && dist <= m.staff.range.max && ady <= STAFF_DY) return 'staff';
    if (m.snowball && dist >= m.snowball.range.min && dist <= m.snowball.range.max && ady <= SNOW_DY && !this.walled(e)) return 'snowball';
    return null;
  }

  /** ねらって いる 人との あいだに 氷の 壁が あるか */
  private walled(e: Ent): boolean {
    const { f, walls } = this.d;
    if (!walls.any()) return false;
    const from = { x: e.x, y: e.y + SIGHT_Y, z: e.z };
    const dir = { x: f.px - e.x, y: f.py - e.y, z: f.pz - e.z };
    return walls.ray(from, dir, Math.hypot(dir.x, dir.y, dir.z)) !== null;
  }

  /** 攻撃中の 毎ステップ: 雪玉は 向きが 決まるまで ねらいを 追う */
  tick(e: Ent): void {
    const s = e.moves;
    if (!s || s.name !== 'snowball' || e.attackSteps > YOKAI_DEFS[e.kind].moves!.snowball!.aimLockStep) return;
    const dx = this.d.f.px - e.x;
    const dz = this.d.f.pz - e.z;
    if (Math.hypot(dx, dz) > 1e-6) e.yaw = yawToward(dx, dz);
  }

  /**
   * 見た目の「当たり」の 瞬間。雪玉は 'throw'（呼ぶ 側が 投げる）・壁は ここで 出して 'done'・
   * 杖と わざの ない 妖怪は 体の 当たりを 見る 攻撃力
   */
  onHit(e: Ent): 'throw' | 'done' | number {
    const s = e.moves;
    if (!s) return e.attack;
    switch (s.name) {
      case 'staff':
        return this.attackOf(e, 'staff');
      case 'snowball':
        return 'throw';
      case 'wall':
        if (this.d.walls.place(e.id, s.wall.x, s.wall.y, s.wall.z, s.wall.tx, s.wall.tz)) s.wallAt = this.d.f.steps;
        return 'done';
      default: {
        const unreachable: never = s.name;
        throw new Error(`YokaiMoves.onHit: 知らない わざ ${String(unreachable)}`);
      }
    }
  }

  attackOf(e: Ent, move: 'staff' | 'snowball'): number {
    return yokaiMoveAttack(e.kind, move, e.m, e.title, this.d.opts.strength);
  }

  /** 攻撃が 終わった ときの「次の 攻撃まで」（ステップ）。わざの 表が ない 妖怪は null */
  coolAfter(e: Ent): number | null {
    const c = YOKAI_DEFS[e.kind].cooldownSteps;
    if (!c) return null;
    return c.min + Math.floor(this.state(e).rng() * (c.max - c.min + 1));
  }

  /** 動けない 間（攻撃・よろけ）: ねらいの 数えを やめ、その間の ダメージは きっかけに しない */
  rest(e: Ent): void {
    if (!this.has(e)) return;
    const s = this.state(e);
    s.aimSteps = 0;
    s.lastHp = e.hp;
  }

  /** 動ける 間の 毎ステップ: 弓で ねらわれた・体力が へった なら、70% で 氷の 壁 */
  watch(e: Ent): void {
    if (!YOKAI_DEFS[e.kind].moves?.wall) return;
    if (e.state === 'attack') return this.rest(e);
    const { f } = this.d;
    const s = this.state(e);
    const hurtBy = e.hp < s.lastHp ? e.hurtBy : 0;
    s.lastHp = e.hp;
    const aim1 = this.aimedBy(e, 1);
    const aim2 = this.aimedBy(e, 2);
    s.aimSteps = aim1 || aim2 ? s.aimSteps + 1 : 0;
    const aimed = s.aimSteps >= W.aimSteps;
    if (!aimed && !hurtBy) return;
    if (f.steps < s.retryAt || f.steps - s.wallAt < W.cooldownSteps) return;
    // ねらって いる 人（弓・当てた 人）の うち 近い方
    let who: Vec3 | null = null;
    let best = Infinity;
    for (const w of [1, 2] as const) {
      if (!(hurtBy === w || (aimed && (w === 1 ? aim1 : aim2)))) continue;
      if (w === 2 && !f.p2.on) continue;
      const p = w === 1 ? f.p1 : f.p2;
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d < best) {
        best = d;
        who = p;
      }
    }
    if (!who || best <= W.selfMinDistance) return;
    if (s.rng() < W.chance) this.start(e, 'wall', who.x, who.z);
    else s.retryAt = f.steps + W.retrySteps;
  }

  /** who の 弓の ねらいが e の 体に 当たって いるか（あいだに 固い ブロックが ない） */
  private aimedBy(e: Ent, who: 1 | 2): boolean {
    const aim = this.d.opts.bowAim?.(who);
    if (!aim) return false;
    const { origin: o, dir } = aim;
    for (const b of boxesOf(e, this.boxList)) {
      b.hx += AI_CONST.hitPad;
      b.hy += AI_CONST.hitPad;
      b.hz += AI_CONST.hitPad;
      const t = rayObb(o.x, o.y, o.z, dir.x, dir.y, dir.z, b, e.x, e.y, e.z, e.yaw);
      if (t < 0) continue;
      const k = t / (Math.hypot(dir.x, dir.y, dir.z) || 1);
      if (lineOfSight(this.d.world, o.x, o.y, o.z, o.x + dir.x * k, o.y + dir.y * k, o.z + dir.z * k)) return true;
    }
    return false;
  }

  info(e: Ent): MoveInfo | null {
    const m = YOKAI_DEFS[e.kind].moves;
    if (!m) return null;
    if (e.state !== 'attack' || !e.moves) return { move: null, phase: null, step: 0, cool: e.cool, who: e.target };
    const t = m[e.moves.name]!;
    const n = e.attackSteps;
    const phase: YokaiMovePhase = n < t.windup ? 'windup' : n < t.windup + t.active ? 'active' : 'recover';
    return { move: e.moves.name, phase, step: n, cool: e.cool, who: e.target };
  }
}
