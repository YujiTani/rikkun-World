/**
 * ゆきじじい（YUKI-1）。形は yuki_jijiiShape.ts・動きは yuki_jijiiPose.ts（オーナー OK の 見本 yuki/v2 の 写し）。
 * ここは 体ごとの 材料・ポーズの 当てはめ・わざの 見た目（頭の 上の 雪玉・あせ・杖の あと）。
 */
import * as THREE from 'three';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { DEG, YokaiBase, type HitBox, type YokaiPoseInput } from '../common';
import { smooth } from './nopperaBase';
import { Burst, CubeBits, StaffTrail, snowMesh } from './yukiFx';
import { J0, RECOVER_AT, attackPose, ballGrow, sampleTime, walkPose, type JMove, type JPose } from './yuki_jijiiPose';
import { jijiAssets, type JFace, type JMatKind, type JijiAssets } from './yuki_jijiiShape';

const DEF = YOKAI_DEFS.yuki_jijii;
/** ゆきじじいは 3 つの わざ 全部を 持つ */
const MOVES = DEF.moves as Required<NonNullable<typeof DEF.moves>>;
/** にぎる 所から 杖の 下の はしまで（ブロック） */
const STAFF_LOW = 0.86;
/** 杖の あとを 出す ゲームの 秒 */
const TRAIL: readonly [number, number] = [0.86, 1.12];
/** 杖が 地面を たたく ゲームの 秒 */
const SLAM = MOVES.staff.hitStep / 60;
const RELEASE = MOVES.snowball.hitStep / 60;
/** 部品の 代表の 色（絵を はった 面の いちばん 広い 色。見えている 色の 一覧に 出る） */
const PART_COLORS: Record<JMatKind, number> = { atlas: 0xe6bf66, cloth: 0x2f4a8c, rope: 0xf3e6c4, face: 0xf0bd98 };
/** あせの つぶ */
const SWEAT = 4;

const moveSeconds = (m: JMove): number => (MOVES[m].windup + MOVES[m].active + MOVES[m].recover) / 60;

export class YukiJijii extends YokaiBase {
  readonly id = 'yuki_jijii';
  readonly displayName = DEF.name;
  readonly moveSpeed = DEF.motion.speed;
  attackSeconds = moveSeconds('staff');
  hitAt = SLAM;
  private move: JMove = 'staff';

  private readonly assets: JijiAssets = jijiAssets();
  private readonly nodes: Record<'body' | 'torso' | 'mid' | 'head' | 'brow' | 'beard0' | 'beard1' | 'beard2' | 'staff' | 'staffTop' | 'gem' | 'armUp0' | 'armUp1' | 'armFo0' | 'armFo1' | 'foot0' | 'foot1', THREE.Object3D>;
  private readonly faceMat: THREE.MeshBasicMaterial;
  private readonly cur: JPose = { ...J0 };

  // わざの 見た目（大きさを はかる rig の 外）
  private readonly held = snowMesh();
  private readonly sweat = new CubeBits(SWEAT);
  private readonly trail = new StaffTrail();
  private readonly slam = new Burst(12, 0.4, 1.1, 0.15);
  private slammed = false;
  private lastTime = 0;

  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly qArm = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  constructor() {
    super();
    const tree = this.assets.proto.clone(true);
    this.rig.add(tree);
    const mats = this.materials();
    tree.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = mats[o.userData.mat as JMatKind];
      this.registerPart(o, o.material as THREE.Material, PART_COLORS[o.userData.mat as JMatKind]);
    });
    const n = (name: string): THREE.Object3D => tree.getObjectByName(name)!;
    this.nodes = {
      body: n('body'), torso: n('torso'), mid: n('mid'), head: n('head'), brow: n('brow'), beard0: n('beard0'), beard1: n('beard1'), beard2: n('beard2'),
      staff: n('staff'), staffTop: n('staffTop'), gem: n('gem'), armUp0: n('armUp0'), armUp1: n('armUp1'), armFo0: n('armFo0'), armFo1: n('armFo1'), foot0: n('foot0'), foot1: n('foot1'),
    };
    this.faceMat = mats.face;
    this.held.visible = false;
    this.root.add(this.held, this.sweat.mesh, this.trail.mesh, this.slam.mesh);
    this.apply(J0, 0, 'open');
    this.finish();
  }

  private materials(): Record<JMatKind, THREE.MeshBasicMaterial> {
    const make = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map, vertexColors: true, side: THREE.DoubleSide });
    const staged = (k: 'atlas' | 'cloth' | 'rope'): THREE.MeshBasicMaterial => {
      const m = make(this.assets.maps[k][1]);
      m.userData.stageMaps = this.assets.maps[k];
      return m;
    };
    return { atlas: staged('atlas'), cloth: staged('cloth'), rope: staged('rope'), face: make(this.assets.faces.open) };
  }

  override setMove(name: JMove): void {
    this.move = name;
    this.hitAt = MOVES[name].hitStep / 60;
    this.attackSeconds = moveSeconds(name);
  }

  protected override headGroup(): THREE.Object3D {
    return this.nodes.head;
  }

  protected attackHitBox(): HitBox {
    const { forward, width } = MOVES.staff;
    return { cx: 0, cy: 0.9, cz: -forward / 2, w: width, h: DEF.ai.height, d: forward };
  }

  protected pose(p: YokaiPoseInput): void {
    const dt = Math.max(0, p.time - this.lastTime);
    this.lastTime = p.time;
    let face: JFace | null = null;
    if (p.attackT >= 0) face = attackPose(this.cur, this.move, p.attackT, this.attackSeconds, p.time);
    else walkPose(this.cur, p.moving, p.moveT);
    if (p.dieP >= 0) face = 'tired';
    this.apply(this.cur, p.time, face ?? (this.blinking ? 'blink' : 'open'));
    this.effects(p.attackT, p.time, dt);
  }

  protected poseDie(k: number): void {
    this.rig.rotation.x += 0.6 * smooth(k);
  }

  /** 見本の poseAt */
  private apply(p: JPose, time: number, f: JFace): void {
    const n = this.nodes;
    const s = Math.sin(time * 2.2);
    n.body.position.set(0, p.y, p.z);
    n.body.rotation.set(0, p.ry * DEG, p.rz * DEG);
    const k = p.sq + 0.008 * s;
    n.torso.rotation.set(p.tx * 0.55 * DEG, p.ty * 0.4 * DEG, 0);
    n.torso.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
    n.mid.rotation.set(p.tx * 0.75 * DEG, p.ty * 0.6 * DEG, 0);
    n.head.rotation.set(p.hx * DEG, p.hy * DEG, 0, 'YXZ');
    n.armUp0.rotation.set(p.L * DEG, 0, -p.Lz * DEG);
    n.armFo0.rotation.x = p.Le * DEG;
    n.armUp1.rotation.set(p.R * DEG, 0, p.Rz * DEG);
    n.armFo1.rotation.x = p.Re * DEG;
    // 杖は うでの 向きに よらず、体に 対する 角度で 持つ
    this.qArm.copy(n.armUp1.quaternion).multiply(n.armFo1.quaternion).invert();
    n.staff.quaternion.copy(this.qArm).multiply(this.q.setFromEuler(this.e.set((p.sx - p.tx * 1.3) * DEG, 0, p.sz * DEG)));
    this.foot(n.foot0, p.ls, p.ll);
    this.foot(n.foot1, p.rs, p.rl);
    const beard = (g: THREE.Object3D, i: number, base: number, back: number): void => {
      g.rotation.x = (3 * Math.sin(time * 2 - i * 0.8) + base + Math.max(0, -p.tx) * back - Math.max(0, p.tx) * 0.3) * DEG;
    };
    beard(n.beard0, 0, 0, 0.15);
    beard(n.beard1, 1, 6, 0.9);
    beard(n.beard2, 2, 2, 0.15);
    n.brow.position.y = 0.335 - (f === 'power' ? 0.03 : f === 'tired' ? -0.03 : 0) + 0.005 * s;
    n.gem.scale.setScalar(1 + 0.3 * p.glow);
    n.gem.rotation.y = time * 1.2 * (0.4 + p.glow);
    this.ground(p.grip);
    const map = this.assets.faces[f];
    if (this.faceMat.map !== map) this.faceMat.map = map;
  }

  private foot(g: THREE.Object3D, step: number, lift: number): void {
    g.position.z = -step;
    g.position.y = 0.16 + lift;
    g.rotation.x = -lift * 1.6;
  }

  /** 杖の 先を 地面へ（grip = 1 で ぴったり） */
  private ground(grip: number): void {
    const staff = this.nodes.staff;
    staff.position.set(0, -0.27, 0);
    if (grip <= 0) return;
    this.root.updateWorldMatrix(true, false);
    staff.updateWorldMatrix(true, false);
    const tip = this.root.worldToLocal(this.v.set(0, -STAFF_LOW, 0).applyMatrix4(staff.matrixWorld));
    const up = this.w.set(0, 1, 0).applyQuaternion(staff.getWorldQuaternion(this.q));
    const m = -tip.y / Math.max(0.5, up.y);
    staff.position.add(this.w.set(0, m * smooth(grip), 0).applyQuaternion(staff.quaternion));
  }

  /** 頭の 上の 雪玉・あせ・杖の あと（t = 攻撃の 秒。攻撃して いなければ -1） */
  private effects(t: number, time: number, dt: number): void {
    const S = this.root.scale.x || 1;
    this.holdBall(t, S);
    // あせ: 隙の あいだ 頭の まわりから こぼれる
    this.sweat.begin();
    if (t >= RECOVER_AT[this.move] && t < this.attackSeconds - 0.3) {
      for (let i = 0; i < SWEAT; i++) {
        const u = (time * 1.4 + i / SWEAT) % 1;
        const side = i % 2 ? 1 : -1;
        this.sweat.add(side * (0.42 + 0.25 * u), 1.75 + 0.2 * u - 0.55 * u * u, -0.45 + (i > 1 ? 0.2 : 0), 0.1 * (1 - u * 0.6));
      }
    }
    this.sweat.end();
    const staffMove = t >= 0 && this.move === 'staff';
    if (staffMove && t >= TRAIL[0] && t <= TRAIL[1]) {
      const top = this.nodes.staffTop;
      top.updateWorldMatrix(true, false);
      const a = this.root.worldToLocal(top.localToWorld(this.v.set(0, 0.4, 0)));
      const b = this.root.worldToLocal(top.localToWorld(this.w.set(0, -0.2, 0)));
      this.trail.push(a, b);
    } else this.trail.clear();
    if (staffMove && t >= SLAM && !this.slammed) {
      this.slammed = true;
      const tip = this.root.worldToLocal(this.nodes.staffTop.getWorldPosition(this.v));
      this.slam.spawn(tip.x, 0.15, tip.z);
    }
    if (!staffMove || t < SLAM) this.slammed = false;
    this.slam.update(dt);
    if (t < 0 && !this.moving) this.slam.clear();
  }

  private holdBall(t: number, S: number): void {
    const s = t >= 0 && this.move === 'snowball' && t < RELEASE ? sampleTime('snowball', t) : 0;
    this.held.visible = s > 0.12;
    if (!this.held.visible) return;
    const m = MOVES.snowball;
    // 雪玉の 大きさ・出る 所は 二つ名の 大きさを かけない（root の 中なので 割る）
    const size = (ballGrow(s) * m.size) / S;
    const k = smooth((s - 0.92) / (1.1 - 0.92));
    this.held.position.set(0, (2.55 + (size * S) / 2) * (1 - k) + (m.releaseHeight / S) * k, -0.1 * (1 - k) - (m.releaseForward / S) * k);
    this.held.scale.setScalar(Math.max(0.01, size));
    this.held.rotation.set(0, 0.4, 0.15 * Math.sin(t * 9));
  }

  override dispose(): void {
    this.sweat.dispose();
    this.trail.dispose();
    this.slam.dispose();
    (this.held.material as THREE.Material).dispose();
    super.dispose();
  }
}
