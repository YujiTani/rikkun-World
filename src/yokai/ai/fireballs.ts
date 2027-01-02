import * as THREE from 'three';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { PlayerCombat, Vec3, VoxelWorld, W2Settings, YokaiState } from '../../contracts';
import type { Chochin, Fireball } from '../models/chochin';
import { Snowball, SnowSplashes } from '../models/yukiFx';
import { hurtBoxesOf, playerBox } from './body';
import { isFriend } from './entity';
import { AI_CONST } from './config';
import type { Ent, LiveFireball, YokaiField } from './entity';
import type { YokaiEvents } from './events';
import { aabbOverlap, obbBounds, type Aabb, type OBox } from './geometry';
import type { YokaiHurt } from './hurt';
import type { BurstFx } from './effects';
import type { IceWalls } from './iceWall';
import type { YokaiMoves } from './moves';
import type { FireballView, YokaiManagerOptions } from './managerTypes';
import { askParry } from './parry';
import { aim } from './target';
import type { YokaiReeler } from './reeler';

const tmpBox: Aabb = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
const tmpBox2: Aabb = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
const tmpVec = new THREE.Vector3();
const tmpDir = new THREE.Vector3();

interface FireballDeps {
  world: VoxelWorld;
  f: YokaiField;
  combat: Pick<PlayerCombat, 'damage'>;
  events: Pick<YokaiEvents, 'emit' | 'tick' | 'cues'>;
  /** dome・onDomeErase・parry・onParryEvent を 使うときに 読む */
  opts: Pick<YokaiManagerOptions, 'dome' | 'domes' | 'onDomeErase' | 'parry' | 'onParryEvent'>;
  settings: Pick<W2Settings, 'reflectFireball'>;
  hurt: Pick<YokaiHurt, 'hurtYokai'>;
  reeler: Pick<YokaiReeler, 'applyStagger'>;
  burst: Pick<BurstFx, 'spawn'>;
  /** 雪玉の 見た目を 入れる 所 */
  group: THREE.Group;
  walls: Pick<IceWalls, 'ray' | 'hit'>;
  moves: Pick<YokaiMoves, 'attackOf'>;
}

/**
 * 雪玉が 人の 体（箱）に 当たるか（YUKI-1 §4.4）: 玉の まん中が 人の よこを 通る ステップに、横の ずれが 半径 ＋ 体の 半分（0.8）より 近い とき。
 * ななめに 飛んでも 箱の かどでは 当たらない。高さは 箱の 重なり
 */
function snowTouch(f: LiveFireball, body: Aabb, dt: number): boolean {
  const p = f.fb.position;
  if (p.y + f.half <= body.minY || p.y - f.half >= body.maxY) return false;
  const dx = (body.minX + body.maxX) / 2 - p.x;
  const dz = (body.minZ + body.maxZ) / 2 - p.z;
  const along = dx * f.fb.dir.x + dz * f.fb.dir.z;
  const side = Math.abs(dx * f.fb.dir.z - dz * f.fb.dir.x);
  return Math.abs(along) <= f.fb.speed * dt && side < f.half + (body.maxX - body.minX) / 2;
}

/**
 * 飛んで くる 玉の係（火の玉と 雪玉を 同じ 列で）: ちょうちんが出した火の玉を 妖怪から離して管理する（ちょうちんが消えても飛びつづける）、
 * 飛ぶ・当たる・消える、パリィ・はね返し（WEAPON-5）。
 */
type DomeBall = { x: number; y: number; z: number; r: number } | null;
const inDome = (p: { x: number; y: number; z: number }, d: DomeBall): boolean => d !== null && Math.hypot(p.x - d.x, p.y - d.y, p.z - d.z) <= d.r;
/** 弾が ふれている ドームの 持ち主（1 か 2）。なければ 0。`domes` が あれば それを、なければ 1 人用の `dome`（= 1P）を 見る */
function domeOwnerAt(p: { x: number; y: number; z: number }, one: DomeBall, many: readonly DomeBall[] | null): 0 | 1 | 2 {
  if (!many) return inDome(p, one) ? 1 : 0;
  if (inDome(p, many[0] ?? null)) return 1;
  return inDome(p, many[1] ?? null) ? 2 : 0;
}

export class YokaiFireballs {
  private fireballs: LiveFireball[] = [];
  private fireballSeq = 0;
  private freeFireballs: Fireball[] = [];
  private freeSnowballs: Snowball[] = [];
  private readonly boxList: OBox[] = [];
  private readonly splashes = new SnowSplashes();
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly edge = { x: 0, y: 0, z: 0 };

  constructor(private readonly d: FireballDeps) {
    d.group.add(this.splashes.mesh);
  }

  /** ちょうちんが出した火の玉を、妖怪から離して管理する（ちょうちんが消えても飛びつづける） */
  take(e: Ent): void {
    const model = e.model as Chochin;
    const idx = model.fireballs.findIndex((f) => f.alive && f.traveled === 0);
    if (idx < 0) return;
    const fb = model.fireballs.splice(idx, 1)[0]!;
    this.fireballs.push({ id: ++this.fireballSeq, fb, shot: 'fire', kind: e.kind, half: AI_CONST.fireballBox / 2, owner: e.id, damage: e.attack, reflected: false, who: e.target });
    const spare = this.freeFireballs.pop();
    if (spare) model.fireballs.push(spare);
  }

  /** 雪玉を 投げる: 体の 向きの まま 水平に。出る 所を 返す（YUKI-1 §4.4） */
  throwSnow(e: Ent): Vec3 {
    const m = YOKAI_DEFS[e.kind].moves!.snowball!;
    const fx = Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const ball = this.freeSnowballs.pop() ?? new Snowball(m.size);
    this.d.group.add(ball.group);
    ball.start(tmpVec.set(e.x + fx * m.releaseForward, e.y + m.releaseHeight, e.z + fz * m.releaseForward), tmpDir.set(fx, 0, fz));
    ball.speed = m.speed;
    ball.range = m.distance;
    this.fireballs.push({ id: ++this.fireballSeq, fb: ball, shot: 'snow', kind: e.kind, half: m.size / 2, owner: e.id, damage: this.d.moves.attackOf(e, 'snowball'), reflected: false, who: e.target, back: m.releaseForward });
    return { x: ball.position.x, y: ball.position.y, z: ball.position.z };
  }

  private kill(f: LiveFireball, withBurst: boolean): void {
    f.fb.alive = false;
    f.fb.group.visible = false;
    const p = f.fb.position;
    if (f.shot !== 'fire') {
      if (withBurst) this.splashes.spawn(p.x, p.y, p.z);
      this.d.group.remove(f.fb.group);
      this.freeSnowballs.push(f.fb as Snowball);
    } else {
      if (withBurst) this.d.burst.spawn(p.x, p.y, p.z);
      this.freeFireballs.push(f.fb as Fireball);
    }
  }

  /** `from` を 進む 向きの 横へ off ずらした 点 */
  private beside(dir: { x: number; z: number }, off: number): Vec3 {
    this.edge.x = this.from.x - dir.z * off;
    this.edge.y = this.from.y;
    this.edge.z = this.from.z + dir.x * off;
    return this.edge;
  }

  /** この ステップに 飛んだ 線（玉の 前の はしまで）が 氷の 壁に かかったか。はね返した 玉は 壁を わる（妖怪の 玉は 止まるだけ） */
  private hitWall(f: LiveFireball, dt: number): boolean {
    const p = f.fb.position;
    // 投げた はじめの 1 回は、投げた 子の 体の まん中から 見る（手の 先が 壁の むこうに 出て いても すりぬけない）
    const len = f.fb.speed * dt + (f.back ?? 0);
    f.back = 0;
    this.from.x = p.x - f.fb.dir.x * len;
    this.from.y = p.y - f.fb.dir.y * len;
    this.from.z = p.z - f.fb.dir.z * len;
    // 当たりの 箱は 前へ half 出て いる。前の はしが 壁に ついたら 止める（うすい 壁の むこうの 人に 当たらない）
    let hit = this.d.walls.ray(this.from, f.fb.dir, len + f.half);
    // 雪玉は はばが 1: まん中が よこを ぬけても、玉の 左右の はしが 壁の はしに かかれば 止まる
    if (f.shot !== 'fire') for (let side = -1; side <= 1 && !hit; side += 2) hit = this.d.walls.ray(this.beside(f.fb.dir, f.half * side), f.fb.dir, len + f.half);
    if (!hit) return false;
    p.set(this.from.x, this.from.y, this.from.z).addScaledVector(f.fb.dir, Math.max(0, hit.distance - f.half));
    if (f.reflected) this.d.walls.hit(hit.id, 'reflect');
    return true;
  }

  /** 全部 すぐ 消す（イベントは出さない） */
  clear(): void {
    for (const f of this.fireballs) this.kill(f, false);
    this.fireballs = [];
    this.splashes.clear();
  }

  dispose(): void {
    this.clear();
    this.d.group.remove(this.splashes.mesh);
    this.splashes.dispose();
    for (const b of this.freeSnowballs) b.dispose();
    this.freeSnowballs = [];
  }

  tick(dt: number): void {
    this.splashes.update(dt);
    if (this.fireballs.length === 0) return;
    const { world, f: field, combat, events, opts } = this.d;
    const keep: LiveFireball[] = [];
    const dome = opts.dome?.() ?? null;
    const domes = opts.domes?.() ?? null;
    for (const f of this.fireballs) {
      f.fb.update(dt);
      aim(field, f.who); // 出した 妖怪が ねらっていた 人の 箱で 見る
      const p = f.fb.position;
      const half = f.half;
      let end = false;
      let hitPlayer = false;
      const domeWho = f.reflected /* はね返した 弾は プレイヤーの 物なので ドームでも 消さない */ ? 0 : domeOwnerAt(p, dome, domes);
      if (!f.fb.alive) {
        end = true; // 8 ブロックで消えた
      } else if (
        !world.isLoaded(p.x, p.z) || p.y < 0 || p.y >= world.size.y
      ) {
        end = true;
      } else if (world.isSolid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) || this.hitWall(f, dt)) {
        end = true;
      } else if (domeWho !== 0) {
        // WEAPON-9: ドームに ふれた 弾は 消える（ダメージ 0）。COOP-1 4d-2: 2 人のうち どちらの ドームでも
        end = true;
        opts.onDomeErase?.(f.id, domeWho);
      } else {
        tmpBox2.minX = p.x - half;
        tmpBox2.maxX = p.x + half;
        tmpBox2.minY = p.y - half;
        tmpBox2.maxY = p.y + half;
        tmpBox2.minZ = p.z - half;
        tmpBox2.maxZ = p.z + half;
        if (f.reflected) {
          // はね返した 火の玉: 妖怪に 当たる（プレイヤーには もう 当たらない）
          if (this.reflectedHit(f, tmpBox2)) end = true;
        } else if (f.shot !== 'fire' ? snowTouch(f, playerBox(field, tmpBox), dt) : aabbOverlap(tmpBox2, playerBox(field, tmpBox))) {
          // WEAPON-5: 受けの間なら はね返す（火の玉は のこる）。おしいは 半分で 消える
          const v = askParry(opts.parry, field, 'fireball', f.owner, { x: p.x, y: p.y, z: p.z }, f.damage);
          if (v?.result === 'success') {
            this.reflectOne(f);
          } else {
            hitPlayer = true;
            end = true;
            if (combat.damage(v?.result === 'early' ? v.amount : f.damage, f.kind, { x: p.x, y: p.y, z: p.z }, 'ball')) events.cues.hurt.push(f.owner);
          }
        }
      }
      if (end) {
        events.emit({ type: 'fireballEnd', tick: events.tick(), position: { x: p.x, y: p.y, z: p.z }, hitPlayer, ...(f.shot !== 'fire' ? { shot: f.shot } : {}) });
        this.kill(f, true);
      } else {
        keep.push(f);
      }
    }
    this.fireballs = keep;
    aim(field, 1);
  }

  /** テスト用: いま飛んでいる火の玉の数（はね返した分も 数える） */
  count(): number {
    return this.fireballs.length;
  }

  /** テスト窓口 `yokai.fireballList()`: 飛んでいる 火の玉（コピー） */
  list(): FireballView[] {
    return this.fireballs.map((f) => ({
      position: { x: f.fb.position.x, y: f.fb.position.y, z: f.fb.position.z },
      dir: { x: f.fb.dir.x, y: f.fb.dir.y, z: f.fb.dir.z },
      speed: f.fb.speed,
      reflected: f.reflected,
      owner: f.owner,
      shot: f.shot,
    }));
  }

  /** index 番めの 火の玉を はね返す。できたら true（もう はね返した・消えた 火の玉は false） */
  reflect(index: number): boolean {
    const f = this.fireballs[index];
    if (!f || f.reflected || !f.fb.alive) return false;
    this.reflectOne(f);
    return true;
  }

  /** 投げた 妖怪の 当たりの箱の まん中へ（そのときの 位置。追いかけない）。いなければ 来た向きの 逆 */
  private reflectOne(f: LiveFireball): void {
    const fb = f.fb;
    const owner = this.d.f.ents.find((q) => q.id === f.owner);
    let dx = -fb.dir.x;
    let dy = -fb.dir.y;
    let dz = -fb.dir.z;
    if (owner && owner.state !== 'dying' && owner.state !== 'leaving' && !owner.remove) {
      const tx = owner.x - fb.position.x;
      const ty = owner.y + owner.dims.height / 2 - fb.position.y;
      const tz = owner.z - fb.position.z;
      if (Math.hypot(tx, ty, tz) > 1e-6) {
        dx = tx;
        dy = ty;
        dz = tz;
      }
    }
    const rf = this.d.settings.reflectFireball;
    fb.reflect(tmpVec.set(dx, dy, dz), rf.speed, rf.range);
    f.reflected = true;
  }

  /** はね返した 火の玉 f(box = 火の玉の 箱) が 妖怪に 当たったか。当たったら ダメージ・よろけ。 */
  private reflectedHit(f: LiveFireball, fbBox: Aabb): boolean {
    for (const e of this.d.f.ents) {
      if (isFriend(e) || e.state === 'dying' || e.state === 'leaving' || e.state === 'appear' || e.remove) continue;
      for (const b of hurtBoxesOf(e, this.boxList)) {
        if (!aabbOverlap(obbBounds(b, e.x, e.y, e.z, e.yaw, tmpBox), fbBox)) continue;
        const p = f.fb.position;
        const amount = f.damage * this.d.settings.reflectFireball.damageMul;
        const dealt = this.d.hurt.hurtYokai(e.id, amount, { x: p.x, y: p.y, z: p.z }, undefined, 'reflect', f.who); // COOP-1 4d-1: はね返した 人 = ねらわれていた 人
        this.d.opts.onParryEvent?.({ type: 'reflectHit', yokaiId: e.id, damage: dealt }, f.who);
        if ((e.state as YokaiState) !== 'dying') this.d.reeler.applyStagger(e.id, 'reflect', f.who);
        return true;
      }
    }
    return false;
  }
}
