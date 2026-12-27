import * as THREE from 'three';
import { variantColor, type VariantStage } from '../variants';

/**
 * いったんもめん の 絵と 箱（MOMEN-1）。見本 2 版（共有フォルダ yokai-countries/momen/v2。オーナー OK 2026-12-27）の 写し。
 * 1 枚の 絵を 6 面に はる 箱 と、面ごとの かげを 頂点の 色で 持つ 1 色の 箱。どれも 描画 1 回・三角形 12。
 * PR1 は 夜の 色だけ（昼は PR2 で パレットと 顔を 足す）。
 */

type Face16 = readonly string[];
type Pal = Readonly<Record<string, number>>;
export interface Skin {
  front: Face16;
  back?: Face16;
  side?: Face16;
  top?: Face16;
  bottom?: Face16;
}
const fill = (ch: string): string[] => Array.from({ length: 16 }, () => ch.repeat(16));
const rows = (f: (x: number, y: number) => string): string[] =>
  Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => f(x, y)).join(''));

/** 夜: あい色の 布・黄色い つり目。W・T は 色ちがいで かわる（content/yokai/ittan_momen.ts の colors） */
export const NIGHT: Pal = { W: 0x9caaf4, w: 0x8492e6, v: 0x6c7bd2, T: 0x3d4596, D: 0x343c8c, P: 0x9caaf4, K: 0x1d2150, E: 0xfff3a0, R: 0x1d2150, Y: 0xffd84a, O: 0x1d2150 };

/** 1 色の 色を w の 色ちがいの 色に 合わせて ずらす（布の こい 所） */
function shift(c: number, from: number, to: number): number {
  let out = 0;
  for (const bit of [16, 8, 0]) out |= Math.min(255, Math.round((((c >> bit) & 255) * ((to >> bit) & 255)) / Math.max(1, (from >> bit) & 255))) << bit;
  return out;
}
/** 色の 段階の パレット（布と ふちを 差しかえる。目の 黄色は そのまま） */
function stagePal(stage: VariantStage): Pal {
  if (stage === 1) return NIGHT;
  const cloth = variantColor('ittan_momen', stage, NIGHT.W!);
  const edge = variantColor('ittan_momen', stage, NIGHT.T!);
  return { ...NIGHT, W: cloth, P: cloth, w: shift(NIGHT.w!, NIGHT.W!, cloth), v: shift(NIGHT.v!, NIGHT.W!, cloth), T: edge, D: shift(NIGHT.D!, NIGHT.T!, edge) };
}

/** 面の 順 +x -x +y -y +z -z の かげ（黒で なく 青より に） */
const SHADE: readonly (readonly [number, number, number])[] = [[0.82, 0.9, 0.97], [0.82, 0.9, 0.97], [1, 1, 1], [0.66, 0.76, 0.88], [0.9, 0.95, 0.99], [1, 1, 1]];

function skinTexture(s: Skin, pal: Pal): THREE.DataTexture {
  const side = s.side ?? s.front;
  const top = s.top ?? fill(side[0]![8]!);
  const mirror = side.map((r) => [...r].reverse().join(''));
  const faces: Face16[] = [side, mirror, top, s.bottom ?? fill(side[15]![8]!), s.back ?? s.front, s.front];
  const W = 96;
  const data = new Uint8Array(W * 16 * 4);
  faces.forEach((f, n) => {
    const k = SHADE[n]!;
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = pal[f[y]![x]!]!;
        const i = ((15 - y) * W + n * 16 + x) * 4;
        const R = (c >> 16) & 255;
        const G = (c >> 8) & 255;
        const B = c & 255;
        const warm = R > B + 24; // あたたかい 色は 灰色に ならない かげ
        data[i] = R * (warm ? Math.min(1, k[1] * 1.04) : k[0]);
        data[i + 1] = G * (warm ? k[0] * 1.02 : k[1]);
        data[i + 2] = B * (warm ? k[0] * 0.98 : k[2]);
        data[i + 3] = 255;
      }
  });
  const tex = new THREE.DataTexture(data, W, 16, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const texCache = new Map<string, THREE.DataTexture>();
/** 同じ 絵と 色の テクスチャは 1 まいを 使いまわす（妖怪の dispose では 消さない） */
function sharedTexture(s: Skin, pal: Pal): THREE.DataTexture {
  const key = JSON.stringify([s, pal]);
  let tex = texCache.get(key);
  if (!tex) {
    texCache.set(key, (tex = skinTexture(s, pal)));
    tex.userData.shared = true;
  }
  return tex;
}
/** 色の 段階 1〜3 の テクスチャ（applyDollBrightness が 段階で 差しかえる） */
export function stageTextures(s: Skin): Record<VariantStage, THREE.DataTexture> {
  return { 1: sharedTexture(s, stagePal(1)), 2: sharedTexture(s, stagePal(2)), 3: sharedTexture(s, stagePal(3)) };
}

/** はば x を 前（-z）で front 倍・うしろで back 倍。xOut が 0 で なければ、かわりに xOut の がわの はし の z を |xOut| 倍 */
function taper(g: THREE.BufferGeometry, front: number, back: number, xOut: number): void {
  const v = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < v.count; i++) {
    if (xOut) {
      if (v.getX(i) * Math.sign(xOut) > 0) v.setZ(i, v.getZ(i) * Math.abs(xOut));
    } else v.setX(i, v.getX(i) * (v.getZ(i) < 0 ? front : back));
  }
}

const geoCache = new Map<string, THREE.BoxGeometry>();
/** 箱の 形（大きさごとに 1 こ）。textured = 絵の 6 こまを 面に わりあてる / でなければ 面の かげを 頂点の 色に 持つ */
export function momenGeo(textured: boolean, w: number, h: number, d: number, front = 1, back = 1, xOut = 0): THREE.BoxGeometry {
  const key = `${textured}|${w}|${h}|${d}|${front}|${back}|${xOut}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(w, h, d);
  if (textured) {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let n = 0; n < 6; n++)
      for (let v = 0; v < 4; v++) {
        const i = n * 4 + v;
        uv.setX(i, (n + 0.002 + uv.getX(i) * 0.996) / 6);
      }
  } else {
    const colors = new Float32Array(24 * 3);
    const c = new THREE.Color();
    for (let n = 0; n < 6; n++) {
      const k = SHADE[n]!;
      c.setRGB(k[0], k[1], k[2], THREE.SRGBColorSpace);
      for (let v = 0; v < 4; v++) c.toArray(colors, (n * 4 + v) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  taper(g, front, back, xOut);
  geoCache.set(key, g);
  return g;
}

// ---------------------------------------------------------------- 顔（夜）

const put = (base: Face16, dots: readonly (readonly [string, number, number])[]): string[] => {
  const g = base.map((r) => [...r]);
  for (const [s, x, y] of dots) [...s].forEach((ch, i) => ch !== ' ' && (g[y]![x + i] = ch));
  return g.map((r) => r.join(''));
};

export type FaceName = 'night' | 'bite' | 'dizzy';
const Y = 5;
const HEAD_BASE = rows((x, y) => (y < 2 ? 'T' : (x === 0 || x === 15) && y > 10 ? 'v' : 'W'));
const SLANT: readonly (readonly [string, number, number])[] = [
  ['KK', 1, Y - 2], ['KYKK', 1, Y - 1], ['KYYYK', 1, Y], ['KYYKK', 1, Y + 1], [' KKKK', 1, Y + 2],
  ['KK', 13, Y - 2], ['KKYK', 11, Y - 1], ['KYYYK', 10, Y], ['KKYYK', 10, Y + 1], ['KKKK', 10, Y + 2],
];
/** 夜の 顔: ふだん（黄色い つり目と ぎざぎざの 口）・突進（きばを むく）・目を 回す（隙） */
export const FACES: Readonly<Record<FaceName, Face16>> = {
  night: put(HEAD_BASE, [...SLANT, ['K K K K', 4, Y + 5], [' K K K ', 4, Y + 6]]),
  bite: put(HEAD_BASE, [...SLANT, ['KKKKKKKK', 4, Y + 4], ['KEKEKEKK', 4, Y + 5], ['KKKKKKKK', 4, Y + 6], ['KEKEKEK', 4, Y + 7], ['KKKKKKK', 4, Y + 8]]),
  dizzy: put(HEAD_BASE, [
    ['K  K', 2, Y - 1], [' KK ', 2, Y], [' KK ', 2, Y + 1], ['K  K', 2, Y + 2],
    ['K  K', 10, Y - 1], [' KK ', 10, Y], [' KK ', 10, Y + 1], ['K  K', 10, Y + 2],
    ['KK', 5, Y + 5], ['KK', 7, Y + 4], ['KK', 9, Y + 5],
  ]),
};
/** 頭の 顔の ほかの 面 */
export const HEAD_REST: Omit<Skin, 'front'> = {
  back: rows((_x, y) => (y < 3 ? 'T' : 'W')),
  side: rows((_x, y) => (y < 3 ? 'T' : y > 11 ? 'w' : 'W')),
  top: rows((x) => (x > 6 && x < 9 ? 'T' : 'W')),
};

// ---------------------------------------------------------------- 布（ふとん の もよう: ふちと 花）

const flower = (x: number, y: number): boolean => {
  const a = Math.abs(x - 7.5);
  const b = Math.abs(y - 7.5);
  return (a < 1 && b < 5) || (b < 2 && a < 3);
};
/** 胴の 節の 絵（deco = 花の ある 節）。花の 色は 夜は ふちと 同じ 色（T） */
export function clothSkin(deco: boolean): Skin {
  return {
    front: fill('w'),
    side: rows((_x, y) => (y > 9 ? 'v' : 'T')),
    top: rows((x, y) => (x < 2 || x > 13 ? 'T' : deco && flower(x, y) ? 'T' : !deco && y % 8 === 3 && (x === 5 || x === 10) ? 'v' : 'W')),
    bottom: rows((x) => (x < 2 || x > 13 ? 'T' : 'w')),
  };
}
export const FORK_SKIN: Skin = { front: fill('T'), top: rows((_x, y) => (y > 7 ? 'T' : 'W')) };
