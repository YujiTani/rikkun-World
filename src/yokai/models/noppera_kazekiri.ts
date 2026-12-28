import * as THREE from 'three';
import { DEG, type HitBox } from '../common';
import { dashOf, type DashInfo, type DashPart } from '../ai/dash';
import { YOKAI_STATS } from '../stats';
import { E, Noppera, SKIN, SKIN_SHADE, TAU, fill, kf, lerp, rows, smooth, type Arm, type Limb, type SkinDef } from './nopperaBase';
import { SlashFx, SparkleFx, StarFx } from './nopperaFx';

/**
 * かぜきりこぞう（長い 足と マフラー・黒い かみ・刀の ような 長い 爪）。見本 v2 の B（オーナー OK）の 形と ポーズの 写し。
 * 攻撃（NOPPERA-1 §4.4）: 走りながら 爪を ふり上げる（合図）→ ダッシュで ひっかく →（間: ふりむき・とびのき → かまえ → ダッシュ）…
 * → ぜんぶ よけられたら ころがって しりもちで 目が まわる（隙）／当てたら 立ち止まる。
 * 今の 区間と 進むのは 係（ai/dash.ts・circle.ts）。ここは その場の 絵だけ。区間を 渡されない とき（図鑑など）は 当てた ときの 流れ。
 */
const ST = YOKAI_STATS.noppera_kazekiri;
const STRIKE = dashOf('noppera_kazekiri')!;
const DASH_SECONDS = STRIKE.dashSteps / 60;

/** 服の 色（色ちがいの 表は content/yokai/noppera_kazekiri.ts） */
const AI = 0x34407e;
const AI_DARK = 0x232b5a;
const HAIR = 0x2a2740;
const SCARF = 0xffd23f;
const SCARF_DARK = 0xe9a91f;
const WHITE = 0xfff6e2;

/** 動きの 数（秒） */
const MOTION = {
  stride: 0.48, // 走りの 1 まわり
  dashStride: 0.26, // ダッシュ中の 足の 1 まわり
  riseSeconds: 0.3, // 隙の あと 立ち上がる 絵を 歩き出しに まぜる
  slashAfter: 0.35, // ダッシュが 始まって 爪の 光を 出すまで（すれちがう ころ）
  hopSeconds: STRIKE.hopSteps / 60, // 間の とびのき
  stopBlend: 0.2, // 当てた あと 立ち姿に まぜる
} as const;
const HEIGHT = 1.8;

/** ひっかきの 絵の 表（[絵の 中の 秒, 値]） */
type Keys = readonly (readonly [number, number])[];
const SWIPE = {
  crouch: [[0, 0], [0.18, -0.13], [E.cueEnd, -0.16], [E.swingEnd, 0.02], [E.followEnd, 0], [E.total, 0]] as Keys,
  step: [[0, 0], [0.2, 0.15], [E.cueEnd, 0.22], [E.swingEnd, -0.55], [E.followEnd, -0.5], [E.total, 0]] as Keys,
  lean: [[0, -34], [0.2, -20], [E.cueEnd, -22], [E.swingEnd, -14], [E.followEnd, -12], [E.total, 0]] as Keys,
  twist: [[0, 0], [0.2, -48], [E.cueEnd, -58], [E.hit, 5], [E.swingEnd, 42], [E.followEnd, 48], [E.total, 0]] as Keys,
  upR: [[0, -34], [0.2, 10], [E.cueEnd, 6], [E.hit, 88], [E.swingEnd, 80], [E.followEnd, 70], [E.total, 34]] as Keys,
  openR: [[0, 58], [0.2, 118], [E.cueEnd, 126], [E.hit, 24], [E.swingEnd, -48], [E.followEnd, -52], [E.total, 20]] as Keys,
  upL: [[0, -34], [0.2, 50], [E.cueEnd, 54], [E.swingEnd, -50], [E.followEnd, -46], [E.total, 34]] as Keys,
  openL: [[0, 34], [0.2, 10], [E.swingEnd, 46], [E.total, 20]] as Keys,
  big: [[0, 1], [0.2, 1.5], [E.followEnd, 1.4], [E.total, 1]] as Keys,
  flow: [[0, 1], [0.25, 0.35], [E.cueEnd, 0.3], [E.swingEnd, 1], [E.followEnd, 0.7], [E.total, 0]] as Keys,
  hip: [
    [[0, 30], [0.2, 62], [E.cueEnd, 66], [E.swingEnd, -22], [E.followEnd, -18], [E.total, -8]] as Keys,
    [[0, 30], [0.2, -10], [E.cueEnd, -14], [E.swingEnd, 58], [E.followEnd, 52], [E.total, 10]] as Keys,
  ],
  knee: [
    [[0, 20], [0.2, 62], [E.cueEnd, 66], [E.swingEnd, 12], [E.total, 6]] as Keys,
    [[0, 20], [0.2, 34], [E.cueEnd, 36], [E.swingEnd, 34], [E.total, 6]] as Keys,
  ],
};

const tip = new THREE.Vector3();
const headAt = new THREE.Vector3();

export class NopperaKazekiri extends Noppera {
  readonly id = 'noppera_kazekiri';
  readonly displayName = 'かぜきりこぞう';
  /** 係が 毎ステップ 渡す 今の 区間（回数と 当たりで 長さが かわる） */
  private section: DashInfo | null = null;
  /** さいごに 見た 区間（歩き出しに まぜる 形を えらぶ） */
  private lastPart: DashPart = 'stop';
  readonly hitAt = ST.hitSeconds;
  readonly moveSpeed = ST.speed;
  protected readonly hipY = 0.62;
  protected readonly stride = MOTION.stride;
  protected readonly riseSeconds = MOTION.riseSeconds;
  protected readonly restAt = 0; // 使わない（resting で 区間を 見る）
  protected readonly legs: readonly [Limb, Limb];
  protected readonly arms: readonly [Arm, Arm];
  private readonly tails: THREE.Group[] = [];
  private readonly tuft: THREE.Group;
  private readonly slash = new SlashFx([{ center: [0, 0.72, -0.2], r: 1.2, from: 1.5, to: -1.35, roll: -0.38 }], 0.06);
  private readonly sparkle = new SparkleFx();
  private readonly stars = new StarFx();

  constructor() {
    super();
    const c = this.chest;
    c.position.y = 0.62;
    const cloth: SkinDef = {
      front: rows((x, y) => {
        const d = x - 7.5 + (y - 4) * 0.55;
        return y >= 13 ? 'O' : Math.abs(d) < 1.3 ? 'W' : 'A';
      }),
      back: rows((_x, y) => (y >= 13 ? 'O' : 'A')),
      side: rows((_x, y) => (y >= 13 ? 'O' : 'A')),
      top: fill('A'),
    };
    this.skinned(c, 0.4, 0.38, 0.28, [0, 0.17, 0], cloth, { A: AI, W: WHITE, O: WHITE });
    this.plain(c, 0.46, 0.14, 0.34, [0, -0.04, 0], AI_DARK);
    // マフラー（首まきと、うしろに ながれる 3 だん）
    this.plain(c, 0.5, 0.14, 0.46, [0, 0.4, 0], SCARF);
    let par: THREE.Object3D = this.group(c, [0.1, 0.42, 0.2]);
    for (let i = 0; i < 3; i++) {
      const g = this.group(par, [0, 0, i === 0 ? 0 : 0.34]);
      this.plain(g, 0.24 - i * 0.03, 0.07, 0.36, [0, 0, 0.17], i % 2 ? SCARF_DARK : SCARF);
      this.tails.push(g);
      par = g;
    }
    // 頭: 黒い かみで 顔の まわりを かこむ（中が からっぽ が 目立つ）
    const h = this.head;
    h.position.y = 0.45;
    const zig = [5, 6, 5, 4, 3, 4, 5, 4, 3, 2, 3, 4, 3, 4, 5, 6];
    this.skinned(
      h,
      0.56,
      0.52,
      0.52,
      [0, 0.27, 0],
      {
        front: rows((x, y) => (y < zig[x]! || ((x === 0 || x === 15) && y < 11) ? 'H' : y >= 15 ? 'D' : 'S')),
        back: rows((_x, y) => (y < 14 ? 'H' : 'S')),
        side: rows((x, y) => (y < 6 || (x < 9 && y < 13) ? 'H' : 'S')),
        top: fill('H'),
        bottom: fill('S'),
      },
      { S: SKIN, D: SKIN_SHADE, H: HAIR },
    );
    this.tuft = this.group(h, [0, 0.5, 0.12]);
    const tie = rows((x) => (x >= 11 && x <= 13 ? 'W' : 'H'));
    this.skinned(this.tuft, 0.2, 0.22, 0.5, [0, 0.1, 0.16], { front: fill('H'), back: fill('H'), side: tie, top: rows((_x, y) => (y >= 2 && y <= 4 ? 'W' : 'H')) }, { H: HAIR, W: WHITE });
    const leg = (x: number): Limb => this.leg(x, this.hipY, [0.18, 0.28, 0.2], AI_DARK, [0.13, 0.32, 0.13], WHITE, [0.18, 0.07, 0.36]);
    this.legs = [leg(-0.12), leg(0.12)];
    const arm = (s: number): Arm => {
      const a = this.group(c, [s * 0.26, 0.3, 0]);
      this.plain(a, 0.13, 0.34, 0.15, [0, -0.15, 0], AI);
      const wrist = this.group(a, [0, -0.32, 0]);
      this.plain(wrist, 0.17, 0.12, 0.15, [0, -0.05, 0], SKIN);
      return { arm: a, wrist, claws: this.claws(wrist, -0.1, 3, 0.08, 0.065, 0.42, 0.085, 0.2, 0.3) };
    };
    this.arms = [arm(-1), arm(1)];
    this.prepareBlend();
    this.locomotion(0, 0, 0);
    this.fit(HEIGHT);
    this.root.add(this.slash.group, this.sparkle.mesh, this.stars.group);
    this.finish();
  }

  get attackSeconds(): number {
    return this.section ? this.section.end / 60 : ST.attackSeconds;
  }

  setDash(info: DashInfo | null): void {
    this.section = info;
  }

  /** ひとだまを うすくして 星を 出すのは 隙だけ（当てた あとの 1 秒は しない） */
  protected override resting(): boolean {
    return this.section?.part === 'recover';
  }

  /** ダッシュ中の 体の 当たり（動くのは 係。当たりは contact.ts が 毎ステップ 見る） */
  protected attackHitBox(): HitBox {
    // ブロック: cy = 当たる 箱の 中心の 高さ（足もとから）・h = 上下の 長さ
    return { cx: 0, cy: 0.9, cz: 0, w: STRIKE.halfWidth * 2, h: 1.8, d: STRIKE.halfDepth * 2 };
  }

  protected attackPose(time: number, t: number): void {
    const d = this.section;
    // 区間と その 区間の 秒
    let part: DashPart;
    let u: number;
    if (d) {
      part = d.part;
      u = d.step / 60;
    } else if (t < this.hitAt) {
      part = 'cue';
      u = t;
    } else if (t < this.hitAt + DASH_SECONDS) {
      part = 'dash';
      u = t - this.hitAt;
    } else {
      part = 'stop';
      u = t - this.hitAt - DASH_SECONDS;
    }
    this.lastPart = part;
    switch (part) {
      case 'cue':
        this.raise(time, u);
        break;
      case 'dash':
        this.swipe(time, 0.4);
        this.snapshot();
        this.dash(time, u / MOTION.dashStride);
        this.blendFromSnapshot(u / 0.06);
        this.fx.slash = u - MOTION.slashAfter + 0.13;
        break;
      case 'gap':
        this.ready(time, u);
        break;
      case 'roll': {
        const r = u / (STRIKE.rollSteps / 60);
        this.dash(time, 0);
        this.snapshot();
        this.roll(time, smooth(r));
        this.blendFromSnapshot(r / 0.15);
        break;
      }
      case 'recover':
        this.roll(time, 1);
        this.snapshot();
        this.dizzy(time, u);
        this.blendFromSnapshot(u / 0.12);
        this.fx.stars = Math.min(1, u / 0.2);
        break;
      case 'stop':
        this.dash(time, 0);
        this.snapshot();
        this.locomotion(time, 0, 0);
        this.blendFromSnapshot(u / MOTION.stopBlend);
        break;
      default: {
        const unreachable: never = part;
        throw new Error(`noppera_kazekiri: 知らない 区間 ${String(unreachable)}`);
      }
    }
  }

  /** 合図: 走りながら 右の 爪を まっすぐ 上へ ふり上げる（影だけで「くるぞ」と 分かる） */
  private raise(time: number, u: number): void {
    this.locomotion(time, 1, time / this.stride);
    this.snapshot();
    const [left, right] = this.arms;
    right.arm.rotation.set(172 * DEG, 0, 24 * DEG);
    right.claws.scale.setScalar(1.7);
    left.arm.rotation.set(-40 * DEG, 0, -44 * DEG);
    this.body.rotation.x = -18 * DEG;
    this.head.rotation.x = 14 * DEG;
    this.blendFromSnapshot(u / 0.1);
    this.fx.sparkle = u / this.hitAt;
  }

  /** 間: ぴょんと 下がりながら ふりむき → ひくく かまえて 爪が「しゃきん」 */
  private ready(time: number, u: number): void {
    if (u <= MOTION.hopSeconds) {
      const k = u / MOTION.hopSeconds;
      this.locomotion(time, 0, 0);
      this.body.position.y = 0.22 * Math.sin(Math.PI * k);
      for (let i = 0; i < this.arms.length; i++) this.arms[i]!.arm.rotation.set(20 * DEG, 0, (i ? 1 : -1) * 70 * DEG);
      return;
    }
    const v = u - MOTION.hopSeconds;
    this.dash(time, 0);
    this.snapshot();
    this.swipe(time, 0.3);
    this.blendFromSnapshot(v / 0.08);
    this.fx.sparkle = v / ((STRIKE.gapSteps - STRIKE.hopSteps) / 60);
  }

  protected restEndPose(time: number): void {
    if (this.lastPart === 'recover') this.dizzy(time, STRIKE.recoverSteps / 60);
    else this.locomotion(time, 0, 0);
  }

  protected effects(time: number): void {
    const { slash, sparkle, stars } = this.fx;
    this.slash.update(slash);
    if (sparkle > 0 && sparkle < 1) {
      const claw = this.arms[1].claws.children[1]!;
      claw.updateWorldMatrix(true, false);
      claw.localToWorld(tip.set(0, -0.45, 0));
      this.root.worldToLocal(tip);
    }
    this.sparkle.update(sparkle, tip);
    if (stars > 0) {
      this.head.updateWorldMatrix(true, false);
      this.head.localToWorld(headAt.set(0, 0.8, 0));
      this.root.worldToLocal(headAt);
    }
    this.stars.update(stars, time, headAt);
  }

  /** マフラーと かみ（flow = うしろへ ながれる 強さ 0〜1・w = 走りの 強さ） */
  private cloth(time: number, flow: number, w: number): void {
    for (let i = 0; i < this.tails.length; i++) {
      const g = this.tails[i]!;
      g.rotation.x = (i === 0 ? lerp(62, 6 + 30 * w, flow) : lerp(8, 0, flow)) * DEG + lerp(3, 15, flow) * DEG * Math.sin(TAU * (time * (flow > 0.5 ? 2.5 : 0.5) - i * 0.22));
      g.rotation.y = lerp(0, 9, flow) * DEG * Math.sin(TAU * (time * 2.5 - i * 0.2) + 1);
    }
    this.tuft.rotation.set(-lerp(12, 0, flow) * DEG, 0, 0);
  }

  protected locomotion(time: number, w: number, phase: number): void {
    this.resetJoints();
    this.runLegs(phase, w, 66 * DEG, 85 * DEG);
    this.cloth(time, w, w);
    const b = this.body;
    const idle = Math.sin((TAU * time) / 2);
    b.position.y = w * (0.1 * Math.abs(Math.sin(TAU * phase)) - 0.06);
    b.rotation.x = -w * 34 * DEG;
    this.head.rotation.x = w * 26 * DEG + 2 * DEG * idle * (1 - w);
    for (let i = 0; i < this.legs.length; i++) this.legs[i]!.hip.rotation.x += w * 26 * DEG + (1 - w) * (i ? 10 : -8) * DEG;
    for (let i = 0; i < this.arms.length; i++) {
      // 走る: 両手の 爪を うしろへ ひろげる（つばめの つばさ）
      const a = this.arms[i]!;
      const s = i ? 1 : -1;
      a.arm.rotation.set(lerp(34 + 3 * idle, -34 + 5 * Math.sin(TAU * 2 * phase), w) * DEG, 0, s * lerp(20, 58, w) * DEG);
      a.wrist.rotation.x = lerp(14, -8, w) * DEG;
    }
  }

  /** ひくく かがんで 右手を うしろへ 引く → 横に ふりぬく（t = 見本の 絵の 中の 秒） */
  private swipe(time: number, t: number): void {
    this.resetJoints();
    this.cloth(time, kf(t, SWIPE.flow), 0);
    const b = this.body;
    b.position.y = kf(t, SWIPE.crouch);
    b.position.z = kf(t, SWIPE.step);
    b.rotation.x = DEG * kf(t, SWIPE.lean);
    b.rotation.y = DEG * kf(t, SWIPE.twist);
    this.head.rotation.y = -0.8 * b.rotation.y;
    this.head.rotation.x = -0.6 * b.rotation.x;
    const [left, right] = this.arms;
    right.arm.rotation.set(DEG * kf(t, SWIPE.upR), 0, DEG * kf(t, SWIPE.openR));
    left.arm.rotation.set(DEG * kf(t, SWIPE.upL), 0, -DEG * kf(t, SWIPE.openL));
    right.claws.scale.setScalar(kf(t, SWIPE.big));
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      l.hip.rotation.x = DEG * kf(t, SWIPE.hip[i]!);
      l.knee.rotation.x = -DEG * kf(t, SWIPE.knee[i]!);
    }
  }

  /** ダッシュ: つばさの ように 両手を 横へ（phase = 足の 位相） */
  private dash(time: number, phase: number): void {
    this.locomotion(time, 1, phase);
    this.body.rotation.x = -48 * DEG;
    this.body.position.y = -0.02;
    this.head.rotation.x = 40 * DEG;
    for (let i = 0; i < this.tails.length; i++) this.tails[i]!.rotation.x = (i === 0 ? 48 : 0) * DEG + 14 * DEG * Math.sin(TAU * (time * 3 - i * 0.22));
    for (let i = 0; i < this.legs.length; i++) this.legs[i]!.hip.rotation.x += 14 * DEG;
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i]!;
      a.arm.rotation.set(66 * DEG, 0, (i ? 1 : -1) * 78 * DEG);
      a.claws.scale.setScalar(1.5);
    }
  }

  /** 前へ 1 回転（k = 0〜1。まるまって ころがる） */
  private roll(time: number, k: number): void {
    this.locomotion(time, 0, 0);
    const a = -TAU * k;
    const c = 0.62;
    this.body.rotation.x = a;
    this.body.position.set(0, c - c * Math.cos(a) - 0.12 * Math.sin(Math.PI * k), -c * Math.sin(a));
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      l.hip.rotation.x = 105 * DEG;
      l.knee.rotation.x = -100 * DEG;
    }
    for (let i = 0; i < this.arms.length; i++) this.arms[i]!.arm.rotation.set(70 * DEG, 0, (i ? 1 : -1) * 20 * DEG);
    this.head.rotation.x = -20 * DEG;
  }

  /** しりもちで 目が まわる（v = すわってからの 秒） */
  private dizzy(time: number, v: number): void {
    this.resetJoints();
    this.sit(time, v, 0.12, 34);
    const w = TAU * v * 1.1;
    this.chest.rotation.set(9 * DEG * Math.cos(w), 0, 13 * DEG * Math.sin(w));
    this.head.rotation.set(10 * DEG * Math.cos(w + 0.7) - 6 * DEG, 0, 17 * DEG * Math.sin(w + 0.7));
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i]!;
      a.arm.rotation.set(18 * DEG, 0, (i ? 1 : -1) * 30 * DEG);
      a.wrist.rotation.x = 0;
    }
    this.tuft.rotation.set(0, 0, 30 * DEG * Math.sin(w));
    for (let i = 0; i < this.tails.length; i++) this.tails[i]!.rotation.set((i === 0 ? 58 : i === 1 ? -40 : -10) * DEG, 0, 0);
  }

  override dispose(): void {
    this.slash.dispose();
    this.sparkle.dispose();
    this.stars.dispose();
    super.dispose();
  }
}
