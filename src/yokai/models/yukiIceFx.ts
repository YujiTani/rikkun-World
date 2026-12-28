/**
 * ゆきおんなの わざの 見た目（見本 yuki/v2 の 写し）: 力を ためる 氷の けっしょうと 光・こおりの いき・つらら（影と 氷）・
 * 足もとの 氷の 輪と とげ・隙の あせ。同じ 形は InstancedMesh に まとめる。座標は 体の 向きの ブロック（体の 大きさは かけない）。
 */
import * as THREE from 'three';
import { smooth } from './nopperaBase';
import { ONNA_RECOVER_AT, type OMove } from './yuki_onnaPose';

const TONES = [0xffffff, 0xd4f3ff, 0x9fe0fb, 0xffffff, 0x7bcdf0];
/** つぶの 上限（いちばん 多い 息でも 三角形 ＋600 以内） */
const BITS = { breath: 72, icicle: 44, freeze: 60 } as const;
const SPIKES = 30;
const CICLES = 3;

const bitGeo = new THREE.OctahedronGeometry(0.5);
const cicleGeo = new THREE.ConeGeometry(0.21, 0.9, 6).rotateX(Math.PI);
const spikeGeo = new THREE.ConeGeometry(0.17, 1, 4).translate(0, 0.5, 0);
const shadowGeo = new THREE.CircleGeometry(0.6, 16).rotateX(-Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.56, 0.66, 16).rotateX(-Math.PI / 2);
const waveGeo = new THREE.RingGeometry(0.93, 1, 32).rotateX(-Math.PI / 2);

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** 0〜1 の 決まった ばらつき（番号ごと） */
const hash = (i: number): number => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const flat = (color: number, opacity: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

export class IceFx {
  readonly group = new THREE.Group();
  private readonly bits = new THREE.InstancedMesh(bitGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), BITS.breath);
  private readonly glow = new THREE.Mesh(bitGeo, flat(0xbfeaff, 0.18));
  private readonly cicles = new THREE.InstancedMesh(cicleGeo, new THREE.MeshBasicMaterial({ color: 0xa5e4fb }), CICLES);
  private readonly shadows = new THREE.InstancedMesh(shadowGeo, flat(0x1f3f78, 0.45), CICLES);
  private readonly rings = new THREE.InstancedMesh(ringGeo, flat(0xffffff, 0.95), CICLES);
  private readonly spikes = new THREE.InstancedMesh(spikeGeo, new THREE.MeshBasicMaterial({ color: 0xbdeeff, transparent: true, opacity: 0.85 }), SPIKES);
  private readonly wave = new THREE.Mesh(waveGeo, flat(0x2f8fd8, 0.9));
  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private n = 0;
  private cap = 0;

  constructor() {
    for (const o of [this.bits, this.cicles, this.shadows, this.rings, this.spikes]) {
      o.frustumCulled = false;
      this.group.add(o);
    }
    for (let i = 0; i < BITS.breath; i++) this.bits.setColorAt(i, this.color);
    this.group.add(this.glow, this.wave);
    this.hide();
  }

  private hide(): void {
    for (const o of [this.bits, this.cicles, this.shadows, this.rings, this.spikes, this.glow, this.wave]) o.visible = false;
  }

  private bit(x: number, y: number, z: number, size: number, tone: number): void {
    if (this.n >= this.cap || size <= 0.005) return;
    this.m.makeScale(size, size, size).setPosition(x, y, z);
    this.bits.setMatrixAt(this.n, this.m);
    this.bits.setColorAt(this.n++, this.color.setHex(TONES[tone % TONES.length]!));
  }

  /**
   * t = わざの 秒（攻撃して いなければ -1）・S = 体の 大きさ（二つ名）・
   * spots = つららの 影の 場所（この group の 座標）と その 数
   */
  update(move: OMove, t: number, S: number, spots: readonly THREE.Vector3[], count: number): void {
    this.hide();
    if (t < 0) return;
    this.n = 0;
    this.cap = BITS[move];
    const recover = ONNA_RECOVER_AT[move];
    if (t < recover) this.aura(t, S);
    else this.sweat(t - recover, S);
    switch (move) {
      case 'breath':
        this.breath(t, S);
        break;
      case 'icicle':
        this.icicle(t, spots, count);
        break;
      case 'freeze':
        this.freeze(t);
        break;
      default: {
        const unreachable: never = move;
        throw new Error(`IceFx.update: 知らない わざ ${String(unreachable)}`);
      }
    }
    this.bits.count = this.n;
    this.bits.visible = this.n > 0;
    this.bits.instanceMatrix.needsUpdate = true;
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }

  /** 力を ためる: 5 つの けっしょうと 水色の 光が 小 → 大（体の まん中から 0.9 まで） */
  private aura(t: number, S: number): void {
    const k = smooth(t / 0.8);
    const y = 0.8 * S;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + t * 2.4;
      const r = 0.4 + 0.45 * k;
      this.bit(Math.cos(a) * r, y + 0.25 * Math.sin(a * 2), Math.sin(a) * r, 0.05 + 0.11 * k, i);
    }
    this.glow.visible = true;
    this.glow.position.set(0, y, 0);
    this.glow.scale.setScalar(0.4 + 1.1 * k);
  }

  private sweat(t: number, S: number): void {
    for (let i = 0; i < 4; i++) {
      const u = (t * 1.4 + i / 4) % 1;
      const side = i % 2 ? 1 : -1;
      this.bit(side * (0.3 + 0.2 * u) * S, (1.25 + 0.15 * u - 0.5 * u * u) * S, -0.35 * S, 0.09 * (1 - u * 0.6), 2);
    }
  }

  /** 口から 前の おうぎ形（5 ブロック・左右 20 度） */
  private breath(t: number, S: number): void {
    const my = 1.05 * S;
    const mz = -0.3 * S;
    for (let i = 0; i < 64; i++) {
      const u = (t - 0.93 - (i / 64) * 0.85) / 0.5;
      if (u < 0 || u > 1) continue;
      const a = (hash(i) - 0.5) * 0.68;
      const d = 5 * (1 - (1 - u) ** 1.7);
      const size = (i % 3 === 0 ? 0.42 : 0.2) * smooth(u / 0.3) * (1 - smooth((u - 0.7) / 0.3));
      this.bit(Math.sin(a) * d, my - 0.09 * d + (hash(i + 71) - 0.5) * 0.7 * u, mz - Math.cos(a) * d, size, i);
    }
  }

  private icicle(t: number, spots: readonly THREE.Vector3[], count: number): void {
    let shown = 0;
    let ground = 0;
    for (let i = 0; i < count; i++) {
      const at = spots[i]!;
      const fall = (76 + i * 4) / 60;
      const grow = smooth((t - 0.1) / 0.4);
      if (t >= 0.1 && t < fall + 0.1) {
        this.m.makeScale(0.35 + 0.65 * grow, 1, 0.35 + 0.65 * grow).setPosition(at.x, at.y + 0.04, at.z);
        this.shadows.setMatrixAt(ground, this.m);
        this.m.makeScale(1.5 - 0.5 * grow, 1, 1.5 - 0.5 * grow).setPosition(at.x, at.y + 0.05, at.z);
        this.rings.setMatrixAt(ground++, this.m);
      }
      if (t >= 0.12 && t < fall) {
        const k = clamp01((t - fall + 0.2) / 0.2);
        const s = Math.max(0.01, grow);
        this.m.makeScale(s, s, s).setPosition(at.x, at.y + 2.65 - 2.2 * k * k, at.z);
        this.cicles.setMatrixAt(shown++, this.m);
      }
      const h = (t - fall) / 0.45;
      if (h >= 0 && h < 1)
        for (let j = 0; j < 9; j++) {
          const a = hash(j + i * 13) * Math.PI * 2;
          const d = 0.25 + h * (0.5 + hash(j + 40));
          this.bit(at.x + Math.cos(a) * d, at.y + 0.12 + 1.6 * h * (1 - h), at.z + Math.sin(a) * d, 0.18 * (1 - h), j);
        }
    }
    this.show(this.shadows, ground);
    this.show(this.rings, ground);
    this.show(this.cicles, shown);
  }

  private show(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** 足もとの 輪が 3 まで ひろがり、とげが とび出る */
  private freeze(t: number): void {
    const R = 3 * smooth(t / 1.4);
    const off = smooth((t - 2.2) / 0.4);
    if (off < 1 && R > 0.01) {
      this.wave.visible = true;
      this.wave.position.y = 0.07;
      this.wave.scale.set(R, 1, R);
      (this.wave.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - off);
    }
    if (t < 1.5)
      for (let i = 0; i < 26; i++) {
        const u = (t * (0.7 + 0.5 * hash(i)) + hash(i + 9)) % 1;
        const a = hash(i + 23) * Math.PI * 2 + t * 2.2;
        const d = R + (0.5 - R) * u;
        this.bit(Math.cos(a) * d, 0.1 + 1.5 * u * u, Math.sin(a) * d, 0.12 * Math.sin(Math.PI * u), i);
      }
    const up = clamp01((t - 1.566) / 0.08);
    const down = smooth((t - 2.1) / 0.3);
    if (up > 0 && down < 1) {
      for (let i = 0; i < SPIKES; i++) {
        const outer = i >= 12;
        const a = ((outer ? i - 12 : i) / (outer ? 18 : 12)) * Math.PI * 2 + hash(i) * 0.2;
        const r = outer ? 2.6 : 1.4;
        const height = Math.max(0.001, (0.6 + 0.6 * hash(i + 5)) * up * (1 - down));
        this.m.makeScale(1, height, 1).setPosition(Math.cos(a) * r, 0, Math.sin(a) * r);
        this.spikes.setMatrixAt(i, this.m);
      }
      this.show(this.spikes, SPIKES);
    }
    const b = (t - 1.566) / 0.5;
    if (b > 0 && b < 1)
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const d = 0.6 + 2.4 * (1 - (1 - b) ** 2);
        this.bit(Math.cos(a) * d, 0.3 + 0.5 * b, Math.sin(a) * d, 0.36 * (1 - b), i);
      }
  }

  dispose(): void {
    for (const o of [this.bits, this.cicles, this.shadows, this.rings, this.spikes]) {
      (o.material as THREE.Material).dispose();
      o.dispose();
    }
    (this.glow.material as THREE.Material).dispose();
    (this.wave.material as THREE.Material).dispose();
  }
}
