import * as THREE from 'three';
import { makePixelTexture } from '../common';
import type { Ent } from './entity';
import { SOAR_DETAIL } from './soarTuning';

/** 点の道の 点の 数と 直径（ブロック） */
const DOTS = 11;
const DOT_SIZE = 0.62;

/**
 * 空を 飛ぶ 妖怪の 地面の 影（= 突進が 当たる 所）。描くのは 合図の 30 ステップ目から 行きすぎの おわりまで。
 * 形と 色は 1 こを 使いまわし、板は 体ごとに 1 まい（はじめて いる ときに 作る）。
 */
export class SoarShadows {
  private readonly geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly mat = new THREE.MeshBasicMaterial({ color: 0x0c1636, transparent: true, opacity: 0.5, depthWrite: false });
  private readonly meshes = new Map<number, THREE.Mesh>();
  /** まきつきの 点の道（まるい 点が ならぶ。はじめて いる ときに 作る） */
  private dots: THREE.InstancedMesh | null = null;
  private dotTex: THREE.Texture | null = null;
  private dotsOwner = -1;
  private readonly m4 = new THREE.Matrix4();

  constructor(private readonly group: THREE.Group) {}

  /** e の 影を 今の 状態に 合わせる */
  sync(e: Ent): void {
    const s = e.soar;
    const shown = !!s && (s.phase === 'dive' || s.phase === 'overshoot' || (s.phase === 'windup' && s.shadowLength > 0)) && e.state === 'attack';
    const grab = s?.move === 'grab';
    this.syncDots(e, shown && grab && s.phase !== 'overshoot');
    const on = shown && !grab;
    let m = this.meshes.get(e.id);
    if (!on) {
      if (m) m.visible = false;
      return;
    }
    if (!m) {
      m = new THREE.Mesh(this.geo, this.mat);
      m.renderOrder = 1;
      this.meshes.set(e.id, m);
      this.group.add(m);
    }
    m.visible = true;
    m.position.set(s.shadowX, s.shadowY + SOAR_DETAIL.shadowLift, s.shadowZ);
    m.rotation.y = -s.shadowYaw;
    m.scale.set(s.shadowWidth, 1, s.shadowLength);
  }

  private syncDots(e: Ent, on: boolean): void {
    if (!on) {
      if (this.dots && this.dotsOwner === e.id) this.dots.visible = false;
      return;
    }
    const s = e.soar!;
    if (!this.dots) this.group.add((this.dots = this.makeDots()));
    this.dotsOwner = e.id;
    this.dots.visible = true;
    const path = Math.max(0, s.shadowLength - s.shadowWidth);
    for (let i = 0; i < DOTS; i++) {
      const d = path * (i / (DOTS - 1) - 0.5);
      this.m4.makeScale(DOT_SIZE, 1, DOT_SIZE).setPosition(s.shadowX + Math.sin(s.shadowYaw) * d, s.shadowY + SOAR_DETAIL.shadowLift, s.shadowZ - Math.cos(s.shadowYaw) * d);
      this.dots.setMatrixAt(i, this.m4);
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  private makeDots(): THREE.InstancedMesh {
    const rows = Array.from({ length: 16 }, (_, y) =>
      Array.from({ length: 16 }, (_, x) => {
        const r = Math.hypot(x - 7.5, y - 7.5);
        return r < 6 ? 'O' : r < 8 ? 'K' : '.';
      }).join(''),
    );
    this.dotTex = makePixelTexture(rows, { O: 0xffab3d, K: 0x5a2c00 });
    const mesh = new THREE.InstancedMesh(this.geo, new THREE.MeshBasicMaterial({ map: this.dotTex, alphaTest: 0.5, depthWrite: false }), DOTS);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  remove(id: number): void {
    if (this.dots && this.dotsOwner === id) this.dots.visible = false;
    const m = this.meshes.get(id);
    if (!m) return;
    this.group.remove(m);
    this.meshes.delete(id);
  }

  dispose(): void {
    for (const id of [...this.meshes.keys()]) this.remove(id);
    if (this.dots) {
      this.group.remove(this.dots);
      (this.dots.material as THREE.Material).dispose();
      this.dots.dispose();
      this.dots = null;
    }
    this.dotTex?.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
