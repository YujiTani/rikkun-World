/**
 * MOMEN-1 §3: 一反木綿に すわって 乗る 絵（8 方向の 板。見本 momen/ride のとおり）。描く カメラごとに 向きと かたむきを かえる
 * （2 人の ときは 区画ごとに onBeforeRender が 呼ばれる）。絵は public/models/char/<キャラ>/sit_{front,back}.png。
 */
import * as THREE from 'three';
import { levelToLinear, type Lighting } from '../sky/lighting';
import type { CharKind } from './index';

/** 板の 一辺（ブロック）。絵の 中の 背の 高さに 合わせる */
const SIZE: Record<CharKind, number> = { girl: 2 * (1.8 / 1.7), boy: 2 * (1.8 / 1.63) };
/** 板の 原点（おしりの 下）が 絵の 下から どれだけ 上か（板に 対する わりあい）と 少しの しずみ（ブロック） */
const HIP = 0.28;
const SINK = 0.04;
const DEG = Math.PI / 180;
const UP_SHIFT = 0.8; // ブロック: かたむきを 見る 体の まん中の 高さ

type Side = 'front' | 'back';

const textures = new Map<string, THREE.Texture>();
function texture(url: string): THREE.Texture {
  let t = textures.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / 8, 1);
    textures.set(url, t);
  }
  return t;
}

export class SitRider {
  /** 置き場（呼ぶ 側が 書く）・向き（度）・かたむき（ラジアン） */
  readonly pose = { position: new THREE.Vector3(), heading: 0, bank: 0 };
  private mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private url = '';
  private readonly urls: Partial<Record<CharKind, Record<Side, string>>> = {};
  private readonly cam = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly quat = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(private readonly scene: THREE.Scene, private readonly lighting: Lighting, private readonly basePath: (kind: CharKind) => string) {}

  /** 乗る 前に 絵を 読んで おく（乗った ときに 人が 消えて 見えない ように） */
  preload(kind: CharKind): void {
    const u = this.urlsOf(kind);
    texture(u.front);
    texture(u.back);
  }

  /** 絵の 場所（1 回だけ 作る） */
  private urlsOf(kind: CharKind): Record<Side, string> {
    return (this.urls[kind] ??= { front: `${this.basePath(kind)}sit_front.png`, back: `${this.basePath(kind)}sit_back.png` });
  }

  /** pose を 書いた あとに 毎ステップ */
  show(kind: CharKind, side: Side): void {
    const mesh = (this.mesh ??= this.build());
    const url = this.urlsOf(kind)[side];
    if (url !== this.url) {
      this.url = url;
      const size = SIZE[kind];
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(size, size).translate(0, size * HIP - SINK, 0);
      mesh.material.map = texture(url);
      mesh.material.needsUpdate = true;
    }
    mesh.material.color.setScalar(levelToLinear(this.lighting.level('doll')));
    mesh.position.copy(this.pose.position);
    mesh.visible = true;
  }

  hide(): void {
    if (this.mesh) this.mesh.visible = false;
  }

  dispose(): void {
    if (!this.mesh) return;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = null;
    this.url = '';
  }

  private build(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }));
    mesh.name = 'momenSit';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 2;
    mesh.userData.noDim = true; // 明るさは show() で 人の 分を かける
    mesh.onBeforeRender = (_r, _s, camera) => {
      const p = this.pose;
      const cp = this.cam.setFromMatrixPosition(camera.matrixWorld).sub(mesh.position);
      const rel = Math.atan2(cp.x, -cp.z) - p.heading * DEG;
      const map = mesh.material.map;
      if (map) map.offset.x = (((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8) / 8;
      this.euler.set(-Math.atan2(cp.y - UP_SHIFT, Math.hypot(cp.x, cp.z)) * 0.9, Math.atan2(cp.x, cp.z), p.bank * Math.cos(rel));
      mesh.matrix.compose(mesh.position, this.quat.setFromEuler(this.euler), this.one);
      mesh.matrixWorld.copy(mesh.matrix);
    };
    this.scene.add(mesh);
    return mesh;
  }
}
