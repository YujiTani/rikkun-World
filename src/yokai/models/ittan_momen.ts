import * as THREE from 'three';
import { DEG, YokaiBase, type HitBox, type YokaiPoseInput } from '../common';
import type { SoarPhase } from '../ai/entity';
import { YOKAI_STATS } from '../stats';
import { FACES, FORK_SKIN, HEAD_REST, NIGHT, clothSkin, momenGeo, stageTextures, type FaceName, type Skin } from './ittan_momenParts';

/**
 * いったんもめん（りゅうの ように うねる 長い 布。ふとん の もよう・はちまきの むすび目の ような つの）。
 * 見本 2 版の B の 形と 動きを そのまま 写した（絵と 箱は ittan_momenParts.ts）。前 = -Z。箱 21 こ = 描画 21 回・三角形 252。
 * 段（まわる・合図・突進 …）は ai/soar.ts が setSoar で 教える。当たりも ai/soar.ts が 見る。
 */
const ST = YOKAI_STATS.ittan_momen;

/** 布の 節の 数: しっぽ 7（はば）と 首 3 */
const TAIL_W = [0.94, 0.92, 0.86, 0.78, 0.68, 0.56, 0.44] as const;
const TAIL_END_W = 0.34;
const SEG = 0.46; // ブロック: しっぽの 節の 長さ
const TH = 0.13; // ブロック: 布の 厚さ
/** 首の もちあがり（節ごとの 度） */
const NECK_UP = [4, 34, 32] as const;
/** 体の 当たり（1×1）から 見た 布の 原点の 場所（ブロック。頭が 当たりの 近くに 来る ように うしろへ） */
const ORIGIN_Y = 0.42;
const ORIGIN_Z = 0.7;

/** 段ごとの うねり */
interface Pose {
  amp: number; // 度: うねりの 大きさ
  speed: number; // 回/秒
  twist: number; // 度: ねじり
  stretch: number; // 0〜1: ぴんと のびる
  arms: number; // 0〜1: ひれを 上げる
  roll: number; // ラジアン
  face: FaceName;
}

const smooth = (v: number): number => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export class IttanMomen extends YokaiBase {
  readonly id = 'ittan_momen';
  readonly displayName = 'いったんもめん';
  readonly attackSeconds = ST.attackSeconds;
  readonly hitAt = ST.hitSeconds;
  readonly moveSpeed = ST.speed;

  /** 上下の かたむき（突進で 頭を 下げる）・たおれの 回転 */
  private readonly body = this.group(this.rig, [0, ORIGIN_Y, 0]);
  private readonly chain = this.group(this.body, [0, 0, ORIGIN_Z]);
  private readonly head = new THREE.Group();
  private readonly neck: THREE.Group[] = [];
  private readonly tail: THREE.Group[] = [];
  private readonly horns: { a: THREE.Group; b: THREE.Group; fin: boolean; s: number }[] = [];
  private readonly fork: THREE.Group[] = [];
  private headMat!: THREE.MeshBasicMaterial;
  private readonly faces: Record<FaceName, ReturnType<typeof stageTextures>>;
  private faceName: FaceName = 'night';

  private phase: SoarPhase = 'idle';
  private phaseStep = 0;
  private pitch = 0;
  private wave = 0;
  private lastTime = 0;
  private readonly now: Pose = { amp: 14, speed: 0.8, twist: 0, stretch: 0, arms: 0, roll: 0, face: 'night' };

  constructor() {
    super();
    this.faces = {
      night: stageTextures({ front: FACES.night, ...HEAD_REST }),
      bite: stageTextures({ front: FACES.bite, ...HEAD_REST }),
      dizzy: stageTextures({ front: FACES.dizzy, ...HEAD_REST }),
    };
    this.buildTail();
    this.buildNeck();
    this.buildHead();
    this.finish();
  }

  protected override headGroup(): THREE.Object3D {
    return this.head;
  }

  // ---------------------------------------------------------------- 部品

  /** 絵を はった 箱（front・back = 前と うしろの はばの 倍率） */
  private cloth(p: THREE.Object3D, w: number, h: number, d: number, pos: readonly [number, number, number], s: Skin, front = 1, back = 1): void {
    const maps = stageTextures(s);
    const mat = new THREE.MeshBasicMaterial({ map: maps[1] });
    mat.userData.stageMaps = maps;
    this.addBox(p, w, h, d, pos, mat, NIGHT.W!).geometry = momenGeo(true, w, h, d, front, back);
  }
  /** 1 色の 箱（面の かげは 頂点の 色） */
  private solidBox(p: THREE.Object3D, w: number, h: number, d: number, pos: readonly [number, number, number], color: number, front = 1, back = 1, xOut = 0): void {
    const mat = new THREE.MeshBasicMaterial({ color, vertexColors: true });
    this.addBox(p, w, h, d, pos, mat, color).geometry = momenGeo(false, w, h, d, front, back, xOut);
  }

  /** 布の 節。dir = -1 前へ、+1 うしろへ。far = 先の はばの 倍率 */
  private segment(par: THREE.Object3D, z: number, dir: 1 | -1, w: number, th: number, len: number, s: Skin, far: number): THREE.Group {
    const g = this.group(par, [0, 0, z]);
    this.cloth(g, w, th, len + 0.03, [0, -th / 2, (dir * len) / 2], s, dir < 0 ? far : 1, dir < 0 ? 1 : far);
    return g;
  }

  private buildTail(): void {
    let par: THREE.Object3D = this.chain;
    let z = 0;
    TAIL_W.forEach((w, i) => {
      const seg = this.segment(par, z, 1, w, TH - i * 0.008, SEG, clothSkin(i % 2 === 1), (TAIL_W[i + 1] ?? TAIL_END_W) / w);
      this.tail.push(seg);
      par = seg;
      z = SEG;
    });
    for (const s of [-1, 1]) {
      const g = this.group(par, [s * 0.08, -0.04, 0.44]);
      g.rotation.y = s * 0.42;
      this.cloth(g, 0.2, 0.07, 0.62, [0, 0, 0.3], FORK_SKIN, 1, 0.5);
      this.fork.push(g);
    }
  }

  private buildNeck(): void {
    const a = this.segment(this.chain, 0, -1, 0.94, TH, 0.46, clothSkin(true), 0.96);
    const b = this.segment(a, -0.46, -1, 0.9, TH, 0.4, clothSkin(false), 0.82);
    const c = this.segment(b, -0.4, -1, 0.74, TH, 0.36, clothSkin(false), 0.86);
    this.neck.push(a, b, c);
  }

  private buildHead(): void {
    this.neck[2]!.add(this.head);
    this.head.position.set(0, 0, -0.32);
    const mat = new THREE.MeshBasicMaterial({ map: this.faces.night[1] });
    mat.userData.stageMaps = this.faces.night;
    this.headMat = mat;
    this.addBox(this.head, 0.78, 0.66, 0.24, [0, 0.17, -0.06], mat, NIGHT.W!).geometry = momenGeo(true, 0.78, 0.66, 0.24);
    const edge = NIGHT.T!;
    for (const s of [-1, 1]) {
      // はちまきの むすび目の ような つの
      const a = this.group(this.head, [s * 0.3, 0.44, 0]);
      this.solidBox(a, 0.16, 0.12, 0.46, [0, 0, 0.2], edge, 1, 0.9);
      const q = this.group(a, [0, 0, 0.42]);
      this.solidBox(q, 0.14, 0.09, 0.42, [0, 0, 0.19], edge, 1, 0.1);
      this.horns.push({ a, b: q, fin: false, s });
      // 首の よこの ひれ
      const h = this.group(this.neck[1]!, [s * 0.4, -0.04, -0.15]);
      this.solidBox(h, 0.42, 0.07, 0.2, [s * 0.2, 0, 0], NIGHT.W!, 1, 1, s * 0.8);
      const q2 = this.group(h, [s * 0.4, 0, 0]);
      this.solidBox(q2, 0.34, 0.06, 0.16, [s * 0.16, 0, 0], edge, 1, 1, s * 0.15);
      this.horns.push({ a: h, b: q2, fin: true, s });
    }
  }

  // ---------------------------------------------------------------- 動き

  /** ai/soar.ts が 毎ステップ 教える: 段・その 段の 何ステップ目か・上下の かたむき（ラジアン） */
  setSoar(phase: SoarPhase, step: number, pitch: number): void {
    this.phase = phase;
    this.phaseStep = step;
    this.pitch = pitch;
  }

  protected attackHitBox(): HitBox {
    return { cx: 0, cy: 0.5, cz: -0.5, w: 1, h: 1, d: 1 };
  }

  protected pose(p: YokaiPoseInput): void {
    const dt = Math.max(0, p.time - this.lastTime);
    this.lastTime = p.time;
    let phase = this.phase;
    let step = this.phaseStep;
    // 見本ページ（attack だけ 呼ぶ）でも 合図 → 突進 → 隙 が 見える ように
    if (phase === 'idle' && p.attackT >= 0) {
      const t = p.attackT;
      phase = t < 1 ? 'windup' : t < this.hitAt ? 'dive' : 'recover';
      step = Math.round((t < 1 ? t : t < this.hitAt ? t - 1 : t - this.hitAt) * 60);
    }
    this.target(phase, step, p.time);
    this.wave = (this.wave + dt * this.now.speed * Math.PI * 2) % (Math.PI * 2 * 100);
    this.apply();
    this.body.rotation.set(phase === 'dive' ? this.pitch : phase === 'windup' ? -0.38 * smooth(step / 33) : 0, 0, this.now.roll);
  }

  /** 段に 合わせた うねりの 数を now に 書く */
  private target(phase: SoarPhase, step: number, time: number): void {
    const n = this.now;
    n.amp = 14;
    n.speed = 0.8;
    n.twist = 0;
    n.stretch = 0;
    n.arms = 0;
    n.roll = 0;
    n.face = 'night';
    if (phase === 'windup') {
      // ぎゅっと ねじる（はじめの コマから まわる 形と ちがう）
      const q = smooth(step / 33);
      n.amp = lerp(8, 3, q);
      n.twist = 16 + 20 * q + (step > 36 ? 2.5 * Math.sin(time * 44) : 0);
      n.stretch = 0.3 + 0.2 * q;
    } else if (phase === 'dive') {
      n.amp = 9;
      n.speed = 2.4;
      n.stretch = 1;
      n.face = 'bite';
    } else if (phase === 'overshoot') {
      n.amp = 12;
      n.speed = 2;
      n.stretch = 0.6;
      n.face = 'bite';
    } else if (phase === 'recover' || phase === 'fall') {
      n.amp = 20;
      n.speed = 0.9;
      n.arms = 0.2;
      n.roll = 0.14 * Math.sin(time * 4.1);
      n.face = 'dizzy';
    } else if (phase === 'rise') {
      n.speed = 1.4;
    }
  }

  private apply(): void {
    const n = this.now;
    const w = this.wave;
    const A = n.amp * DEG;
    const tw = n.twist * DEG;
    const st = n.stretch;
    this.chain.rotation.x = 0.35 * A * Math.sin(w + 0.9);
    this.chain.position.y = 0.045 * (n.amp / 14) * Math.sin(w);
    let sum = 0;
    for (let i = 0; i < this.neck.length; i++) {
      const r = NECK_UP[i]! * (1 - 0.6 * st) * DEG + A * 0.5 * Math.sin(w + 0.8 * (i + 1));
      sum += r;
      this.neck[i]!.rotation.set(r, 0, -tw * 0.8);
    }
    for (let i = 0; i < this.tail.length; i++) {
      // 先の 節ほど 大きく ゆれる
      const k = (0.85 + i * 0.05) * (1 + i * 0.14);
      this.tail[i]!.rotation.set(A * k * Math.sin(w - 0.85 * (i + 1)) * (1 - 0.75 * st), A * 0.25 * Math.sin(w * 0.5 - i * 0.7), tw);
    }
    this.head.rotation.set(-sum * (1 - 0.35 * st) + 2 * DEG * Math.sin(w * 0.5), 0, tw * 0.3 + 4 * DEG * Math.sin(w * 0.5 + 1) * (1 - st));
    for (const h of this.horns) {
      const { a, b, s } = h;
      if (!h.fin) {
        a.rotation.set((38 * (1 - st) + 8 * Math.sin(w - 0.5)) * -DEG, s * 24 * DEG, 0);
        b.rotation.set((26 * (1 - st) + 12 * Math.sin(w - 1.3)) * DEG, 0, 0);
      } else {
        a.rotation.set(0, -s * (st * 55 + 10) * DEG, s * lerp(-12 + 16 * Math.sin(w), 55, n.arms) * DEG);
        b.rotation.set(0, -s * st * 20 * DEG, s * lerp(26 * Math.sin(w - 0.8), 35, n.arms) * DEG);
      }
    }
    for (let i = 0; i < this.fork.length; i++) this.fork[i]!.rotation.x = 14 * Math.sin(w - 7 + i * 0.6) * DEG * (1 - st * 0.7);
    this.setFace(n.face);
  }

  private setFace(name: FaceName): void {
    if (name === this.faceName) return;
    this.faceName = name;
    const maps = this.faces[name];
    this.headMat.userData.stageMaps = maps;
    this.headMat.map = maps[this.stage];
  }

  protected poseDie(k: number): void {
    this.body.rotation.y = 720 * DEG * k;
  }
}
