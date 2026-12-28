import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { Rng } from '../../world/gen/random';
import { YOKAI_STATS } from '../stats';
import { CIRCLE_TUNING as T } from './circleTuning';
import { advanceDash, dashOf, type DashState } from './dash';
import { DEG, type Ent, type YokaiField } from './entity';
import { angleDiff, yawToward } from './geometry';
import { SENSE } from './senseTuning';
import type { YokaiMover } from './mover';

/** 合図・間の ふりむきは ふつうの 向きかえの この 倍の 速さ */
const AIM_TURN_MUL = 2;

interface CirclerDeps {
  f: YokaiField;
  mover: Pick<YokaiMover, 'walk' | 'straight'>;
  rng: Rng;
  turn: (e: Ent, want: number, dt: number) => void;
  startAttack: (e: Ent) => void;
}

/**
 * 回りこみの 係（NOPPERA-1 §4.3）: 近づく → まわる → とびこむ → （攻撃と 隙）→ はなれる → まわる。
 * まわれない ときは 反対まわり → まっすぐ。見つける・見失う は chase.ts の まま。
 */
export class YokaiCircler {
  constructor(private readonly d: CirclerDeps) {}

  /** 追いかけ始め: はじめから（気づかない 時間は のこす） */
  begin(e: Ent): void {
    // 気づいた 場所を「さいごに 見た 場所」に（すぐ 見失っても その 方へ さがしに いく）
    e.lastSeenX = this.d.f.px;
    e.lastSeenZ = this.d.f.pz;
    e.circle = {
      phase: 'approach',
      side: this.d.rng() < 0.5 ? 1 : -1,
      swept: 0,
      goal: 0,
      steps: 0,
      flipped: false,
      winSteps: 0,
      winWant: 0,
      winGot: 0,
      attacked: false,
      giveFrom: 0,
      lastStep: -1,
      backStuck: 0,
      ignoreUntil: e.circle?.ignoreUntil ?? 0,
    };
  }

  /** 追いかけ中の 1 ステップ。進んだ 距離を 返す。-1 = あきらめる */
  tick(e: Ent, dt: number, dist: number, dy: number, speed: number, canAttack: boolean): number {
    const { f } = this.d;
    if (!e.circle) this.begin(e);
    const c = e.circle!;
    // 気づいた時・隙が おわった時・よろけが おわった時（= 前の ステップに ここへ 来て いない）から 数える
    if (f.steps !== c.lastStep + 1) c.giveFrom = f.steps;
    c.lastStep = f.steps;
    if (f.steps - c.giveFrom >= T.giveUpSteps) {
      c.ignoreUntil = f.steps + T.ignoreSteps;
      // とどかない 相手の 真下へ つっこまない（柱の 下からは 見えなく なる）。その場で あきらめる
      e.lastSeenX = e.x;
      e.lastSeenZ = e.z;
      return -1;
    }
    if (c.attacked) {
      c.attacked = false;
      c.side = c.side === 1 ? -1 : 1; // 前と 反対まわり
      this.enter(e, 'leave');
    }
    const reachable = Math.abs(dy) <= T.reachDy;
    const ready = canAttack && reachable;
    this.next(e, dist, ready, reachable);
    return this.move(e, dt, dist, speed, ready);
  }

  /**
   * 攻撃中の 1 ステップ（ダッシュの わざだけ 動く）: 走りながら 合図 → 曲がる ダッシュ → 間（ふりむき・とびのき・ねらう）→ … → ころがる。
   * down = ねらって いる 人が たおれて いる
   */
  attackTick(e: Ent, dt: number, down: boolean): void {
    const s = dashOf(e.kind);
    const d = e.dash;
    if (!s || !d) return;
    const { f, mover } = this.d;
    const dx = f.px - e.x;
    const dz = f.pz - e.z;
    const dist = Math.hypot(dx, dz);
    advanceDash(e.kind, s, d, !down && dist <= SENSE.kinds[e.kind].giveUp);
    const toward = yawToward(dx, dz);
    switch (d.part) {
      case 'cue':
        this.d.turn(e, toward, dt * AIM_TURN_MUL);
        mover.walk(e, Math.sin(e.yaw), -Math.cos(e.yaw), YOKAI_STATS[e.kind].speed * dt);
        break;
      case 'dash':
        this.curve(e, d, toward, s.curveDegPerSec * DEG * dt);
        mover.straight(e, Math.sin(e.yaw), -Math.cos(e.yaw), s.distance / s.dashSteps); // 壁・段差・水・深い 落差の 手前は 進まない
        break;
      case 'gap':
        this.d.turn(e, toward, dt * AIM_TURN_MUL);
        if (d.step <= s.hopSteps && dist < s.hopDistance && dist > 1e-6) mover.walk(e, -dx / dist, -dz / dist, Math.min(YOKAI_STATS[e.kind].speed * dt, s.hopDistance - dist));
        break;
      case 'roll':
        mover.straight(e, Math.sin(e.yaw), -Math.cos(e.yaw), s.rollDistance / s.rollSteps);
        break;
      case 'recover':
      case 'stop':
        break;
      default: {
        const unreachable: never = d.part;
        throw new Error(`circle: 知らない 区間 ${String(unreachable)}`);
      }
    }
  }

  /** ダッシュ中の 曲がり: プレイヤーが 真横より 後ろに なったら もう 曲がらない */
  private curve(e: Ent, d: DashState, toward: number, max: number): void {
    const { f } = this.d;
    if (d.passed) return;
    if (Math.sin(e.yaw) * (f.px - e.x) - Math.cos(e.yaw) * (f.pz - e.z) < 0) {
      d.passed = true;
      return;
    }
    const diff = angleDiff(e.yaw, toward);
    e.yaw += Math.max(-max, Math.min(max, diff));
  }

  /** 段を うつす */
  private next(e: Ent, dist: number, ready: boolean, reachable: boolean): void {
    const c = e.circle!;
    c.steps++;
    switch (c.phase) {
      case 'approach':
        if (dist <= T.enterDistance) this.enterCircle(e);
        break;
      case 'circle':
        if (dist > T.leaveDistance) this.enter(e, 'approach');
        else if (ready && (c.swept >= c.goal || c.steps > T.orbitMaxSteps)) this.enter(e, 'pounce');
        break;
      case 'pounce':
        if (!reachable || c.steps > T.pounceMaxSteps) this.enterCircle(e);
        break;
      case 'leave':
        if (dist > T.leaveDistance) this.enter(e, 'approach');
        else if (dist >= T.ringRadius - T.ringSlack || c.steps > T.leaveMaxSteps) this.enterCircle(e);
        break;
      case 'straight':
        if (c.steps <= T.straightSteps) break;
        if (dist <= T.enterDistance) this.enterCircle(e);
        else this.enter(e, 'approach');
        break;
      default: {
        const unreachable: never = c.phase;
        throw new Error(`circle: 知らない段 ${String(unreachable)}`);
      }
    }
  }

  /** その 段の 動き */
  private move(e: Ent, dt: number, dist: number, speed: number, ready: boolean): number {
    const { f } = this.d;
    const c = e.circle!;
    const ux = dist > 1e-6 ? (f.px - e.x) / dist : 0;
    const uz = dist > 1e-6 ? (f.pz - e.z) / dist : -1;
    switch (c.phase) {
      case 'approach': {
        const a = -c.side * T.approachAngleDeg * DEG; // まわる 向きと そろえる
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        return this.go(e, ux * cos - uz * sin, ux * sin + uz * cos, speed, dt);
      }
      case 'circle':
        return this.orbit(e, dt, dist, speed);
      case 'leave':
        // そとへ ななめ（新しい まわる 向き）
        return this.go(e, (uz * c.side - ux) * Math.SQRT1_2, (-ux * c.side - uz) * Math.SQRT1_2, speed, dt);
      case 'pounce':
      case 'straight': {
        const reach = YOKAI_STATS[e.kind].reach;
        if (dist > reach) return this.go(e, ux, uz, speed, dt);
        // 近すぎる（かぜきり）: 回りこみながら はなれる。backStuckSteps の 間 はなれられなければ その場で 始める
        if (dist < (YOKAI_DEFS[e.kind].circle?.attackRangeMin ?? 0) && c.backStuck < T.backStuckSteps) {
          const moved = this.go(e, (uz * c.side - ux) * Math.SQRT1_2, (-ux * c.side - uz) * Math.SQRT1_2, speed, dt);
          const away = Math.hypot(f.px - e.x, f.pz - e.z) - dist;
          c.backStuck = away < speed * dt * T.backStuckRate ? c.backStuck + 1 : 0;
          return moved;
        }
        if (ready) {
          this.d.turn(e, yawToward(ux, uz), 1);
          this.d.startAttack(e);
        } else this.d.turn(e, yawToward(ux, uz), dt);
        return 0;
      }
      default: {
        const unreachable: never = c.phase;
        throw new Error(`circle: 知らない段 ${String(unreachable)}`);
      }
    }
  }

  private enter(e: Ent, phase: 'approach' | 'pounce' | 'leave' | 'straight'): void {
    const c = e.circle!;
    c.phase = phase;
    c.steps = 0;
    c.backStuck = 0;
  }

  private enterCircle(e: Ent): void {
    const c = e.circle!;
    c.phase = 'circle';
    c.steps = 0;
    c.swept = 0;
    c.goal = T.sweepMinDeg + this.d.rng() * (T.sweepMaxDeg - T.sweepMinDeg);
    c.flipped = false;
    c.winSteps = c.winWant = c.winGot = 0;
  }

  /** (dirx, dirz) の 方を 向いて 進む */
  private go(e: Ent, dirx: number, dirz: number, speed: number, dt: number): number {
    this.d.turn(e, yawToward(dirx, dirz), dt);
    return this.d.mover.walk(e, dirx, dirz, speed * dt);
  }

  /** プレイヤー（いまの 場所）を まん中に して 輪を 走る。ふさがったら 反対まわり、それも だめなら まっすぐ */
  private orbit(e: Ent, dt: number, dist: number, speed: number): number {
    const { f } = this.d;
    const c = e.circle!;
    if (!(speed > 0)) return 0;
    const before = Math.atan2(e.z - f.pz, e.x - f.px);
    const rx = Math.cos(before);
    const rz = Math.sin(before);
    const max = speed * T.ringPullRate;
    const vr = Math.max(-max, Math.min(max, (T.ringRadius - dist) * T.ringPullPerSec)); // そと向きが ＋
    const vt = Math.sqrt(speed * speed - vr * vr);
    const moved = this.go(e, (rx * vr - rz * c.side * vt) / speed, (rz * vr + rx * c.side * vt) / speed, speed, dt);
    const turned = angleDiff(before, Math.atan2(e.z - f.pz, e.x - f.px)) * c.side;
    c.swept = Math.max(0, c.swept + turned / DEG);
    c.winSteps++;
    c.winWant += vt * dt;
    c.winGot += turned * dist;
    if (c.winSteps >= T.blockedSteps) {
      if (c.winGot < c.winWant * T.blockedRate) {
        if (c.flipped) this.enter(e, 'straight');
        else {
          c.flipped = true;
          c.side = c.side === 1 ? -1 : 1;
        }
      }
      c.winSteps = c.winWant = c.winGot = 0;
    }
    return moved;
  }
}
