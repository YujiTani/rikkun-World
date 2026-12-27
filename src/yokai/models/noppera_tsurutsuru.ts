import * as THREE from 'three';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { DEG, type HitBox, type YokaiPoseInput } from '../common';
import { YOKAI_STATS } from '../stats';
import { Noppera, SKIN, SKIN_LIGHT, SKIN_SHADE, TAU, fill, kf, lerp, rows, smooth, type Arm, type Limb, type SkinDef } from './nopperaBase';
import { SlashFx, SparkleFx, SweatFx } from './nopperaFx';

/**
 * つるつるこぞう（大きな まる頭・顔は 何もない・クマの 手の 太い 爪・あさぎの じんべえ）。
 * 見本 v2（共有フォルダ yokai-countries/noppera/v2。オーナー OK 2026-12-27）の 形と ポーズを そのまま 写した。
 * 攻撃（2.8 秒）: ばんざい（合図 0.6）→ ばってんに ふりおろす（0.2）→ しりもちで きょろきょろ（隙 2.0）。おわると 立ち上がりながら 歩き出す。
 */
const ST = YOKAI_STATS.noppera_tsurutsuru;

/** 服の 色（色ちがいの 表は content/yokai/noppera_tsurutsuru.ts） */
const ASAGI = 0x24a5a0;
const ASAGI_DARK = 0x167c80;
const MUSTARD = 0xf6c445;
const WHITE = 0xfff6e2;

/** 動きの 数（秒） */
const MOTION = {
  stride: 0.36, // 走りの 1 まわり（右足＋左足）
  swingSeconds: 0.2, // ふりぬき（合図の あと）
  riseSeconds: 0.3, // 隙の あと 立ち上がる 絵を 歩き出しに まぜる（18 コマ）
  sweatAfter: 0.3, // すわってから あせが 出るまで
} as const;
/** 見本の ひっかきの 絵の 中の 時刻（秒）。合図・当たり・ふりぬきの 区切り */
const E = { brake: 0.1, cueEnd: 0.42, hit: 0.46, swingEnd: 0.5, followEnd: 0.78, total: 1.05 } as const;
/** 背の 高さ（ブロック。登録表の ai.height = 見本の 高さ）。頭と 爪は 小さい 体でも 読めるように 大きめ */
const HEIGHT = YOKAI_DEFS.noppera_tsurutsuru.ai.height;
const HEAD_K = 1.1;
const CLAW_K = 1.25;

/** ひっかきの 絵の 表（[絵の 中の 秒, 値]）。毎コマ 作らない ように ここに 1 回だけ */
type Keys = readonly (readonly [number, number])[];
const SWIPE: Record<'up' | 'open' | 'big' | 'squash' | 'lean' | 'step' | 'twist' | 'wrist', Keys> & { hip: readonly [Keys, Keys] } = {
  up: [[0, 78], [E.brake + 0.06, 178], [E.cueEnd, 186], [E.hit, 80], [E.swingEnd, 42], [E.followEnd, 36], [E.total, 62]], // 度: うでの 上げ
  open: [[0, 18], [E.brake + 0.06, 34], [E.cueEnd, 40], [E.hit, -8], [E.swingEnd, -34], [E.followEnd, -30], [E.total, 24]], // 度: うでの ひらき
  big: [[0, 1], [0.2, 1.5], [E.swingEnd, 1.5], [E.followEnd, 1.35], [E.total, 1]], // 倍: 爪の 大きさ
  squash: [[0, 1], [0.08, 0.84], [0.2, 1.1], [E.cueEnd, 1.13], [E.hit, 0.92], [E.swingEnd, 0.84], [E.followEnd, 0.9], [E.total, 1]], // 倍: 体の のび
  lean: [[0, -14], [0.2, 14], [E.cueEnd, 18], [E.hit, -18], [E.swingEnd, -30], [E.followEnd, -24], [E.total, 0]], // 度: 体の 前後の かたむき
  step: [[0, 0], [0.2, 0.12], [E.cueEnd, 0.18], [E.swingEnd, -0.35], [E.followEnd, -0.32], [E.total, 0]], // 絵の 長さ: 体の 前後
  twist: [[E.cueEnd, 0], [E.swingEnd, 16], [E.followEnd, 14], [E.total, 0]], // 度: 体の ひねり
  wrist: [[0, 10], [0.2, -35], [E.cueEnd, -40], [E.swingEnd, 12], [E.total, -18]], // 度: 手首
  hip: [
    [[0, 0], [0.2, 14], [E.cueEnd, 16], [E.swingEnd, -14], [E.followEnd, -12], [E.total, 0]], // 度: 左足
    [[0, 0], [0.2, -26], [E.cueEnd, -30], [E.swingEnd, 46], [E.followEnd, 42], [E.total, 0]], // 度: 右足
  ],
};

const tip = new THREE.Vector3();
const headAt = new THREE.Vector3();

export class NopperaTsurutsuru extends Noppera {
  readonly id = 'noppera_tsurutsuru';
  readonly displayName = 'つるつるこぞう';
  readonly attackSeconds = ST.attackSeconds;
  readonly hitAt = ST.hitSeconds;
  readonly moveSpeed = ST.speed;
  protected readonly hipY = 0.42;
  protected readonly legs: readonly [Limb, Limb];
  protected readonly arms: readonly [Arm, Arm];

  private readonly slash = new SlashFx([
    { center: [0, 0.75, -0.25], r: 0.95, from: 1.15, to: -1.15, roll: 0.6 },
    { center: [0, 0.75, -0.25], r: 0.95, from: -1.15, to: 1.15, roll: -0.6, delay: 0.02 },
  ]);
  private readonly sparkle = new SparkleFx();
  private readonly sweat = new SweatFx(HEIGHT / 1.35);

  /** 走りの 強さ（0〜1。急に 変えない）と 足の 位相 */
  private runW = 0;
  private phase = 0;
  private lastTime = 0;
  /** 直前の 攻撃の 秒（攻撃中で なければ -1）と、立ち上がりの すすみ（-1 = なし） */
  private lastAttack = -1;
  private riseT = -1;

  constructor() {
    super();
    const c = this.chest;
    c.position.y = 0.42;
    // 体: あさぎの じんべえ
    const cloth: SkinDef = {
      front: rows((x, y) => {
        const d = Math.abs(x - 7.5);
        return d < 5 - y * 0.62 ? 'S' : d < 7 - y * 0.62 ? 'W' : 'A';
      }),
      back: rows((x, y) => (Math.hypot(x - 7.5, y - 7.5) < 4.2 && Math.hypot(x - 7.5, y - 7.5) > 2.2 ? 'W' : 'A')),
      side: fill('A'),
      top: fill('A'),
    };
    this.skinned(c, 0.46, 0.34, 0.34, [0, 0.2, 0], cloth, { A: ASAGI, W: WHITE, S: SKIN_SHADE });
    this.plain(c, 0.52, 0.16, 0.4, [0, -0.02, 0], ASAGI_DARK);
    this.plain(c, 0.49, 0.09, 0.37, [0, 0.1, 0], MUSTARD);
    // 頭: 大きな まる。顔は 何もない
    const h = this.head;
    h.position.y = 0.38;
    const gloss = rows((x, y) => ((x >= 2 && x <= 3 && y >= 2 && y <= 5) || (x >= 4 && x <= 5 && y >= 1 && y <= 2) ? 'G' : y >= 15 ? 'D' : 'S'));
    const plainSide = rows((_x, y) => (y >= 15 ? 'D' : 'S'));
    this.skinned(h, 0.78, 0.52, 0.7, [0, 0.34, 0], { front: gloss, back: plainSide, side: plainSide, top: fill('S'), bottom: fill('D') }, { S: SKIN, D: SKIN_SHADE, G: SKIN_LIGHT });
    const crownGloss = rows((x, y) => (x > 2 && x < 6 && y > 9 && y < 14 ? 'G' : 'H'));
    this.skinned(h, 0.6, 0.12, 0.52, [0, 0.66, 0], { front: fill('H'), back: fill('H'), side: fill('H'), top: crownGloss }, { H: SKIN, G: SKIN_LIGHT });
    this.plain(h, 0.58, 0.08, 0.5, [0, 0.05, 0], SKIN_SHADE);
    this.plain(h, 0.92, 0.16, 0.14, [0, 0.3, 0.03], SKIN_SHADE); // 耳（1 つの 箱で 両方）
    const leg = (x: number): Limb => this.leg(x, this.hipY, [0.19, 0.16, 0.2], ASAGI_DARK, [0.14, 0.24, 0.14], SKIN, [0.22, 0.07, 0.34]);
    this.legs = [leg(-0.14), leg(0.14)];
    const arm = (s: number): Arm => {
      const a = this.group(c, [s * 0.27, 0.31, 0]);
      this.plain(a, 0.2, 0.24, 0.24, [0, -0.1, 0], ASAGI);
      const wrist = this.group(a, [0, -0.24, 0]);
      this.plain(wrist, 0.3, 0.2, 0.2, [0, -0.08, 0], SKIN);
      return { arm: a, wrist, claws: this.claws(wrist, -0.16, 3, 0.115, 0.1, 0.28, 0.14, 0.16) };
    };
    this.arms = [arm(-1), arm(1)];
    this.prepareBlend();
    this.locomotion(0, 0, 0);
    this.fit(HEIGHT);
    this.root.add(this.slash.group, this.sparkle.mesh, this.sweat.group);
    this.finish();
  }

  protected attackHitBox(): HitBox {
    const strike = YOKAI_DEFS.noppera_tsurutsuru.circle!.strike;
    // ブロック: cy = 当たる 箱の 中心の 高さ（足もとから）・h = 上下の 長さ（地面の 0.1 上 〜 1.3）
    return { cx: 0, cy: 0.7, cz: -ST.reach / 2, w: strike.width, h: 1.2, d: ST.reach };
  }

  info(): Record<string, number> {
    return { bodyY: this.body.position.y, headYaw: this.head.rotation.y };
  }

  protected pose(p: YokaiPoseInput): void {
    const dt = Math.max(0, p.time - this.lastTime);
    this.lastTime = p.time;
    let slash = -1;
    let sparkle = 0;
    let sweat = false;
    const t = p.attackT;
    if (t >= 0) {
      this.riseT = -1;
      this.lastAttack = t;
      const swing = this.hitAt + MOTION.swingSeconds;
      if (t < this.hitAt) {
        // 合図: 走りの 形から ばんざいへ
        this.locomotion(p.time, this.runW, this.phase);
        this.snapshot();
        this.swipe(p.time, Math.min(E.cueEnd - 0.01, t < 0.25 ? t : 0.25 + (t - 0.25) * 0.4));
        this.blendFromSnapshot(t / 0.12);
        sparkle = (t / this.hitAt - 0.3) / 0.6;
      } else if (t < swing) {
        const u = t - this.hitAt;
        this.swipe(p.time, E.cueEnd + Math.min(u, 0.1) * 0.8);
        slash = u;
      } else {
        const u = t - swing;
        this.swipe(p.time, E.swingEnd);
        this.snapshot();
        this.sitDown(p.time, Math.max(0, u - 0.12));
        this.blendFromSnapshot(smooth(u / 0.2));
        slash = u + 0.12;
        sweat = u > MOTION.sweatAfter;
      }
    } else {
      // 隙が おわって 攻撃が 終わった ときだけ 立ち上がりを まぜる（パリィの 取り消しは まぜない）
      if (this.lastAttack >= this.attackSeconds - 0.05 && p.dieP < 0) this.riseT = 0;
      this.lastAttack = -1;
      this.runW += ((p.moving ? 1 : 0) - this.runW) * Math.min(1, dt * 12);
      this.phase = p.moveT / MOTION.stride;
      if (this.riseT >= 0) {
        this.sitDown(p.time, this.attackSeconds - this.hitAt - MOTION.swingSeconds);
        this.snapshot();
        this.locomotion(p.time, this.runW, this.phase);
        this.blendFromSnapshot(smooth(this.riseT / MOTION.riseSeconds));
        this.riseT += dt;
        if (this.riseT >= MOTION.riseSeconds) this.riseT = -1;
      } else this.locomotion(p.time, this.runW, this.phase);
    }
    this.effects(p.time, slash, sparkle, sweat);
  }

  private effects(time: number, slash: number, sparkle: number, sweat: boolean): void {
    this.slash.update(slash);
    if (sparkle > 0 && sparkle < 1) {
      const claw = this.arms[1].claws.children[1]!;
      claw.updateWorldMatrix(true, false);
      claw.localToWorld(tip.set(0, -0.3, 0));
      this.root.worldToLocal(tip);
    }
    this.sparkle.update(sparkle, tip);
    if (sweat) {
      this.head.updateWorldMatrix(true, false);
      this.head.localToWorld(headAt.set(0, 0.5, 0));
      this.root.worldToLocal(headAt);
    }
    this.sweat.update(sweat, time, headAt);
  }

  private enlarge(): void {
    this.head.scale.multiplyScalar(HEAD_K);
    for (const a of this.arms) a.claws.scale.multiplyScalar(CLAW_K);
  }

  /** 立つ・走る（w = 走りの 強さ 0〜1） */
  private locomotion(time: number, w: number, phase: number): void {
    this.resetJoints();
    this.runLegs(phase, w, 62 * DEG, 70 * DEG);
    const b = this.body;
    const idle = Math.sin((TAU * time) / 1.6);
    b.position.y = w * 0.09 * Math.abs(Math.sin(TAU * phase));
    b.rotation.x = -w * 14 * DEG;
    b.scale.set(1 - 0.01 * idle * (1 - w), 1 + 0.02 * idle * (1 - w), 1);
    this.head.rotation.z = lerp(4 * DEG * idle, 5 * DEG * Math.sin(TAU * phase), w);
    this.head.rotation.x = w * 8 * DEG;
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i]!;
      const s = i ? 1 : -1;
      const sw = Math.sin(TAU * (phase + (i ? 0 : 0.5)));
      a.arm.rotation.set(lerp(62 * DEG, 78 * DEG + 16 * DEG * sw, w), 0, s * lerp(24, 18, w) * DEG);
      a.wrist.rotation.x = lerp(-18, 10, w) * DEG;
    }
    this.enlarge();
  }

  /** ひっかく: ばんざい → ばってんに ふりおろす（t = 見本の 絵の 中の 秒） */
  private swipe(time: number, t: number): void {
    this.resetJoints();
    const b = this.body;
    const up = kf(t, SWIPE.up);
    const open = kf(t, SWIPE.open);
    const big = kf(t, SWIPE.big);
    b.scale.y = kf(t, SWIPE.squash);
    b.scale.x = b.scale.z = 1 / Math.sqrt(b.scale.y);
    b.rotation.x = DEG * kf(t, SWIPE.lean);
    b.position.z = kf(t, SWIPE.step);
    b.rotation.z = t > 0.18 && t < E.cueEnd ? 2.5 * DEG * Math.sin(TAU * 7 * time) : 0; // ぷるぷる（力を ためる）
    b.rotation.y = DEG * kf(t, SWIPE.twist);
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      l.hip.rotation.x = DEG * kf(t, SWIPE.hip[i]!);
      l.knee.rotation.x = -10 * DEG;
    }
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i]!;
      a.arm.rotation.set(up * DEG, 0, (i ? 1 : -1) * open * DEG);
      a.wrist.rotation.x = DEG * kf(t, SWIPE.wrist);
      a.claws.scale.setScalar(big);
    }
    this.enlarge();
  }

  private sitDown(time: number, v: number): void {
    this.resetJoints();
    this.sit(time, v);
    this.enlarge();
  }

  override dispose(): void {
    this.slash.dispose();
    this.sparkle.dispose();
    this.sweat.dispose();
    super.dispose();
  }
}
