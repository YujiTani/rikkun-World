import * as THREE from 'three';
import { hash, rgbOf } from './fxPaint';
import { STRIKE_FX_COLORS as C } from './yokaiStrikeFxTable';

/**
 * 妖怪の わざの エフェクトの ドット絵（#529）を 1 まいの 絵に まとめる。はじめに 1 回だけ 作る。
 * 上の 段 = 土けむり 4 こま・土くれ（12 ドット。白黒で、色は 頂点から）、下の 段 = ひび・星（48 ドット。色つき）、右の はし = 無地。
 */

/** 絵の 中の 四角（u0, v0, u1, v1。0〜1） */
export type Cell = readonly [number, number, number, number];

const CELL = 12;
/** ひび・星の 1 こまの 大きさ（ドット） */
export const DECAL_DOTS = 48;
/** ひびの こま: 外へ のびる 2 まい → ぜんぶ → 細く きれぎれ */
export const CRACK_FRAMES = 4;
/** 星の こま: 大きく 光る → まん中が ぬけて 細く */
export const STAR_FRAMES = 2;

/** 土けむりの こま: 小さく かたい → まるい → 穴が あく → きれはし */
const PUFFS = [
  [
    '............',
    '............',
    '............',
    '....oooo....',
    '...oWWWWoo..',
    '..oWWWWWWWo.',
    '..oWWWWWWWo.',
    '..oWWWWWWgo.',
    '...ogWWWgo..',
    '....oooooo..',
    '............',
    '............',
  ],
  [
    '............',
    '....oooo....',
    '...oWWWWo...',
    '..oWWWWWWoo.',
    '.oWWWWWWWWWo',
    'oWWWWWWWWWWo',
    'oWWWWWWWWgWo',
    'oWWWWWWWggWo',
    '.oWgWWWgggo.',
    '..ogggoggo..',
    '...ooo.oo...',
    '............',
  ],
  [
    '............',
    '....ogo.....',
    '..gWWWWg....',
    '..WWWWWWgoo.',
    '.gWWW..WWWWo',
    'oWWWg...gWWg',
    'oWWWWg.gWWgo',
    '.gWWWWWWWg..',
    '.ogWWggWWgg.',
    '...gg..ggo..',
    '............',
    '............',
  ],
  [
    '............',
    '............',
    '...gWg......',
    '..gWWg...g..',
    '..gg....gWg.',
    '.........gg.',
    '.gg.........',
    'gWWg....gg..',
    '.gg....gWWg.',
    '........gg..',
    '............',
    '............',
  ],
];
const CLOD = [
  '............',
  '............',
  '...oooooo...',
  '..oWWWWWWo..',
  '..oWWWWWgo..',
  '..oWWWWWgo..',
  '..oWWWWggo..',
  '..oWWWgggo..',
  '..oggggggo..',
  '...oooooo...',
  '............',
  '............',
];
/** 絵の 色（頂点の 色に かかる。o = ふち・g = かげ） */
const SHADE: Record<string, number> = { W: 255, g: 216, o: 128 };

const HALF = DECAL_DOTS / 2;
const TAU = Math.PI * 2;
const inDisc = (x: number, y: number): boolean => Math.hypot(x + 0.5 - HALF, y + 0.5 - HALF) <= HALF;

/** ひびの 線 1 本を 歩いて、まん中からの 距離つきで 点を おく */
function walkCrack(out: Float32Array, seed: number, x: number, y: number, a: number, r: number, end: number, thick: number): void {
  let dir = a;
  for (let n = 0; r < end; n++) {
    // 3〜4 ドットごとに かくっと 曲がる（もとの 向きへ もどる）
    if (n % 4 === 0) dir = a + (hash(seed, n) - 0.5) * 1.3;
    x += Math.cos(dir);
    y += Math.sin(dir);
    r = Math.hypot(x - HALF, y - HALF);
    const w = r < thick ? 3 : r < thick * 2 ? 2 : 1;
    for (let i = 0; i < w; i++) {
      for (let k = 0; k < w; k++) {
        const px = Math.floor(x) + i;
        const py = Math.floor(y) + k;
        if (px >= 0 && py >= 0 && px < DECAL_DOTS && py < DECAL_DOTS && inDisc(px, py)) {
          const at = py * DECAL_DOTS + px;
          if (out[at] === 0 || r < out[at]!) out[at] = Math.max(0.5, r);
        }
      }
    }
    // とちゅうで えだ分かれ（1 本に 1 回）
    if (thick > 3 && n === 10) walkCrack(out, seed + 50 + n, x, y, a + (hash(seed, 90 + n) > 0.5 ? 0.85 : -0.85), r, Math.min(HALF - 1, r + 5 + 5 * hash(seed, 70 + n)), 0);
  }
}

/** ひびの 点: 0 = なし・1 = ひび・2 = 明るい ふち。frame = 何 こま目か */
export function crackDots(frame: number): Uint8Array {
  const dist = new Float32Array(DECAL_DOTS * DECAL_DOTS);
  const rays = 8;
  for (let i = 0; i < rays; i++) {
    const a = ((i + (hash(i, 3) - 0.5) * 0.5) / rays) * TAU;
    walkCrack(dist, i + 11, HALF, HALF, a, 0, HALF * (i % 2 ? 0.72 : 1) - 1, 5);
  }
  const last = frame === CRACK_FRAMES - 1;
  const reach = [HALF * 0.45, HALF * 0.78, HALF, HALF * 0.86][frame]!;
  const out = new Uint8Array(DECAL_DOTS * DECAL_DOTS);
  for (let i = 0; i < out.length; i++) {
    const r = dist[i]!;
    if (r === 0 || r > reach) continue;
    if (last && hash(i, 5) < 0.3 + (r / HALF) * 0.3) continue;
    out[i] = 1;
  }
  if (last) return out;
  // 右下に 明るい ふち（土が めくれた ように 見える）
  for (let y = DECAL_DOTS - 1; y > 0; y--) {
    for (let x = DECAL_DOTS - 1; x > 0; x--) {
      const at = y * DECAL_DOTS + x;
      if (out[at] === 0 && out[at - DECAL_DOTS - 1] === 1 && inDisc(x, y)) out[at] = 2;
    }
  }
  return out;
}

/** 星形の 光の 点: 0 = なし・1 = まん中の 白・2 = 黄・3 = だいだいの ふち */
export function starDots(frame: number): Uint8Array {
  const out = new Uint8Array(DECAL_DOTS * DECAL_DOTS);
  const spikes = 12;
  for (let y = 0; y < DECAL_DOTS; y++) {
    for (let x = 0; x < DECAL_DOTS; x++) {
      const dx = x + 0.5 - HALF;
      const dy = y + 0.5 - HALF;
      const r = Math.hypot(dx, dy);
      if (frame > 0 && r < HALF * 0.5) continue;
      let deep = 0; // とげの まん中ほど 大きい
      for (let i = 0; i < spikes; i++) {
        const a = ((i + (hash(i, 8) - 0.5) * 0.35) / spikes) * TAU;
        const len = HALF * (i % 2 ? 0.66 + 0.12 * hash(i, 9) : 1);
        const along = dx * Math.cos(a) + dy * Math.sin(a);
        if (along < 0 || along > len) continue;
        const w = HALF * (frame > 0 ? 0.11 : 0.24) * (1 - along / len);
        const side = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
        if (side < w) deep = Math.max(deep, (w - side) / (HALF * 0.24));
      }
      if (deep > 0) out[y * DECAL_DOTS + x] = deep > 0.3 ? 1 : deep > 0.08 ? 2 : 3;
    }
  }
  return out;
}

/** 無地の はばと、絵 ぜんぶの 大きさ（ドット） */
const PLAIN = 4;
const WIDTH = DECAL_DOTS * (CRACK_FRAMES + STAR_FRAMES) + PLAIN;
const HEIGHT = CELL + DECAL_DOTS;

/** 無地（白）の よこの 位置。たては どこでも 白 */
export const PLAIN_U = (WIDTH - PLAIN / 2) / WIDTH;
const cellAt = (x: number, y: number, size: number): Cell => [x / WIDTH, 1 - (y + size) / HEIGHT, (x + size) / WIDTH, 1 - y / HEIGHT];
export const PUFF_CELLS: readonly Cell[] = PUFFS.map((_, i) => cellAt(i * CELL, 0, CELL));
export const CLOD_CELL: Cell = cellAt(PUFFS.length * CELL, 0, CELL);
export const CRACK_CELLS: readonly Cell[] = Array.from({ length: CRACK_FRAMES }, (_, i) => cellAt(i * DECAL_DOTS, CELL, DECAL_DOTS));
export const STAR_CELLS: readonly Cell[] = Array.from({ length: STAR_FRAMES }, (_, i) => cellAt((CRACK_FRAMES + i) * DECAL_DOTS, CELL, DECAL_DOTS));

export function makeStrikeAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = HEIGHT;
  const g = c.getContext('2d')!;
  [...PUFFS, CLOD].forEach((rows, n) => {
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const v = SHADE[ch];
        if (v === undefined) return;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(n * CELL + x, y, 1, 1);
      });
    });
  });
  const dots = (n: number, rows: Uint8Array, colors: readonly string[]): void => {
    rows.forEach((v, i) => {
      if (v === 0) return;
      g.fillStyle = colors[v - 1]!;
      g.fillRect(n * DECAL_DOTS + (i % DECAL_DOTS), CELL + Math.floor(i / DECAL_DOTS), 1, 1);
    });
  };
  for (let i = 0; i < CRACK_FRAMES; i++) dots(i, crackDots(i), [C.crack, C.crackLip]);
  for (let i = 0; i < STAR_FRAMES; i++) dots(CRACK_FRAMES + i, starDots(i), [C.starCore, C.starMid, C.starEdge]);
  g.fillStyle = '#fff';
  g.fillRect(WIDTH - PLAIN, 0, PLAIN, HEIGHT);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 頂点の 色（白 = 絵の 色の まま） */
export const WHITE = rgbOf('#ffffff');
