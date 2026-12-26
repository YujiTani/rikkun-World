import { DoubleSide, MeshBasicMaterial, type Texture } from 'three';
import { createAtlasTexture, WATER_ALPHA } from '../blocks/textures';
import { applyLightShader } from './lightShader';
import { applyWaterFlow, applyWaterWave } from './waterWave';
import { setAoRadius } from './voxel/aoUniforms';
import { createVoxelMaterial, createVoxelShared, type VoxelShared } from './voxel/voxelMaterial';
import { setSimpleVoxel } from './voxel/simpleVoxel';
import type { Paint } from '../../start/gfxPref';

/** WorldRenderer が使う絵の材料（WorldRenderer.ts から分けた。4-7） */
export interface RenderMaterials {
  atlas: Texture;
  voxelShared: VoxelShared;
  /** 箱の段の材料（うまりなし） */
  boxMaterial: MeshBasicMaterial;
  opaqueMaterial: MeshBasicMaterial;
  waterMaterial: MeshBasicMaterial;
  /** LOD 用: テクスチャなし（頂点の色だけ） */
  lodOpaqueMaterial: MeshBasicMaterial;
  lodWaterMaterial: MeshBasicMaterial;
}

/**
 * 小ブロックの半径と ぬりかたを 材料に 伝える（はじめと、遊び中に 変わった とき）。
 * 箱の段の材料の 軽い 塗り方は 半径 0（箱の段だけ）の ときだけ（PERF-DUO-1 C。かげが オンの ときは 材料の 中で 効かせない）
 */
export function applyBoxLook(boxMaterial: MeshBasicMaterial, microR: number, paint: Paint): void {
  setAoRadius(microR);
  setSimpleVoxel(boxMaterial, microR === 0 ? paint : 0);
}

/** 材料を作る。microR: はじめの小ブロックの半径（角の暗がりの半径にも渡す） */
export function createRenderMaterials(microR: number, paint: Paint): RenderMaterials {
  const atlas = createAtlasTexture();
  const voxelShared = createVoxelShared(atlas);
  const boxMaterial = createVoxelMaterial(voxelShared, null);
  applyBoxLook(boxMaterial, microR, paint);
  // alphaTest: 作物などの十字の板の すきとおる所を切りぬく
  const opaqueMaterial = new MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 });
  const waterMaterial = new MeshBasicMaterial({
    map: atlas,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  // 箱・小ブロックと同じ場所に LOD が重なる あいだ（切りかえ）は、箱・小ブロックを 手前に見せる
  const lodOpaqueMaterial = new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const lodWaterMaterial = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: WATER_ALPHA,
    depthWrite: false,
    side: DoubleSide,
  });
  applyLightShader(opaqueMaterial);
  applyLightShader(waterMaterial);
  applyLightShader(lodOpaqueMaterial, 'rikkun-world-light-lod');
  applyLightShader(lodWaterMaterial, 'rikkun-world-light-lod');
  applyWaterWave(waterMaterial); // WATER-1: 水面の ゆらめき(時間の uniform 1 つ)
  applyWaterWave(lodWaterMaterial);
  applyWaterFlow(waterMaterial); // 水 11 回め: 落ちる水の 横の 面に 下へ 流れる すじ（近くの 水だけ）
  return { atlas, voxelShared, boxMaterial, opaqueMaterial, waterMaterial, lodOpaqueMaterial, lodWaterMaterial };
}

export function disposeRenderMaterials(m: RenderMaterials): void {
  m.boxMaterial.dispose();
  m.voxelShared.dummyAo.dispose();
  m.opaqueMaterial.dispose();
  m.waterMaterial.dispose();
  m.lodOpaqueMaterial.dispose();
  m.lodWaterMaterial.dispose();
  m.atlas.dispose();
}
