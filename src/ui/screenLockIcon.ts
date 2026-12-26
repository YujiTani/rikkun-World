/** LOCK-1: こてい中の 南京錠の 絵（16×16 の ドット絵。コードで 描く） */
import type { Rgba } from '../world/blocks/textures';

/** 絵の 字 → 色。. = すきとおる */
const COLOR: Record<string, Rgba> = {
  '.': [0, 0, 0, 0],
  o: [20, 20, 20, 255], // ふち
  s: [232, 236, 245, 255], // つるの 明るい 所
  d: [150, 160, 185, 255], // つるの かげ
  h: [255, 232, 138, 255], // 本体の 上の ひかり
  g: [255, 200, 61, 255], // 本体（--rk-accent）
  a: [255, 138, 31, 255], // 本体の かげ（--rk-accent-2）
  k: [20, 20, 20, 255], // かぎあな
};

const BODY = [
  'oooooooooooo',
  'ohhhhhhhhhho',
  'ogggggggggao',
  'oggggkkgggao',
  'oggggkkgggao',
  'oggggkkgggao',
  'ogggggggggao',
  'oaaaaaaaaaao',
  'oooooooooooo',
];

/** とじた 錠: つるの 両足が 本体に 入る。あいた 錠: つるが 左上へ 外れて 左の 足が うく */
const ICON = {
  locked: [
    '................',
    '.....oooooo.....',
    '....osssssso....',
    '...ossoooosdo...',
    '...oso....odo...',
    '...oso....odo...',
    ...BODY.map((r) => `..${r}..`),
    '................',
  ],
  waiting: [
    '..oooooo........',
    '.osssssso.......',
    'ossoooosdo......',
    'oso....odo......',
    'oso....odo......',
    'ooo....odo......',
    ...BODY.map((r) => `....${r}`),
    '................',
  ],
} as const;

export type LockIconState = keyof typeof ICON;

/** 16×16（y = 0 が 上） */
export function lockIconPixels(state: LockIconState): Rgba[] {
  return ICON[state].flatMap((row) => [...row].map((ch) => COLOR[ch]!));
}
