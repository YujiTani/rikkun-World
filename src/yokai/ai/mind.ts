import type { YokaiMindDef } from '../../content/yokai/mindTypes';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { PlayerState } from '../../contracts';
import { createRng, type Rng } from '../../world/gen/random';
import { YOKAI_STATS } from '../stats';
import { DEG, type Ent, type YokaiField } from './entity';
import { yawToward } from './geometry';
import type { YokaiManagerOptions } from './managerTypes';
import { INTENTS, MIND_TUNING as T, NATURE_JITTER, TEMPERS, TEMPER_TUNING, type Intent, type Nature, type Temper } from './mindTuning';
import type { YokaiMover } from './mover';
import { crouchProgress, hopProgress, newStepState, stepTick, type StepState, type StepWish } from './steps';
import type { StrikeFxQueue, YokaiStrikes } from './strikes';

/**
 * 妖怪の 心（#529 段階 1）: 1 体ごとの 性格で、攻撃・様子見・近づく・にげる を 重みつきの くじで えらび、体を 動かす。
 * 使うのは content に `mind` の 表が ある 妖怪だけ。数は mindTuning.ts（性格）と content/yokai/<kind>.ts（妖怪ごと）。
 * 1 体の 状態は ここの WeakMap に 持つ。乱数は 1 体ずつ べつの 列（seed と id から。ほかの 列を ずらさない）。性格の くじだけは 出てきた 場所も 種に まぜる。
 */

/** 形（model）が 毎ステップ 読む 心の ようす（同じ 入れ物を 使いまわす） */
export interface MindView {
  temper: Temper;
  /** gesture = 性格の しぐさ・frozen = 固まる・tremble = ふるえる・feint = フェイントの あと べろを 出して ぴょこぴょこ */
  pose: 'none' | 'gesture' | 'frozen' | 'tremble' | 'feint';
  /** その ようすに なってからの ステップ */
  poseSteps: number;
  /** ステップ: 跳んで いる わりあい（0〜1。-1 = 止まって いる）・ふむ 前の ため（0〜1）・着地してからの ステップ */
  hop: number;
  crouch: number;
  landed: number;
  /** ふむ 向き（体の 向きで 見た 前・右。-1〜1） */
  leanF: number;
  leanR: number;
  /** 心が 動いて いる ステップに 2 に なる。形が 毎コマ へらし、0 なら 使わない（よろけ・攻撃・うろうろの とき） */
  live: number;
}

/** 心の ようすを 受けとる 形 */
export interface MindPosed {
  setMind(view: MindView): void;
}

interface MindState {
  temper: Temper;
  nature: Nature;
  readonly rng: Rng;
  intent: Intent;
  /** えらんだ 行動の 記録（新しい 順に うしろ。テスト用に 長めに のこす） */
  readonly log: Intent[];
  /** 次に 見るまで・今の 行動の のこり（ステップ） */
  thinkIn: number;
  hold: number;
  /** 前に 見た とき 攻撃できたか */
  ready: boolean;
  /** 攻撃できるのに 待って いる 長さ（ステップ） */
  waited: number;
  side: 1 | -1;
  /** 様子見で しぐさを 見せて いる（ふまない） */
  gesture: boolean;
  stride: number;
  zigzag: number;
  fleeSteps: number;
  trembleLeft: number;
  /** フェイント: のこりの ぴょこぴょこ（ステップ）・前の 攻撃が フェイントだった・テストの 指定 */
  feintLeft: number;
  feinted: boolean;
  feintForce: boolean | null;
  // 相手の 見え方
  lastStep: number;
  who: 1 | 2;
  tx: number;
  tz: number;
  headX: number;
  headZ: number;
  /** 相手の 向き（わからなければ 0, 0） */
  faceX: number;
  faceZ: number;
  still: number;
  // だるまさんが ころんだ
  backSteps: number;
  sneaking: boolean;
  freezeWait: number;
  freezeLeft: number;
  lastHp: number;
  stuck: number;
  readonly steps: StepState | null;
  readonly view: MindView;
}

const states = new WeakMap<Ent, MindState>();
const wish: StepWish = { x: 0, z: 0, length: 0 };
const points: Record<Intent, number> = { attack: 0, watch: 0, approach: 0, flee: 0 };

/** 性格の 乱数の 種（ほかの 乱数と べつの 列） */
const SEED_SALT = 0x3d11e7;
const DEFAULT_SEED = 20240612;
/** 行動の 記録の 長さ */
const LOG_MAX = 400;

/** 場所を 乱数の 種に まぜる ときの 丸め（1 ブロックあたりの 目もり = 0.01 ブロック） */
const PLACE_PER_BLOCK = 100;

/** 性格の くじの 種: 1 体の 種に 出てきた 場所を まぜる（読みこみ直しても 同じ 順に ならない） */
const placeSeed = (seed: number, e: Ent): number =>
  seed ^ Math.imul(Math.round(e.x * PLACE_PER_BLOCK), 0x85ebca6b) ^ Math.imul(Math.round(e.z * PLACE_PER_BLOCK), 0xc2b2ae35);

const between = (rng: Rng, r: readonly [number, number]): number => r[0] + rng() * (r[1] - r[0]);

/** 心の ある 妖怪の 1 体の 乱数（攻撃の 間など）。心が まだ ない 体は null */
export function mindRng(e: Ent): Rng | null {
  return states.get(e)?.rng ?? null;
}

function pickTemper(rng: Rng, boss: boolean): Temper {
  let sum = 0;
  for (const t of TEMPERS) if (!boss || TEMPER_TUNING[t].boss) sum += TEMPER_TUNING[t].share;
  let r = rng() * sum;
  let last: Temper = 'bold';
  for (const t of TEMPERS) {
    if (boss && !TEMPER_TUNING[t].boss) continue;
    last = t;
    r -= TEMPER_TUNING[t].share;
    if (r < 0) break;
  }
  return last;
}

function makeNature(temper: Temper, rng: Rng): Nature {
  const row = TEMPER_TUNING[temper];
  const mul = (): number => (row.fixed ? 1 + (rng() * 2 - 1) * NATURE_JITTER : 1);
  return {
    attack: between(rng, row.attack) * mul(),
    watch: between(rng, row.watch) * mul(),
    flee: between(rng, row.flee) * mul(),
    distance: between(rng, row.distance) * mul(),
    edge: between(rng, row.edge),
    onMoving: between(rng, row.onMoving),
  };
}

interface MindDeps {
  f: YokaiField;
  /** getPlayer = 1P の 向き（ゲームでは PlayerState が 来る） */
  opts: Pick<YokaiManagerOptions, 'getPlayer' | 'seed'>;
  mover: Pick<YokaiMover, 'walk'>;
  strikes: Pick<YokaiStrikes, 'any' | 'pick' | 'force' | 'info' | 'feint' | 'fx'>;
  turn: (e: Ent, want: number, dt: number) => void;
  /** 向きを 変えながら 歩く（向いて いる 方へしか 進まない 妖怪も ここで まもる） */
  advance: (e: Ent, dirx: number, dirz: number, speed: number, dt: number) => number;
  startAttack: (e: Ent) => void;
  lose: (e: Ent) => void;
}

export class YokaiMind {
  constructor(private readonly d: MindDeps) {}

  // ---------------------------------------------------------------- 1 体の 心

  private state(e: Ent): MindState {
    const boss = e.title === 'taisho' || e.title === 'nushi';
    let s = states.get(e);
    if (s) {
      // あとから 二つ名が ついた: 出ては いけない 性格だけ 引きなおす
      if (boss && !TEMPER_TUNING[s.temper].boss) this.setTemper(s, pickTemper(s.rng, true));
      return s;
    }
    const { f, opts } = this.d;
    const seed = ((opts.seed ?? DEFAULT_SEED) ^ SEED_SALT) + Math.imul(e.id, 0x9e3779b1);
    const rng = createRng(seed);
    rng(); // くじの 1 こ分（性格より あとの 列は 場所に よらない）
    const temper = pickTemper(createRng(placeSeed(seed, e)), boss);
    const def = YOKAI_DEFS[e.kind];
    s = {
      temper,
      nature: makeNature(temper, rng),
      rng,
      intent: 'watch',
      log: [],
      thinkIn: 0,
      hold: 0,
      ready: false,
      waited: 0,
      side: rng() < 0.5 ? 1 : -1,
      gesture: false,
      stride: 0,
      zigzag: 0,
      fleeSteps: 0,
      trembleLeft: 0,
      feintLeft: 0,
      feinted: false,
      feintForce: null,
      lastStep: -2,
      who: 1,
      tx: f.px,
      tz: f.pz,
      headX: 0,
      headZ: 0,
      faceX: 0,
      faceZ: 0,
      still: 0,
      backSteps: 0,
      sneaking: false,
      freezeWait: 0,
      freezeLeft: 0,
      lastHp: e.hp,
      stuck: 0,
      steps: def.steps ? newStepState(def.steps) : null,
      view: { temper, pose: 'none', poseSteps: 0, hop: -1, crouch: 0, landed: 999, leanF: 0, leanR: 0, live: 0 },
    };
    states.set(e, s);
    (e.model as Partial<MindPosed>).setMind?.(s.view);
    return s;
  }

  private setTemper(s: MindState, temper: Temper): void {
    s.temper = temper;
    s.view.temper = temper;
    s.nature = makeNature(temper, s.rng);
  }

  /** 出てきて はじめの ステップ（chase.ts。動く 前）: その 場所で 性格を 決める */
  born(e: Ent): void {
    this.state(e);
  }

  // ---------------------------------------------------------------- 追いかけ中の 1 ステップ

  /** 進んだ 距離を 返す。(ux, uz) = ねらって いる 人への 向き。canAttack = 見えて いて、次の 攻撃までの 間も おわった */
  tick(e: Ent, dt: number, dist: number, dy: number, speed: number, canAttack: boolean, ux: number, uz: number): number {
    const s = this.state(e);
    const def = YOKAI_DEFS[e.kind].mind!;
    const back = this.look(s, dist, ux, uz);
    e.state = s.intent === 'flee' ? 'retreat' : 'chase';
    s.waited = canAttack ? s.waited + 1 : 0;
    if (s.intent === 'flee') s.fleeSteps++;

    // 跳んで いる とちゅうは さいごまで 跳ぶ
    if (s.steps && s.steps.hop > 0) return this.move(e, s, dt, dist, speed, ux, uz);
    if (s.feintLeft > 0) {
      s.feintLeft--;
      this.d.turn(e, yawToward(ux, uz), dt);
      return this.stand(s, 'feint');
    }
    if (this.frozen(e, s, def, dist, back)) return this.stand(s, 'frozen');
    if (s.trembleLeft > 0) {
      s.trembleLeft--;
      return this.stand(s, 'tremble');
    }
    if (s.intent === 'flee' && this.fleeOver(e, s, dist)) return this.stand(s, 'tremble');

    if (--s.thinkIn <= 0) {
      s.thinkIn = T.thinkSteps;
      s.hold -= T.thinkSteps;
      const ready = canAttack && this.d.strikes.any(e, dist, dy, s.nature.edge);
      const opening = ready && !s.ready && s.intent !== 'flee';
      s.ready = ready;
      if (s.hold < 0 || opening) this.choose(e, s, def, dist, back, !canAttack);
      if (s.intent === 'attack') {
        s.hold = 0;
        if (this.d.strikes.pick(e, dist, dy, s.nature.edge, s.rng)) {
          s.ready = false;
          s.view.pose = 'none';
          this.d.turn(e, yawToward(ux, uz), 1);
          if (this.rollFeint(s)) this.d.strikes.feint(e);
          this.d.startAttack(e);
          return 0;
        }
      }
    }
    return this.move(e, s, dt, dist, speed, ux, uz);
  }

  /** この 攻撃を フェイントに するか。続けて 2 回は しないので、本物の あとの くじは 多めに（ぜんぶで feint の わりあい） */
  private rollFeint(s: MindState): boolean {
    const share = TEMPER_TUNING[s.temper].feint;
    s.feinted = s.feintForce ?? (share > 0 && !s.feinted && s.rng() < share / (1 - share));
    s.feintForce = null;
    return s.feinted;
  }

  /** フェイントで やめた（chase.ts）: ぴょこぴょこを 始める。次の 攻撃までは ふつうの 間 */
  feinted(e: Ent): void {
    const s = this.state(e);
    s.feintLeft = T.feintSteps;
    s.thinkIn = 0;
    s.hold = 0;
    s.lastStep = this.d.f.steps;
    const cool = YOKAI_DEFS[e.kind].cooldownSteps!;
    e.cool = Math.round(between(s.rng, [cool.min, cool.max]));
    this.show(null, s, 'feint');
  }

  /** 相手を 見る: 動いて いるか・どちらを 向いて いるか。背中を 見せて いれば true */
  private look(s: MindState, dist: number, ux: number, uz: number): boolean {
    const { f, opts } = this.d;
    if (f.steps !== s.lastStep + 1 || s.who !== f.who) {
      // 攻撃・よろけの あと、ねらう 人が かわった: 見なおす
      s.tx = f.px;
      s.tz = f.pz;
      s.thinkIn = 0;
      s.hold = 0;
      s.ready = false;
      s.still = T.stillSteps;
      s.feintLeft = 0; // よろけた
      if (s.steps) s.steps.hop = 0; // 跳んで いた ステップの のこりは ふまない
    }
    s.lastStep = f.steps;
    s.who = f.who;
    const mx = f.px - s.tx;
    const mz = f.pz - s.tz;
    const m = Math.hypot(mx, mz);
    s.tx = f.px;
    s.tz = f.pz;
    if (m > T.movingPerStep && m < T.jumpCut) {
      s.still = 0;
      s.headX = mx / m;
      s.headZ = mz / m;
    } else s.still++;
    // 1P は 体の 向き。窓口の ない 2P は さいごに 動いた 向き
    const facing = f.who === 1 ? (opts.getPlayer() as Partial<PlayerState>).facingDeg : undefined;
    const hx = facing === undefined ? s.headX : Math.sin(facing * DEG);
    const hz = facing === undefined ? s.headZ : -Math.cos(facing * DEG);
    s.faceX = hx;
    s.faceZ = hz;
    if (hx === 0 && hz === 0) return false;
    // 相手から 妖怪への 向きは (-ux, -uz)
    return dist > 1e-6 && -(hx * ux + hz * uz) < Math.cos(T.backDeg * DEG);
  }

  /** だるまさんが ころんだ: 固まって いる 間 true */
  private frozen(e: Ent, s: MindState, def: YokaiMindDef, dist: number, back: boolean): boolean {
    const hurt = e.hp < s.lastHp;
    s.lastHp = e.hp;
    const z = def.freeze;
    if (!z) return false;
    if (back) {
      s.backSteps++;
      if (s.backSteps >= T.sneakSteps) s.sneaking = true;
      s.freezeWait = s.freezeLeft = 0;
      return false;
    }
    s.backSteps = 0;
    if (hurt || dist < z.minDistance || s.intent === 'flee' || s.trembleLeft > 0) {
      s.sneaking = false;
      s.freezeWait = s.freezeLeft = 0;
      return false;
    }
    if (s.freezeLeft > 0) {
      s.freezeLeft--;
      return s.freezeLeft > 0;
    }
    if (!s.sneaking) return false;
    if (++s.freezeWait < z.delaySteps) return false;
    s.sneaking = false;
    s.freezeWait = 0;
    s.freezeLeft = Math.round(between(s.rng, [z.minSteps, z.maxSteps]));
    return true;
  }

  /** にげる: 長さの 上限・じゅうぶん はなれた・もう 進めない なら おわって ふるえる */
  private fleeOver(e: Ent, s: MindState, dist: number): boolean {
    // 跳び始めたら さいごまで 跳ぶので、その ぶん 早く おわる
    const room = YOKAI_DEFS[e.kind].steps?.hopSteps ?? 0;
    if (s.fleeSteps < T.fleeMaxSteps - room && dist < T.fleeFarDistance && s.stuck === 0) return false;
    s.trembleLeft = Math.round(between(s.rng, [T.trembleMinSteps, T.trembleMaxSteps]));
    s.fleeSteps = 0;
    s.hold = 0;
    s.stuck = 0;
    s.intent = 'watch';
    s.gesture = false;
    return true;
  }

  // ---------------------------------------------------------------- 行動の くじ

  private choose(e: Ent, s: MindState, def: YokaiMindDef, dist: number, back: boolean, cooling: boolean): void {
    this.score(e, s, def, dist, back, cooling);
    const n = s.log.length;
    const banned = n >= T.maxRepeat && s.log.slice(-T.maxRepeat).every((i) => i === s.log[n - 1]) ? s.log[n - 1] : null;
    let sum = 0;
    let next: Intent = 'watch';
    for (const i of INTENTS) {
      const w = i === banned ? 0 : points[i];
      if (w <= 0) continue;
      sum += w;
      if (s.rng() * sum < w) next = i;
    }
    s.intent = next;
    s.log.push(next);
    if (s.log.length > LOG_MAX) s.log.shift();
    this.enter(s, next);
  }

  /** それぞれの 行動の 点（ようす × 性格）を points に 書く */
  private score(e: Ent, s: MindState, def: YokaiMindDef, dist: number, back: boolean, cooling: boolean): void {
    const c = T.score;
    const n = s.nature;
    const moving = s.still < T.stillSteps;
    points.attack = s.ready
      ? (c.attack + Math.min(c.maxWaitSeconds, s.waited / 60) * c.perWaitSecond) * n.attack * (moving ? n.onMoving : 1) * (back ? c.backAttack : 1)
      : 0;
    points.watch = (cooling ? c.watchCooling : c.watch) * n.watch;
    const gap = dist - def.keep * n.distance;
    const hold = YOKAI_DEFS[e.kind].approach?.hold ?? 0;
    points.approach =
      dist <= hold ? c.floor : Math.max(c.floor, Math.min(c.approachMax, c.approach + Math.max(0, gap) * c.approachPerBlock) * (back ? c.backApproach : 1) * (gap < 0 && cooling ? c.approachInside : 1));
    points.flee = dist > T.fleeFarDistance * 0.7 ? 0 : n.flee * ((dist < T.nearDistance ? c.fleeNear : 0) + (e.hp < e.maxHp * T.lowHp ? c.fleeLowHp : 0));
  }

  private enter(s: MindState, next: Intent): void {
    s.gesture = false;
    switch (next) {
      case 'attack':
        break;
      case 'watch':
        s.hold = between(s.rng, T.hold.watch);
        s.gesture = s.rng() < TEMPER_TUNING[s.temper].gesture;
        if (s.rng() < T.turnSideChance) s.side = s.side === 1 ? -1 : 1;
        break;
      case 'approach':
        s.hold = between(s.rng, T.hold.approach);
        break;
      case 'flee':
        s.hold = Infinity; // おわりは fleeOver が きめる
        s.fleeSteps = 0;
        s.stuck = 0;
        break;
      default: {
        const unreachable: never = next;
        throw new Error(`mind: 知らない 行動 ${String(unreachable)}`);
      }
    }
    s.stride = between(s.rng, T.watchStride);
    s.zigzag = (s.rng() * 2 - 1) * T.zigzagDeg * DEG;
  }

  // ---------------------------------------------------------------- 体を 動かす

  /** 行きたい 向きと 1 歩の 長さを wish に 書く */
  private plan(e: Ent, s: MindState, dist: number, ux: number, uz: number, max: number): void {
    const def = YOKAI_DEFS[e.kind];
    wish.length = 0;
    wish.x = ux;
    wish.z = uz;
    switch (s.intent) {
      case 'attack':
      case 'approach': {
        const room = dist - (def.approach?.hold ?? 0);
        const side = s.intent === 'approach' ? this.flankSide(s, ux, uz) : 0;
        if (side !== 0) {
          this.sideways(s, room > 0.2 ? T.flankRadial : 0, side, ux, uz);
          wish.length = max;
          return;
        }
        if (room < 0.2) return;
        // 近くでは まっすぐ、遠くでは ななめに
        const a = room > max ? s.zigzag : 0;
        wish.x = ux * Math.cos(a) - uz * Math.sin(a);
        wish.z = ux * Math.sin(a) + uz * Math.cos(a);
        wish.length = Math.min(max, room);
        return;
      }
      case 'watch': {
        if (s.gesture) return;
        const r = Math.max(-1, Math.min(1, (dist - def.mind!.keep * s.nature.distance) / T.keepSlack)); // ＋ = 遠い
        const side = this.flankSide(s, ux, uz);
        if (side !== 0) {
          this.sideways(s, Math.max(-T.flankRadial, Math.min(T.flankRadial, r)), side, ux, uz);
          wish.length = max;
          return;
        }
        this.sideways(s, r, s.side, ux, uz);
        wish.length = max * Math.max(s.stride, Math.abs(r));
        return;
      }
      case 'flee': {
        const c = Math.cos(s.zigzag);
        const q = Math.sin(s.zigzag);
        wish.x = -ux * c + uz * q;
        wish.z = -ux * q - uz * c;
        wish.length = max;
        return;
      }
      default: {
        const unreachable: never = s.intent;
        throw new Error(`mind: 知らない 行動 ${String(unreachable)}`);
      }
    }
  }

  /** 相手への 向き (ux, uz) を r、横（side）を のこり、で 行きたい 向きに する */
  private sideways(s: MindState, r: number, side: 1 | -1, ux: number, uz: number): void {
    const t = Math.sqrt(1 - r * r) * side;
    wish.x = ux * r - uz * t;
    wish.z = uz * r + ux * t;
    s.side = side;
  }

  /** 背中がわへ 回る 横の 向き。回りこまない 性格・相手の 向きが わからない・もう うしろ なら 0 */
  private flankSide(s: MindState, ux: number, uz: number): 1 | -1 | 0 {
    if (!TEMPER_TUNING[s.temper].flank || (s.faceX === 0 && s.faceZ === 0)) return 0;
    if (ux * s.faceX + uz * s.faceZ > Math.cos(T.flankDoneDeg * DEG)) return 0;
    const turn = uz * s.faceX - ux * s.faceZ;
    // まっすぐ 正面では 今の 向きの まま（左右に ふるえない）
    return Math.abs(turn) < 0.1 ? s.side : turn > 0 ? 1 : -1;
  }

  private move(e: Ent, s: MindState, dt: number, dist: number, speed: number, ux: number, uz: number): number {
    const def = YOKAI_DEFS[e.kind];
    const { steps } = def;
    const mul = speed / YOKAI_STATS[e.kind].speed; // 二つ名・水の 中
    this.plan(e, s, dist, ux, uz, (steps?.distance ?? 1) * mul);
    let moved: number;
    let want: boolean;
    if (steps && s.steps) {
      this.d.turn(e, yawToward(ux, uz), dt); // 横・うしろへ ふんでも 相手を 見た まま
      want = s.steps.hop > 0 || (s.steps.beat + 1 >= steps.periodSteps && wish.length > 0);
      moved = stepTick(e, steps, s.steps, wish, this.d.mover);
    } else {
      want = wish.length > 0;
      if (want) moved = this.d.advance(e, wish.x, wish.z, speed, dt);
      else {
        this.d.turn(e, yawToward(ux, uz), dt);
        moved = 0;
      }
    }
    this.blocked(e, s, want, moved);
    this.show(e, s, s.intent === 'watch' && s.gesture && moved === 0 ? 'gesture' : 'none');
    return moved;
  }

  /** ふさがって いる: 様子見は 反対まわり、近づけない ままなら あきらめる（にげる ときは fleeOver が 見る） */
  private blocked(e: Ent, s: MindState, want: boolean, moved: number): void {
    if (!want) return;
    if (moved > 1e-5) {
      s.stuck = 0;
      return;
    }
    const steps = YOKAI_DEFS[e.kind].steps;
    if (s.intent === 'watch' && s.stuck % (steps?.hopSteps ?? T.thinkSteps) === 0) s.side = s.side === 1 ? -1 : 1;
    s.stuck++;
    // ステップの 妖怪は 跳んで いる 間だけ 数えるので、その わりあいで 短く する
    const limit = steps ? (T.stuckSteps * steps.hopSteps) / steps.periodSteps : T.stuckSteps;
    if (s.intent !== 'approach' || s.stuck < limit) return;
    s.stuck = 0;
    this.d.lose(e);
  }

  private stand(s: MindState, pose: MindView['pose']): number {
    if (s.steps) s.steps.beat++;
    this.show(null, s, pose);
    return 0;
  }

  /** 形に 見せる ようすを 書く */
  private show(e: Ent | null, s: MindState, pose: MindView['pose']): void {
    const v = s.view;
    v.live = 2;
    v.poseSteps = v.pose === pose ? v.poseSteps + 1 : 0;
    v.pose = pose;
    const def = e && YOKAI_DEFS[e.kind].steps;
    if (!e || !def || !s.steps) {
      v.hop = -1;
      v.crouch = 0;
      v.landed++;
      return;
    }
    const hop = hopProgress(def, s.steps);
    if (hop < 0) v.landed = v.hop >= 0 ? 0 : v.landed + 1;
    v.hop = hop;
    v.crouch = crouchProgress(def, s.steps, wish.length > 0);
    const sin = Math.sin(e.yaw);
    const cos = Math.cos(e.yaw);
    v.leanF = s.steps.dirX * sin - s.steps.dirZ * cos;
    v.leanR = s.steps.dirX * cos + s.steps.dirZ * sin;
  }

  /** わざの エフェクトの 列（画面が 読んだら clear する） */
  get strikeFx(): StrikeFxQueue {
    return this.d.strikes.fx;
  }

  // ---------------------------------------------------------------- 窓口（テスト・動画）

  private find(id: number): Ent | null {
    const e = this.d.f.ents.find((q) => q.id === id);
    return e && !e.remove && YOKAI_DEFS[e.kind].mind ? e : null;
  }

  /** 性格を 決める（テスト・動画用） */
  forceTemper(id: number, temper: Temper): boolean {
    const e = this.find(id);
    if (!e) return false;
    this.setTemper(this.state(e), temper);
    return true;
  }

  /** 次の 攻撃を フェイント／本物に 決める（テスト・動画用） */
  forceFeint(id: number, feint: boolean): boolean {
    const e = this.find(id);
    if (!e) return false;
    this.state(e).feintForce = feint;
    return true;
  }

  /** 次の わざを 決める（テスト・動画用。距離や 道の きまりは そのまま） */
  forceStrike(id: number, name: string): boolean {
    const e = this.find(id);
    return e !== null && this.d.strikes.force(e, name);
  }

  /** 1 体の 心の 中身（心の ない 妖怪・いない id は null） */
  info(id: number) {
    const e = this.find(id);
    if (!e) return null;
    const s = this.state(e);
    return {
      temper: s.temper,
      nature: { ...s.nature },
      intent: s.intent,
      log: [...s.log],
      frozen: s.freezeLeft > 0 && s.view.pose === 'frozen',
      trembling: s.trembleLeft > 0 || s.view.pose === 'tremble',
      feinting: s.feintLeft > 0,
      cool: e.cool,
      ...this.d.strikes.info(e),
    };
  }
}
