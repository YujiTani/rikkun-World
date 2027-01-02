import type { DayPhase, VoxelWorld } from '../../contracts';
import type { Rng } from '../../world/gen/random';
import { KIND_TRAITS } from '../traits';
import type { YokaiChaser } from './chase';
import { KIND_AI, type YokaiConfig } from './config';
import { DT, type Ent, type SoarState, type YokaiField } from './entity';
import { canBe, drift, faceToward, surfaceUnder } from './soarFlight';
import { MOMEN_DAY as M, SOAR_DETAIL as D, SOAR_TUNING as T } from './soarTuning';

/**
 * 昼の 一反木綿の 係（MOMEN-1 §4.2・段階 1）: 二つ名なしの 子は よる 以外 おそわない。
 * 昼・朝は 低い 所を ふわふわ、夕方は 高い 所へ 上がる だけ。たたかれたら はなれる（体力は へらない）。
 */

/** おとなしい 子か。攻撃の とちゅう（朝を またいだ 突進）は、隙が おわるまで 夜の まま */
export const isDayChild = (e: Pick<Ent, 'kind' | 'title' | 'state'>, phase: DayPhase): boolean =>
  KIND_TRAITS[e.kind].soars && e.title === 'none' && phase !== 'night' && e.state !== 'attack';

interface CalmDeps {
  world: VoxelWorld;
  f: YokaiField;
  rng: Rng;
  config: Pick<YokaiConfig, 'yokaiWander'>;
  chaser: Pick<YokaiChaser, 'setMotion'>;
}

/** 夜に なった: おとなしい 間の おぼえを 消して、夜の 動きに もどす */
export function leaveCalm(e: Ent, s: SoarState): void {
  if (s.calm === null) return;
  s.calm = null;
  s.fleeLeft = 0;
  s.wait = 0;
  s.step = 0;
  s.phase = 'idle';
  e.state = 'idle';
}

/** from と 反対の ほうへ fleeDistance だけ はなれる */
export function fleeFrom(e: Ent, s: SoarState, from: { x: number; z: number }): void {
  let dx = e.x - from.x;
  let dz = e.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) {
    dx = Math.sin(e.yaw);
    dz = -Math.cos(e.yaw);
  } else {
    dx /= d;
    dz /= d;
  }
  const v = M.fleeDistance / D.dayFleeSteps;
  s.fleeX = dx * v;
  s.fleeZ = dz * v;
  s.fleeLeft = D.dayFleeSteps;
  s.driftYaw = Math.atan2(dx, -dz); // はなれた あとは そのまま 遠くへ ふわふわ
  s.driftStep = 0;
}

/** だれも 近くに いないか */
function alone(f: YokaiField, e: Ent): boolean {
  const near = (p: { x: number; z: number }) => Math.hypot(p.x - e.x, p.z - e.z) <= M.lonelyRange;
  return !near(f.p1) && !(f.p2.on && near(f.p2));
}

function enter(d: CalmDeps, e: Ent, s: SoarState, to: 'low' | 'high'): void {
  if (s.calm === null) {
    // 夜の 動きから 来た（朝）・出た ばかり: 攻撃の おぼえを 消して 体力は 満タン
    e.hp = e.maxHp;
    e.marksLeft = 0;
    e.marks?.hide();
    s.lonely = 0;
    s.driftYaw = e.yaw;
    s.driftStep = 0;
    d.chaser.setMotion(e, 'move');
  }
  s.calm = to;
  s.changeFrom = e.y;
  s.changeStep = 0;
  s.phase = 'idle';
  s.step = 0;
  s.wait = 0;
  s.parried = false;
  s.pitch = 0;
  s.shadowLength = 0;
  e.state = 'idle';
}

/** 目ざす 高さ（まだ 地面が 見つからない ときは 今の まま） */
function goalY(d: CalmDeps, e: Ent, s: SoarState): number {
  const r = e.dims.radius;
  if (s.calm === 'high') {
    const ground = surfaceUnder(d.world, e.x, e.z, r, e.y + 1);
    const y = d.f.py + T.circleHeight;
    return Number.isNaN(ground) ? y : Math.max(y, ground + T.minGroundGap);
  }
  const ground = surfaceUnder(d.world, e.x, e.z, r, e.y + 1);
  if (Number.isNaN(ground)) return e.y;
  // ゆれは 決まりの はばより 少し 内がわ
  return ground + M.height + M.bob * 0.8 * Math.sin((Math.PI * 2 * e.age) / D.dayBobSteps);
}

function moveHeight(d: CalmDeps, e: Ent, s: SoarState): void {
  const goal = goalY(d, e, s);
  let y: number;
  if (s.changeStep < M.changeSteps) {
    const k = ++s.changeStep / M.changeSteps;
    y = s.changeFrom + (goal - s.changeFrom) * k * k * (3 - 2 * k);
  } else {
    const v = T.riseSpeed * DT;
    y = e.y + Math.max(-v, Math.min(v, goal - e.y));
  }
  if (canBe(d.world, e, e.x, y, e.z)) e.y = y;
}

function wander(d: CalmDeps, e: Ent, s: SoarState): void {
  if (++s.driftStep >= D.dayTurnSteps) {
    s.driftStep = 0;
    s.driftYaw += (d.rng() * 2 - 1) * D.dayTurn;
  }
  const v = M.speed * DT;
  const dx = Math.sin(s.driftYaw) * v;
  const dz = -Math.cos(s.driftYaw) * v;
  // ぶつかったら 引き返す
  if (!canBe(d.world, e, e.x + dx, e.y, e.z + dz)) s.driftYaw += Math.PI;
  else if (drift(d.world, e, dx, dz)) faceToward(e, dx, dz, KIND_AI[e.kind].turnDegPerSec);
}

/** おとなしい 子の 1 ステップ。dusk = 夕方（高い 所へ。よこには まわらない） */
export function tickCalm(d: CalmDeps, e: Ent, s: SoarState, dusk: boolean): void {
  const to = dusk ? 'high' : 'low';
  if (s.calm !== to) enter(d, e, s, to);
  s.lonely = alone(d.f, e) ? s.lonely + 1 : 0;
  if (s.lonely >= M.lonelySteps) {
    e.remove = true;
    return;
  }
  if (s.fleeLeft > 0) {
    s.fleeLeft--;
    drift(d.world, e, s.fleeX, s.fleeZ);
  } else if (!dusk && e.ai && d.config.yokaiWander) wander(d, e, s);
  moveHeight(d, e, s);
}
