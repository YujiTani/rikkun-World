import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { StrikeFxName, YokaiStrikeCue, YokaiStrikeDef } from '../../content/yokai/mindTypes';
import type { KnockSpec, VoxelWorld } from '../../contracts';
import type { Rng } from '../../world/gen/random';
import { strikeAttack } from '../stats';
import { boxFreeAt } from './body';
import { AI_CONST } from './config';
import { DT, HEAVY_G, type Ent, type YokaiField } from './entity';
import { toLocalXZ, toWorldXZ } from './geometry';
import { MIND_TUNING } from './mindTuning';
import type { YokaiMover } from './mover';
import { groundSupport, settleGround } from './terrain';

/**
 * わざの 表（content の `strikes`）の 係（#529 段階 1）: わざを えらぶ・体を うつす（leap）・当たりを 見る・落ちる 所の 影。
 * パリィ・よろけ・ダメージは contact.ts が 今までと 同じ 道で あつかう。1 体の 状態は ここの WeakMap に 持つ。
 */

/** わざを 受けとる 形（model）。setStrike は 攻撃を 始める ときに、setLanding は 毎ステップ（影の 場所。なければ null）呼ばれる */
export interface StrikePosed {
  setStrike(name: string, def: YokaiStrikeDef): void;
  setLanding(at: { x: number; y: number; z: number } | null): void;
  /** エフェクトを 出す 足もと（root から 見た よこ・前後。体が root から はなれて 跳ぶ 形だけ 書く） */
  fxFeet?(out: { x: number; z: number }): void;
}

/** 画面の エフェクトへ わたす 1 つ（fx/yokaiStrikeFx.ts が 毎ステップ 取り出す） */
export interface StrikeFxEvent {
  fx: StrikeFxName;
  /** 妖怪の id */
  id: number;
  /** 出す 足もと（ワールド） */
  x: number;
  y: number;
  z: number;
  /** 当たる 丸の 半径（ブロック。丸で ない わざは 0） */
  radius: number;
  /** 体の 大きさ（二つ名） */
  scale: number;
  /** つづく 物の 何ステップ目か・ぜんぶで 何ステップか（1 回の 物は 0・1）。hit = 当たりを 見る 何ステップ目か */
  age: number;
  steps: number;
  hit: number;
}

/** 1 ステップに ためる 数の 上限（読まれなければ ここで 止まる） */
const FX_QUEUE_MAX = 32;

/** 使いまわしの 列（毎ステップ new しない） */
export class StrikeFxQueue {
  readonly list: StrikeFxEvent[] = Array.from({ length: FX_QUEUE_MAX }, () => ({ fx: 'hopOff' as const, id: 0, x: 0, y: 0, z: 0, radius: 0, scale: 1, age: 0, steps: 1, hit: 0 }));
  length = 0;

  next(): StrikeFxEvent | null {
    return this.length < this.list.length ? this.list[this.length++]! : null;
  }

  clear(): void {
    this.length = 0;
  }
}

interface StrikeState {
  name: string;
  def: YokaiStrikeDef;
  /** 次に 始める わざ（くじ・テストの 指定） */
  next: string | null;
  /** わざごとの 使った ステップ（againSteps 用） */
  readonly usedAt: Record<string, number>;
  /** 跳んで いる（合図の おわり〜着地） */
  leaping: boolean;
  /** 虹の はじきで 跳ぶのを やめた（この 攻撃では もう エフェクトも 当たりも 出さない） */
  aborted: boolean;
  fromY: number;
  landX: number;
  landY: number;
  landZ: number;
  /** 次に 始める 攻撃は フェイント・今の 攻撃を やめる ステップ（-1 = 本物） */
  feintNext: boolean;
  feintAt: number;
  /** たおれた ときに 落ちる 先の 高さ（跳んで いる 間の 足もとの 地面） */
  floorY: number;
  readonly fx: StrikeFxQueue;
}

const states = new WeakMap<Ent, StrikeState>();
const local = { x: 0, z: 0 };
const landing = { x: 0, y: 0, z: 0 };
const goal = { x: 0, z: 0 };
const feet = { x: 0, z: 0 };

/** 道を 見る 間かく（ブロック）と、跳びこせる 段差（ブロック。これより 深い 所は 穴） */
const PATH_SAMPLE = 0.4;
const PATH_DROP = 1;
/** 影を 地面から うかせる 高さ（ブロック） */
const SHADOW_LIFT = 0.02;
/** ふちの 誤差（ブロック） */
const EPS = 1e-6;

interface StrikesDeps {
  world: VoxelWorld;
  f: Pick<YokaiField, 'px' | 'py' | 'pz' | 'steps'>;
  mover: Pick<YokaiMover, 'straight'>;
}

export class YokaiStrikes {
  /** 画面へ わたす エフェクト */
  readonly fx = new StrikeFxQueue();

  constructor(private readonly d: StrikesDeps) {}

  /** 今 始められる わざが あるか */
  any(e: Ent, dist: number, dy: number, edge: number): boolean {
    const all = YOKAI_DEFS[e.kind].strikes;
    for (const name in all) if (this.usable(e, name, all[name]!, dist, dy, edge)) return true;
    return false;
  }

  /** 今 始められる わざから 重みつきの くじで えらぶ（なければ false） */
  pick(e: Ent, dist: number, dy: number, edge: number, rng: Rng): boolean {
    const all = YOKAI_DEFS[e.kind].strikes;
    let sum = 0;
    let next: string | null = null;
    for (const name in all) {
      const def = all[name]!;
      if (!this.usable(e, name, def, dist, dy, edge)) continue;
      sum += def.weight;
      if (rng() * sum < def.weight) next = name;
    }
    if (next === null) return false;
    const s = this.state(e);
    s.next = next;
    return true;
  }

  private usable(e: Ent, name: string, def: YokaiStrikeDef, dist: number, dy: number, edge: number): boolean {
    const s = states.get(e);
    if (s?.next && s.next !== name) return false;
    if (def.againSteps && !s?.next && this.d.f.steps - (s?.usedAt[name] ?? -Infinity) < def.againSteps) return false;
    if (dist < def.range.min || dist > Math.max(def.range.min, def.range.max * edge) || Math.abs(dy) > def.maxDy) return false;
    return !def.leap || !Number.isNaN(this.leapTo(e, def, 1));
  }

  /** テスト・動画用: 次の わざを 決める */
  force(e: Ent, name: string): boolean {
    if (!YOKAI_DEFS[e.kind].strikes?.[name]) return false;
    this.state(e).next = name;
    return true;
  }

  private state(e: Ent): StrikeState {
    let s = states.get(e);
    if (!s) {
      const all = YOKAI_DEFS[e.kind].strikes!;
      const name = Object.keys(all)[0]!;
      s = { name, def: all[name]!, next: null, usedAt: {}, leaping: false, aborted: false, fromY: 0, landX: 0, landY: 0, landZ: 0, floorY: e.y, fx: this.fx, feintNext: false, feintAt: -1 };
      states.set(e, s);
    }
    return s;
  }

  /** 次に 始める 攻撃を フェイントに する */
  feint(e: Ent): void {
    this.state(e).feintNext = true;
  }

  /** 攻撃の 始まり（chase.ts の startAttack から）。えらんで なければ はじめの わざ */
  begin(e: Ent): void {
    const all = YOKAI_DEFS[e.kind].strikes;
    if (!all) return;
    const s = this.state(e);
    s.name = s.next ?? Object.keys(all)[0]!;
    s.def = all[s.name]!;
    s.next = null;
    s.feintAt = s.feintNext ? (s.def.feintStep ?? Math.round(s.def.cueSteps * MIND_TUNING.feintAt)) : -1;
    // フェイントは「使った」に 数えない（againSteps）
    if (!s.feintNext) s.usedAt[s.name] = this.d.f.steps;
    s.feintNext = false;
    s.leaping = false;
    s.aborted = false;
    (e.model as Partial<StrikePosed>).setStrike?.(s.name, s.def);
  }

  /** 攻撃中の 毎ステップ（動く 前）: 合図が おわったら 跳び、hitStep に ちょうど 着く。true = フェイントなので ここで やめる */
  tick(e: Ent): boolean {
    const s = states.get(e);
    if (!s) return false;
    if (s.feintAt >= 0 && e.attackSteps >= s.feintAt) {
      s.feintAt = -1;
      return true;
    }
    if (!s.def.leap) return false;
    const { def } = s;
    const now = e.attackSteps + 1;
    if (now === def.cueSteps + 1) this.launch(e, s);
    if (!s.leaping) return false;
    if (now > def.hitStep) {
      s.leaping = false;
      return false;
    }
    const left = def.hitStep - now + 1;
    const u = 1 - (left - 1) / (def.hitStep - def.cueSteps);
    const wantY = arcY(s.fromY, s.landY, def.leap!.height, u);
    // 虹の はじき（上へ 強く とばす）を 受けたら、跳ぶのは やめて とばされる
    const ownUp = (4 * def.leap!.height + Math.abs(s.landY - s.fromY)) / ((def.hitStep - def.cueSteps) * DT);
    if (e.knockLeft > 0 && e.knockUpV > ownUp + 1) {
      s.leaping = false;
      s.aborted = true;
      return false;
    }
    e.knockLeft = 0; // ふつうに たたかれても 着地点は ずれない
    const dx = s.landX - e.x;
    const dz = s.landZ - e.z;
    const d = Math.hypot(dx, dz);
    if (d > EPS) this.d.mover.straight(e, dx / d, dz / d, d / left);
    // 上下は fall.ts の 上がる・落ちる に わたす（よろけたら そのまま 落ちる）
    const vy = (wantY - e.y) / DT;
    e.airSafe = true;
    e.knockUpV = vy > HEAVY_G * DT ? vy : 0;
    e.vy = vy < 0 ? -vy - HEAVY_G * DT : 0;
    s.floorY = settleGround(this.d.world, e.x, e.z, e.y, e.dims);
    return false;
  }

  /** 落ちる 所を 決める: 相手の 少し 手前。道が だめなら 手前、それも だめなら その場で 小さく 跳ぶ */
  private launch(e: Ent, s: StrikeState): void {
    s.leaping = false;
    for (let k = 1; k >= 0; k -= 0.25) {
      const y = this.leapTo(e, s.def, k);
      if (Number.isNaN(y)) continue;
      s.leaping = true;
      s.fromY = e.y;
      s.landX = goal.x;
      s.landY = y;
      s.landZ = goal.z;
      return;
    }
  }

  /** 跳びたい 所（相手の 手前）までの k 倍（0〜1）へ 跳べるなら 着く 高さ。行き先は goal に 書く。とちゅうの どこで 落ちても 立てて、頭も ぶつからない こと。だめなら NaN */
  private leapTo(e: Ent, def: YokaiStrikeDef, k: number): number {
    const { world, f } = this.d;
    const { height, short } = def.leap!;
    const d = Math.hypot(f.px - e.x, f.pz - e.z);
    const go = d > EPS ? (Math.max(0, Math.min(d, def.range.max) - short) / d) * k : 0;
    const dx = (f.px - e.x) * go;
    const dz = (f.pz - e.z) * go;
    goal.x = e.x + dx;
    goal.z = e.z + dz;
    const n = Math.max(1, Math.ceil((d * go) / PATH_SAMPLE));
    const r = e.dims.radius;
    let ground = e.y;
    for (let i = 0; i <= n; i++) {
      const sx = e.x + (dx * i) / n;
      const sz = e.z + (dz * i) / n;
      ground = groundSupport(world, sx, sz, ground, e.dims, PATH_DROP);
      if (Number.isNaN(ground)) return NaN;
      const top = Math.max(e.y, ground) + height + e.dims.height;
      if (!boxFreeAt(world, sx - r, ground, sz - r, sx + r, top, sz + r)) return NaN;
    }
    return ground;
  }

  /** 1 体の 今の わざ（テスト・動画用） */
  info(e: Ent): { strike: string | null; feint: boolean; landing: { x: number; y: number; z: number } | null } {
    const s = strikeOf(e);
    return { strike: s?.name ?? null, feint: s !== null && s.feintAt >= 0, landing: s?.leaping && e.attackSteps < s.def.hitStep ? { x: s.landX, y: s.landY, z: s.landZ } : null };
  }
}

/** はじめ y0・おわり y1・まん中で height 高い 山なり（u = 0〜1） */
const arcY = (y0: number, y1: number, height: number, u: number): number => y0 + (y1 - y0) * u + 4 * height * u * (1 - u);

/** 攻撃中の わざ（わざの 表が ない・攻撃中で ない ときは null） */
function strikeOf(e: Ent): StrikeState | null {
  return e.state === 'attack' ? (states.get(e) ?? null) : null;
}

/** 当たりの 瞬間の わざの 中身（表の ない 妖怪は null）。boxHit = 形の 箱が 重なって いるか */
export function strikeResult(e: Ent, f: YokaiField, boxHit: boolean): { hit: boolean; attack: number; knock: KnockSpec | undefined } | null {
  const s = strikeOf(e);
  if (!s) return null;
  const { shape, knock, attackMul } = s.def;
  const dx = f.px - e.x;
  const dz = f.pz - e.z;
  const d = Math.hypot(dx, dz);
  const k = e.bodyScale;
  const hit =
    shape.kind === 'model' ? boxHit : d <= shape.radius * k + EPS && f.py < e.y + shape.height * k && f.py + AI_CONST.playerHeight > e.y - AI_CONST.attackPadY;
  // ま上に 落ちた ときは 妖怪の 向きへ とばす
  const dir = d > 0.05 ? { x: dx / d, z: dz / d } : { x: Math.sin(e.yaw), z: -Math.cos(e.yaw) };
  return { hit: hit && !s.aborted, attack: strikeAttack(e.kind, e.title, e.attack, attackMul), knock: knock && { dir, distance: knock.distance } };
}

/** いま 出す 時なら 列に 入れる */
function emitFx(e: Ent, s: StrikeState, cue: YokaiStrikeCue): void {
  const { def } = s;
  const at = cue.at === 'cue' ? def.cueSteps : cue.at === 'hit' ? def.hitStep : cue.at;
  const steps = cue.steps ?? 1;
  const age = e.attackSteps - at;
  if (age < 0 || age >= steps) return;
  const out = s.fx.next();
  if (!out) return;
  feet.x = feet.z = 0;
  (e.model as Partial<StrikePosed>).fxFeet?.(feet);
  toWorldXZ(feet.x * e.bodyScale, feet.z * e.bodyScale, e.yaw, goal);
  const ahead = cue.atLanding === true && s.leaping;
  out.fx = cue.fx;
  out.id = e.id;
  out.x = ahead ? s.landX : e.x + goal.x;
  out.y = s.leaping && (ahead || e.attackSteps >= def.hitStep) ? s.landY : e.y;
  out.z = ahead ? s.landZ : e.z + goal.z;
  out.radius = def.shape.kind === 'circle' ? def.shape.radius * e.bodyScale : 0;
  out.scale = e.bodyScale;
  out.age = age;
  out.steps = steps;
  out.hit = def.hitStep - at;
}

/** 全員が 動いた あと: 影を 落ちる 所へ 合わせる。跳んで いる とちゅうで たおれた・帰る 体は 地面へ おろす */
export function strikesAfterStep(ents: readonly Ent[]): void {
  for (const e of ents) {
    const s = states.get(e);
    if (!s) continue;
    if (e.state === 'attack' && !e.stag && !s.aborted && s.def.fx) for (const cue of s.def.fx) emitFx(e, s, cue);
    if (e.state === 'dying' || e.state === 'leaving') {
      if (!s.leaping || !Number.isFinite(s.floorY)) continue;
      e.vy += HEAVY_G * DT;
      e.y = Math.max(s.floorY, e.y - e.vy * DT);
      e.model.root.position.y = e.y;
    } else if (e.state !== 'attack' && !e.airSafe) s.leaping = false; // よろけて 落ちた 体が 地面に 着いた
    const show = s.leaping && e.state === 'attack' && e.attackSteps < s.def.hitStep;
    if (show) {
      toLocalXZ(s.landX - e.x, s.landZ - e.z, e.yaw, local);
      landing.x = local.x / e.bodyScale;
      landing.y = (s.landY - e.y) / e.bodyScale + SHADOW_LIFT;
      landing.z = local.z / e.bodyScale;
    }
    (e.model as Partial<StrikePosed>).setLanding?.(show ? landing : null);
  }
}
