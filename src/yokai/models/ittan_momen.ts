import * as THREE from 'three';
import { DEG, FOCUS_MAT, YokaiBase, type HitBox, type YokaiPoseInput } from '../common';
import type { SoarPhase } from '../ai/entity';
import { YOKAI_STATS } from '../stats';
import { MomenCloth, type ClothPose } from './ittan_momenCloth';
import { DAY, NIGHT, stageTextures, type FaceName } from './ittan_momenParts';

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
const KEYS = Object.keys(CIRCLE) as (keyof ClothPose)[];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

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
  }

  private clothMat(maps: ReturnType<typeof stageTextures>): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ map: maps[1], vertexColors: true, alphaTest: 0.5 });
    mat.userData.stageMaps = maps;
    return mat;
  }

  protected override headGroup(): THREE.Object3D {
    return this.head;
  }

  /** ai/soar.ts が 毎ステップ 教える: 段・その 段の 何ステップ目か・上下の かたむき（ラジアン）・まわる 向き */
  setSoar(phase: SoarPhase, step: number, pitch: number, turn: 1 | -1 = 1): void {
    this.phase = phase;
    this.phaseStep = step;
    this.pitch = pitch;
    this.turn = turn;
  }

  protected attackHitBox(): HitBox {
    return { cx: 0, cy: 0.5, cz: -0.5, w: 1, h: 1, d: 1 };
  }

  protected pose(p: YokaiPoseInput): void {
    const dt = Math.min(0.5, Math.max(0, p.time - this.lastTime));
    this.lastTime = p.time;
    let phase = this.phase;
    let step = this.phaseStep;
    // 見本ページ（attack だけ 呼ぶ）でも 合図 → 突進 → 隙 が 見える ように
    if (phase === 'idle' && p.attackT >= 0) {
      const t = p.attackT;
      phase = t < 1 ? 'windup' : t < this.hitAt ? 'dive' : 'recover';
      step = Math.round((t < 1 ? t : t < this.hitAt ? t - 1 : t - this.hitAt) * 60);
    }
    this.limpT = phase === 'fall' || phase === 'recover' ? this.limpT + dt : 0;
    this.target(phase, step / 60);
    this.wave = (this.wave + dt * this.now.speed * Math.PI * 2) % (Math.PI * 2 * 1000);
    this.apply(phase === 'fall' || phase === 'recover' || phase === 'rise' ? SINK : Infinity);
  }

  private mix(a: Readonly<ClothPose>, b: Readonly<ClothPose>, q: number): void {
    for (const k of KEYS) this.now[k] = lerp(a[k], b[k], q);
  }

  /** 段と その 段の 秒 u に 合わせた 布の 形（now）・向き（body）・顔 */
  private target(phase: SoarPhase, u: number): void {
    const r = this.body.rotation;
    r.order = 'YXZ';
    r.set(0, 0, 0);
    this.body.position.y = ORIGIN_Y;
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
    const low = this.body.position.y + this.cloth.minY;
    if (low < -sink) this.body.position.y -= low + sink;
    this.head.position.copy(this.cloth.crownPos);
    this.head.quaternion.copy(this.cloth.crownQuat);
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

  protected poseDie(k: number): void {
    this.body.rotation.y = 720 * DEG * k;
  }

  override dispose(): void {
    super.dispose();
    this.cloth.dispose();
  }
}
