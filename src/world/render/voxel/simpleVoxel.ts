/**
 * PERF-DUO-1 C: 小ブロックの 半径 0 で 影が ない ときの、箱の 段の 軽い 塗り方（ぬりかた 1 = かんたん、2 = もっと かんたん）。
 * 箱の 段には つぶ・AO・地形の 横の 行が ないので、フラグメントは「絵の 画素を 1 回 引く → 平均色へ よせる → 明るさを かける」だけ。
 * 面の 向き・絵の 番号・わきどころの コマ・面の 明るさ × 光は 頂点で 決める。距離は 1 が 頂点、2 は 画素ごと（大きな面でも 24 ブロックが ずれない）。
 */
import type { MeshBasicMaterial } from 'three';
import { ATLAS_COLS } from '../../blocks/textures';
import { BLOCK_INDEX } from '../../blocks/blockTypes';
import type { Paint } from '../../../start/gfxPref';
import { SWIRL_FPS, SWIRL_FRAMES } from '../../blocks/waterfallTextures';
import { LIGHT_GLSL_LIT } from '../lightShader';
import { shadowPatch } from '../shadow/shadowPatch';
import { FADE_FAR, FADE_NEAR, KINDS } from './projection';

/** もっと かんたんで 平均色へ よせ始める 距離〔ブロック〕 */
const PAINT2_FADE_NEAR = 16;
/** もっと かんたんで 絵を 引かなく なる 距離〔ブロック〕 */
const PAINT2_FADE_FAR = 24;

/** 箱の 段の 材料の ぬりかた（0 = 今の 塗り方）を かえる。同じ 値なら 何もしない（シェーダーを 作りなおさない） */
export function setSimpleVoxel(m: MeshBasicMaterial, level: Paint): void {
  if (requestedPaint(m) === level) return;
  m.userData.simpleVoxel = level;
  m.needsUpdate = true;
}

/** setSimpleVoxel で 入れた 段（影が ある と 効かない） */
export function requestedPaint(m: MeshBasicMaterial): Paint {
  return (m.userData.simpleVoxel as Paint | undefined) ?? 0;
}

/** 今 効いている 段。かげが オンの ときは 0（影の 差し込み先が いる） */
export function activePaint(m: MeshBasicMaterial): Paint {
  return shadowPatch.active && shadowPatch.on ? 0 : requestedPaint(m);
}

const VARYINGS = `
varying vec3 vCol;
varying vec2 vVoxUv;
varying float vFar;
flat varying ivec2 vTex;
flat varying vec3 vAvg;`;

/** 段 2 だけ: カメラからの 水平の ずれ（画素ごとに 距離を 出す） */
const offsetDecl = (level: 1 | 2): string => (level === 2 ? '\nvarying vec2 vOff;' : '');

/** head: 今の 材料と 同じ 頂点の 宣言（uniform・表・関数） */
export const simpleVertDecl = (head: string, level: 1 | 2): string => `${head}
uniform float uGlowTime;
uniform float uGlowAmp;
${VARYINGS}${offsetDecl(level)}
vec3 vLit;
vec3 vWorld;`;

/** seam: 今の 材料と 同じ 面を 広げる 計算（f・kind・tile を 作る） */
export const simpleVertBody = (seam: string, level: 1 | 2): string => `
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
  ${
    level === 2
      ? 'vOff = vWorld.xz - cameraPosition.xz;\n  vFar = tile < -0.5 ? 1.0 : 0.0;'
      : `vFar = tile < -0.5 ? 1.0 : (length(vWorld.xz - cameraPosition.xz) - ${FADE_NEAR.toFixed(1)}) / ${(FADE_FAR - FADE_NEAR).toFixed(1)};`
  }
  float skyIn = aLight.x;
  float blkIn = aLight.y;
  ${LIGHT_GLSL_LIT}
  vCol = vLit * SHADE[f];
}`;

export const simpleFragDecl = (level: 1 | 2): string => `${VARYINGS}${offsetDecl(level)}
uniform sampler2D uAtlas;`;

const TEXEL = `ivec2 p = ivec2(floor(vVoxUv)) & 15;`;
const FETCH = 'texelFetch(uAtlas, ivec2(vTex.x + p.x, vTex.y - p.y), 0).rgb';

export const simpleFragBody = (level: 1 | 2): string =>
  level === 2
    ? `
{
  vec3 c = vAvg; // 遠くは 絵を 引かない
  float d = length(vOff);
  if (vFar < 0.5 && d < ${PAINT2_FADE_FAR.toFixed(1)}) {
    ${TEXEL}
    c = mix(${FETCH}, vAvg, smoothstep(${PAINT2_FADE_NEAR.toFixed(1)}, ${PAINT2_FADE_FAR.toFixed(1)}, d));
  }
  diffuseColor.rgb *= c * vCol;
}`
    : `
{
  ${TEXEL}
  vec3 c = mix(${FETCH}, vAvg, smoothstep(0.0, 1.0, vFar));
  diffuseColor.rgb *= c * vCol;
}`;
