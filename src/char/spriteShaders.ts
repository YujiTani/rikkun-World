/** キャラの 板の シェーダー（sprite.ts が 使う） */
import { PALETTE_SLOTS } from './palette';

export const VERT = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

export const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uRect;
uniform vec4 uCrop;
uniform vec2 uSize;
uniform vec3 uPalette[${PALETTE_SLOTS}];
uniform vec3 uTint;
uniform float uMix;
uniform vec3 uMixColor;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  // コマの中の ドット（整数 0〜255。上から）→ 四角の左上を引いて 切りつめた絵の ドット。整数で 引く
  // （もとの格子の絵も 同じ計算。四角の外は とうめい）
  vec2 cp = floor(clamp(vec2(vUv.x, (1.0 - vUv.y)) * 256.0, 0.0, 255.0));
  vec2 d = cp - floor(uCrop.xy * 256.0 + 0.5);
  if (d.x < 0.0 || d.y < 0.0 || d.x >= floor(uCrop.z * 256.0 + 0.5) || d.y >= floor(uCrop.w * 256.0 + 0.5)) discard;
  vec2 t = floor(uRect.xy * uSize + 0.5) + d;
  float idx = floor(texture2D(uMap, (t + 0.5) / uSize).r * 255.0 + 0.5);
  if (idx < 0.5) discard;
  gl_FragColor = vec4(mix(uPalette[int(idx)], uMixColor, uMix) * uTint, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
