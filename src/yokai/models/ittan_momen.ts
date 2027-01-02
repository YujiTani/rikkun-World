import * as THREE from 'three';
import { DEG, FOCUS_MAT, YokaiBase, type HitBox, type YokaiPoseInput } from '../common';
import type { SoarPhase } from '../ai/entity';
import { YOKAI_STATS } from '../stats';
import { MomenCloth, type ClothPose } from './ittan_momenCloth';
import { DAY, NIGHT, stageTextures, type FaceName } from './ittan_momenParts';
import { GrabMarks, ringCenter, wrapAxis } from './ittan_momenWrap';
import { MomenHearts } from './ittan_momenHearts';
import { GRAB_TUNING as G } from '../ai/soarTuning';

/**
 * いったんもめん（大きな 顔の ある 1 枚の 布と、ひらひらの 手 2 本）。見本 6 版の 形と 動き（曲がる 面は ittan_momenCloth.ts）。
 * 前 = -Z。描画 4 回（おもて・うら・手の 根もと・手の 先）・三角形 244。段（まわる・合図・突進 …）は ai/soar.ts が setSoar で 教える。当たりも ai/soar.ts が 見る。
 */
const ST = YOKAI_STATS.ittan_momen;

/** 体の 足もとから 見た 首の 付け根の 場所（ブロック） */
const ORIGIN_Y = 0.35;
const ORIGIN_Z = 0;
/** へたって いる 間、布の 下が 体の 足もとより これ以上 下がらない（ブロック。足もとは 地面の 0.5 上） */
const SINK = 0.45;
/** まわる ときの かたむき（ラジアン）と しっぽの 曲がり（度） */
const BANK = 0.32;
const TAIL_BEND = 70;

const CIRCLE: Readonly<ClothPose> = { raise: 84, amp: 25, speed: 0.75, twist: 0, pinch: 0, edge: 0.07, bend: 0, fold: 0, flop: 6, sway: 30, k: 2.0, lift: 2, tip: 0, sweep: 14, aw: 1.1 };
const WRING: Readonly<ClothPose> = { raise: 78, amp: 4, speed: 0.6, twist: 540, pinch: 0.7, edge: 0.01, bend: 0, fold: 0, flop: 0, sway: 0, k: 2, lift: 46, tip: 18, sweep: 4, aw: 0.7 };
const DIVE: Readonly<ClothPose> = { raise: 88, amp: 9, speed: 3, twist: 0, pinch: 0.1, edge: 0.08, bend: 0, fold: 0, flop: -6, sway: 10, k: 3.1, lift: 14, tip: 0, sweep: 52, aw: 1.1 };
const LIMP: Readonly<ClothPose> = { raise: 70, amp: 2, speed: 0.5, twist: 0, pinch: 0, edge: 0.05, bend: 40, fold: 1, flop: 34, sway: 0, k: 1, lift: -20, tip: 14, sweep: 6, aw: 0.3 };
/** まきつき落とし（見本と 同じ 数）: 輪・つかみに 来る（手を 前へ）・まいて はこぶ・よけられて すまき */
const RING: Readonly<ClothPose> = { ...CIRCLE, amp: 0, sway: 0, edge: 0.03, lift: 20, tip: 20, sweep: 0, aw: 0.3, speed: 1 };
const REACH: Readonly<ClothPose> = { ...DIVE, amp: 13, speed: 1.9, lift: 22, tip: 16, sweep: -38, aw: 0.7 };
const HOLD: Readonly<ClothPose> = { ...CIRCLE, amp: 0, sway: 0, raise: 86, flop: 8, edge: 0.03, lift: 14, tip: 6, sweep: -8, aw: 0.5, speed: 1.3 };
const SELF: Readonly<ClothPose> = { ...HOLD, lift: -14, tip: 18, aw: 0.35, speed: 0.7, flop: 24 };
/** ブロック: まきつきの じくの まん中の 高さ（胴。足もとから）・よけられて すまきの ときの 高さ */
const BODY_Y = 0.9;
const SELF_Y = 0.5;
/** 友だちの リボンの 色（水色。ふちの 赤と まざらない） */
const RIBBON = 0x5fd8ff;
/** 青い フラッシュの 色の かけ算（よるの 藍色の 布が 明るい 青に 見える） */
const FLASH = { r: 0.7, g: 1.8, b: 3 } as const;
/** MOMEN-1 §3: 人を 乗せて いる 形。顔の 布を 水平に ねかせて 前を かくさない。波は 小さく（見本 momen/ride） */
const RIDE: Readonly<ClothPose> = { raise: 18, amp: 13, speed: 0.75, twist: 0, pinch: 0, edge: 0.05, bend: 0, fold: 0, flop: 8, sway: 16, k: 2.0, lift: 8, tip: 4, sweep: 12, aw: 0.8 };
/** 秒: 乗る 形へ かわる・もどる 長さ */
const RIDE_BLEND = 0.4;
/** go = 前への 速さ 0〜1・up = 上がる +1 〜 下がる −1・turn = 曲がり −1（左）〜 +1（右）・dip = 乗った ときの 沈み */
export interface RideLook {
  go: number;
  up: number;
  turn: number;
  dip: number;
}
/** しぐさ（MOMEN-1 §4.5・§4.8）の 長さ（秒）と 大きさ: 首ふりは 体を 左右に（ラジアン・1 秒の 回数）、あくびは そって のびる */
const SHAKE = { sec: 0.7, turn: 0.45, hz: 3 } as const;
const YAWN = { sec: 1.6, lean: 0.35, raise: 16, lift: 34 } as const;
const KEYS = Object.keys(CIRCLE) as (keyof ClothPose)[];

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 合図の くるくる（ラジアン。g = 合図の ステップ） */
const spin = (g: number): number => {
  const u = Math.max(0, g - 8) / 60;
  return -TAU * 1.5 * (u - 0.35 * (1 - Math.exp(-u / 0.35)));
};

/** 水色の リボン: 羽 2 枚と たれ 2 本 ＋ 結び目（三角形 5・描画 1） */
function makeRibbon(): THREE.Mesh {
  const w = 0.55;
  const h = 0.3;
  const tri = (...p: number[]): number[] => p;
  const pos: number[] = [];
  for (const side of [-1, 1]) {
    // 羽（上から 見て 大きく 見える ように 少し ねかせる）
    pos.push(...tri(0, 0.06, 0, side * w, 0.06 + h, -0.12, side * w, 0.06 - h * 0.6, 0.18));
    // たれ
    pos.push(...tri(0, 0.04, 0, side * 0.36, -0.06, 0.52, side * 0.12, -0.04, 0.58));
  }
  pos.push(...tri(-0.12, 0.12, -0.08, 0.12, 0.12, -0.08, 0, 0.1, 0.14));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: RIBBON, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

export class IttanMomen extends YokaiBase {
  readonly id = 'ittan_momen';
  readonly displayName = 'いったんもめん';
  readonly attackSeconds = ST.attackSeconds;
  readonly hitAt = ST.hitSeconds;
  readonly moveSpeed = ST.speed;

  /** 段ごとの 向き・たおれの 回転 */
  private readonly body = this.group(this.rig, [0, ORIGIN_Y, ORIGIN_Z]);
  /** 頭の 印が ついて くる 所 */
  private readonly head = this.group(this.body);
  private readonly cloth = new MomenCloth();
  private readonly topMat = this.clothMat(stageTextures(null));
  private readonly underMat = this.clothMat(stageTextures('night'));
  private readonly handBaseMat = new THREE.MeshBasicMaterial({ color: NIGHT.W, vertexColors: true });
  private readonly handTipMat = new THREE.MeshBasicMaterial({ color: NIGHT.T, vertexColors: true });
  private faceName: Exclude<FaceName, 'day'> = 'night';
  private daylight = false;

  private phase: SoarPhase = 'idle';
  private phaseStep = 0;
  private pitch = 0;
  /** まわる 向き（1 = 右まわり） */
  private turn: 1 | -1 = 1;
  private wave = 0;
  private lastTime = 0;
  /** へたって から の 秒 */
  private limpT = 0;
  private hullWidth = 0.05;
  private readonly now: ClothPose = { ...CIRCLE };
  /** まわる 形（曲がりは 向きで かわる） */
  private readonly ring: ClothPose = { ...CIRCLE };
  private readonly rot = new THREE.Quaternion();
  /** 今の 攻撃と、布が まきついた まま（ほどき中）か */
  private move: 'dive' | 'grab' = 'dive';
  private wrapped = false;
  private sec = 0;
  /** 布を 輪の まん中・まきつきの じくへ よせる わりあいと、じくの 高さ */
  private ringA = 0;
  private axisA = 0;
  private axisY = BODY_Y;
  private readonly at = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private grabMarks: GrabMarks | null = null;
  /** 友だちの しるし（水色の 大きい リボン。しっぽ。はじめて 使う とき 作る） */
  private ribbon: THREE.Mesh | null = null;
  private hearts: MomenHearts | null = null;
  /** 乗せて いる ときの ようす（null = 乗せて いない。形は rideOn が 0 に なる まで のこる） */
  private ride: Readonly<RideLook> | null = null;
  private readonly lastLook: RideLook = { go: 0, up: 0, turn: 0, dip: 0 };
  private rideOn = 0;
  private readonly rideNow: ClothPose = { ...RIDE };
  private flashing = false;
  private gestureKind: 'shake' | 'yawn' | null = null;
  private gestureT = 0;
  private readonly plain = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private readonly tinted = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];

  constructor() {
    super();
    for (const [geo, mat, color] of [
      [this.cloth.top, this.topMat, NIGHT.W!],
      [this.cloth.under, this.underMat, NIGHT.T!],
      [this.cloth.handBase, this.handBaseMat, NIGHT.W!],
      [this.cloth.handTip, this.handTipMat, NIGHT.T!],
    ] as const) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false; // 頂点を 書きかえるので
      this.addPart(this.body, mesh, color);
    }
    const hull = new THREE.Mesh(this.cloth.hull, FOCUS_MAT);
    hull.visible = false;
    hull.frustumCulled = false;
    hull.userData.focusHull = true;
    this.body.add(hull);
    this.extraHull = {
      mesh: hull,
      build: (w) => this.cloth.writeHull((this.hullWidth = w)),
    };
    // 大きさ（finish が 読む）の 前に 布の 形を 作る
    this.apply(0);
    this.cloth.writeHull(this.hullWidth);
    this.finish();
    this.grabMarks = new GrabMarks(this.root); // 大きさを はかった あとに 足す
  }

  private clothMat(maps: ReturnType<typeof stageTextures>): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ map: maps[1], vertexColors: true, alphaTest: 0.5 });
    mat.userData.stageMaps = maps;
    mat.userData.base = mat.color.getHex(); // フラッシュの 色を もとの 色と おぼえない ように
    return mat;
  }

  protected override headGroup(): THREE.Object3D {
    return this.head;
  }

  /** ai/soar.ts が 毎ステップ 教える: 段・その 段の 何ステップ目か・上下の かたむき（ラジアン）・まわる 向き */
  setSoar(phase: SoarPhase, step: number, pitch: number, turn: 1 | -1 = 1, move: 'dive' | 'grab' = 'dive', flash = false): void {
    this.move = move;
    this.flash(flash);
    this.phase = phase;
    this.phaseStep = step;
    this.pitch = pitch;
    this.turn = turn;
  }

  /** 乗れない とき 首を ふる（§4.5） */
  shake(): void {
    this.gestureKind = 'shake';
    this.gestureT = 0;
  }

  /** のこり 1 分の あくび（§4.8） */
  yawn(): void {
    this.gestureKind = 'yawn';
    this.gestureT = 0;
  }

  /** 今の しぐさ（なければ null） */
  get gesture(): 'shake' | 'yawn' | null {
    return this.gestureKind;
  }

  /** 形（now）と 向き（body）を 決めた あと・布を まげる 前に 足す */
  private playGesture(dt: number): void {
    if (!this.gestureKind) return;
    this.gestureT += dt;
    const yawn = this.gestureKind === 'yawn';
    const u = this.gestureT / (yawn ? YAWN.sec : SHAKE.sec);
    if (u >= 1) {
      this.gestureKind = null;
      return;
    }
    if (yawn) {
      const env = Math.sin(Math.PI * u);
      this.now.raise += YAWN.raise * env;
      this.now.lift += YAWN.lift * env;
      this.body.rotation.x += YAWN.lean * env;
    } else this.body.rotation.y += SHAKE.turn * (1 - u) * Math.sin(this.gestureT * SHAKE.hz * TAU);
  }

  /** MOMEN-1 PR 3: 人を 乗せる 形に する（null = もどす）。乗せて いる 間は 友だちの ハートを 出さない */
  setRide(look: Readonly<RideLook> | null): void {
    if (look) this.hearts?.restart();
    this.ride = look;
  }

  /** 人が すわる 所（布の まん中の 線の 首から back ブロック うしろ）の 世界の 位置 */
  rideSeat(back: number, out: THREE.Vector3): THREE.Vector3 {
    const c = this.cloth.shape.c;
    const f = this.cloth.shape.neckRow + back / (this.cloth.shape.length / this.cloth.shape.rows);
    const i = Math.min(c.length - 2, Math.floor(f));
    this.body.updateWorldMatrix(true, false);
    return out.copy(c[i]!).lerp(c[i + 1]!, f - i).applyMatrix4(this.body.matrixWorld);
  }

  private poseRide(dt: number): void {
    const r = this.lastLook;
    if (this.ride) Object.assign(r, this.ride);
    this.rideOn = clamp01(this.rideOn + (this.ride ? dt : -dt) / RIDE_BLEND);
    const on = smooth(this.rideOn);
    const t = this.rideNow;
    const up = Math.max(0, r.up);
    const down = Math.max(0, -r.up);
    Object.assign(t, RIDE);
    t.speed = RIDE.speed + 0.55 * r.go + 0.5 * up;
    t.amp = RIDE.amp + 3 * r.go;
    t.raise = RIDE.raise + 6 * up + 12 * down - 4 * r.go;
    t.bend = -48 * r.turn;
    t.sweep = RIDE.sweep + 34 * r.go;
    t.lift = RIDE.lift + 26 * down;
    t.aw = RIDE.aw + 1.1 * up - 0.3 * r.go * (1 - up);
    this.ring.bend = 0;
    this.mix(CIRCLE, t, on);
    const b = this.body.rotation;
    b.order = 'YXZ';
    b.set((0.3 * up - 0.16 * down - 0.07 * r.go) * on, 0, -0.3 * r.turn * on);
    this.body.position.set(0, ORIGIN_Y - 0.28 * r.dip, ORIGIN_Z);
    this.cloth.bend.ring = this.cloth.bend.hold = this.cloth.bend.wind = this.ringA = this.axisA = 0;
    this.wave = (this.wave + dt * this.now.speed * Math.PI * 2) % (Math.PI * 2 * 1000);
    this.setFace('night');
    this.playGesture(dt);
    this.apply(Infinity);
    // かくれた 物（ねらいの 縁・「！」）も 形に 合わせる（大きさを はかる とき 立った 形が のこらない ように）
    if (this.rideOn < 1) this.cloth.writeHull(this.hullWidth);
    this.grabMarks?.showBang(0, 0, 0, 0);
    this.grabMarks?.showStars(false, this.to, this.sec);
  }

  protected attackHitBox(): HitBox {
    return { cx: 0, cy: 0.5, cz: -0.5, w: 1, h: 1, d: 1 };
  }

  protected pose(p: YokaiPoseInput): void {
    const dt = Math.min(0.5, Math.max(0, p.time - this.lastTime));
    this.lastTime = p.time;
    this.sec = p.time;
    if (this.ride || this.rideOn > 0) return this.poseRide(dt);
    let phase = this.phase;
    let step = this.phaseStep;
    // 見本ページ（attack だけ 呼ぶ）でも 合図 → 突進 → 隙 が 見える ように
    if (phase === 'idle' && p.attackT >= 0) {
      const t = p.attackT;
      phase = t < 1 ? 'windup' : t < this.hitAt ? 'dive' : 'recover';
      step = Math.round((t < 1 ? t : t < this.hitAt ? t - 1 : t - this.hitAt) * 60);
    }
    this.limpT = phase === 'fall' || phase === 'recover' ? this.limpT + dt : 0;
    const b = this.cloth.bend;
    b.ring = b.hold = b.wind = this.ringA = this.axisA = 0;
    if (!this.grabTarget(phase, step)) this.target(phase, step / 60);
    this.playGesture(dt);
    this.wave = (this.wave + dt * this.now.speed * Math.PI * 2) % (Math.PI * 2 * 1000);
    this.apply(b.hold <= 0 && (phase === 'fall' || phase === 'recover' || phase === 'rise') ? SINK : Infinity);
    this.marks(phase, step);
  }

  /** まきつき落としの 間の 布の 形（見本の 動き）。ふつうの 形で よければ false */
  private grabTarget(phase: SoarPhase, g: number): boolean {
    const grab = this.move === 'grab';
    if (phase === 'hold') this.wrapped = true;
    else if (grab && (phase === 'overshoot' || phase === 'recover')) this.wrapped = true;
    else if (phase !== 'rise') this.wrapped = false;
    if (!grab || phase === 'fall' || phase === 'idle' || phase === 'circle' || (phase === 'rise' && !this.wrapped)) return false;
    const r = this.body.rotation;
    r.order = 'YXZ';
    this.body.position.set(0, ORIGIN_Y, ORIGIN_Z);
    const b = this.cloth.bend;
    let face: Exclude<FaceName, 'day'> = 'night';
    if (phase === 'windup') {
      // まるい輪に なって くるくる（輪が こちらから 見える ように 横を むく）
      const k = smooth(g / 14);
      b.ring = this.ringA = k;
      this.mix(CIRCLE, RING, k);
      r.set(spin(g), (Math.PI / 2) * k, 0);
    } else if (phase === 'dive') {
      const k = smooth(g / 16);
      b.ring = this.ringA = 1 - k;
      this.mix(RING, REACH, k);
      const from = spin(G.windupSteps);
      const goal = Math.round((from - 1.2) / TAU) * TAU - 0.18;
      r.set(lerp(from, goal, 1 - (1 - clamp01(g / 20)) ** 2), (Math.PI / 2) * (1 - k), 0.1 * Math.sin(this.sec * 9) * k);
    } else if (phase === 'hold') {
      const u = clamp01(g / G.wrapSteps);
      const turn = smooth(u / 0.5);
      b.hold = turn;
      b.wind = clamp01((u - 0.2) / 0.8) ** 1.25;
      this.axisA = turn;
      this.axisY = BODY_Y;
      this.mix(REACH, HOLD, turn);
      const l = Math.max(0, g - G.wrapSteps);
      const on = smooth(l / 20);
      // 空では 手を ぱたぱた
      this.now.lift += 34 * Math.sin(this.sec * TAU * 2.2) * on;
      this.now.tip += 22 * Math.sin(this.sec * TAU * 2.2 - 0.9) * on;
      // 顔は 進んで きた 向きの まま（こちらを 向く）。大きな 布が 人の うしろ、帯が 胴の まわり
      r.set(-0.18 * (1 - turn), 0, 0.09 * Math.sin((l / 60) * 2.6 + 0.6) * on);
    } else if (phase === 'rise') {
      // はなした: ほどける
      b.wind = 1 - smooth(g / 16);
      b.hold = 1 - smooth((g - 9) / 16);
      this.axisA = 1 - smooth(g / 10);
      this.mix(HOLD, this.ring, smooth((g - 8) / 40));
      r.set(0, 0, 0);
    } else {
      // よけられた: 行きすぎて じぶんが すまき
      const t = phase === 'overshoot' ? g : G.overshootSteps + g;
      const k = smooth(t / 14);
      b.hold = k;
      b.wind = clamp01((t - 6) / 24) ** 1.2;
      this.axisA = k;
      this.axisY = SELF_Y;
      this.mix(REACH, SELF, k);
      const dizzy = smooth((t - 24) / 20);
      const z = Math.max(0, t - G.overshootSteps) / 60;
      const yaw = -0.4 * smooth(t / 16) - TAU * smooth((t - 6) / 30) + 0.35 * Math.sin(z * 2.3) * dizzy;
      r.set(0.1 * Math.sin(z * 5.2) * dizzy - 0.18 * (1 - smooth(t / 10)), yaw, 0.2 * Math.sin(z * 4.1) * dizzy);
      face = t < 14 ? 'bite' : 'dizzy';
    }
    this.setFace(face);
    return true;
  }

  private marks(phase: SoarPhase, g: number): void {
    const caught = phase === 'hold' && g > 6 && g < 46;
    this.grabMarks?.showBang(caught ? smooth((g - 6) / 5) : 0, 0, 2.3, 0);
    const dizzy = this.move === 'grab' && phase === 'recover';
    if (dizzy) this.to.copy(this.head.position).applyQuaternion(this.body.quaternion).add(this.body.position);
    this.grabMarks?.showStars(dizzy, this.to, this.sec);
  }

  /** 青い フラッシュ（パリィできない 合図）。ほかの 係が 色を ぬりなおしたら それを もとの 色に する */
  private flash(on: boolean): void {
    if (!on && !this.flashing) return;
    const mats = [this.topMat, this.underMat, this.handBaseMat, this.handTipMat] as const;
    for (let i = 0; i < mats.length; i++) {
      const c = mats[i]!.color;
      if (!this.flashing || !c.equals(this.tinted[i]!)) this.plain[i]!.copy(c);
      if (!on) c.copy(this.plain[i]!);
      else {
        c.setRGB(this.plain[i]!.r * FLASH.r, this.plain[i]!.g * FLASH.g, this.plain[i]!.b * FLASH.b);
        this.tinted[i]!.copy(c);
      }
    }
    this.flashing = on;
  }

  private mix(a: Readonly<ClothPose>, b: Readonly<ClothPose>, q: number): void {
    for (const k of KEYS) this.now[k] = lerp(a[k], b[k], q);
  }

  /** 段と その 段の 秒 u に 合わせた 布の 形（now）・向き（body）・顔 */
  private target(phase: SoarPhase, u: number): void {
    const r = this.body.rotation;
    r.order = 'YXZ';
    r.set(0, 0, 0);
    this.body.position.set(0, ORIGIN_Y, ORIGIN_Z);
    const circling = phase === 'circle' || phase === 'rise';
    this.ring.bend = circling ? -TAIL_BEND * this.turn : 0;
    let face: Exclude<FaceName, 'day'> = 'night';
    if (phase === 'windup') {
      const q = smooth(u / 0.4);
      this.mix(this.ring, WRING, 1 - (1 - clamp01(u / 0.5)) ** 2);
      if (u > 0.55) this.now.twist += 26 * Math.sin(u * 40);
      r.set(-0.32 * q, 0, 0);
      this.body.position.y = ORIGIN_Y + 0.35 * smooth(u / 0.5);
    } else if (phase === 'dive') {
      this.mix(WRING, DIVE, smooth(u / 0.25));
      r.set(lerp(-0.32, this.pitch, smooth(u / 0.1)), 0, 0);
      face = 'bite';
    } else if (phase === 'overshoot') {
      this.mix(DIVE, DIVE, 0);
      face = 'bite';
    } else if (phase === 'fall' || phase === 'recover') {
      const t = this.limpT;
      const q = smooth(t / 0.5);
      this.mix(DIVE, LIMP, q);
      this.now.raise += 9 * Math.sin(t * 3.4) * q;
      r.set(0, (-0.35 + 0.1 * Math.sin(t * 2.6)) * q, 0.06 * Math.sin(t * 3.4) * q);
      face = t < 0.12 ? 'bite' : 'dizzy';
    } else if (phase === 'rise') {
      const k = clamp01(u / 1.3);
      const q = smooth(k);
      this.ring.bend = -TAIL_BEND * this.turn;
      this.mix(LIMP, this.ring, smooth(k / 0.45));
      r.set(0.45 * Math.sin(Math.PI * k), -0.35 * (1 - q), BANK * this.turn * q);
      face = k < 0.2 ? 'dizzy' : 'night';
    } else {
      this.mix(this.ring, this.ring, 0);
      if (circling) r.z = BANK * this.turn;
    }
    this.setFace(face);
  }

  /** 布の 頂点を 書きかえる。sink = 足もとより 下がって よい 深さ */
  private apply(sink: number): void {
    this.rot.copy(this.root.quaternion).multiply(this.body.quaternion);
    this.cloth.deform(this.now, this.wave, this.rot);
    const b = this.cloth.bend;
    if (b.hold > 0 || b.ring > 0) {
      // 曲げた 形が できてから、輪の まん中・まきつきの じくを 合わせる
      if (this.ringA > 0) this.body.position.sub(ringCenter(this.cloth.shape, this.at).applyQuaternion(this.body.quaternion).multiplyScalar(this.ringA));
      if (this.axisA > 0) {
        wrapAxis(this.cloth.shape, b.wind, this.at).applyQuaternion(this.body.quaternion);
        this.body.position.lerp(this.to.set(0, this.axisY, 0).sub(this.at), this.axisA);
      }
    }
    const low = this.body.position.y + this.cloth.minY;
    if (low < -sink) this.body.position.y -= low + sink;
    this.head.position.copy(this.cloth.crownPos);
    this.head.quaternion.copy(this.cloth.crownQuat);
    if (this.ribbon?.parent) this.cloth.tailInto(this.ribbon.position);
    if (this.focused()) this.cloth.writeHull(this.hullWidth);
  }

  /** 夜以外は 白い布と まるい目。色の 変化が あれば 呼び出し側で 明るさを かけなおす */
  setDaylight(daylight: boolean): boolean {
    if (daylight === this.daylight) return false;
    this.daylight = daylight;
    this.setClothMap(this.topMat, null);
    this.setClothMap(this.underMat, this.faceName);
    const pal = daylight ? DAY : NIGHT;
    this.handBaseMat.color.setHex(pal.W!);
    this.handTipMat.color.setHex(pal.T!);
    delete this.handBaseMat.userData.base;
    delete this.handTipMat.userData.base;
    return true;
  }

  private setFace(name: Exclude<FaceName, 'day'>): void {
    if (name === this.faceName) return;
    this.faceName = name;
    if (!this.daylight) this.setClothMap(this.underMat, name);
  }

  private setClothMap(mat: THREE.MeshBasicMaterial, face: Exclude<FaceName, 'day'> | null): void {
    const maps = stageTextures(this.daylight && face ? 'day' : face, this.daylight);
    mat.userData.stageMaps = maps;
    mat.map = maps[this.stage];
  }

  /** MOMEN-1 §3: 友だちは しっぽに 水色の リボン */
  setFriend(on: boolean): void {
    if (on) {
      this.hearts ??= new MomenHearts();
      this.hearts.restart();
      this.root.add(this.hearts.points);
    } else this.hearts?.points.removeFromParent();
    if (on && !this.ribbon) this.ribbon = makeRibbon();
    if (!this.ribbon) return;
    if (on && this.ribbon.parent !== this.body) {
      this.body.add(this.ribbon);
      this.cloth.tailInto(this.ribbon.position);
    } else if (!on) this.body.remove(this.ribbon);
  }

  /** 友だちの ハートを 1 ステップ すすめる */
  friendStep(): void {
    this.hearts?.step();
  }

  protected poseDie(k: number): void {
    this.body.rotation.y = 720 * DEG * k;
  }

  override dispose(): void {
    super.dispose();
    this.cloth.dispose();
    this.grabMarks?.dispose();
    this.hearts?.dispose();
    this.ribbon?.geometry.dispose();
    (this.ribbon?.material as THREE.Material | undefined)?.dispose();
  }
}
