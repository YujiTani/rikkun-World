/**
 * 妖怪への ねらい・当たりの 問い合わせ（ねらい補助の 箱・線・ブロックを 置けない 範囲）。YokaiManager から 分けた 部品。
 * MOMEN-1: 友だちの 一反木綿は どれにも 入れない。
 */
import type { TimeOfDay, Vec3, YokaiRayHit } from '../../contracts';
import { boxesOf, hurtBoxesOf, syncTransform } from './body';
import { AI_CONST } from './config';
import { isFriend, type Ent, type YokaiField } from './entity';
import { aabbOverlap, obbBounds, rayObb, type Aabb, type OBox } from './geometry';
import { isDayChild } from './soarCalm';

const tmpBox: Aabb = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };

export class YokaiHitQuery {
  private readonly boxList: OBox[] = [];
  private readonly aimPool: { id: number; min: Vec3; max: Vec3 }[] = [];
  private readonly aimView: { id: number; min: Vec3; max: Vec3 }[] = [];
  /** raycastAll の 使いまわす 入れ物（LEGEND-4） */
  private readonly rayPool: YokaiRayHit[] = [];
  private readonly rayView: YokaiRayHit[] = [];

  constructor(private readonly d: { f: YokaiField; time: Pick<TimeOfDay, 'phase'> }) {}

  /** 当たりの箱（ねらいと同じに広げた箱）の 世界の外接の箱。毎回 同じ入れ物を使いまわす */
  aimBoxes(by: 'bow' | 'melee'): readonly { id: number; min: Vec3; max: Vec3 }[] {
    let n = 0;
    for (const e of this.d.f.ents) {
      // MOMEN-1: 昼の 一反木綿は 弓の 自動ねらいの 相手に しない（すで・刀の 当て助けは する = たたける）
      if (isFriend(e) || (by === 'bow' && isDayChild(e, this.d.time.phase()))) continue;
      syncTransform(e);
      for (const b of hurtBoxesOf(e, this.boxList)) {
        b.hx += AI_CONST.hitPad;
        b.hy += AI_CONST.hitPad;
        b.hz += AI_CONST.hitPad;
        const bb = obbBounds(b, e.x, e.y, e.z, e.yaw, tmpBox);
        let o = this.aimPool[n];
        if (!o) this.aimPool[n] = o = { id: 0, min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
        o.id = e.id;
        o.min.x = bb.minX; o.min.y = bb.minY; o.min.z = bb.minZ;
        o.max.x = bb.maxX; o.max.y = bb.maxY; o.max.z = bb.maxZ;
        this.aimView[n] = o;
        n++;
      }
    }
    this.aimView.length = n;
    return this.aimView;
  }

  /** 線に かかる いちばん 近い きょり（かからなければ -1） */
  private hit(e: Ent, origin: Vec3, dir: Vec3, maxDistance: number): number {
    syncTransform(e);
    let best = -1;
    for (const b of hurtBoxesOf(e, this.boxList)) {
      // 攻撃を受ける判定だけ、左右・上下に広げる（ぶつかり・置けないの箱は広げない）
      b.hx += AI_CONST.hitPad;
      b.hy += AI_CONST.hitPad;
      b.hz += AI_CONST.hitPad;
      const d = rayObb(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b, e.x, e.y, e.z, e.yaw);
      if (d >= 0 && d <= maxDistance && (best < 0 || d < best)) best = d;
    }
    return best;
  }

  raycast(origin: Vec3, dir: Vec3, maxDistance: number): YokaiRayHit | null {
    let best: YokaiRayHit | null = null;
    for (const e of this.d.f.ents) {
      if (isFriend(e)) continue;
      const d = this.hit(e, origin, dir, maxDistance);
      if (d >= 0 && (best === null || d < best.distance)) best = { id: e.id, kind: e.kind, distance: d };
    }
    return best;
  }

  /** 1 体 1 つ・その 体の いちばん 近い 箱まで の きょり・近い 順。返す 配列と 中身は 使いまわす */
  raycastAll(origin: Vec3, dir: Vec3, maxDistance: number): readonly YokaiRayHit[] {
    let n = 0;
    for (const e of this.d.f.ents) {
      if (isFriend(e)) continue;
      const best = this.hit(e, origin, dir, maxDistance);
      if (best < 0) continue;
      let h = this.rayPool[n];
      if (!h) this.rayPool[n] = h = { id: 0, kind: e.kind, distance: 0 };
      h.id = e.id;
      h.kind = e.kind;
      h.distance = best;
      // 近い 順に 差しこむ（体の 数は 少ない）
      let i = n++;
      while (i > 0 && this.rayPool[i - 1]!.distance > best) {
        this.rayPool[i] = this.rayPool[i - 1]!;
        i--;
      }
      this.rayPool[i] = h;
    }
    this.rayView.length = n;
    for (let i = 0; i < n; i++) this.rayView[i] = this.rayPool[i]!;
    return this.rayView;
  }

  /** その マスに 妖怪の 体が あるか */
  occupies(x: number, y: number, z: number): boolean {
    const cell: Aabb = { minX: x, maxX: x + 1, minY: y, maxY: y + 1, minZ: z, maxZ: z + 1 };
    for (const e of this.d.f.ents) {
      if (isFriend(e)) continue;
      syncTransform(e);
      for (const b of boxesOf(e, this.boxList)) {
        if (aabbOverlap(obbBounds(b, e.x, e.y, e.z, e.yaw, tmpBox), cell)) return true;
      }
    }
    return false;
  }
}
