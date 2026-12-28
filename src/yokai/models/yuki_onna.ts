/**
 * ゆきおんな（YUKI-1）。形は yuki_onnaShape.ts・動きは yuki_onnaPose.ts・わざの 見た目は yukiIceFx.ts（オーナー OK の 見本 yuki/v2 の B）。
 * ここは 体ごとの 材料・ポーズの 当てはめ。
 */
import * as THREE from 'three';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { DEG, YokaiBase, type HitBox, type YokaiPoseInput } from '../common';
import { smooth } from './nopperaBase';
import { IceFx } from './yukiIceFx';
import { STAND, onnaAttack, onnaWalk, type OMove, type OPose } from './yuki_onnaPose';
import { FLAT, onnaAssets, type OFace, type OFlat, type OnnaAssets } from './yuki_onnaShape';

const DEF = YOKAI_DEFS.yuki_onna;
const MOVES = DEF.moves as Required<Pick<NonNullable<typeof DEF.moves>, OMove>>;
/** 腰の 高さ・足の うらまで（ブロック） */
const HIP = 0.6;
const SOLE = 0.11;
/** 浮く 高さの 上限（見た目だけ。ブロック） */
const FLOAT_MAX = 0.3;
/** 部品の 代表の 色（見えている 色の 一覧に 出る） */
const PART_COLORS = { atlas: 0xfcfdff, face: 0xfff0e6 } as const;

const moveSeconds = (m: OMove): number => (MOVES[m].windup + MOVES[m].active + MOVES[m].recover) / 60;
/** 見た目の 当たりの 瞬間（息は 出はじめ = ためおわり。つらら・輪は 当たる ステップ） */
const moveHit = (m: OMove): number => (m === 'breath' ? MOVES[m].windup : MOVES[m].hitStep) / 60;

type NodeName = 'body' | 'torso' | 'head' | 'rib0' | 'rib1' | 'armUp0' | 'armUp1' | 'armFo0' | 'armFo1' | 'sleeve0' | 'sleeve1' | 'thigh0' | 'thigh1' | 'shin0' | 'shin1' | 'foot0' | 'foot1';

export class YukiOnna extends YokaiBase {
  readonly id = 'yuki_onna';
  readonly displayName = DEF.name;
  readonly moveSpeed = DEF.motion.speed;
  attackSeconds = moveSeconds('breath');
  hitAt = moveHit('breath');
  private move: OMove = 'breath';

  private readonly assets: OnnaAssets = onnaAssets();
  private readonly nodes: Record<NodeName, THREE.Object3D>;
  /** 足の うらを 地面に 合わせる 入れ物 */
  private readonly lift = new THREE.Group();
  private readonly faceMat: THREE.MeshBasicMaterial;
  private readonly cur: OPose = { ...STAND };

  private readonly fx = new IceFx();
  private readonly spotsWorld = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly spots = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private spotCount = 0;

  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  constructor() {
    super();
    const tree = this.assets.proto.clone(true);
    this.lift.add(tree);
    this.rig.add(this.lift);
    const atlas = new THREE.MeshBasicMaterial({ map: this.assets.atlas[1], vertexColors: true, side: THREE.DoubleSide });
    atlas.userData.stageMaps = this.assets.atlas;
    this.faceMat = new THREE.MeshBasicMaterial({ map: this.assets.faces.open, vertexColors: true, side: THREE.DoubleSide });
    const flat = (color: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color, vertexColors: true, side: THREE.DoubleSide });
    const flats: Record<OFlat, THREE.MeshBasicMaterial> = { hair: flat(FLAT.hair), coral: flat(FLAT.coral) };
    tree.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = o.userData.mat as keyof typeof PART_COLORS | OFlat;
      o.material = mat === 'face' ? this.faceMat : mat === 'atlas' ? atlas : flats[mat];
      this.registerPart(o, o.material as THREE.Material, mat === 'face' || mat === 'atlas' ? PART_COLORS[mat] : FLAT[mat]);
    });
    const names: NodeName[] = ['body', 'torso', 'head', 'rib0', 'rib1', 'armUp0', 'armUp1', 'armFo0', 'armFo1', 'sleeve0', 'sleeve1', 'thigh0', 'thigh1', 'shin0', 'shin1', 'foot0', 'foot1'];
    this.nodes = Object.fromEntries(names.map((n) => [n, tree.getObjectByName(n)!])) as Record<NodeName, THREE.Object3D>;
    this.root.add(this.fx.group);
    this.apply(STAND, 0, 'open');
    this.finish();
  }

  override setMove(name: OMove): void {
    this.move = name;
    this.hitAt = moveHit(name);
    this.attackSeconds = moveSeconds(name);
  }

  /** つららの 影の 場所（世界の 座標） */
  setShadows(list: readonly { x: number; y: number; z: number }[], count: number): void {
    this.spotCount = count;
    for (let i = 0; i < count; i++) this.spotsWorld[i]!.set(list[i]!.x, list[i]!.y, list[i]!.z);
  }

  protected override headGroup(): THREE.Object3D {
    return this.nodes.head;
  }

  /** 息の とどく はんい（当たりは ai/iceMoves.ts が 見る） */
  protected attackHitBox(): HitBox {
    const { length } = MOVES.breath;
    return { cx: 0, cy: 0.9, cz: -length / 2, w: 2, h: DEF.ai.height, d: length };
  }

  protected pose(p: YokaiPoseInput): void {
    let face: OFace | null = null;
    if (p.attackT >= 0) face = onnaAttack(this.cur, this.move, p.attackT, this.attackSeconds, p.time);
    else onnaWalk(this.cur, p.moving, p.moveT);
    if (p.dieP >= 0) face = 'tired';
    this.apply(this.cur, p.time, face ?? (this.blinking ? 'blink' : 'open'));
    this.effects(p.dieP >= 0 ? -1 : p.attackT);
  }

  protected poseDie(k: number): void {
    this.rig.rotation.x += 0.6 * smooth(k);
  }

  /** 見本の poseAt */
  private apply(p: OPose, time: number, f: OFace): void {
    const n = this.nodes;
    n.body.position.set(0, HIP + p.y, p.z);
    n.body.rotation.set(p.rx * DEG, p.ry * DEG, p.rz * DEG);
    n.torso.rotation.set(p.tx * DEG, p.ty * DEG, p.tz * DEG);
    const thin = 1 / Math.sqrt(p.sq);
    n.torso.scale.set(thin, p.sq, thin);
    n.head.scale.set(1, 1 / p.sq, 1);
    n.head.rotation.set(p.hx * DEG, p.hy * DEG, p.hz * DEG, 'YXZ');
    this.leg(n.thigh0, n.shin0, n.foot0, p, p.lh, p.lk);
    this.leg(n.thigh1, n.shin1, n.foot1, p, p.rh, p.rk);
    const sway = 1.5 * Math.sin(time * 2.1);
    this.arm(n.armUp0, n.armFo0, n.sleeve0, p, p.L + sway, -p.Lz, p.Le, 3 * Math.sin(time * 2.3));
    this.arm(n.armUp1, n.armFo1, n.sleeve1, p, p.R + sway, p.Rz, p.Re, 3 * Math.sin(time * 2.3 + 1));
    this.ribbon(n.rib0, p, time, 2);
    this.ribbon(n.rib1, p, time, 4);
    this.ground(p);
    const map = this.assets.faces[f];
    if (this.faceMat.map !== map) this.faceMat.map = map;
  }

  private leg(thigh: THREE.Object3D, shin: THREE.Object3D, foot: THREE.Object3D, p: OPose, hip: number, knee: number): void {
    thigh.rotation.x = hip * DEG;
    shin.rotation.x = -knee * DEG;
    foot.rotation.x = ((-p.rx - hip + knee) * (1 - p.float * 0.75) - 38 * p.float) * DEG;
  }

  /** うでを 曲げて、そでは 下へ たらす */
  private arm(up: THREE.Object3D, fore: THREE.Object3D, sleeve: THREE.Object3D, p: OPose, x: number, z: number, bend: number, flutter: number): void {
    up.rotation.set(x * DEG, 0, z * DEG);
    fore.rotation.set(bend * DEG, 0, 0);
    this.q.copy(up.quaternion).multiply(fore.quaternion);
    this.v.set(0, -1, 0).applyQuaternion(this.q);
    const yaw = -Math.atan2(this.v.x, -this.v.z) * smooth((Math.hypot(this.v.x, this.v.z) - 0.25) / 0.4);
    this.e.set((-(p.rx + p.tx) * 0.8 + 10 * p.lift + flutter) * DEG, yaw, 0);
    sleeve.quaternion.setFromEuler(this.e).premultiply(this.q.invert());
  }

  private ribbon(g: THREE.Object3D, p: OPose, time: number, i: number): void {
    const w = Math.sin(time * 2 - i * 0.9) * (2 + 4 * p.lift);
    g.rotation.set((-p.lift * 26 * 0.4 * 0.55 + w * 0.4) * DEG, 0, w * 0.35 * 0.4 * DEG);
  }

  /** いちばん 低い 足の うらを 地面へ（浮く ときは 少し 上へ） */
  private ground(p: OPose): void {
    this.lift.position.y = 0;
    this.rig.updateWorldMatrix(true, false);
    this.lift.updateWorldMatrix(false, true);
    let low = Infinity;
    for (const foot of [this.nodes.foot0, this.nodes.foot1])
      for (let i = 0; i < 2; i++) {
        this.v.set(0, -SOLE, i ? 0.08 : -0.14).applyMatrix4(foot.matrixWorld);
        low = Math.min(low, this.rig.worldToLocal(this.v).y);
      }
    this.lift.position.y = -low + Math.min(FLOAT_MAX, p.float * 0.22 + Math.max(0, p.y));
  }

  private effects(t: number): void {
    const S = this.root.scale.x || 1;
    const g = this.fx.group;
    g.scale.setScalar(1 / S);
    if (t >= 0 && this.move === 'icicle') {
      // 影は 世界に とまる（体の 向き・大きさを もどした 座標へ）
      this.q.copy(this.root.quaternion).invert();
      for (let i = 0; i < this.spotCount; i++) this.spots[i]!.copy(this.spotsWorld[i]!).sub(this.root.position).applyQuaternion(this.q);
    }
    if (t < 0) this.spotCount = 0;
    this.fx.update(this.move, t, S, this.spots, this.spotCount);
  }

  override dispose(): void {
    this.fx.dispose();
    super.dispose();
  }
}
