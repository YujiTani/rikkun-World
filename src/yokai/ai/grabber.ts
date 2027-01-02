/**
 * まきつき落とし（MOMEN-1 §4.12）の 係: 始められるか・つかまえる → まきつく → 空へ → てっぺん → はなす → 着地。
 * 一反木綿の 飛び方（合図・つかみに 来る・行きすぎ）は soar.ts。妖怪は 1 体だけ なので つかまるのも 1 人。
 * はなしたあとの プレイヤーの 落ち方は 妖怪が たおれても ここが つづける。
 */
import type { PlayerCombat, VoxelWorld, YokaiKind } from '../../contracts';
import { AI_CONST } from './config';
import { DT, type Ent, type YokaiField } from './entity';
import { grabDamage } from './grab';
import { clearAt, findSpot, groundUnder, safeSpot, type Spot } from './grabSpot';
import type { YokaiManagerOptions } from './managerTypes';
import { GRAB_DETAIL as D, GRAB_TUNING as T, SOAR_DETAIL } from './soarTuning';

export type GrabStage = 'wrap' | 'lift' | 'top' | 'fall' | 'land';

export interface GrabInfo {
  id: number;
  who: 1 | 2;
  stage: GrabStage;
  /** その stage の 何ステップ目か（入った ステップが 0） */
  step: number;
  /** この ステップの プレイヤーの 足の 場所（つなぎ込みが そのまま 置く） */
  hold: Spot;
  presses: number;
  /** はなした ときの 足の 高さ（つかまった 地面から）。はなす前は null */
  releaseHeight: number | null;
}

/** プレイヤーがわの 窓口（1P は PlayerCombatImpl・2P は YokaiPartner） */
export interface GrabPort {
  setGrabbed?(on: boolean): void;
  grabLand?(amount: number, by: YokaiKind): number;
  /** その人の カメラの 向き（度。まきついた 顔が こちらを 向く ため） */
  viewYawDeg?(): number;
}

interface GrabDeps {
  world: VoxelWorld;
  f: YokaiField;
  combat: PlayerCombat;
  opts: Pick<YokaiManagerOptions, 'partner' | 'grabAllowed'>;
  /** はなした: 隙なしで 空へ */
  rise(e: Ent): void;
  /** とちゅうで やめた: 隙に する */
  miss(e: Ent): void;
}

const KIND: YokaiKind = 'ittan_momen';
const smooth = (v: number): number => {
  const x = v < 0 ? 0 : v > 1 ? 1 : v;
  return x * x * (3 - 2 * x);
};

export class YokaiGrabber {
  private active = false;
  private e: Ent | null = null;
  private readonly view: GrabInfo = { id: 0, who: 1, stage: 'wrap', step: 0, hold: { x: 0, y: 0, z: 0 }, presses: 0, releaseHeight: null };
  /** つかまえた 所（足）・地面の 高さ・はなす所 */
  private readonly from: Spot = { x: 0, y: 0, z: 0 };
  private groundY = 0;
  private readonly spot: Spot = { x: 0, y: 0, z: 0 };
  /** 妖怪が 寄って くる 前の 場所 */
  private readonly momen: Spot = { x: 0, y: 0, z: 0 };
  /** つかまえた ときの 向きと、こちらを 向く までの 回る ぶん（ラジアン） */
  private yawFrom = 0;
  private yawTurn = 0;
  private lastPress = 0;
  private helped = false;
  /** 落ち方: すべり降ろすなら のこりと 長さ（0 = まっすぐ 落ちる） */
  private glide = 0;
  private glideStep = 0;
  private readonly glideFrom: Spot = { x: 0, y: 0, z: 0 };
  private fallSpeed = 0;
  private hurtAmount = 0;
  private readonly lastCatch: [number, number] = [-Infinity, -Infinity];

  constructor(private readonly d: GrabDeps) {}

  info(): GrabInfo | null {
    return this.active ? this.view : null;
  }

  /** 保存に 書く 場所（はなす所の 地面）。つかまって いない 人は null */
  savePos(who: 1 | 2): Spot | null {
    return this.active && this.view.who === who ? this.spot : null;
  }

  private port(who: 1 | 2): GrabPort | null {
    return who === 1 ? (this.d.combat as PlayerCombat & GrabPort) : (this.d.opts.partner?.() ?? null);
  }

  private invincible(who: 1 | 2): boolean {
    return who === 1 ? this.d.combat.invincibleTicks() > 0 : (this.d.opts.partner?.()?.invincibleTicks?.() ?? 0) > 0;
  }

  /** 今 ねらって いる 人（f）に まきつきを 始められるか */
  canStart(): boolean {
    const { f, world, opts } = this.d;
    const { px, py, pz, who } = f;
    if (this.active || f.steps - this.lastCatch[who - 1]! < T.cooldownSteps || opts.grabAllowed?.(who) === false) return false;
    if (!clearAt(world, px, py, pz, T.headroom)) return false;
    const g = groundUnder(world, px, pz, py + 0.5);
    return findSpot(world, px, pz, Number.isNaN(g) ? py : g, this.spot);
  }

  /** つかみが 届いた。むてき・始められない 人は すりぬける（false） */
  tryCatch(e: Ent): boolean {
    const { f, world } = this.d;
    const who = f.who;
    if (this.active || this.invincible(who) || this.d.opts.grabAllowed?.(who) === false || !clearAt(world, f.px, f.py, f.pz, AI_CONST.playerHeight)) return false;
    const v = this.view;
    this.active = true;
    this.e = e;
    v.id = e.id;
    v.who = who;
    v.stage = 'wrap';
    v.step = 0;
    v.presses = 0;
    v.releaseHeight = null;
    this.from.x = v.hold.x = f.px;
    this.from.y = v.hold.y = f.py;
    this.from.z = v.hold.z = f.pz;
    const g = groundUnder(world, f.px, f.pz, f.py + 0.5);
    this.groundY = Number.isNaN(g) ? f.py : g;
    if (!findSpot(world, f.px, f.pz, this.groundY, this.spot)) this.setSpot(f.px, this.groundY, f.pz);
    this.momen.x = e.x;
    this.momen.y = e.y;
    this.momen.z = e.z;
    const view = this.port(who)?.viewYawDeg?.();
    this.yawFrom = e.yaw;
    const turn = view === undefined ? 0 : ((view + 180) * Math.PI) / 180 - e.yaw;
    this.yawTurn = Math.atan2(Math.sin(turn), Math.cos(turn)); // 近い ほうへ 回る
    this.lastPress = -Infinity;
    this.helped = false;
    this.lastCatch[who - 1] = f.steps;
    this.port(who)?.setGrabbed?.(true);
    return true;
  }

  private setSpot(x: number, y: number, z: number): void {
    this.spot.x = x;
    this.spot.y = y;
    this.spot.z = z;
  }

  /** ジャンプか たたく を 押した 瞬間 */
  press(who: 1 | 2): void {
    const v = this.view;
    if (!this.active || v.who !== who || v.releaseHeight !== null || this.d.f.steps - this.lastPress < T.mashGapSteps) return;
    this.lastPress = this.d.f.steps;
    v.presses++;
  }

  /** 妖怪 id に who の 当たりが 入った（つかまって いない 人なら ほどく） */
  hit(id: number, who: 1 | 2): void {
    if (this.active && this.e?.id === id && who !== this.view.who) this.helped = true;
  }

  clear(): void {
    if (this.active) this.end();
  }

  private end(): void {
    this.port(this.view.who)?.setGrabbed?.(false);
    this.active = false;
    this.e = null;
  }

  /** 毎ステップ 1 回（妖怪の 更新の 前） */
  tick(): void {
    if (!this.active) return;
    const v = this.view;
    const { f } = this.d;
    if (v.stage === 'land') {
      this.active = false;
      return;
    }
    // たおれた・ゲームを やめた・ほかの 場所へ 移った ときは やめる
    const p = v.who === 2 ? f.p2 : f.p1;
    const gone = v.who === 2 ? !f.p2.on : this.d.combat.dead();
    if (gone || Math.hypot(p.x - v.hold.x, p.y - v.hold.y, p.z - v.hold.z) > D.teleport) {
      const e = this.e;
      this.end();
      if (e && e.soar?.phase === 'hold') this.d.miss(e);
      return;
    }
    v.step++;
    if (v.stage === 'fall') {
      this.fallStep();
      return;
    }
    const e = this.e!;
    const felled = e.state === 'dying' || e.state === 'leaving' || e.remove;
    if (felled || this.helped || e.stag || v.presses >= T.mashCount) {
      this.release(felled);
      return;
    }
    if (v.stage === 'wrap') this.wrapStep();
    else if (v.stage === 'lift') this.liftStep();
    else if (v.step >= T.topSteps) {
      this.release(false);
      return;
    }
    if (v.releaseHeight === null) this.carry(e);
  }

  private enter(stage: GrabStage): void {
    this.view.stage = stage;
    this.view.step = 0;
  }

  private wrapStep(): void {
    const v = this.view;
    // とんで いて つかまった 人は まきつく あいだに 地面へ
    v.hold.y = this.from.y + (this.groundY - this.from.y) * smooth(v.step / T.wrapSteps);
    if (v.step >= T.wrapSteps) {
      this.enter('lift');
      this.liftStep();
    }
  }

  private liftStep(): void {
    const v = this.view;
    if (v.step >= T.liftSteps) {
      this.enter('top');
      return;
    }
    const k = (v.step + 1) / T.liftSteps;
    const x = this.from.x + (this.spot.x - this.from.x) * k;
    const y = this.groundY + T.liftHeight * k;
    const z = this.from.z + (this.spot.z - this.from.z) * k;
    // 1 ブロック 手前で 止まって そこから はなす
    if (!clearAt(this.d.world, x, y, z, AI_CONST.playerHeight + 1)) {
      this.release(false);
      return;
    }
    v.hold.x = x;
    v.hold.y = y;
    v.hold.z = z;
  }

  /** 妖怪を 人の 所へ（まきつきの まん中は 見た目が 合わせる） */
  private carry(e: Ent): void {
    const v = this.view;
    const k = v.stage === 'wrap' ? smooth(v.step / D.wrapMoveSteps) : 1;
    e.x = this.momen.x + (v.hold.x - this.momen.x) * k;
    e.y = this.momen.y + (v.hold.y - this.momen.y) * k;
    e.z = this.momen.z + (v.hold.z - this.momen.z) * k;
    // 顔が こちらを 向く（向くのは まきつく あいだ だけ。あとは 見まわせる）
    e.yaw = this.yawFrom + this.yawTurn * (v.stage === 'wrap' ? smooth((v.step * 2) / T.wrapSteps) : 1);
  }

  /** はなす（soft = いたくなく ふわっと） */
  private release(soft: boolean): void {
    const v = this.view;
    const { world } = this.d;
    const e = this.e;
    v.releaseHeight = Math.max(0, v.hold.y - this.groundY);
    this.enter('fall');
    this.fallSpeed = 0;
    if (e && e.soar?.phase === 'hold') this.d.rise(e);
    this.e = null;
    const { x, y, z } = v.hold;
    const below = groundUnder(world, x, z, y + 0.5);
    const straight = !soft && safeSpot(world, x, below, z, this.groundY);
    if (straight) {
      this.setSpot(x, below, z);
      this.glide = 0;
      this.hurtAmount = grabDamage(v.releaseHeight, Infinity, false);
      return;
    }
    this.hurtAmount = 0;
    // はなす所が なくなって いたら さがし直す。なければ つかまった 所へ
    if (!safeSpot(world, this.spot.x, this.spot.y, this.spot.z, this.groundY) && !findSpot(world, x, z, this.groundY, this.spot)) {
      this.setSpot(this.from.x, this.groundY, this.from.z);
    }
    this.glideFrom.x = x;
    this.glideFrom.y = y;
    this.glideFrom.z = z;
    const dist = Math.hypot(this.spot.x - x, this.spot.y - y, this.spot.z - z);
    this.glide = Math.max(D.glideMinSteps, Math.min(D.glideMaxSteps, Math.ceil(dist / (D.glideSpeed * DT))));
    this.glideStep = 0;
  }

  private fallStep(): void {
    const v = this.view;
    const h = v.hold;
    if (this.glide > 0) {
      const k = smooth(++this.glideStep / this.glide);
      h.x = this.glideFrom.x + (this.spot.x - this.glideFrom.x) * k;
      h.y = this.glideFrom.y + (this.spot.y - this.glideFrom.y) * k;
      h.z = this.glideFrom.z + (this.spot.z - this.glideFrom.z) * k;
      if (this.glideStep >= this.glide) this.land();
      return;
    }
    this.fallSpeed = Math.min(SOAR_DETAIL.fallSpeed, this.fallSpeed + SOAR_DETAIL.gravity * DT);
    // 下に ブロックを 置かれたら その上に。地面が こわされても はなした ときの 高さより 下へは 行かない
    const g = groundUnder(this.d.world, h.x, h.z, h.y + 0.5);
    const floor = g > this.spot.y ? g : this.spot.y;
    h.y = Math.max(floor, h.y - this.fallSpeed * DT);
    if (h.y <= floor) this.land();
  }

  private land(): void {
    this.enter('land');
    const port = this.port(this.view.who);
    port?.setGrabbed?.(false);
    port?.grabLand?.(this.hurtAmount, KIND);
  }
}
