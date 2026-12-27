/**
 * ゆきじじいの 効果（見本 yuki/v2 の fx.ts の 写しを 描画 少なめに）: 雪玉・雪しぶき・あせ・杖の あと。
 * 形は 使いまわす。毎ステップ new しない。見えない 間は 描かない。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxGeo } from '../common';
import { packTexture } from './yukiSculpt';

/** 面の 順 +x -x +y -y +z -z の かげ（青より） */
const SHADE: readonly (readonly [number, number, number])[] = [[0.82, 0.9, 0.97], [0.82, 0.9, 0.97], [1, 1, 1], [0.66, 0.76, 0.88], [0.9, 0.95, 0.99], [1, 1, 1]];
export const SNOW_TONES = [0xffffff, 0xd4f3ff, 0x9fe0fb, 0xffffff, 0x7bcdf0] as const;

/** 面ごとの かげを 頂点の 色に 焼いた 箱（絵は 面ごとに 1 枚 まるごと） */
export function shadedBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const col = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) col.set(SHADE[(i / 4) | 0]!, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** 小さな 立方体の あつまり（描画 1 回） */
export class CubeBits {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  constructor(private readonly max: number) {
    this.mesh = new THREE.InstancedMesh(boxGeo(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), max);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, this.color.setHex(SNOW_TONES[i % SNOW_TONES.length]!));
    this.end();
  }
  begin(): void {
    this.n = 0;
  }
  add(x: number, y: number, z: number, size: number): void {
    if (this.n >= this.max || size <= 0.004) return;
    this.m.makeScale(size, size, size).setPosition(x, y, z);
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }
  dispose(): void {
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** ある 所から はじけて 落ちる つぶ（雪しぶき・氷の かけら）。同時に 1 か所 */
export class Burst {
  readonly bits: CubeBits;
  private t = -1;
  private x = 0;
  private y = 0;
  private z = 0;

  /** count こ・seconds 秒・spread ブロックまで ひろがる・size ブロック */
  constructor(private readonly count: number, private readonly seconds: number, private readonly spread: number, private readonly size: number) {
    this.bits = new CubeBits(count);
  }
  get mesh(): THREE.InstancedMesh {
    return this.bits.mesh;
  }
  spawn(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.t = 0;
    this.apply();
  }
  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= this.seconds) this.clear();
    else this.apply();
  }
  clear(): void {
    this.t = -1;
    this.bits.begin();
    this.bits.end();
  }
  dispose(): void {
    this.bits.dispose();
  }
  private apply(): void {
    const u = this.t / this.seconds;
    this.bits.begin();
    for (let i = 0; i < this.count; i++) {
      const a = i * 2.4;
      const d = this.spread * (1 - (1 - u) * (1 - u)) * (0.5 + 0.5 * ((i * 7) % 5) / 4);
      this.bits.add(this.x + Math.cos(a) * d, this.y + u * (1 - u) * (1 + (i % 3)) - 0.6 * u * u, this.z + Math.sin(a) * d, this.size * (1 - u));
    }
    this.bits.end();
  }
}

// ---------------------------------------------------------------- 雪玉

let snowParts: { geo: THREE.BufferGeometry; tex: THREE.Texture } | null = null;
/** 大きさ 1 の 雪玉（4 つの 箱を 1 つに） */
function snow(): { geo: THREE.BufferGeometry; tex: THREE.Texture } {
  if (snowParts) return snowParts;
  const px = new Int32Array(16 * 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px[y * 16 + x] = (x * 5 + y * 3) % 17 === 0 ? 0xaecbea : y > 12 ? 0xd9e8f7 : 0xfafcff;
  const geo = mergeGeometries([shadedBox(1, 0.7, 0.7), shadedBox(0.7, 1, 0.7), shadedBox(0.7, 0.7, 1), shadedBox(0.86, 0.86, 0.86)])!;
  return (snowParts = { geo, tex: packTexture(16, 16, px) });
}
export function snowMesh(): THREE.Mesh {
  const s = snow();
  return new THREE.Mesh(s.geo, new THREE.MeshBasicMaterial({ map: s.tex, vertexColors: true }));
}

/** 尾の つぶの 数 */
const TAIL = 5;

/** 飛んでいる 雪玉（ai/fireballs.ts の Projectile）。はね返すと 十字の かざりが つく */
export class Snowball {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly dir = new THREE.Vector3(0, 0, -1);
  speed = 0;
  range = 0;
  alive = false;
  private traveled = 0;
  private readonly ball = snowMesh();
  private readonly tail = new CubeBits(TAIL);
  private readonly cross: THREE.Mesh;

  constructor(private readonly size: number) {
    const geo = mergeGeometries([new THREE.BoxGeometry(1.7, 0.12, 0.12), new THREE.BoxGeometry(0.12, 1.7, 0.12)])!;
    this.cross = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x7bcdf0 }));
    this.cross.scale.setScalar(size);
    this.ball.scale.setScalar(size);
    this.group.add(this.ball, this.tail.mesh, this.cross);
  }

  start(pos: THREE.Vector3, dir: THREE.Vector3): void {
    this.position.copy(pos);
    this.dir.copy(dir).normalize();
    this.traveled = 0;
    this.alive = true;
    this.cross.visible = false;
    this.group.visible = true;
    this.apply();
  }

  reflect(dir: THREE.Vector3, speed: number, range: number): void {
    this.dir.copy(dir).normalize();
    this.speed = speed;
    this.range = range;
    this.traveled = 0;
    this.cross.visible = true;
    this.apply();
  }

  update(dt: number): void {
    if (!this.alive) return;
    const step = this.speed * dt;
    this.position.addScaledVector(this.dir, step);
    this.traveled += step;
    if (this.traveled >= this.range - 1e-6) {
      this.alive = false;
      this.group.visible = false;
      return;
    }
    this.apply();
  }

  private apply(): void {
    this.group.position.copy(this.position);
    this.ball.rotation.set(-this.traveled * 2, 0.4, 0);
    this.cross.rotation.z = this.traveled * 2;
    this.tail.begin();
    for (let k = 1; k <= TAIL; k++) {
      const back = this.size * (0.45 + k * 0.22);
      if (back > this.traveled) break;
      this.tail.add(-this.dir.x * back, -this.dir.y * back + ((k % 3) - 1) * 0.12, -this.dir.z * back, this.size * (0.3 - k * 0.04));
    }
    this.tail.end();
  }

  dispose(): void {
    (this.ball.material as THREE.Material).dispose();
    this.cross.geometry.dispose();
    (this.cross.material as THREE.Material).dispose();
    this.tail.dispose();
  }
}

// ---------------------------------------------------------------- 杖の あと

/** 杖の 先が 通った 所を つないだ 白い 帯 */
export class StaffTrail {
  static readonly POINTS = 12;
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(StaffTrail.POINTS * 2 * 3);
  private n = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx: number[] = [];
    for (let i = 0; i < StaffTrail.POINTS - 1; i++) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** 先（a）と 手もと寄り（b）の 点を 足す。はじめの 点は 全部を そこに そろえる */
  push(a: THREE.Vector3, b: THREE.Vector3): void {
    const P = StaffTrail.POINTS;
    if (this.n === 0) for (let i = 0; i < P; i++) this.write(i, a, b);
    else {
      this.pos.copyWithin(0, 6);
      this.write(P - 1, a, b);
    }
    this.n++;
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = this.n > 1;
  }
  private write(i: number, a: THREE.Vector3, b: THREE.Vector3): void {
    a.toArray(this.pos, i * 6);
    b.toArray(this.pos, i * 6 + 3);
  }
  clear(): void {
    this.n = 0;
    this.mesh.visible = false;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}


/** 雪玉が 当たった・消えた ときの 雪しぶき */
export class SnowSplashes extends Burst {
  constructor() {
    super(10, 0.4, 1.3, 0.18);
  }
}
