import * as THREE from 'three';

/** NOPPERA-1: ふっとばし中の キャラの 板（画面の 中で 回して 寝かせる。向きを 決めた あとに apply） */
export function createKnockTilt(mesh: THREE.Object3D) {
  /** 寝た ときの 絵の まん中の 高さ（ブロック） */
  const LYING_Y = 0.34;
  const AXIS_Z = new THREE.Vector3(0, 0, 1);
  const q = new THREE.Quaternion();
  let now: { roll: number; lie: number; lift: number } | null = null;
  return {
    set(pose: { roll: number; lie: number; lift: number } | null): void {
      now = pose;
    },
    apply(centerY: number): void {
      mesh.position.y = centerY;
      if (!now) return;
      mesh.quaternion.multiply(q.setFromAxisAngle(AXIS_Z, now.roll));
      mesh.position.y = centerY + (LYING_Y - centerY) * now.lie + now.lift;
    },
  };
}
