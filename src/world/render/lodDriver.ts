import type { Group } from 'three';
import { lodSortKey } from './drawOrder';
import { SCENERY_CONFIG } from '../../game/config';
import { RENDER_CONFIG, chunkDrawDistance } from './config';
import { meshChunkLod } from './lodMesh';
import type { RenderMaterials } from './rendererMaterials';
import type { SectionMeshStore } from './sectionMeshStore';
import type { ColState } from './sectionState';
import type { WorldLight } from '../light/WorldLight';
import type { ArrayVoxelWorld } from '../VoxelWorld';

/** LOD を 描く いちばん 遠い 距離（ブロック）。どこまで みえるか が 96 の ときは そこまで（PERF-DUO-1 D） */
export class LodLimit {
  static readonly DEFAULT_VIEW: number = SCENERY_CONFIG.fogFar;
  blocks = chunkDrawDistance(LodLimit.DEFAULT_VIEW);
  /** どこまで みえるか を 入れる。距離が かわったら true */
  set(viewDist: number): boolean {
    const next = chunkDrawDistance(viewDist);
    if (next === this.blocks) return false;
    this.blocks = next;
    return true;
  }
}

/** 列ごとの LOD(遠くの かんたんメッシュ)を 見せる・作る・捨てる。WorldRenderer.ts から 分けた */
export interface LodCtx {
  group: Group;
  store: SectionMeshStore;
  mats: RenderMaterials;
  world: ArrayVoxelWorld;
  light: WorldLight;
  /** 絵が かわった（列の 場所） */
  changed(cx: number, cz: number): void;
  /** いま その列の LOD を 作ってよいか（貼りつけ ずみ・ストリーミングでない・光ずみ） */
  canBuild(col: ColState): boolean;
  /** LOD を 描く いちばん 遠い 距離（ブロック） */
  limit(): number;
}

export function dropLodOf(group: Group, col: ColState): void {
  if (col.lodOpaque) group.remove(col.lodOpaque), col.lodOpaque.geometry.dispose();
  if (col.lodWater) group.remove(col.lodWater), col.lodWater.geometry.dispose();
  col.lodOpaque = col.lodWater = null;
}

export function rebuildLodOf(c: LodCtx, col: ColState): void {
  const data = meshChunkLod(c.world, col.cx, col.cz, c.light);
  dropLodOf(c.group, col);
  col.lodOpaque = data.opaque.faceCount > 0 ? c.store.atlasMesh(data.opaque, c.mats.lodOpaqueMaterial, 0, lodSortKey(col.cx, col.cz, false)) : null;
  const box = col.lodOpaque?.geometry.boundingBox;
  if (box && data.cullMinY > box.min.y && data.cullMinY < box.max.y) {
    box.min.y = data.cullMinY; // 視錐台の 判定は ふつうの 面の 下はしで（#475）
    box.getBoundingSphere(col.lodOpaque!.geometry.boundingSphere!);
  }
  col.lodWater = data.water.faceCount > 0 ? c.store.atlasMesh(data.water, c.mats.lodWaterMaterial, RENDER_CONFIG.waterRenderOrder, lodSortKey(col.cx, col.cz, true)) : null;
  col.lodStale = false;
  c.changed(col.cx, col.cz);
}

export function updateLodOf(c: LodCtx, col: ColState): void {
  const want = (col.tier === 'lod' && col.dist <= c.limit()) || col.lodHold;
  if (want && col.lodStale && c.canBuild(col)) rebuildLodOf(c, col);
  const on = want && !!col.lodOpaque;
  if (col.lodOpaque && col.lodOpaque.visible !== want) c.changed(col.cx, col.cz);
  if (col.lodOpaque) col.lodOpaque.visible = want;
  if (col.lodWater) col.lodWater.visible = want;
  if (!on && col.lodHold && !col.lodOpaque) col.lodHold = false;
}
