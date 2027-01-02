import type { ItemId, PlayerCombat, VoxelWorld } from '../../contracts';
import { NINJA_GEAR } from '../../craft/config';
import type { Rng } from '../../world/gen/random';
import type { Rokurokubi } from '../models/rokurokubi';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { YOKAI_STATS } from '../stats';
import { KIND_TRAITS, isCircler, isMover, isSoarer } from '../traits';
import { syncTransform } from './body';
import { YokaiCircler } from './circle';
import { dashCount, dashInfoOf, dashOf, newDash, type DashPosed } from './dash';
import { AI_CONST, KIND_AI, type YokaiConfig } from './config';
import { DEG, type Ent, type YokaiField } from './entity';
import type { YokaiEvents } from './events';
import { angleDiff, toLocalXZ, yawToward } from './geometry';
import type { YokaiManagerOptions } from './managerTypes';
import type { YokaiFall } from './fall';
import type { YokaiMoves } from './moves';
import type { YokaiMover } from './mover';
import { findNeckRoute, type P3 } from './neckRoute';
import { SENSE, type KindSense } from './senseTuning';
import { canSee } from './sight';
import { SOAR_TUNING } from './soarTuning';
import { YUKI_TUNING } from './yukiTuning';

const tmp = { x: 0, z: 0 };

interface ChaseDeps {
  world: Pick<VoxelWorld, 'isSolid'>;
  f: YokaiField;
  combat: Pick<PlayerCombat, 'dead'>;
  config: Pick<YokaiConfig, 'yokaiWander'>;
  events: Pick<YokaiEvents, 'emit' | 'tick'>;
  /** armor（1P の そうび）・partner（2P の そうび）を 呼ぶときに 読む */
  opts: Pick<YokaiManagerOptions, 'armor' | 'partner'>;
  rng: Rng;
  /** 回りこみの 右左・角度の 乱数（うろうろの 列を ずらさない） */
  circleRng: Rng;
  mover: Pick<YokaiMover, 'walk' | 'straight'>;
  fall: Pick<YokaiFall, 'speedOf'>;
  /** わざの 表を 持つ 妖怪の えらび方 */
  moves: Pick<YokaiMoves, 'pick' | 'start' | 'canFreeze'>;
}

/**
 * 追いかけと向きの係: うろうろ・気づく・追いかける・あきらめる・さがす、向きを変える、攻撃を始める。
 * 毎ステップ 1 体ずつ think を呼ぶ。
 */
export class YokaiChaser {
  private readonly neckFrom: P3 = { x: 0, y: 0, z: 0 };
  private readonly neckTo: P3 = { x: 0, y: 0, z: 0 };
  private neckCorners: P3[] = [];

  /** 見通し用。毎回 新しい 関数を 作らない */
  private readonly isSolid = (x: number, y: number, z: number): boolean => this.d.world.isSolid(x, y, z);

  private readonly circler: YokaiCircler;

  constructor(private readonly d: ChaseDeps) {
    this.circler = new YokaiCircler({
      f: d.f,
      mover: d.mover,
      rng: d.circleRng,
      turn: (e, want, dt) => this.turn(e, want, dt),
      startAttack: (e) => this.startAttack(e),
    });
  }

  setMotion(e: Ent, m: 'wait' | 'move'): void {
    if (e.motion === m || e.state === 'attack') return;
    e.motion = m;
    e.model.setMotion(m);
  }

  think(e: Ent, dt: number): void {
    const { f, combat } = this.d;
    e.age++;
    if (e.state !== 'attack' && e.cool > 0) e.cool--;
    const dx = f.px - e.x;
    const dz = f.pz - e.z;
    const dist = Math.hypot(dx, dz);
    const dy = f.py - e.y;
    const targetable = !combat.dead();
    const speed = this.d.fall.speedOf(e);
    let moved = 0;

    // 感知の 表（senseTuning.ts）。忍び装束を 着て いると「気づく」距離だけ 半分（防具の マスを 見るのは 距離が 近い ときだけ・1 回）
    const sense = SENSE.kinds[e.kind];

    switch (e.state) {
      case 'attack':
        if (isCircler(e.kind)) this.circler.attackTick(e, dt, combat.dead());
        return;
      case 'idle':
      case 'wander': {
        if (this.notices(e, sense, targetable, dy, dist)) {
          this.enterChase(e, dist);
          break;
        }
        moved = this.wanderTick(e, dt, speed);
        break;
      }
      case 'search': {
        if (this.notices(e, sense, targetable, dy, dist)) {
          this.enterChase(e, dist);
          break;
        }
        e.searchSteps++;
        const sdx = e.lastSeenX - e.x;
        const sdz = e.lastSeenZ - e.z;
        const sd = Math.hypot(sdx, sdz);
        if (sd < 0.7 || e.searchSteps >= AI_CONST.searchTicks) {
          this.toRest(e);
          break;
        }
        moved = this.moveToward(e, sdx / sd, sdz / sd, speed, dt);
        break;
      }
      default: {
        // chase / retreat
        moved = this.chaseTick(e, dt, dist, dy, targetable);
        break;
      }
    }
    this.setMotion(e, moved > 1e-5 ? 'move' : 'wait');
  }

  /** プレイヤーに 気づくか（高さの差・距離。忍び装束なら 距離が 半分）。maxDy = 高さの 差の 上限（空を 飛ぶ 妖怪は 大きい） */
  notices(e: Ent, sense: KindSense, targetable: boolean, dy: number, dist: number, maxDy: number = SENSE.sightDy): boolean {
    if (!targetable || this.rider(this.d.f.who) || Math.abs(dy) > maxDy || dist > sense.sight) return false;
    if (e.circle && this.d.f.steps < e.circle.ignoreUntil) return false; // とどかなくて あきらめた すぐあと（NOPPERA-1）
    if (sense.shinobi && dist > sense.sight * SENSE.shinobiSightMul && this.targetBody() === NINJA_GEAR.body) return false;
    return this.sees(e);
  }

  /** MOMEN-1: 一反木綿に 乗って いる 人 */
  private rider(who: 1 | 2): boolean {
    return (who === 2 ? this.d.f.riding2 : this.d.f.riding1) === true;
  }

  /** いま ねらっている 人（f.px…）が e から 見えるか（SIGHT-1。あいだに 固いブロックが ない） */
  private sees(e: Ent): boolean {
    const { f } = this.d;
    return canSee(this.isSolid, e.x, e.y, e.z, e.dims.height, f.px, f.py, f.pz);
  }

  /** 人 p に 気づける か（距離・高さ・見通し。忍び装束は 見ない）。2 人の ときの ねらい えらびで 使う */
  noticeable(e: Ent, p: { x: number; y: number; z: number }): boolean {
    const maxDy = isSoarer(e.kind) ? SOAR_TUNING.noticeDy : SENSE.sightDy;
    if (this.rider(p === this.d.f.p2 ? 2 : 1)) return false;
    if (Math.abs(p.y - e.y) > maxDy || Math.hypot(p.x - e.x, p.z - e.z) > SENSE.kinds[e.kind].sight) return false;
    return canSee(this.isSolid, e.x, e.y, e.z, e.dims.height, p.x, p.y, p.z);
  }

  /** いま ねらっている 人（f.who）の からだの そうび。2P は 2P の そうび（窓口が なければ はだか。1P の 物に 代えない） */
  private targetBody(): ItemId | null {
    const { opts, f } = this.d;
    const armor = f.who === 2 ? opts.partner?.()?.armor : opts.armor;
    return armor?.equipped('body') ?? null;
  }

  private toRest(e: Ent): void {
    e.state = 'idle';
    e.wandering = false;
    e.wanderLeft = AI_CONST.wanderRest[0] + Math.floor(this.d.rng() * (AI_CONST.wanderRest[1] - AI_CONST.wanderRest[0]));
  }

  private enterChase(e: Ent, dist: number): void {
    e.state = 'chase';
    e.unseenSteps = 0;
    e.bestDist = dist;
    e.lastProgress = this.d.f.steps;
    if (KIND_TRAITS[e.kind].circles) this.circler.begin(e);
  }

  private wanderTick(e: Ent, dt: number, speed: number): number {
    if (!this.d.config.yokaiWander) {
      e.state = 'idle';
      return 0;
    }
    e.wanderLeft--;
    if (e.wanderLeft <= 0) {
      if (e.wandering) {
        this.toRest(e);
      } else {
        e.wandering = true;
        e.state = 'wander';
        e.wanderYaw = this.d.rng() * Math.PI * 2;
        e.wanderLeft = AI_CONST.wanderWalk[0] + Math.floor(this.d.rng() * (AI_CONST.wanderWalk[1] - AI_CONST.wanderWalk[0]));
      }
    }
    if (!e.wandering) {
      e.state = 'idle';
      return 0;
    }
    const m = this.moveToward(e, Math.sin(e.wanderYaw), -Math.cos(e.wanderYaw), speed * AI_CONST.wanderSpeedRate, dt);
    if (m < 1e-6) {
      // 行けない: 向きを変えて休む
      this.toRest(e);
    }
    return m;
  }

  /** 向きをゆっくり変えながら、(dirx, dirz) の方へ進む。向いている方へしか進まない妖怪（ぬりかべ）は 向きがそろうまで 進まない。進んだ距離を返す */
  private moveToward(e: Ent, dirx: number, dirz: number, speed: number, dt: number): number {
    const want = yawToward(dirx, dirz);
    this.turn(e, want, dt);
    if (KIND_TRAITS[e.kind].walksFacing) {
      if (Math.abs(angleDiff(e.yaw, want)) > 30 * DEG) return 0;
      return this.d.mover.walk(e, Math.sin(e.yaw), -Math.cos(e.yaw), speed * dt);
    }
    return this.d.mover.walk(e, dirx, dirz, speed * dt);
  }

  private turn(e: Ent, want: number, dt: number): void {
    const maxTurn = KIND_AI[e.kind].turnDegPerSec * DEG * dt;
    const d = angleDiff(e.yaw, want);
    e.yaw += Math.abs(d) <= maxTurn ? d : Math.sign(d) * maxTurn;
  }

  private chaseTick(e: Ent, dt: number, dist: number, dy: number, targetable: boolean): number {
    const { f, mover } = this.d;
    if (!targetable || dist > SENSE.kinds[e.kind].giveUp || Math.abs(dy) > SENSE.sightDy * SENSE.giveUpDyMul) {
      this.lose(e);
      return 0;
    }
    // SIGHT-1: 見えている あいだだけ「さいごに見た場所」を 更新。見えない が 続いたら さがす
    const seen = this.sees(e);
    if (seen) {
      e.unseenSteps = 0;
      e.lastSeenX = f.px;
      e.lastSeenZ = f.pz;
    } else if (++e.unseenSteps >= SENSE.loseSightSteps) {
      this.lose(e);
      return 0;
    }
    const speed = this.d.fall.speedOf(e);
    const ux = dist > 1e-6 ? (f.px - e.x) / dist : 0;
    const uz = dist > 1e-6 ? (f.pz - e.z) / dist : -1;
    const canAttack = seen && e.cool <= 0 && e.age >= AI_CONST.noAttackTicks && f.steps >= e.graceUntil && e.stone < AI_CONST.stoneNoAttack;
    // 回りこむ 妖怪は circle.ts が 動かす（下の「3 秒 近づけなければ あきらめる」は 使わない。まわる 間は 近づかないため）
    if (isCircler(e.kind)) {
      const m = this.circler.tick(e, dt, dist, dy, speed, canAttack);
      if (m < 0) this.lose(e);
      return Math.max(0, m);
    }
    // 空を 飛ぶ 妖怪は ここに 来ない（YokaiManager が ai/soar.ts に まかせる）
    if (isSoarer(e.kind)) return 0;
    let moved = 0;
    let hold = 0;
    if (isMover(e.kind) && YOKAI_DEFS[e.kind].moves!.breath) {
      hold = YUKI_TUNING.standAt;
      const m = this.keepAway(e, dist, dy, speed, dt, canAttack, ux, uz);
      if (m === null) return 0;
      moved = m;
    } else if (isMover(e.kind)) {
      // わざを 持つ 妖怪: 杖か 雪玉が とどけば 始め、とどかなければ まっすぐ 近づく（moves.ts）
      hold = 1.5;
      const move = canAttack ? this.d.moves.pick(e, dist, dy) : null;
      if (move) {
        this.turn(e, yawToward(ux, uz), 1);
        this.d.moves.start(e, move);
        return 0;
      }
      if (dist > hold) moved = this.moveToward(e, ux, uz, speed, dt);
      else this.turn(e, yawToward(ux, uz), dt);
    } else switch (e.kind) {
      case 'karakasa': {
        hold = 1.5;
        if (canAttack && dist <= YOKAI_STATS.karakasa.reach + AI_CONST.attackPad && Math.abs(dy) <= 2.5 + AI_CONST.attackPadY) {
          this.turn(e, yawToward(ux, uz), 1);
          this.startAttack(e);
          return 0;
        }
        if (dist > hold) moved = this.moveToward(e, ux, uz, speed, dt);
        else this.turn(e, yawToward(ux, uz), dt);
        break;
      }
      case 'chochin': {
        hold = 4.3;
        if (e.state === 'retreat' ? dist < 4 : dist < 3) {
          e.state = 'retreat';
          this.turn(e, yawToward(ux, uz), dt);
          moved = mover.walk(e, -ux, -uz, speed * dt);
          return moved;
        }
        e.state = 'chase';
        if (canAttack && dist >= 4 && dist <= YOKAI_STATS.chochin.reach) {
          this.turn(e, yawToward(ux, uz), 1);
          this.startAttack(e);
          return 0;
        }
        if (dist > hold) moved = this.moveToward(e, ux, uz, speed, dt);
        else this.turn(e, yawToward(ux, uz), dt);
        break;
      }
      case 'nurikabe': {
        hold = 2.2;
        // 前 3・はば 2.6 の中にいるときだけ
        toLocalXZ(f.px - e.x, f.pz - e.z, e.yaw, tmp);
        const fwd = -tmp.z;
        if (canAttack && fwd > 0 && fwd <= YOKAI_STATS.nurikabe.reach && Math.abs(tmp.x) <= 1.3 + AI_CONST.attackPad && Math.abs(dy) <= 2.5 + AI_CONST.attackPadY) {
          this.startAttack(e);
          return 0;
        }
        if (dist > hold) moved = this.moveToward(e, ux, uz, speed, dt);
        else this.turn(e, yawToward(ux, uz), dt);
        break;
      }
      case 'rokurokubi': {
        // ろくろくび
        hold = 5.5;
        if (dist < 2) {
          e.state = 'retreat';
          this.turn(e, yawToward(ux, uz), dt);
          moved = mover.walk(e, -ux, -uz, speed * dt);
          return moved;
        }
        e.state = 'chase';
        if (canAttack && dist <= YOKAI_STATS.rokurokubi.reach && this.planNeck(e)) {
          this.turn(e, yawToward(ux, uz), 1);
          this.startAttack(e);
          return 0;
        }
        if (dist > hold) moved = this.moveToward(e, ux, uz, speed, dt);
        else this.turn(e, yawToward(ux, uz), dt);
        break;
      }
      case 'tako_hachimaki':
        // およぐ 妖怪は ここに 来ない（YokaiManager が ai/swim.ts に まかせる）
        return 0;
      default: {
        const unreachable: never = e.kind;
        throw new Error(`chaseTick: 知らない妖怪 ${String(unreachable)}`);
      }
    }
    // 3 秒間 0.5 も近づけなかったらあきらめる（近づきたいとき だけ数える）
    if (dist > hold + 0.5) {
      if (dist < e.bestDist - AI_CONST.progressDist) {
        e.bestDist = dist;
        e.lastProgress = f.steps;
      } else if (f.steps - e.lastProgress >= AI_CONST.progressTicks) {
        this.lose(e);
        return 0;
      }
    } else {
      e.bestDist = dist;
      e.lastProgress = f.steps;
    }
    return moved;
  }

  /**
   * ゆきおんな（YUKI-1 §4.3）: 4 より 近いと（下がりはじめたら 5 まで）こちらを 向いた まま 下がる。下がる 間は 輪だけ 使う。
   * 下がれない ときは その場で わざを えらぶ。遠ければ 5 まで 近づく。わざを 始めたら null（ほかは 進んだ 距離）
   */
  private keepAway(e: Ent, dist: number, dy: number, speed: number, dt: number, canAttack: boolean, ux: number, uz: number): number | null {
    const { moves, mover } = this.d;
    if (dist < YUKI_TUNING.retreatBelow || (e.state === 'retreat' && dist < YUKI_TUNING.standAt)) {
      this.turn(e, yawToward(ux, uz), dt);
      if (!(canAttack && moves.canFreeze(e, dist, dy))) {
        e.state = 'retreat';
        const walked = mover.walk(e, -ux, -uz, speed * dt);
        if (walked > 1e-5) return walked;
      }
    }
    e.state = 'chase';
    const move = canAttack ? moves.pick(e, dist, dy) : null;
    if (move) {
      this.turn(e, yawToward(ux, uz), 1);
      moves.start(e, move);
      return null;
    }
    if (dist > YUKI_TUNING.standAt) return this.moveToward(e, ux, uz, speed, dt);
    this.turn(e, yawToward(ux, uz), dt);
    return 0;
  }

  private lose(e: Ent): void {
    e.state = 'search';
    e.searchSteps = 0;
    this.setMotion(e, 'wait');
  }

  /** 攻撃を始める（ねらう所を渡し、model に攻撃させ、はじまりの出来事を配る） */
  startAttack(e: Ent): void {
    // ねらう所（プレイヤーの足もと）を、妖怪から見た位置で渡す
    this.setAim(e);
    if (KIND_TRAITS[e.kind].longNeck) this.sendNeckRoute(e);
    this.setMotion(e, 'wait');
    e.state = 'attack';
    e.attackSteps = 0;
    if (e.circle) e.circle.attacked = true;
    const s = dashOf(e.kind);
    e.dash = s ? newDash(e.kind, s, dashCount(this.d.circleRng, s)) : null;
    (e.model as Partial<DashPosed>).setDash?.(dashInfoOf(e));
    syncTransform(e);
    e.model.attack();
    this.d.events.emit({ type: 'attackStart', tick: this.d.events.tick(), id: e.id, kind: e.kind });
  }

  /** ろくろくびの首が とどく道すじがあるか（あれば neckCorners に入れる）。まっすぐ通れなくても、2 回までの曲がりで行ければ OK */
  planNeck(e: Ent): boolean {
    const { f } = this.d;
    this.neckFrom.x = e.x;
    this.neckFrom.y = e.y + 1.0;
    this.neckFrom.z = e.z;
    this.neckTo.x = f.px;
    this.neckTo.y = f.py + 1.3;
    this.neckTo.z = f.pz;
    const r = findNeckRoute(this.isSolid, this.neckFrom, this.neckTo, YOKAI_STATS.rokurokubi.reach);
    if (!r) return false;
    this.neckCorners = r;
    return true;
  }

  /** 曲がり角を、妖怪の向きで見た位置にして model へ渡す */
  private sendNeckRoute(e: Ent): void {
    const local: P3[] = [];
    for (const c of this.neckCorners) {
      toLocalXZ(c.x - e.x, c.z - e.z, e.yaw, tmp);
      local.push({ x: tmp.x, y: c.y - e.y, z: tmp.z });
    }
    (e.model as Rokurokubi).setNeckRoute(local);
  }

  private setAim(e: Ent): void {
    const { f } = this.d;
    toLocalXZ(f.px - e.x, f.pz - e.z, e.yaw, tmp);
    e.model.aim.set(tmp.x, f.py - e.y, tmp.z);
  }
}
