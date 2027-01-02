/**
 * MOMEN-1: 友だちの ハート。4 秒ごとに 小さい ハート 3 つが 体の 上から ふわっと 上がって 消える。
 * 点 3 つ（THREE.Points）＝ 描画 1 回で、どの 画面（1P・2P）の カメラにも 正面を 向く。毎ステップ 新しい 物は 作らない。
 * 数は ai/soarTuning.ts の MOMEN_FRIEND。頭の 上の「ハート 3 つ」（仲良しの 進み）とは べつ。
 */
import * as THREE from 'three';
import { MOMEN_FRIEND as M } from '../ai/soarTuning';

/** 下の 行から（点の 絵は 下の 行が 先） */
const ROWS = ['...K...', '..KRK..', '.KRRRK.', 'KRRRRRK', 'KRWRRRK', '.KK.KK.'];
const COLORS: Record<string, readonly [number, number, number, number]> = { '.': [0, 0, 0, 0], K: [110, 20, 50, 255], R: [255, 90, 130, 255], W: [255, 235, 240, 255] };
const COUNT = 3;
/** ブロック: 3 つの 高さの ずれ */
const STAGGER = [0, 0.34, 0.16] as const;

function heartTexture(): THREE.DataTexture {
  const data = new Uint8Array(ROWS[0]!.length * ROWS.length * 4);
  data.set(ROWS.flatMap((row) => [...row].flatMap((ch) => COLORS[ch]!)));
  const tex = new THREE.DataTexture(data, ROWS[0]!.length, ROWS.length);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class MomenHearts {
  private readonly tex = heartTexture();
  private readonly pos = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  private readonly mat = new THREE.PointsMaterial({ map: this.tex, size: M.heartSize, transparent: true, depthWrite: false, alphaTest: 0.05 });
  readonly points: THREE.Points;
  private age = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    this.points = new THREE.Points(geo, this.mat);
    this.points.name = 'momen-hearts';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** 次の step が 出はじめ に なる */
  restart(): void {
    this.age = 0;
    this.points.visible = false;
  }

  /** 1 ステップ すすめる */
  step(): void {
    const t = this.age;
    this.age = (this.age + 1) % M.heartEvery;
    this.points.visible = t < M.heartLife;
    if (!this.points.visible) return;
    const k = t / M.heartLife;
    for (let i = 0; i < COUNT; i++) {
      // 3 つは 輪の 上（どの 向きから 見ても 重ならない）で、高さも すこし ずらす。上がりながら すこし ゆれる
      const a = (i / COUNT) * Math.PI * 2 + 0.4 * Math.sin(k * 5);
      this.pos.setXYZ(i, M.heartGap * Math.cos(a), M.heartFrom + k * M.heartRise + STAGGER[i]!, M.heartGap * Math.sin(a));
    }
    this.pos.needsUpdate = true;
    // さいごの 3 分の 1 で 消える
    this.mat.opacity = Math.min(1, (1 - k) * 3);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
