/**
 * 後ろの 葉や かべで カメラが 体に 寄りすぎる ときに、上から 見おろす 向きに かえる（MOMEN-1: 乗っている間と 降りる とびの 間だけ。
 * 呼ぶ 側が `keep` > 0 に する）。プレイヤーの 向き（入力）は かえない。three を 使わない。
 */
import { clearDistance, type SolidFn } from './clearance';

const DEG = Math.PI / 180;
/** 試す 向きの きざみ */
const STEP = 10 * DEG;
/** いちばん 下を 向ける 向き */
const LOWEST = -80 * DEG;
/** 向きを かえる 速さ（ラジアン/秒） */
const RATE = 150 * DEG;
/** もどる とちゅうの 向きが これより 近く なる（もとの 向きは そうでも ない）ときは とばす（ブロック） */
const BACK_MIN = 2.5;

export class LiftView {
  private extra = 0;

  /**
   * 見る 向き（ラジアン。pitch + は 上）を 返す。`S` = 肩の点・`dist` = カメラの きょり・`keep` = これより 近く したくない きょり
   * （0 = 使わない。前に かえた 分は 少しずつ もどす）
   */
  pitch(isSolid: SolidFn, S: { x: number; y: number; z: number }, yaw: number, pitch: number, dist: number, keep: number, dt: number): number {
    const target = keep > 0 ? this.need(isSolid, S, yaw, pitch, dist, Math.min(keep, dist)) : 0;
    const step = RATE * dt;
    const back = target < this.extra;
    this.extra += Math.max(-step, Math.min(step, target - this.extra));
    if (back && this.extra > target) this.skipNear(isSolid, S, yaw, pitch, dist, target);
    return this.extra > 0 ? Math.max(Math.min(pitch, LOWEST), pitch - this.extra) : pitch;
  }

  /** もどる 道の 途中だけ 葉が ある ときは、そこを とばして 体に 寄らない ように する */
  private skipNear(isSolid: SolidFn, S: { x: number; y: number; z: number }, yaw: number, pitch: number, dist: number, target: number): void {
    const floor = Math.min(BACK_MIN, this.clear(isSolid, S, yaw, pitch - target, dist));
    while (this.extra > target && this.clear(isSolid, S, yaw, pitch - this.extra, dist) < floor) this.extra = Math.max(target, this.extra - STEP);
  }

  private clear(isSolid: SolidFn, S: { x: number; y: number; z: number }, yaw: number, pitch: number, dist: number): number {
    const c = Math.cos(pitch);
    return clearDistance(isSolid, S.x, S.y, S.z, -Math.sin(yaw) * c, -Math.sin(pitch), Math.cos(yaw) * c, dist);
  }

  /** keep 以上 はなれる ために 下へ かたむける 分（どこも だめなら いちばん 遠く なる 分） */
  private need(isSolid: SolidFn, S: { x: number; y: number; z: number }, yaw: number, pitch: number, dist: number, keep: number): number {
    let best = 0;
    let bestClear = -1;
    for (let add = 0; pitch - add >= LOWEST; add += STEP) {
      const clear = this.clear(isSolid, S, yaw, pitch - add, dist);
      if (clear >= keep) return add;
      if (clear > bestClear) {
        bestClear = clear;
        best = add;
      }
    }
    return best;
  }
}
