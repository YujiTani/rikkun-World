import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { YokaiApproach } from '../../content/yokai/types';
import { YOKAI_STATS } from '../stats';
import { KIND_TRAITS, isMover } from '../traits';
import { AI_CONST } from './config';
import type { Ent, YokaiField } from './entity';
import { toLocalXZ, yawToward } from './geometry';
import type { YokaiMoves } from './moves';
import type { YokaiMover } from './mover';

const tmp = { x: 0, z: 0 };

/** 追いかけ方が 使う 物だけ */
interface ApproachDeps {
  /** ねらって いる 人の 足もとと、今の ステップ数 */
  f: Pick<YokaiField, 'px' | 'pz' | 'steps'>;
  mover: Pick<YokaiMover, 'walk'>;
  moves: Pick<YokaiMoves, 'pick' | 'start' | 'canFreeze'>;
  turn: (e: Ent, want: number, dt: number) => void;
  /** 向きを 変えながら 近づく（進んだ 距離を 返す） */
  advance: (e: Ent, dirx: number, dirz: number, speed: number, dt: number) => number;
  startAttack: (e: Ent) => void;
  planNeck: (e: Ent) => boolean;
  /** あきらめて さがしに 行く */
  lose: (e: Ent) => void;
}

/**
 * まっすぐ 来る 妖怪の 追いかけ方（泳ぐ・飛ぶ・回りこむ いがい）:
 * 近すぎたら 下がる → 始められるなら 攻撃 → 遠ければ 近づく、近ければ 向くだけ → 近づけなければ あきらめる。
 * 種類ごとの ちがいは content の approach（距離）と traits・moves。
 */
export class YokaiApproacher {
  constructor(private readonly d: ApproachDeps) {}

  /** 1 ステップ 進めて、進んだ 距離を 返す。(ux, uz) = ねらって いる 人への 向き */
  tick(e: Ent, dt: number, dist: number, dy: number, speed: number, canAttack: boolean, ux: number, uz: number): number {
    const a = YOKAI_DEFS[e.kind].approach;
    if (!a) throw new Error(`YokaiApproacher: approach の ない 妖怪 ${e.kind}`);
    let walked = 0;
    if (this.wantsRetreat(e, a.retreat, dist)) {
      this.d.turn(e, yawToward(ux, uz), dt);
      // 下がりながらでも 輪が 使える なら、下がらずに 攻撃へ
      if (!(canAttack && isMover(e.kind) && this.d.moves.canFreeze(e, dist, dy))) {
        e.state = 'retreat';
        walked = this.d.mover.walk(e, -ux, -uz, speed * dt);
        if (!a.retreat!.fightsWhenCornered) return walked;
        if (walked > 1e-5) return this.countProgress(e, a.hold, dist) ? walked : 0;
      }
    }
    e.state = 'chase';
    if (canAttack && this.tryAttack(e, a, dist, dy, ux, uz)) return 0;
    const moved = this.advanceOrFace(e, a.hold, dist, speed, dt, ux, uz);
    return this.countProgress(e, a.hold, dist) ? moved : 0;
  }

  private wantsRetreat(e: Ent, r: YokaiApproach['retreat'], dist: number): boolean {
    return r !== undefined && (dist < r.below || (e.state === 'retreat' && dist < r.until));
  }

  /** 始められる なら 攻撃を 始めて true */
  private tryAttack(e: Ent, a: YokaiApproach, dist: number, dy: number, ux: number, uz: number): boolean {
    if (isMover(e.kind)) {
      // わざを 持つ 妖怪: moves が えらぶ
      const move = this.d.moves.pick(e, dist, dy);
      if (!move) return false;
      this.d.turn(e, yawToward(ux, uz), 1);
      this.d.moves.start(e, move);
      return true;
    }
    if (!a.attack || !this.inRange(e, a.attack, dist, dy)) return false;
    if (KIND_TRAITS[e.kind].longNeck && !this.d.planNeck(e)) return false;
    if (!a.attack.front) this.d.turn(e, yawToward(ux, uz), 1);
    this.d.startAttack(e);
    return true;
  }

  private inRange(e: Ent, r: NonNullable<YokaiApproach['attack']>, dist: number, dy: number): boolean {
    if (r.maxDy !== undefined && Math.abs(dy) > r.maxDy + AI_CONST.attackPadY) return false;
    const reach = YOKAI_STATS[e.kind].reach + (r.reachPad ? AI_CONST.attackPad : 0);
    if (r.front) {
      toLocalXZ(this.d.f.px - e.x, this.d.f.pz - e.z, e.yaw, tmp);
      const fwd = -tmp.z;
      return fwd > (r.min ?? 0) && fwd <= reach && Math.abs(tmp.x) <= r.front.halfWidth + AI_CONST.attackPad;
    }
    return dist >= (r.min ?? 0) && dist <= reach;
  }

  private advanceOrFace(e: Ent, hold: number, dist: number, speed: number, dt: number, ux: number, uz: number): number {
    if (dist > hold) return this.d.advance(e, ux, uz, speed, dt);
    this.d.turn(e, yawToward(ux, uz), dt);
    return 0;
  }

  /** 3 秒間 0.5 も 近づけなかったら あきらめる（近づきたい とき だけ 数える）。あきらめたら false */
  private countProgress(e: Ent, hold: number, dist: number): boolean {
    const { f } = this.d;
    if (dist > hold + AI_CONST.progressDist) {
      if (dist < e.bestDist - AI_CONST.progressDist) {
        e.bestDist = dist;
        e.lastProgress = f.steps;
      } else if (f.steps - e.lastProgress >= AI_CONST.progressTicks) {
        this.d.lose(e);
        return false;
      }
    } else {
      e.bestDist = dist;
      e.lastProgress = f.steps;
    }
    return true;
  }
}
