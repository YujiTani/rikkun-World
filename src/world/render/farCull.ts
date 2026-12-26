// PERF-DUO-1 D: かすみの far より 先に しか ない セクション・LOD を 描かない（かすみで 空の 色に なりきった 所だけ）。
// visible は 地下かくし（caveApply）と LOD の 出し入れ（lodDriver）の 物なので さわらず、layers で かくす。
import type { Mesh, Object3D, PerspectiveCamera } from 'three';
import { SCENERY_CONFIG } from '../../game/config';
import { SKY_VIEW } from '../../sky/config';
import type { CaveStats } from './caveCull';
import type { ColState, SecState } from './sectionState';

/** 太陽・月（1 辺 size の 四角）を かこむ 円の 半径（ブロック） */
const DISC_RADIUS = SKY_VIEW.size * Math.SQRT1_2;

export class FarCull {
  /** いま かくしている メッシュ */
  private readonly hid: Mesh[] = [];
  /** 世界の 点の 奥行き（ビュー空間の −z。three の かすみと 同じ）= ax·x + ay·y + az·z + d */
  private ax = 0;
  private ay = 0;
  private az = 0;
  private d = 0;
  private far = Number.POSITIVE_INFINITY;
  /** カメラの 行列（世界 → ビュー空間） */
  private readonly view = new Float64Array(16);
  /** 画面に ある 太陽・月の 円（x/奥行き・y/奥行き・半径の くりかえし）。discN 個 */
  private readonly discs = new Float64Array(6);
  private discN = 0;
  private shown = 0;
  private hidden = 0;

  /**
   * far（どこまで みえるか、ブロック）より 先を かくす。いまの 値（80）以上なら 何も かくさない。
   * cam の 行列は 呼ぶ 前に 新しく しておく。かくす・もどす ことが あった ときは stats の 数を 数えなおす。
   */
  apply(cols: ReadonlyMap<number, ColState>, cam: PerspectiveCamera, far: number, discs: readonly Object3D[], stats: CaveStats): void {
    const on = far < SCENERY_CONFIG.fogFar;
    if (!on && this.far === Number.POSITIVE_INFINITY) return;
    this.restore();
    this.hid.length = 0;
    this.far = on ? far : Number.POSITIVE_INFINITY;
    const e = cam.matrixWorldInverse.elements;
    this.ax = -e[2]!;
    this.ay = -e[6]!;
    this.az = -e[10]!;
    this.d = -e[14]!;
    if (on) this.placeDiscs(cam, discs);
    this.shown = 0;
    this.hidden = 0;
    cols.forEach(this.visit);
    stats.shown = this.shown;
    stats.hidden = this.hidden;
  }

  /** かくした メッシュを 一時 見せる（別の カメラで 描く 前）。conceal で もどす */
  restore(): void {
    for (let i = 0; i < this.hid.length; i++) this.hid[i]!.layers.set(0);
  }

  conceal(): void {
    for (let i = 0; i < this.hid.length; i++) this.hid[i]!.layers.disableAll();
  }

  /** 太陽・月が この カメラの 画面の どこに あるか（見えない・うしろの 物は 入れない） */
  private placeDiscs(cam: PerspectiveCamera, discs: readonly Object3D[]): void {
    const e = this.view;
    cam.matrixWorldInverse.toArray(e);
    this.discN = 0;
    for (let i = 0; i < discs.length && this.discN < 2; i++) {
      const o = discs[i]!;
      if (!o.visible) continue;
      const p = o.position;
      const depth = this.ax * p.x + this.ay * p.y + this.az * p.z + this.d;
      if (depth <= 0) continue;
      const k = this.discN++ * 3;
      this.discs[k] = (e[0]! * p.x + e[4]! * p.y + e[8]! * p.z + e[12]!) / depth;
      this.discs[k + 1] = (e[1]! * p.x + e[5]! * p.y + e[9]! * p.z + e[13]!) / depth;
      this.discs[k + 2] = DISC_RADIUS / depth;
    }
  }

  /** 箱（すべて カメラの 前）を 画面に うつした 四角が、太陽・月の 円と 重なるか */
  private overDisc(x0: number, y0: number, z0: number, y1: number): boolean {
    if (this.discN === 0) return false;
    const e = this.view;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? x0 + 16 : x0;
      const y = c & 2 ? y1 : y0;
      const z = c & 4 ? z0 + 16 : z0;
      const depth = this.ax * x + this.ay * y + this.az * z + this.d;
      const sx = (e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / depth;
      const sy = (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / depth;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    for (let i = 0; i < this.discN; i++) {
      const cx = this.discs[i * 3]!;
      const cy = this.discs[i * 3 + 1]!;
      const r = this.discs[i * 3 + 2]!;
      const dx = cx - Math.min(Math.max(cx, minX), maxX);
      const dy = cy - Math.min(Math.max(cy, minY), maxY);
      if (dx * dx + dy * dy <= r * r) return true;
    }
    return false;
  }

  /** かくすか: far より 先に しか なく、太陽・月とも 重ならない */
  private culled(x0: number, y0: number, z0: number, y1: number): boolean {
    return this.beyond(x0, y0, z0, y1) && !this.overDisc(x0, y0, z0, y1);
  }

  /** 箱の 8 すみで いちばん 近い 奥行きが far より 先か */
  private beyond(x0: number, y0: number, z0: number, y1: number): boolean {
    const x = this.ax > 0 ? x0 : x0 + 16;
    const y = this.ay > 0 ? y0 : y1;
    const z = this.az > 0 ? z0 : z0 + 16;
    return this.ax * x + this.ay * y + this.az * z + this.d > this.far;
  }

  private hide(m: Mesh | null): void {
    if (!m) return;
    m.layers.disableAll();
    this.hid.push(m);
  }

  private readonly visit = (col: ColState): void => {
    const x0 = col.cx * 16;
    const z0 = col.cz * 16;
    if ((col.lodOpaque || col.lodWater) && this.culled(x0, 0, z0, col.secs.length * 16)) {
      this.hide(col.lodOpaque);
      this.hide(col.lodWater);
    }
    const secs = col.secs;
    for (let i = 0; i < secs.length; i++) this.visitSection(secs[i]!, x0, z0);
  };

  private visitSection(st: SecState, x0: number, z0: number): void {
    const any = st.voxel ?? st.extras ?? st.water;
    if (!any) return;
    const y0 = st.sy * 16;
    const far = this.culled(x0, y0, z0, y0 + 16);
    if (far) {
      this.hide(st.voxel);
      this.hide(st.extras);
      this.hide(st.water);
    }
    if (any.visible && !far) this.shown++;
    else this.hidden++;
  }
}
