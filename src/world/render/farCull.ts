// PERF-DUO-1 D: かすみの far より 先に しか ない セクション・LOD を 描かない（かすみで 空の 色に なりきった 所だけ）。
// visible は 地下かくし（caveApply）と LOD の 出し入れ（lodDriver）の 物なので さわらず、layers で かくす。
import type { Mesh, PerspectiveCamera } from 'three';
import { SCENERY_CONFIG } from '../../game/config';
import type { CaveStats } from './caveCull';
import type { ColState, SecState } from './sectionState';

export class FarCull {
  /** いま かくしている メッシュ */
  private readonly hid: Mesh[] = [];
  /** 世界の 点の 奥行き（ビュー空間の −z。three の かすみと 同じ）= ax·x + ay·y + az·z + d */
  private ax = 0;
  private ay = 0;
  private az = 0;
  private d = 0;
  private far = Number.POSITIVE_INFINITY;
  private shown = 0;
  private hidden = 0;

  /**
   * far（どこまで みえるか、ブロック）より 先を かくす。いまの 値（80）以上なら 何も かくさない。
   * cam の 行列は 呼ぶ 前に 新しく しておく。かくす・もどす ことが あった ときは stats の 数を 数えなおす。
   */
  apply(cols: ReadonlyMap<number, ColState>, cam: PerspectiveCamera, far: number, stats: CaveStats): void {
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
    if ((col.lodOpaque || col.lodWater) && this.beyond(x0, 0, z0, col.secs.length * 16)) {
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
    const far = this.beyond(x0, y0, z0, y0 + 16);
    if (far) {
      this.hide(st.voxel);
      this.hide(st.extras);
      this.hide(st.water);
    }
    if (any.visible && !far) this.shown++;
    else this.hidden++;
  }
}
