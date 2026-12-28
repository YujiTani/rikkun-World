/**
 * 足が おそい・こおる（YUKI-1 §4.6）の 3D の 見た目（プレイヤー 1 人に 1 つ）: 足もとの 小さな 雪・体の まわりの すきとおった 氷・
 * とける ときの はじける つぶ。顔が 見える こさ。「動きを 減らす」では 氷は ふるえない。
 */
import * as THREE from 'three';
import type { Vec3 } from '../contracts';

/** 氷の 大きさ（ブロック）・こさ・ふるえの 幅（ブロック）・はじける 長さ（ステップ）・つぶの 数 */
const ICE = { w: 0.85, h: 1.95, opacity: 0.32, shake: 0.02 } as const;
const BURST_STEPS = 30;
const BITS = 14;

export class ChillFx {
  readonly group = new THREE.Group();
  private readonly ice: THREE.Mesh;
  private readonly bits: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private t = 0;
  private burst = 0;
  private wasFrozen = false;

  constructor(scene: THREE.Object3D) {
    const box = new THREE.BoxGeometry(ICE.w, ICE.h, ICE.w);
    this.ice = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: ICE.opacity, depthWrite: false }));
    this.ice.renderOrder = 6;
    this.ice.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0xffffff })));
    this.bits = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial({ color: 0xcdefff }), BITS);
    this.bits.frustumCulled = false;
    this.ice.visible = this.bits.visible = false;
    this.group.add(this.ice, this.bits);
    scene.add(this.group);
  }

  step(frozen: boolean, slow: boolean, at: Vec3, reduced: boolean): void {
    this.t++;
    if (this.wasFrozen && !frozen) this.burst = BURST_STEPS;
    this.wasFrozen = frozen;
    if (this.burst > 0) this.burst--;
    this.group.position.set(at.x, at.y, at.z);
    this.ice.visible = frozen;
    if (frozen) this.ice.position.set(reduced ? 0 : (this.t % 4 < 2 ? ICE.shake : -ICE.shake), ICE.h / 2, 0);
    this.bits.visible = slow || this.burst > 0;
    if (!this.bits.visible) return;
    const out = 1 - this.burst / BURST_STEPS;
    for (let i = 0; i < BITS; i++) {
      const a = i * 2.4 + (reduced ? 0 : this.t * 0.03);
      let r = 0.42;
      let y = 0.08 + (i % 3) * 0.06;
      let s = 0.09;
      if (this.burst > 0) {
        r = 0.4 + out * 0.9;
        y = 0.3 + (i % 5) * 0.35 + out * 0.4;
        s = 0.16 * (1 - out);
      }
      this.m.makeScale(s, s, s).setPosition(Math.cos(a) * r, y, Math.sin(a) * r);
      this.bits.setMatrixAt(i, this.m);
    }
    this.bits.instanceMatrix.needsUpdate = true;
  }
}
