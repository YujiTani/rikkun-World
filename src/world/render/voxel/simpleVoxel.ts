/**
 * PERF-DUO-1 C: 「とても かるい」（小ブロックの 半径 0）で 影が ない ときの、箱の 段の 軽い 塗り方。
 * 箱の 段には つぶ・AO・地形の 横の 行が ないので、フラグメントは「絵の 画素を 1 回 引く → 平均色へ よせる → 明るさを かける」だけ。
 * 面の 向き・絵の 番号・わきどころの コマ・距離・面の 明るさ × 光は 頂点で 決める。いつ 使うかは voxelMaterial.ts が 決める。
 */
import type { MeshBasicMaterial } from 'three';
import { ATLAS_COLS } from '../../blocks/textures';
import { BLOCK_INDEX } from '../../blocks/blockTypes';
import { SWIRL_FPS, SWIRL_FRAMES } from '../../blocks/waterfallTextures';
import { LIGHT_GLSL_LIT } from '../lightShader';
import { FADE_FAR, FADE_NEAR, KINDS } from './projection';

/** 箱の 段の 材料を 簡単な 塗り方に する・もどす。同じ 値なら 何もしない（シェーダーを 作りなおさない） */
export function setSimpleVoxel(m: MeshBasicMaterial, on: boolean): void {
  if (isSimpleVoxel(m) === on) return;
  m.userData.simpleVoxel = on;
  m.needsUpdate = true;
}

export function isSimpleVoxel(m: MeshBasicMaterial): boolean {
  return m.userData.simpleVoxel === true;
}

const VARYINGS = `
varying vec3 vCol;
varying vec2 vVoxUv;
varying float vFar;
flat varying ivec2 vTex;
flat varying vec3 vAvg;`;

/** head: 今の 材料と 同じ 頂点の 宣言（uniform・表・関数） */
export const simpleVertDecl = (head: string): string => `${head}
uniform float uGlowTime;
uniform float uGlowAmp;
${VARYINGS}
vec3 vLit;
vec3 vWorld;`;

/** seam: 今の 材料と 同じ 面を 広げる 計算（f・kind・tile を 作る） */
export const simpleVertBody = (seam: string): string => `
{
${seam}
  vAvg = tile < -0.5 ? vec3(1.0) : tileTab(${KINDS} + int(tile + 0.5)).rgb;
  // わきどころの 渦の コマ（アトラスに 連番）
  if ((kind == ${BLOCK_INDEX.wakimizu} || kind == ${BLOCK_INDEX.magma_wakimizu}) && uGlowAmp > 0.0) tile += floor(mod(uGlowTime * ${SWIRL_FPS}.0, ${SWIRL_FRAMES}.0));
  int t = max(int(tile + 0.5), 0);
  vTex = ivec2((t % ${ATLAS_COLS}) * 16, (t / ${ATLAS_COLS}) * 16 + 15);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  // 絵の 中の 位置〔画素〕。下の 16 の あまりを 取る（projection.ts pixelInTile と 同じ 向き）
  vVoxUv = 16.0 * vec2(
    f == 2 ? -vWorld.z : (f == 3 ? vWorld.z : (f == 5 ? -vWorld.x : vWorld.x)),
    f == 0 ? vWorld.z : (f == 1 ? -vWorld.z : -vWorld.y));
  // 平均色へ よせる 割合。絵の ない ブロックは はじめから 平均色（白）
  vFar = tile < -0.5 ? 1.0 : (length(vWorld.xz - cameraPosition.xz) - ${FADE_NEAR.toFixed(1)}) / ${(FADE_FAR - FADE_NEAR).toFixed(1)};
  float skyIn = aLight.x;
  float blkIn = aLight.y;
  ${LIGHT_GLSL_LIT}
  vCol = vLit * SHADE[f];
}`;

export const SIMPLE_FRAG_DECL = `${VARYINGS}
uniform sampler2D uAtlas;`;

export const SIMPLE_FRAG_BODY = `
{
  ivec2 p = ivec2(floor(vVoxUv)) & 15;
  vec3 c = mix(texelFetch(uAtlas, ivec2(vTex.x + p.x, vTex.y - p.y), 0).rgb, vAvg, smoothstep(0.0, 1.0, vFar));
  diffuseColor.rgb *= c * vCol;
}`;
