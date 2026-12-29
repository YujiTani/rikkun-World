import * as THREE from 'three';
import { variantColor, type VariantStage } from '../variants';

/**
 * いったんもめん の 色と 布の 絵（MOMEN-1）。見本 6 版（共有フォルダ yokai-countries/momen/v6。オーナー OK 2026-12-28）の 写し。
 * 絵は もようなし（しわ・ふちの かげ・ほつれ）で、顔は 布の うら（立ち上がると 前を 向く）に じかに かく。
 */
type Pal = Readonly<Record<string, number>>;

/** 夜: あい色の 布・黄色い つり目。W・T は 色ちがいで かわる（content/yokai/ittan_momen.ts の colors） */
export const NIGHT: Pal = { W: 0xa9b5f8, w: 0x8f9df0, v: 0x6c7bd2, T: 0x3d4596, R: 0x7a5fb8, K: 0x1d2150, Y: 0xffd84a };

/** 昼: 白い 布・まるい 黒い 目 */
export const DAY: Pal = { W: 0xfdf9ef, w: 0xe9e5dd, v: 0xcbc8c5, T: 0xd1ccc6, K: 0x383236, R: 0xe1aeb2 };

/** 布の 絵の ます目（はば・前の はし → しっぽ） */
const TW = 28;
const PXH = 88;

export type FaceName = 'day' | 'night' | 'bite' | 'dizzy';

/** 布の こい 所を、色ちがいの 色に 合わせて ずらす */
function shift(c: number, from: number, to: number): number {
  let out = 0;
  for (const bit of [16, 8, 0]) out |= Math.min(255, Math.round((((c >> bit) & 255) * ((to >> bit) & 255)) / Math.max(1, (from >> bit) & 255))) << bit;
  return out;
}
/** 色の 段階の パレット（布と ふちを 差しかえる。目の 黄色は そのまま） */
function stagePal(stage: VariantStage): Pal {
  if (stage === 1) return NIGHT;
  const cloth = variantColor('ittan_momen', stage, NIGHT.W!);
  return { ...NIGHT, W: cloth, w: shift(NIGHT.w!, NIGHT.W!, cloth), v: shift(NIGHT.v!, NIGHT.W!, cloth), T: variantColor('ittan_momen', stage, NIGHT.T!) };
}

/** しわの 位置を 決める 乱数（シード固定 = 毎回 同じ 絵） */
function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const flip = (q: readonly string[]): string[] => q.map((z) => [...z].reverse().join(''));
type Put = (q: readonly string[], x: number, y: number) => void;

function drawFace(put: Put, face: FaceName): void {
  if (face === 'day') {
    const eye = [' KK ', 'KKKK', 'KKKK', ' KK '];
    put(eye, 6, 9);
    put(eye, 18, 9);
    put(['K  K', ' KK '], 12, 15);
    put(['RR'], 4, 15);
    put(['RR'], 22, 15);
    return;
  }
  if (face === 'dizzy') {
    const eye = ['K  K', ' KK ', ' KK ', 'K  K'];
    put(eye, 6, 9);
    put(eye, 18, 9);
    put([' K K ', 'K K K'], 12, 15);
    return;
  }
  const eye = ['KK   ', 'KYKK ', 'KYYKK', ' KYYK', '  KK '];
  put(eye, 5, 8);
  put(flip(eye), 18, 8);
  if (face === 'night') put(['K    K', ' KKKK '], 11, 15);
  else put([' KKKK ', 'KRRRRK', 'KRRRRK', ' KKKK '], 11, 14);
}

/** 布の 絵の 記号の ます目と、ほつれの あな。face = null は おもて（顔なし） */
function drawCloth(face: FaceName | null): { g: string[][]; hole: Set<number> } {
  const n = TW;
  const g = Array.from({ length: PXH }, () => Array.from({ length: TW }, () => 'W'));
  const r = seeded(7);
  const hole = new Set<number>();
  const set = (x: number, y: number, c: string): void => {
    if (x >= 0 && x < TW && y >= 0 && y < PXH) g[y]![x] = c;
  };
  // しわ: 首から 広がる 長い すじ（かげと ひかりの 2 本 ひと組）
  for (let i = 0; i < 11; i++) {
    let x = 3 + r() * (n - 6);
    const y0 = 24 + Math.floor(r() * 50);
    const len = 6 + Math.floor(r() * 10);
    const dx = (n / 2 - x) * 0.02 + (r() - 0.5) * 0.35;
    for (let j = 0; j < len; j++, x += dx) {
      set(Math.round(x), y0 + j, j < 2 || j > len - 3 ? 'w' : 'v');
      if (j > 1 && j < len - 2) set(Math.round(x) + 1, y0 + j, 'w');
    }
  }
  // 顔の まわりの しわ: 上の はしと ほほから 短い すじ
  for (const [x0, y0, len, dx] of [[7, 2, 3, 0], [14, 2, 4, 0.2], [21, 2, 3, 0], [2, 14, 7, 0.35], [25, 14, 7, -0.35], [9, 21, 6, 0.25], [18, 21, 6, -0.25], [13, 22, 7, 0.1]] as const) {
    for (let j = 0; j < len; j++) {
      set(Math.round(x0 + dx * j), y0 + j, 'v');
      set(Math.round(x0 + dx * j) + 1, y0 + j, 'w');
    }
  }
  // ふちの かげ
  for (let y = 0; y < PXH; y++) for (const [x, c] of [[0, 'v'], [1, 'w'], [n - 1, 'v'], [n - 2, 'w']] as const) set(x, y, c);
  for (let x = 0; x < n; x++) {
    set(x, 0, 'v');
    set(x, 1, 'w');
  }
  if (face) drawFace((q, x0, y0) => q.forEach((z, j) => [...z].forEach((ch, i) => ch !== ' ' && set(x0 + i, y0 + j, ch))), face);
  // しっぽの はしと よこの ほつれ
  for (let x = 0; x < n; x++) {
    const len = Math.round(Math.abs((((x / n) * 3) % 1) - 0.5) * 14) + Math.floor(r() * 3);
    for (let j = 0; j < len; j++) hole.add((PXH - 1 - j) * TW + x);
  }
  for (let y = 26; y < PXH; y++) {
    if (r() >= 0.16) continue;
    const q = r() < 0.5 ? 0 : n - 1;
    hole.add(y * TW + q);
    if (r() < 0.4) hole.add(y * TW + (q ? q - 1 : 1));
  }
  return { g, hole };
}

function paint(face: FaceName | null, pal: Pal): THREE.DataTexture {
  const { g, hole } = drawCloth(face);
  const data = new Uint8Array(TW * PXH * 4);
  for (let y = 0; y < PXH; y++) {
    for (let x = 0; x < TW; x++) {
      const v = pal[g[y]![x]!]!;
      const i = ((PXH - 1 - y) * TW + x) * 4;
      data[i] = v >> 16;
      data[i + 1] = (v >> 8) & 255;
      data[i + 2] = v & 255;
      data[i + 3] = hole.has(y * TW + x) ? 0 : 255;
    }
  }
  const tex = new THREE.DataTexture(data, TW, PXH, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData.shared = true; // 妖怪の dispose では 消さない
  return tex;
}

const texCache = new Map<string, Record<VariantStage, THREE.DataTexture>>();
/** 色の 段階 1〜3 の 絵（applyDollBrightness が 段階で 差しかえる）。同じ 絵は どの 体も 1 まいを 使いまわす */
export function stageTextures(face: FaceName | null, daylight = false): Record<VariantStage, THREE.DataTexture> {
  const key = `${daylight}:${face}`;
  let set = texCache.get(key);
  if (!set) {
    if (daylight) {
      const white = paint(face, DAY);
      set = { 1: white, 2: white, 3: white };
    } else {
      set = { 1: paint(face, stagePal(1)), 2: paint(face, stagePal(2)), 3: paint(face, stagePal(3)) };
    }
    texCache.set(key, set);
  }
  return set;
}
