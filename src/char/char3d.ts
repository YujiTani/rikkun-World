// 3D の キャラ（試作。URL に ?char3d=1 が あるとき だけ 1P の ドット絵の 板の 代わり）。
// GLB の 骨の 動き 5 つを 固定ステップで 進め、地面・速さ・刀の 技で 切りかえる。光は 'doll' の 仲間。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Lighting } from '../sky/lighting';
import { CHAR_HEIGHT } from './loader';

const URL_3D = './models/char/boy3d.glb';

type Clip3d = 'Idle_5' | 'Walking' | 'Running' | 'Regular_Jump' | 'Weapon_Combo_1';

/** 動きごとの 再生の 決め方。yawDeg = 動きの 中で からだが 横を 向いて いる ぶんを 回して 直す（度） */
const CLIPS = {
  Idle_5: { startSec: 0, rate: 1, refSpeed: 0, once: false, yawDeg: 30 },
  /** refSpeed = 再生 1 倍に 合う 横の 速さ（m/秒） */
  Walking: { startSec: 0, rate: 1, refSpeed: 2.5, once: false, yawDeg: 0 },
  Running: { startSec: 0, rate: 1, refSpeed: 4.3, once: false, yawDeg: 0 },
  /** startSec = しゃがみを とばして 踏み切りから（秒） */
  Regular_Jump: { startSec: 0.45, rate: 1, refSpeed: 0, once: true, yawDeg: 30 },
  /** startSec = 前へ 歩く 所を とばして 大ぶりの 前から（秒）。rate = 再生の 倍率 */
  Weapon_Combo_1: { startSec: 1.7, rate: 2, refSpeed: 0, once: true, yawDeg: 0 },
} satisfies Record<Clip3d, { startSec: number; rate: number; refSpeed: number; once: boolean; yawDeg: number }>;

const FADE_SEC = 0.15; // 切りかえの まぜる 時間（秒）
const STEP_SEC = 1 / 60; // 固定ステップ（秒）
const MOVING_SPEED = 0.3; // これより 速ければ 歩く（m/秒）
const JUMP_VY = 2; // 上向きが これより 速ければ すぐ ジャンプ（m/秒）
const AIR_STEPS = 10; // 地面を はなれて これだけ たてば ジャンプ（ステップ。段差の ちらつきを 消す）
const RATE_MIN = 0.6; // 歩く・走るの 再生の 倍率の 下
const RATE_MAX = 2; // 同じく 上
const FIX_STEP_DEG = 4; // 向きの 直しを 近づける 量（度/ステップ。切りかえで とばないように）

export interface Char3dInput {
  velocity: { x: number; y: number; z: number };
  onGround: boolean;
  running: boolean;
  /** からだの 向き（度。0 = 北 −Z、90 = 東 +X） */
  facingDeg: number;
  /** 親（箱人形の 入れ物）の 回り = カメラの yaw（度） */
  yawDeg: number;
  /** 出して いる 刀の 技（なければ null） */
  tech: string | null;
  techFrame: number;
}

export function wantsChar3d(search: string): boolean {
  return new URLSearchParams(search).get('char3d') === '1';
}

export function pickClip(i: Char3dInput, airSteps: number): Clip3d {
  if (i.tech !== null) return 'Weapon_Combo_1';
  if (!i.onGround && (i.velocity.y > JUMP_VY || airSteps >= AIR_STEPS)) return 'Regular_Jump';
  if (Math.hypot(i.velocity.x, i.velocity.z) < MOVING_SPEED) return 'Idle_5';
  return i.running ? 'Running' : 'Walking';
}

/** モデル（正面 +Z）を facingDeg へ 向ける 回り（ラジアン）。親は −yawDeg だけ 回って いる */
export function yawFor(facingDeg: number, yawDeg: number): number {
  return (180 - facingDeg + yawDeg) * THREE.MathUtils.DEG2RAD;
}

/** 腰の 移動を 消す（位置は ゲームが 動かす）。前後左右は はじめの 値。capY なら はじめより 上へ 行かない（跳ぶ 高さは ゲームの もの） */
export function pinRoot(clip: THREE.AnimationClip, capY: boolean): void {
  for (const t of clip.tracks) {
    if (!t.name.endsWith('Hips.position')) continue;
    const v = t.values;
    const x = v[0]!;
    const y = v[1]!;
    const z = v[2]!;
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x;
      if (capY) v[i + 1] = Math.min(v[i + 1]!, y);
      v[i + 2] = z;
    }
  }
}

interface Gltf {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export function createChar3d(deps: { parent: THREE.Object3D; lighting: Lighting; load?: (url: string) => Promise<Gltf> }) {
  // 根は すぐ 親に つける（影の しくみが 名前で さがす）。中身は 読めてから
  const group = new THREE.Group();
  group.name = 'char3d';
  deps.parent.add(group);

  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<Clip3d, THREE.AnimationAction>();
  let current: Clip3d | null = null;
  let airSteps = 0;
  let fixDeg = 0;
  let lastTech: string | null = null;
  let lastTechFrame = 0;
  let failed = false;
  let triangles = 0;
  let meshes = 0;

  const build = (gltf: Gltf): void => {
    const model = gltf.scene;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // 世界に 明かりは ないので、絵を そのまま 出す 材料に（明るさは Lighting が 色で かける）
      const old = m.material as THREE.MeshStandardMaterial;
      // 絵は 小さな 切れはしの 寄せあつめ。遠目用の 縮小絵（mipmap）は となりの 色が にじむ（黒い はかまに 白い すじ）
      if (old.map) {
        old.map.generateMipmaps = false;
        old.map.minFilter = THREE.LinearFilter;
      }
      m.material = new THREE.MeshBasicMaterial({ map: old.map });
      old.dispose();
      m.frustumCulled = false; // 骨で 動くので もとの 形の 大きさでは 切れない
      meshes++;
      triangles += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model, true);
    const k = CHAR_HEIGHT / (box.max.y - box.min.y);
    model.scale.multiplyScalar(k);
    model.position.multiplyScalar(k);
    model.position.y -= box.min.y * k;
    group.add(model);
    deps.lighting.registerTree(group, 'doll');
    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      if (!(clip.name in CLIPS)) continue;
      const name = clip.name as Clip3d;
      pinRoot(clip, name === 'Regular_Jump');
      const a = mixer.clipAction(clip);
      if (CLIPS[name].once) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      actions.set(name, a);
    }
  };

  const load = deps.load ?? ((url: string) => new GLTFLoader().loadAsync(url));
  const ready = load(URL_3D)
    .then(build)
    .catch((e: unknown) => {
      failed = true;
      console.warn('[char3d] 読めません', e);
    });

  const play = (name: Clip3d): void => {
    const next = actions.get(name);
    if (!next) return;
    const prev = current === null ? undefined : actions.get(current);
    next.reset();
    next.time = CLIPS[name].startSec;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, FADE_SEC, false);
    current = name;
  };

  return {
    ready,
    failed: (): boolean => failed,
    step(i: Char3dInput): void {
      airSteps = i.onGround ? 0 : airSteps + 1;
      if (!mixer) {
        group.rotation.y = yawFor(i.facingDeg, i.yawDeg);
        return;
      }
      const name = pickClip(i, airSteps);
      // 次の 技は はじめから ふりなおす
      const newSwing = i.tech !== null && (i.tech !== lastTech || i.techFrame < lastTechFrame);
      lastTech = i.tech;
      lastTechFrame = i.techFrame;
      if (name !== current || newSwing) play(name);
      if (current !== null) {
        const c = CLIPS[current];
        const speed = Math.hypot(i.velocity.x, i.velocity.z);
        const rate = c.refSpeed > 0 ? THREE.MathUtils.clamp(speed / c.refSpeed, RATE_MIN, RATE_MAX) : c.rate;
        actions.get(current)!.timeScale = rate;
      }
      const target = current === null ? 0 : CLIPS[current].yawDeg;
      fixDeg += THREE.MathUtils.clamp(target - fixDeg, -FIX_STEP_DEG, FIX_STEP_DEG);
      group.rotation.y = yawFor(i.facingDeg, i.yawDeg) + fixDeg * THREE.MathUtils.DEG2RAD;
      mixer.update(STEP_SEC);
    },
    /** drawCalls は このキャラの 本番の 1 回の 描画ぶん（影は 入れない。かくれて いれば 0） */
    info() {
      return { loaded: mixer !== null, clip: current, triangles, drawCalls: deps.parent.visible ? meshes : 0 };
    },
  };
}
