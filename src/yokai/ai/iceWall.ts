/**
 * 氷の 壁（YUKI-1 §4.5）の 係: 出す・たたかれる・とける・線や マスとの 当たり。
 * 本物の ブロックは かえない（出て いる あいだだけの 物。保存しない）。数は iceWallTuning.ts。
 */
import { isWater } from '../../world/blocks/water';
import * as THREE from 'three';
import type { IceWallHitBy, IceWallView, Vec3, VoxelWorld } from '../../contracts';
import { createIceWallMesh, IceChips, type IceWallMesh } from '../models/yukiWallFx';
import type { YokaiEvents } from './events';
import { ICE_WALL_TUNING as T } from './iceWallTuning';

interface IceWallDeps {
  world: Pick<VoxelWorld, 'isSolid' | 'getBlock' | 'isLoaded'>;
  /** 見た目を 入れる 所（YokaiManager.group） */
  group: THREE.Group;
  events: Pick<YokaiEvents, 'emit' | 'tick'>;
  /** 列が 人の 体と 重なる かを 見る（1P・2P の 足もと） */
  f: { p1: Vec3; p2: Vec3 & { on: boolean } };
  playerWidth: number;
  playerHeight: number;
  /** その マスに 動物が いるか。なければ いつも false */
  animalAt?: (x: number, y: number, z: number) => boolean;
}

interface Wall {
  id: number;
  owner: number;
  faces: 'x' | 'z';
  cells: { x: number; y: number; z: number }[];
  /** 列ごとの 板の 箱（はなれた 列が できるので 1 つに まとめない） */
  boxes: { min: Vec3; max: Vec3 }[];
  bounds: { min: Vec3; max: Vec3 };
  hitsLeft: number;
  age: number;
  mesh: IceWallMesh;
}

/** 線と 軸に そろった 箱。当たれば 始点からの 距離（中から なら 0）、外れれば -1。dir は 単位ベクトル */
function rayBox(o: Vec3, d: Vec3, b: { min: Vec3; max: Vec3 }): number {
  let t0 = 0;
  let t1 = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] < b.min[k] || o[k] > b.max[k]) return -1;
      continue;
    }
    let a = (b.min[k] - o[k]) / d[k];
    let c = (b.max[k] - o[k]) / d[k];
    if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return -1;
  }
  return t0;
}

export class IceWalls {
  private walls: Wall[] = [];
  private seq = 0;
  private readonly chips = new IceChips();
  private readonly dir: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private readonly d: IceWallDeps) {
    d.group.add(this.chips.mesh);
  }

  /**
   * (x, y, z) に 立つ 持ち主を 守る 壁を、(tx, tz) の 方へ 出す。出せなければ false（列が 足りない）。
   * 持ち主の 前の 壁が のこって いれば 入れかえる。
   */
  place(owner: number, x: number, y: number, z: number, tx: number, tz: number): boolean {
    const dx = tx - x;
    const dz = tz - z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return false;
    const faces = Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z';
    const along = faces === 'x' ? 'z' : 'x';
    const c = { x: x + (dx / len) * T.forward, z: z + (dz / len) * T.forward };
    const plane = Math.floor(c[faces]);
    const mid = Math.floor(c[along]);
    const base = Math.floor(y + 1e-6);
    const cells: Wall['cells'] = [];
    const boxes: Wall['boxes'] = [];
    const half = Math.floor(T.width / 2);
    for (let k = mid - half; k < mid - half + T.width; k++) {
      const cx = faces === 'x' ? plane : k;
      const cz = faces === 'x' ? k : plane;
      if (!this.columnFree(cx, base, cz)) continue;
      for (let h = 0; h < T.height; h++) cells.push({ x: cx, y: base + h, z: cz });
      const thin = (1 - T.thickness) / 2;
      const min = { x: cx, y: base, z: cz };
      const max = { x: cx + 1, y: base + T.height, z: cz + 1 };
      min[faces] += thin;
      max[faces] -= thin;
      boxes.push({ min, max });
    }
    if (boxes.length < T.minColumns) return false;
    this.removeOwned(owner);
    const bounds = {
      min: { x: Math.min(...boxes.map((b) => b.min.x)), y: base, z: Math.min(...boxes.map((b) => b.min.z)) },
      max: { x: Math.max(...boxes.map((b) => b.max.x)), y: base + T.height, z: Math.max(...boxes.map((b) => b.max.z)) },
    };
    const mesh = createIceWallMesh(boxes, faces);
    this.d.group.add(mesh.group);
    const wall: Wall = { id: ++this.seq, owner, faces, cells, boxes, bounds, hitsLeft: T.hits, age: 0, mesh };
    this.walls.push(wall);
    this.d.events.emit({ type: 'iceWall', tick: this.d.events.tick(), id: wall.id, owner, position: this.center(wall) });
    return true;
  }

  private columnFree(x: number, y: number, z: number): boolean {
    const { world, f, animalAt, playerWidth: w, playerHeight: ph } = this.d;
    if (!world.isLoaded(x, z) || !world.isSolid(x, y - 1, z)) return false;
    for (let h = 0; h < T.height; h++) {
      if (world.isSolid(x, y + h, z) || isWater(world.getBlock(x, y + h, z)) || animalAt?.(x, y + h, z)) return false;
    }
    const overlaps = (p: Vec3): boolean =>
      p.x + w / 2 > x && p.x - w / 2 < x + 1 && p.z + w / 2 > z && p.z - w / 2 < z + 1 && p.y + ph > y && p.y < y + T.height;
    return !overlaps(f.p1) && !(f.p2.on && overlaps(f.p2));
  }

  /** 毎ステップ: 時間を すすめ、とけきった 壁を 消す */
  tick(dt: number): void {
    this.chips.update(dt);
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i]!;
      w.age++;
      if (w.age >= T.lifeSteps) this.end(w, 'melt');
      else w.mesh.update(w.age);
    }
  }

  /** 持ち主が たおれた: のこりを とける 分だけに する */
  melt(owner: number): void {
    for (const w of this.walls) if (w.owner === owner) w.age = Math.max(w.age, T.lifeSteps - T.meltSteps);
  }

  private end(w: Wall, why: 'melt' | 'broken'): void {
    const p = this.center(w);
    this.d.events.emit({ type: 'iceWallEnd', tick: this.d.events.tick(), id: w.id, why, position: p });
    this.chips.spawn(p.x, p.y, p.z);
    this.drop(w);
  }

  private drop(w: Wall): void {
    this.d.group.remove(w.mesh.group);
    w.mesh.dispose();
    this.walls.splice(this.walls.indexOf(w), 1);
  }

  /** owner の 壁の ならび（列の すき間も ふくむ 外の はこ）が (x, z) の 半分の はば half の 体に かかるか */
  covers(owner: number, x: number, z: number, half: number): boolean {
    return this.walls.some(({ owner: o, bounds: { min, max } }) => o === owner && x + half > min.x && x - half < max.x && z + half > min.z && z - half < max.z);
  }

  /** owner の 壁を だまって 消す */
  removeOwned(owner: number): void {
    for (let i = this.walls.length - 1; i >= 0; i--) if (this.walls[i]!.owner === owner) this.drop(this.walls[i]!);
  }

  private center(w: Wall): Vec3 {
    const { min, max } = w.bounds;
    return { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  }

  /** 壁を たたく。手・矢・黒龍は 1 回、つるはし・ためわざ・はね返した 玉は 1 回で われる。もう ない 壁は null */
  hit(id: number, by: IceWallHitBy): 'crack' | 'broken' | null {
    const w = this.walls.find((q) => q.id === id);
    if (!w) return null;
    const once = by === 'hand' || by === 'arrow' || by === 'pierce';
    w.hitsLeft = once ? w.hitsLeft - 1 : 0;
    if (w.hitsLeft <= 0) {
      this.end(w, 'broken');
      return 'broken';
    }
    w.mesh.crack(T.hits - w.hitsLeft);
    this.d.events.emit({ type: 'iceWallHit', tick: this.d.events.tick(), id, hitsLeft: w.hitsLeft, position: this.center(w) });
    return 'crack';
  }

  /** 球（中心 c・半径 r）に ふれる 壁を 全部 わる（ためわざ） */
  breakAround(c: Vec3, r: number): void {
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i]!;
      const near = (b: Wall['boxes'][number]): boolean => {
        const gap = (k: 'x' | 'y' | 'z'): number => Math.max(b.min[k] - c[k], 0, c[k] - b.max[k]);
        return Math.hypot(gap('x'), gap('y'), gap('z')) <= r;
      };
      if (w.boxes.some(near)) this.hit(w.id, 'legend');
    }
  }

  /** 線が 当たる いちばん 近い 壁（dir は 長さ 不問） */
  /** 1 まい でも あるか */
  any(): boolean {
    return this.walls.length > 0;
  }

  ray(origin: Vec3, dir: Vec3, max: number): { id: number; distance: number } | null {
    if (this.walls.length === 0) return null;
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-9) return null;
    const u = this.dir;
    u.x = dir.x / len;
    u.y = dir.y / len;
    u.z = dir.z / len;
    let best: { id: number; distance: number } | null = null;
    for (const w of this.walls) {
      for (const b of w.boxes) {
        const t = rayBox(origin, u, b);
        if (t >= 0 && t <= max && (!best || t < best.distance)) best = { id: w.id, distance: t };
      }
    }
    return best;
  }

  /** その マスに 壁が あるか（置く・歩く の 両方が 読む） */
  at(x: number, y: number, z: number): boolean {
    for (const w of this.walls) for (const c of w.cells) if (c.x === x && c.y === y && c.z === z) return true;
    return false;
  }

  /** テスト窓口・画面用の 写し */
  list(): IceWallView[] {
    return this.walls.map((w) => ({
      id: w.id,
      owner: w.owner,
      cells: w.cells.map((c) => ({ ...c })),
      box: { min: { ...w.bounds.min }, max: { ...w.bounds.max } },
      faces: w.faces,
      hitsLeft: w.hitsLeft,
      ageSteps: w.age,
    }));
  }

  /** 全部 すぐ 消す（出来事は 出さない） */
  clear(): void {
    for (let i = this.walls.length - 1; i >= 0; i--) this.drop(this.walls[i]!);
    this.chips.clear();
  }

  dispose(): void {
    this.clear();
    this.d.group.remove(this.chips.mesh);
    this.chips.dispose();
  }
}
