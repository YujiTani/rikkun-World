import { Data3DTexture, DataTexture, FloatType, MeshBasicMaterial, NearestFilter, RGBAFormat, RedIntegerFormat, UnsignedByteType, Vector2, Vector4, type Texture, type WebGLRenderer } from 'three';
import { TILE_NAMES, ATLAS_COLS } from '../../blocks/textures';
import { BLOCK_INDEX } from '../../blocks/blockTypes';
import { skyDarkness } from '../../light/skyDarkness';
import { yakataUniforms } from '../../light/yakataLight';
import { AO_LEVELS, FACE_SHADE_BY_INDEX } from '../config';
import { LIGHT_GLSL_FUNCS, LIGHT_GLSL_LIT } from '../lightShader';
import { patchVoxelShader, shadowCacheKey, shadowPatch } from '../shadow/shadowPatch';
import { OCC_NY, OCC_NZ, OCC_W } from './ao';
import { aoUniforms } from './aoUniforms';
import { GLOW_PERIOD_SEC, glowUniforms } from './glowUniforms';
import { FADE_FAR, FADE_NEAR, GRAIN_BODY_TILE, GRAIN_NEAR, KINDS, srgbToLinear, tileAverageTable, tileTable } from './projection';
import { MAX_GRAINS, grainList } from '../looks';
import { SWIRL_FPS, SWIRL_FRAMES } from '../../blocks/waterfallTextures';
import { seamAxisGlsl } from './seamGrow';

/**
 * 小ブロック・箱のメッシュ用の材料（TEX-A）。色 = 16×16 の絵（atlas）の画素 × 面の明るさ × 角の暗がり（AO）× 光。
 * - 頂点: position = セクションの中の小ブロック座標（Uint16）。mesh.scale = 1/9、mesh.position = セクションの位置で ワールドに置く。
 * - aData = [種類の 下 8 ビット, 地形の横の面の行の符号（255 = 世界の高さで決める）, 角の印 | つぶの 印, 面の番号 | 種類の 上 2 ビット（ビット 3〜4）]。
 * - aLight = [空の光, ブロックの光]（0〜1 に正規化した Uint8。15 を 17 倍して 255）。昼夜は uniform（uDarken）で毎コマ。
 * - 絵: 面の向きで [上, 下, 横] のタイル（uTileOf）を選び、ワールド座標の小数部から 16×16 の画素を texelFetch（atlas は sRGB の
 *   テクスチャなので 読むと 線形になる）。式の TS 写しは projection.ts（`render.texelAt`）。
 * - 鉱石の つぶ（B。MINE-1B）: aData.z の 上の 5 ビット〔8 倍〕= つぶの 印（0 = ふつう、1 = つぶの ある 種類の 地の 石、2 以上 = つぶ）。
 *   プレイヤーから 16 ブロック以内は 地の 石 = いしの 絵、つぶ = 表 uGrain の 色〔小ブロックごと〕。光る つぶ（uGrain.a > 0）は 自分の
 *   明るさで 光り、面の 明るさ・AO を かけず、3×3×3 小ブロックごとに ずれた サインで ゆっくり 明るさが かわる（glowUniforms）。それより 遠くは 平らな 絵。
 * - 遠く: 40 → 80 ブロックで 画素の色を タイルの平均色へよせる（ちらつき止め）。
 * - AO: セクションごとの「うまり」の 3D テクスチャ（uAo。ao.ts）から 面の前の層の となり 8 こを読んで 4 すみの段を出し、
 *   面の中は 双線形。三角形は ふえない。半径 r の 8 ブロック手前から 1.0 へ消す。TS 写しは ao.ts（`render.aoAt`）。
 * - 面の明るさ・AO の値・霧・色の出力は three の MeshBasicMaterial のまま。
 */
const SHADE_GLSL = `float[6](${FACE_SHADE_BY_INDEX.map((v) => v.toFixed(2)).join(', ')})`;
const AO_GLSL = AO_LEVELS.map((v) => v.toFixed(2));
const N_TILES = TILE_NAMES.length;
/**
 * ブロック → [上, 下, 横] の タイルの 番号 と タイルの 平均色 の 表は テクスチャ（uTileTab）で わたす（#381）。
 * uniform の 配列に すると ブロック・絵が ふえる たびに 頂点の uniform が ふえ、M4 の Mac の 上限（1024 本）を こえて
 * シェーダーが 作れず 近くの 地面が 消えた（swiftshader は 4096 本 まで 通るので クラウドでは 気づけない。uniformBudget.test.ts）。
 * 1 マス 目から KINDS こ ＝ ブロックの [上, 下, 横, 0]、そのあと N_TILES こ ＝ タイルの 平均色 [r, g, b, 0]（線形）。
 */
export const TILE_TAB_W = 64; // テクスチャの 横の マス数〔マス〕

/** タイルの 表の テクスチャ（RGBA32F。texelFetch で 読む） */
export function createTileTabTexture(): DataTexture {
  const n = KINDS + N_TILES;
  const h = Math.ceil(n / TILE_TAB_W);
  const data = new Float32Array(TILE_TAB_W * h * 4);
  const of = tileTable();
  for (let k = 0; k < KINDS; k++) data.set([of[k * 3]!, of[k * 3 + 1]!, of[k * 3 + 2]!, 0], k * 4);
  const avg = tileAverageTable();
  for (let i = 0; i < N_TILES; i++) data.set([avg[i * 3]!, avg[i * 3 + 1]!, avg[i * 3 + 2]!, 0], (KINDS + i) * 4);
  const t = new DataTexture(data, TILE_TAB_W, h, RGBAFormat, FloatType);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
const DIRT_TILE = TILE_NAMES.indexOf('dirt');
/** 描画バッファの大きさ（画素）。面を画面で 1 画素広げるときに使う。材料で共有し、描く直前に更新する */
export const seamViewport = { value: new Vector2(1280, 720) };

function syncSeamViewport(renderer: WebGLRenderer): void {
  renderer.getDrawingBufferSize(seamViewport.value);
  if (seamViewport.value.x < 1) seamViewport.value.x = 1;
  if (seamViewport.value.y < 1) seamViewport.value.y = 1;
}

const VERT_HEAD = `
attribute vec4 aData;
attribute vec2 aLight;
uniform vec2 uViewport;
uniform float uDarken;
uniform float uNight;
uniform highp sampler2D uTileTab;
vec3 voxGrow = vec3(0.0);
const float SHADE[6] = ${SHADE_GLSL};
const vec3 NRM[6] = vec3[6](
  vec3(0.0, 1.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(1.0, 0.0, 0.0),
  vec3(-1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, -1.0));
vec4 tileTab(int i) { return texelFetch(uTileTab, ivec2(i % ${TILE_TAB_W}, i / ${TILE_TAB_W}), 0); }
${LIGHT_GLSL_FUNCS}
${seamAxisGlsl()}`;

const VERT_DECL = `${VERT_HEAD}
varying float vShade;
varying vec3 vLit;
varying vec3 vWorld;
varying vec3 vLocal;
flat varying vec4 vInfo;
flat varying vec3 vAvg;
flat varying float vGrain;`;

const VERT_SEAM = `
  int wbits = int(aData.w + 0.5);
  int f = wbits & 7;
  // 面を、その場所の画面で片面 0.5 画素外へ出す（T 字の透け。両側で 1 画素。#147）。色と AO は広げる前の位置
  float cb = aData.z + 0.5;
  vec3 corner = vec3(mod(floor(cb), 2.0), mod(floor(cb / 2.0), 2.0), mod(floor(cb / 4.0), 2.0)) * 2.0 - 1.0;
  vec3 tangent = corner * (vec3(1.0) - abs(NRM[f]));
  vec4 seamC0 = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 seamNdc = seamC0.xy / seamC0.w;
  voxGrow = vec3(
    tangent.x == 0.0 ? 0.0 : tangent.x * seamAxis(vec3(tangent.x, 0.0, 0.0), seamNdc),
    tangent.y == 0.0 ? 0.0 : tangent.y * seamAxis(vec3(0.0, tangent.y, 0.0), seamNdc),
    tangent.z == 0.0 ? 0.0 : tangent.z * seamAxis(vec3(0.0, 0.0, tangent.z), seamNdc));
  int kind = int(aData.x + 0.5) + ((wbits >> 3) << 8); // 種類は 10 ビット: 下 8 ビットは aData.x、上 2 ビットは aData.w のビット 3〜4
  float tile = tileTab(kind)[f == 0 ? 0 : (f == 1 ? 1 : 2)];`;

const VERT_BODY = `
{
${VERT_SEAM}
  vShade = SHADE[f];
  vInfo = vec4(tile, aData.y, float(f), float(kind));
  vGrain = floor(aData.z / 8.0 + 0.001);
  vAvg = tile < -0.5 ? vec3(1.0) : tileTab(${KINDS} + int(tile + 0.5)).rgb;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vLocal = position;
  float skyIn = aLight.x;
  float blkIn = aLight.y;
  ${LIGHT_GLSL_LIT}
}`;

const FRAG_DECL = `
varying float vShade;
varying vec3 vLit;
varying vec3 vWorld;
varying vec3 vLocal;
flat varying vec4 vInfo;
flat varying vec3 vAvg;
flat varying float vGrain;
uniform vec4 uGrain[${MAX_GRAINS + 2}];
uniform float uGlowTime;
uniform float uGlowAmp;
uniform sampler2D uAtlas;
uniform highp usampler3D uAo;
uniform float uHasAo;
uniform float uAoOn;
uniform vec2 uAoFade;
uniform vec2 uAoCenter;
const vec3 NRM_F[6] = vec3[6](
  vec3(0.0, 1.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(1.0, 0.0, 0.0),
  vec3(-1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, -1.0));
bool occ(ivec3 p) {
  ivec3 t = p + ivec3(1);
  uint b = texelFetch(uAo, ivec3(t.x >> 3, t.z, t.y), 0).r;
  return ((b >> uint(t.x & 7)) & 1u) != 0u;
}
float aoCorner(bool s1, bool s2, bool c) {
  int k = (s1 && s2) ? 3 : (int(s1) + int(s2) + int(c));
  return k == 0 ? ${AO_GLSL[0]} : (k == 1 ? ${AO_GLSL[1]} : (k == 2 ? ${AO_GLSL[2]} : ${AO_GLSL[3]}));
}`;

const FRAG_BODY = `
{
  // 見おろし距離は フラグメントで 1 回だけ（大きな面でも 合う）
  float vDist = length(vWorld.xz - cameraPosition.xz);
  int face = int(vInfo.z + 0.5);
  vec3 nrm = NRM_F[face];
  // 絵: 面の向き → 画素（projection.ts pixelInTile と同じ）
  vec3 fr = fract(vWorld - nrm * 0.001);
  float u = face == 2 ? 1.0 - fr.z : (face == 3 ? fr.z : (face == 5 ? 1.0 - fr.x : fr.x));
  float v = face == 0 ? fr.z : (face == 1 ? 1.0 - fr.z : 1.0 - fr.y);
  float tile = vInfo.x;
  // WAKIDOKORO §3: わきどころ 2 つは 渦の コマを 時間で すすめる（コマは アトラスに 連番。うごきを へらす〔uGlowAmp = 0〕では 1 コマ目）
  if ((abs(vInfo.w - ${BLOCK_INDEX.wakimizu}.0) < 0.5 || abs(vInfo.w - ${BLOCK_INDEX.magma_wakimizu}.0) < 0.5) && uGlowAmp > 0.0) tile += floor(mod(uGlowTime * ${SWIRL_FPS}.0, ${SWIRL_FRAMES}.0));
  float py = floor(v * 16.0);
  if (vInfo.y < 254.5 && face >= 2) {
    // 小ブロック地形の横: 絵の行 = 地面のてっぺんからの深さ（16/9 行 / 小ブロック）
    py = floor((vInfo.y + 1.0 - fract((vWorld.y - nrm.y * 0.001) * 9.0)) * 16.0 / 9.0);
    if (py >= 16.0) {
      py = mod(py, 16.0);
      if (abs(vInfo.w - ${BLOCK_INDEX.grass}.0) < 0.5) tile = ${DIRT_TILE}.0;
    }
  }
  py = clamp(py, 0.0, 15.0);
  float px = clamp(floor(u * 16.0), 0.0, 15.0);
  vec3 c = vec3(1.0, 0.0, 1.0);
  float glowK = 0.0;
  bool nearGrain = vGrain > 0.5 && vDist < ${GRAIN_NEAR.toFixed(1)};
  if (nearGrain && vGrain > 1.5) {
    // 鉱石の つぶ: 小ブロックごとの 色（rgb は 線形、a = 光る 強さ）
    vec4 gr = uGrain[int(vGrain + 0.5)];
    c = gr.rgb;
    glowK = gr.a;
  } else if (vDist >= ${FADE_FAR.toFixed(1)}) {
    c = vAvg; // 遠くは 絵を引かない（かすみで平均の色になるので同じ）
  } else if (tile > -0.5 || nearGrain) {
    if (nearGrain) tile = ${GRAIN_BODY_TILE}.0; // つぶの ある 種類の 地の 石

    float tcol = mod(tile, ${ATLAS_COLS}.0);
    float trow = floor(tile / ${ATLAS_COLS}.0);
    c = texelFetch(uAtlas, ivec2(int(tcol * 16.0 + px), int(trow * 16.0 + 15.0 - py)), 0).rgb;
  }
  if (vDist < ${FADE_FAR.toFixed(1)}) c = mix(c, vAvg, smoothstep(${FADE_NEAR.toFixed(1)}, ${FADE_FAR.toFixed(1)}, vDist));
  // 角の暗がり（AO）
  float ao = 1.0;
  if (uHasAo > 0.5 && uAoOn > 0.5) {
    float fk = 1.0 - smoothstep(uAoFade.x, uAoFade.y, length(vWorld.xz - uAoCenter));
    if (fk > 0.0) {
      vec3 lp = vLocal;
      ivec3 cell = ivec3(floor(lp - 0.5 * nrm + 0.001));
      ivec3 fcell = cell + ivec3(nrm);
      ivec3 A = face < 2 ? ivec3(1, 0, 0) : (face < 4 ? ivec3(0, 0, 1) : ivec3(1, 0, 0));
      ivec3 B = face < 2 ? ivec3(0, 0, 1) : (face < 4 ? ivec3(0, 1, 0) : ivec3(0, 1, 0));
      vec3 rel = lp - vec3(cell);
      float fa = clamp(dot(rel, vec3(A)), 0.0, 1.0);
      float fb = clamp(dot(rel, vec3(B)), 0.0, 1.0);
      bool am = occ(fcell - A);
      bool ap = occ(fcell + A);
      bool bm = occ(fcell - B);
      bool bp = occ(fcell + B);
      float v00 = aoCorner(am, bm, occ(fcell - A - B));
      float v10 = aoCorner(ap, bm, occ(fcell + A - B));
      float v01 = aoCorner(am, bp, occ(fcell - A + B));
      float v11 = aoCorner(ap, bp, occ(fcell + A + B));
      ao = mix(1.0, mix(mix(v00, v10, fa), mix(v01, v11, fa), fb), fk);
    }
  }
  // 次の 行を かえたら shadow/shadowPatch.ts の 差し込み先も 合わせる（shadowPatchMaterials.test.ts が 見る）
  vec3 lit = c * vShade * ao * vLit;
  if (glowK > 0.0) {
    // 光る つぶ: 自分の 色で 光る（暗い 所でも 見える）。いきは 3×3×3 小ブロックの まとまりごとに ずらす
    vec3 cl = floor((vWorld - nrm * 0.001) * 3.0);
    float ph = fract(sin(dot(cl, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2831853;
    float br = 1.0 + uGlowAmp * sin(uGlowTime * ${(2 * Math.PI / GLOW_PERIOD_SEC).toFixed(7)} + ph);
    lit = max(lit, c * glowK * br);
  }
  diffuseColor.rgb *= lit;
}`;

/**
 * PERF-DUO-1 C（試作）: 「とても かるい」の 箱の 段だけの 軽い 塗り方。URL `?simpleVoxel=1`（2 = もっと 簡単）。
 * 箱の 段には つぶ・AO・地形の 横の 行が ないので、フラグメントは「絵の 画素を 1 回 引く → 平均色へ よせる → 明るさを かける」だけ。
 * 面の 向き・絵の 番号・わきどころの コマ・距離・面の 明るさ × 光は 頂点で 決める。
 */
export type SimpleVoxelLevel = 0 | 1 | 2;

export function simpleVoxelLevel(search: string): SimpleVoxelLevel {
  const v = new URLSearchParams(search).get('simpleVoxel');
  return v === '1' ? 1 : v === '2' ? 2 : 0;
}

/** 絵を 平均色へ よせる 距離〔ブロック〕: [はじめ, 終わり]。2 は 終わりから 先で 絵を 引かない */
const SIMPLE_FADE: Record<1 | 2, readonly [number, number]> = { 1: [FADE_NEAR, FADE_FAR], 2: [16, 24] };

const SIMPLE_VARYINGS = `
varying vec3 vCol;
varying vec2 vVoxUv;
varying float vFar;
flat varying ivec2 vTex;
flat varying vec3 vAvg;`;

const SIMPLE_VERT_DECL = `${VERT_HEAD}
uniform float uGlowTime;
uniform float uGlowAmp;
${SIMPLE_VARYINGS}
vec3 vLit;
vec3 vWorld;`;

const simpleVertBody = ([near, far]: readonly [number, number]): string => `
{
${VERT_SEAM}
  vAvg = tileTab(${KINDS} + int(tile + 0.5)).rgb;
  // わきどころの 渦の コマ（アトラスに 連番）
  if ((kind == ${BLOCK_INDEX.wakimizu} || kind == ${BLOCK_INDEX.magma_wakimizu}) && uGlowAmp > 0.0) tile += floor(mod(uGlowTime * ${SWIRL_FPS}.0, ${SWIRL_FRAMES}.0));
  int t = int(tile + 0.5);
  vTex = ivec2((t % ${ATLAS_COLS}) * 16, (t / ${ATLAS_COLS}) * 16 + 15);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  // 絵の 中の 位置〔画素〕。下の 16 の あまりを 取る（projection.ts pixelInTile と 同じ 向き）
  vVoxUv = 16.0 * vec2(
    f == 2 ? -vWorld.z : (f == 3 ? vWorld.z : (f == 5 ? -vWorld.x : vWorld.x)),
    f == 0 ? vWorld.z : (f == 1 ? -vWorld.z : -vWorld.y));
  vFar = (length(vWorld.xz - cameraPosition.xz) - ${near.toFixed(1)}) / ${(far - near).toFixed(1)};
  float skyIn = aLight.x;
  float blkIn = aLight.y;
  ${LIGHT_GLSL_LIT}
  vCol = vLit * SHADE[f];
}`;

const SIMPLE_FRAG_DECL = `${SIMPLE_VARYINGS}
uniform sampler2D uAtlas;`;

const simpleFragBody = (level: 1 | 2): string => `
{
#define SIMPLE_VOXEL ${level}
#if SIMPLE_VOXEL == 2
  vec3 c = vAvg; // 遠くは 絵を 引かない
  if (vFar < 1.0) {
    ivec2 p = ivec2(floor(vVoxUv)) & 15;
    c = mix(texelFetch(uAtlas, ivec2(vTex.x + p.x, vTex.y - p.y), 0).rgb, vAvg, clamp(vFar, 0.0, 1.0));
  }
#else
  ivec2 p = ivec2(floor(vVoxUv)) & 15;
  vec3 c = mix(texelFetch(uAtlas, ivec2(vTex.x + p.x, vTex.y - p.y), 0).rgb, vAvg, clamp(vFar, 0.0, 1.0));
#endif
  diffuseColor.rgb *= c * vCol;
}`;

/** 全部の材料で 共有する 値 */
export interface VoxelShared {
  atlas: Texture;
  /** うまりの 3D テクスチャが ない メッシュ（箱の段）に 渡す 1 マスの ダミー */
  dummyAo: Data3DTexture;
}

/** うまり（R8UI の 3D テクスチャ）を作る。data は ao.ts の並び */
export function createOccupancyTexture(data: Uint8Array): Data3DTexture {
  const t = new Data3DTexture(data, OCC_W, OCC_NZ, OCC_NY);
  t.format = RedIntegerFormat;
  t.internalFormat = 'R8UI';
  t.type = UnsignedByteType;
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.unpackAlignment = 1;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export function createVoxelShared(atlas: Texture): VoxelShared {
  return { atlas, dummyAo: createOccupancyTexture(new Uint8Array(OCC_W * OCC_NZ * OCC_NY)) };
}

let TILE_TAB: DataTexture | null = null;
let GRAIN: Vector4[] | null = null;
function tables(): { tab: DataTexture; grain: Vector4[] } {
  if (!GRAIN) {
    // 通しの つぶ n の 色は 表の n + 2 番〔頂点の 印: 0 ふつう・1 地の 石・2 以上 つぶ〕。色は 線形、a = 光る 強さ
    GRAIN = Array.from({ length: MAX_GRAINS + 2 }, () => new Vector4(0, 0, 0, 0));
    grainList().forEach((g, n) => GRAIN![n + 2]!.set(srgbToLinear(g.r), srgbToLinear(g.g), srgbToLinear(g.b), g.glow));
  }
  if (!TILE_TAB) TILE_TAB = createTileTabTexture();
  return { tab: TILE_TAB, grain: GRAIN };
}

/**
 * 材料を 1 つ作る。ao = そのセクションの うまりのテクスチャ（無ければ AO なし）。
 * どの材料も 同じ プログラム（customProgramCacheKey）を 使う。セクションごとに 1 つ作る（テクスチャが ちがうため）。
 */
export function createVoxelMaterial(shared: VoxelShared, ao: Data3DTexture | null, simple: SimpleVoxelLevel = 0): MeshBasicMaterial {
  // 影ありの ときは 影の 差し込み先が いる ので 今の 材料の まま
  const simpleNow = (): SimpleVoxelLevel => (shadowPatch.active ? 0 : simple);
  const m = new MeshBasicMaterial({});
  m.userData.noDim = true; // sky/Lighting では暗くしない（ここで明るさを決める）
  const t = tables();
  m.onBeforeRender = (renderer) => syncSeamViewport(renderer as WebGLRenderer);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uViewport = seamViewport;
    shader.uniforms.uDarken = skyDarkness.uniform;
    shader.uniforms.uNight = skyDarkness.nightUniform;
    shader.uniforms.uYakataMin = yakataUniforms.min; // MINE-1F: やかたの 中の 見え方の 箱
    shader.uniforms.uYakataMax = yakataUniforms.max;
    shader.uniforms.uYakataN = yakataUniforms.count;
    shader.uniforms.uYakataSway = yakataUniforms.sway;
    shader.uniforms.uAtlas = { value: shared.atlas };
    shader.uniforms.uTileTab = { value: t.tab };
    shader.uniforms.uGrain = { value: t.grain };
    shader.uniforms.uGlowTime = glowUniforms.time;
    shader.uniforms.uGlowAmp = glowUniforms.amp;
    shader.uniforms.uAo = { value: ao ?? shared.dummyAo };
    shader.uniforms.uHasAo = { value: ao ? 1 : 0 };
    shader.uniforms.uAoOn = aoUniforms.on;
    shader.uniforms.uAoFade = aoUniforms.fade;
    shader.uniforms.uAoCenter = aoUniforms.center;
    const level = simpleNow();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${level ? SIMPLE_VERT_DECL : VERT_DECL}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${level ? simpleVertBody(SIMPLE_FADE[level]) : VERT_BODY}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += voxGrow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${level ? SIMPLE_FRAG_DECL : FRAG_DECL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${level ? simpleFragBody(level) : FRAG_BODY}`);
    if (shadowPatch.active) patchVoxelShader(shader); // SHADOW-1: 光に影をかける（作らないときは今のまま）
  };
  m.customProgramCacheKey = () => `rikkun-voxel-tex${simpleNow() ? `-s${simpleNow()}` : ''}${shadowCacheKey()}`;
  return m;
}
