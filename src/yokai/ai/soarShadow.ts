import * as THREE from 'three';
import type { Ent } from './entity';
import { SOAR_DETAIL } from './soarTuning';

/**
 * 空を 飛ぶ 妖怪の 地面の 影（= 突進が 当たる 所）。描くのは 合図の 30 ステップ目から 行きすぎの おわりまで。
 * 形と 色は 1 こを 使いまわし、板は 体ごとに 1 まい（はじめて いる ときに 作る）。
 */
export class SoarShadows {
  private readonly geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly mat = new THREE.MeshBasicMaterial({ color: 0x0c1636, transparent: true, opacity: 0.5, depthWrite: false });
  private readonly meshes = new Map<number, THREE.Mesh>();

  constructor(private readonly group: THREE.Group) {}

  /** e の 影を 今の 状態に 合わせる */
  sync(e: Ent): void {
    const s = e.soar;
    const on = !!s && (s.phase === 'dive' || s.phase === 'overshoot' || (s.phase === 'windup' && s.shadowLength > 0)) && e.state === 'attack';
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

  remove(id: number): void {
    const m = this.meshes.get(id);
    if (!m) return;
    this.group.remove(m);
    this.meshes.delete(id);
  }

  dispose(): void {
    for (const id of [...this.meshes.keys()]) this.remove(id);
    this.geo.dispose();
    this.mat.dispose();
  }
}
