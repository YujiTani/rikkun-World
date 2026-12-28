import * as THREE from 'three';
import { DEG, type HitBox } from '../common';
import { YOKAI_STATS } from '../stats';
import { E, Noppera, SKIN, SKIN_SHADE, TAU, fill, kf, lerp, rows, type Arm, type Limb, type SkinDef } from './nopperaBase';
import { DirtFx, SlashFx, SparkleFx, SweatFx } from './nopperaFx';

/**
 * おおわらじこぞう（しかくい 頭・せなかに 大わらじ・かたほうだけ でっかい 爪）。見本 v2 の C（オーナー OK）の 形と ポーズの 写し。
 * 攻撃（3.5 秒）: 大きく ふりかぶる（合図 0.8）→ ドスン（0.2）→ 爪が 地面に ささって ぬけない（隙 2.5）。
 */
const ST = YOKAI_STATS.noppera_oowaraji;

/** 服の 色（色ちがいの 表は content/yokai/noppera_oowaraji.ts） */
const MATSU = 0x2f7d57;
const MATSU_DARK = 0x1f5a40;
const MURASAKI = 0x7c4f9e;
const HAIR = 0x2a2740;
const WHITE = 0xfff6e2;
const STRAW = 0xe8c56a;
const STRAW_M = 0xd6ae54;
const STRAW_E = 0xcfa04a;

/** 動きの 数（秒） */
const MOTION = {
  stride: 0.36, // 走りの 1 まわり
  swingSeconds: 0.2, // ふりおろし（合図の あと）
  riseSeconds: 0.35, // 隙の あと 立ち上がる 絵を 歩き出しに まぜる
  sweatAfter: 0.2, // 爪が ささってから あせが 出るまで
  dirtAfter: 0.16, // 爪の 光が 消えてから 土を 出す（同時に 出す 描画の 数を ふやさない）
} as const;
const HEIGHT = 1.6;

/** ひっかきの 絵の 表（[絵の 中の 秒, 値]） */
type Keys = readonly (readonly [number, number])[];
const SWIPE = {
  squash: [[0, 1], [0.08, 0.82], [0.22, 1.08], [E.cueEnd, 1.1], [E.swingEnd, 0.8], [E.followEnd, 0.88], [E.total, 1]] as Keys,
  step: [[0, 0], [0.22, 0.16], [E.cueEnd, 0.22], [E.swingEnd, -0.4], [E.followEnd, -0.36], [E.total, 0]] as Keys,
  lean: [[0, -20], [0.22, 12], [E.cueEnd, 16], [E.swingEnd, -28], [E.followEnd, -22], [E.total, 0]] as Keys,
  twist: [[0, 0], [0.22, -34], [E.cueEnd, -40], [E.hit, 8], [E.swingEnd, 30], [E.followEnd, 28], [E.total, 0]] as Keys,
  upR: [[0, 84], [0.22, 176], [E.cueEnd, 192], [E.hit, 92], [E.swingEnd, 44], [E.followEnd, 38], [E.total, 66]] as Keys,
  openR: [[0, 12], [0.22, 26], [E.cueEnd, 30], [E.hit, 0], [E.swingEnd, -26], [E.followEnd, -24], [E.total, 16]] as Keys,
  wrist: [[0, 18], [0.22, -28], [E.cueEnd, -36], [E.swingEnd, 14], [E.total, 4]] as Keys,
  big: [[0, 1], [0.22, 1.35], [E.followEnd, 1.3], [E.total, 1]] as Keys,
  upL: [[0, 50], [0.22, 80], [E.swingEnd, -30], [E.followEnd, -24], [E.total, 40]] as Keys,
  openL: [[0, -14], [0.22, 20], [E.swingEnd, 40], [E.total, -14]] as Keys,
  hip: [
    [[0, 0], [0.22, 24], [E.cueEnd, 28], [E.swingEnd, -16], [E.followEnd, -14], [E.total, 0]] as Keys,
    [[0, 0], [0.22, -22], [E.cueEnd, -26], [E.swingEnd, 50], [E.followEnd, 46], [E.total, 0]] as Keys,
  ],
};
/** 爪を ひっぱる 1 回の 動き（[1 回の 中の 位置 0〜1, 強さ]） */
const PULL: Keys = [[0, 0], [0.3, 1], [0.62, 0.92], [1, 0]];
/** 爪が ささる 所（大きさを 合わせる 入れ物の 中の 位置） */
const STUCK = new THREE.Vector3(0.16, -0.02, -0.98);
/** 右うでの 付け根から 爪の 先までの 長さ（大きさを 合わせる 入れ物の 中） */
const ARM_LENGTH = 0.72;

const DOWN = new THREE.Vector3(0, -1, 0);
const reach = new THREE.Vector3();
const toChest = new THREE.Matrix4();
const tip = new THREE.Vector3();
const headAt = new THREE.Vector3();

export class NopperaOowaraji extends Noppera {
  readonly id = 'noppera_oowaraji';
  readonly displayName = 'おおわらじこぞう';
  readonly attackSeconds = ST.attackSeconds;
  readonly hitAt = ST.hitSeconds;
  readonly moveSpeed = ST.speed;
  protected readonly hipY = 0.36;
  protected readonly stride = MOTION.stride;
  protected readonly riseSeconds = MOTION.riseSeconds;
  protected readonly restAt = ST.hitSeconds + MOTION.swingSeconds;
  protected readonly legs: readonly [Limb, Limb];
  /** 爪の ある 右うで だけ（左うでは leftArm） */
  protected readonly arms: readonly [Arm];
  private readonly leftArm: THREE.Group;
  private readonly board: THREE.Group;
  private readonly slash = new SlashFx([{ center: [0, 0.75, -0.25], r: 1.15, from: 1.3, to: -1.2, roll: 1.0 }], 0.085);
  private readonly sparkle = new SparkleFx();
  private readonly sweat = new SweatFx(HEIGHT / 1.35);
  private readonly dirt = new DirtFx();

  constructor() {
    super();
    const c = this.chest;
    c.position.y = 0.36;
    const cloth: SkinDef = {
      front: rows((x, y) => {
        const d = Math.abs(x - 7.5);
        return y >= 11 && y <= 13 ? 'O' : d < 1 ? 'S' : d < 3 ? 'W' : (x + y * 2) % 8 === 0 && y < 11 ? 'D' : 'A';
      }),
      back: fill('A'),
      side: rows((_x, y) => (y >= 11 && y <= 13 ? 'O' : 'A')),
      top: fill('A'),
    };
    this.skinned(c, 0.6, 0.44, 0.38, [0, 0.19, 0], cloth, { A: MATSU, D: MATSU_DARK, W: WHITE, O: MURASAKI, S: SKIN_SHADE });
    // 頭: しかくい。てっぺんに ちょこんと かみ
    const h = this.head;
    h.position.y = 0.4;
    const plainFace = rows((_x, y) => (y >= 15 ? 'D' : 'S'));
    const ears = rows((x, y) => ((x >= 5 && x < 9 && y > 6 && y < 11) || y >= 15 ? 'D' : 'S'));
    this.skinned(h, 0.64, 0.54, 0.54, [0, 0.28, 0], { front: plainFace, back: plainFace, side: ears, top: fill('S'), bottom: fill('S') }, { S: SKIN, D: SKIN_SHADE });
    this.plain(h, 0.3, 0.16, 0.3, [0, 0.62, -0.08], HAIR);
    // せなかの 大わらじ
    this.board = this.group(c, [0, 0.36, 0.3]);
    const weave = (cord: boolean): string[] =>
      rows((x, y) => {
        if (cord) {
          const d = Math.abs(x - 7.5);
          if ((Math.abs(d - (y - 2) * 0.62) < 1.2 && y >= 2 && y < 14) || (d < 1 && y < 3)) return 'P';
        }
        return y % 3 === 2 ? 'E' : (x + (y % 6 > 2 ? 2 : 0)) % 4 === 0 ? 'M' : 'A';
      });
    const flat = weave(false);
    const straw = { A: STRAW, M: STRAW_M, E: STRAW_E, P: MURASAKI };
    this.skinned(this.board, 0.94, 1.0, 0.12, [0, 0.02, 0], { front: flat, back: weave(true), side: flat, top: fill('M') }, straw);
    this.skinned(this.board, 0.6, 1.32, 0.1, [0, 0.02, 0], { front: flat, back: flat, side: flat, top: fill('M') }, straw);
    this.skinned(this.board, 0.82, 1.18, 0.11, [0, 0.02, 0], { front: flat, back: flat, side: flat, top: fill('M') }, straw);
    const leg = (x: number): Limb => this.leg(x, this.hipY, [0.22, 0.12, 0.24], MATSU_DARK, [0.17, 0.2, 0.17], SKIN, [0.26, 0.08, 0.36]);
    this.legs = [leg(-0.16), leg(0.16)];
    // 左手は 小さく（ひもを にぎる）、右手は でっかい 爪
    this.leftArm = this.group(c, [-0.33, 0.32, 0]);
    this.plain(this.leftArm, 0.2, 0.26, 0.24, [0, -0.11, 0], MATSU);
    this.plain(this.leftArm, 0.15, 0.13, 0.15, [0, -0.28, 0], SKIN);
    const ra = this.group(c, [0.34, 0.32, 0]);
    this.plain(ra, 0.24, 0.28, 0.28, [0, -0.12, 0], MATSU);
    const wrist = this.group(ra, [0, -0.28, 0]);
    this.plain(wrist, 0.42, 0.26, 0.26, [0, -0.1, 0], SKIN);
    this.arms = [{ arm: ra, wrist, claws: this.claws(wrist, -0.2, 3, 0.16, 0.145, 0.44, 0.19, 0.12) }];
    this.prepareBlend();
    this.locomotion(0, 0, 0);
    this.fit(HEIGHT);
    this.root.add(this.slash.group, this.sparkle.mesh, this.sweat.group, this.dirt.group);
    this.finish();
  }

  protected attackHitBox(): HitBox {
    // ブロック: cy = 当たる 箱の 中心の 高さ（足もとから）・h = 上下の 長さ
    return { cx: 0, cy: 0.7, cz: -ST.reach / 2, w: this.swipeWidth(), h: 1.2, d: ST.reach };
  }

  protected attackPose(time: number, t: number): void {
    const swing = this.restAt;
    if (t < this.hitAt) this.cue(time, t, 0.27, (a) => this.swipe(time, a));
    else if (t < swing) {
      const u = t - this.hitAt;
      this.swipe(time, E.cueEnd + Math.min(u, 0.1) * 0.8);
      this.snapshot();
      this.stuck(time, 0);
      this.blendFromSnapshot((u - 0.05) / 0.05);
      this.fx.slash = u;
    } else {
      const u = t - swing;
      this.stuck(time, u);
      this.fx.slash = u + 0.2;
      this.fx.sweat = u > MOTION.sweatAfter;
      this.fx.dirt = u - MOTION.dirtAfter;
    }
  }

  protected restEndPose(time: number): void {
    this.stuck(time, this.attackSeconds - this.restAt);
  }

  protected effects(time: number): void {
    const { slash, sparkle, sweat, dirt } = this.fx;
    const claw = this.arms[0].claws.children[1]!;
    this.slash.update(slash);
    if ((sparkle > 0 && sparkle < 1) || dirt >= 0) {
      claw.updateWorldMatrix(true, false);
      claw.localToWorld(tip.set(0, -0.4, 0));
      this.root.worldToLocal(tip);
    }
    this.sparkle.update(sparkle, tip);
    this.dirt.update(dirt, tip);
    if (sweat) {
      this.head.updateWorldMatrix(true, false);
      this.head.localToWorld(headAt.set(0, 0.5, 0));
      this.root.worldToLocal(headAt);
    }
    this.sweat.update(sweat, time, headAt);
  }

  private setBoard(w: number, phase: number, time: number): void {
    const wob = Math.sin(TAU * phase);
    const idle = Math.sin((TAU * time) / 1.8);
    this.board.position.set(0, 0.36, 0.3);
    this.board.rotation.set(w * 10 * DEG * Math.abs(wob), 0, lerp(2 * idle, 6 * wob, w) * DEG);
  }

  protected locomotion(time: number, w: number, phase: number): void {
    this.resetJoints();
    this.runLegs(phase, w, 75 * DEG, 60 * DEG);
    this.setBoard(w, phase, time);
    const b = this.body;
    const wob = Math.sin(TAU * phase);
    const idle = Math.sin((TAU * time) / 1.8);
    b.position.y = w * 0.05 * Math.abs(wob);
    b.rotation.x = -w * 20 * DEG;
    b.rotation.z = w * 5 * DEG * wob;
    this.head.rotation.x = w * 14 * DEG;
    this.leftArm.rotation.set(lerp(40, 50, w) * DEG, 0, 14 * DEG);
    // 走る: でっかい 爪を 前に つきだす
    const [right] = this.arms;
    right.arm.rotation.set(lerp(66 + 3 * idle, 84 + 8 * wob, w) * DEG, 0, lerp(16, 12, w) * DEG);
    right.wrist.rotation.x = lerp(4, 18, w) * DEG;
  }

  /** 大きく ふりかぶって、体ごと ドスンと ふりおろす（t = 見本の 絵の 中の 秒） */
  private swipe(time: number, t: number): void {
    this.resetJoints();
    this.setBoard(0, 0, time);
    const b = this.body;
    b.scale.y = kf(t, SWIPE.squash);
    b.scale.x = b.scale.z = 1 / Math.sqrt(b.scale.y);
    b.position.z = kf(t, SWIPE.step);
    b.rotation.x = DEG * kf(t, SWIPE.lean);
    b.rotation.y = DEG * kf(t, SWIPE.twist);
    this.head.rotation.y = -0.7 * b.rotation.y;
    const [right] = this.arms;
    right.arm.rotation.set(DEG * kf(t, SWIPE.upR), 0, DEG * kf(t, SWIPE.openR));
    right.wrist.rotation.x = DEG * kf(t, SWIPE.wrist);
    right.claws.scale.setScalar(kf(t, SWIPE.big));
    this.leftArm.rotation.set(DEG * kf(t, SWIPE.upL), 0, -DEG * kf(t, SWIPE.openL));
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      l.hip.rotation.x = DEG * kf(t, SWIPE.hip[i]!);
      l.knee.rotation.x = -8 * DEG;
    }
  }

  /** 爪が 地面に ささって ぬけない。0.62 秒ごとに ぐいっと ひっぱる（v = ささってからの 秒） */
  private stuck(time: number, v: number): void {
    this.locomotion(time, 0, 0);
    const pull = v < 0.2 ? 0 : kf((v % 0.62) / 0.62, PULL);
    const b = this.body;
    b.rotation.x = lerp(-26, 13, pull) * DEG;
    b.position.set(0, -0.06, lerp(-0.1, 0.16, pull));
    b.rotation.z = 3 * DEG * Math.sin(TAU * 9 * v) * pull;
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      l.hip.rotation.x = lerp(i ? 40 : 6, i ? 34 : 26, pull) * DEG - b.rotation.x * 0.6;
      l.knee.rotation.x = -16 * DEG;
    }
    this.leftArm.rotation.set(70 * DEG, 0, 30 * DEG);
    this.head.rotation.x = -0.5 * b.rotation.x;
    this.head.rotation.z = 9 * DEG * Math.sin(TAU * v * 1.6);
    // 右うでを 地面の 点へ のばす
    b.updateMatrix();
    this.chest.updateMatrix();
    const [right] = this.arms;
    reach.copy(STUCK).applyMatrix4(toChest.multiplyMatrices(b.matrix, this.chest.matrix).invert()).sub(right.arm.position);
    const len = reach.length();
    right.arm.quaternion.setFromUnitVectors(DOWN, reach.divideScalar(len));
    right.arm.scale.y = len / ARM_LENGTH;
    right.wrist.rotation.set(0, 0, 0);
    right.claws.scale.setScalar(1.15);
  }

  override dispose(): void {
    this.slash.dispose();
    this.sparkle.dispose();
    this.sweat.dispose();
    this.dirt.dispose();
    super.dispose();
  }
}
