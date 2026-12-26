// コントローラーで えらんだ マスの 説明ポップアップ: どれを 出すか・どこに 置くか（DOM なし）

/** 画面の 上の 四角（px） */
export interface TipBox {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** まん中の 線・画面の はしから あける 幅（px） */
const EDGE = 4;
/** えらんだ マスと ポップアップの あいだ（px） */
const GAP = 6;

/** 2 人用: その 人の 半分（まん中の 線を こえない） */
export function halfBounds(who: 1 | 2, vw: number, vh: number): TipBox {
  const mid = vw / 2;
  return { l: who === 1 ? EDGE : mid + EDGE, t: EDGE, r: who === 1 ? mid - EDGE : vw - EDGE, b: vh - EDGE };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(lo, v), Math.max(lo, hi));

/** マス a の そばで bounds の 中に 置く。右下 → 左下 → 右上 → 左上 の 順で、マスに かぶらない 最初の 所 */
export function placeBeside(a: TipBox, w: number, h: number, bounds: TipBox): { x: number; y: number } {
  const xs = [a.r + GAP, a.l - w - GAP].map((x) => clamp(x, bounds.l, bounds.r - w));
  const ys = [a.b + GAP, a.t - h - GAP].map((y) => clamp(y, bounds.t, bounds.b - h));
  const covers = (x: number, y: number): boolean => x < a.r && x + w > a.l && y < a.b && y + h > a.t;
  for (const y of ys) for (const x of xs) if (!covers(x, y)) return { x: Math.round(x), y: Math.round(y) };
  return { x: Math.round(xs[0]!), y: Math.round(ys[0]!) };
}

/**
 * えらびの 名前（`focusName`）→ ポップアップの 対象。出さない ときは null。
 * 2 人用の「つくる／やく」の ページ（craftPage）は 出さない（右に せつめいが あり、一覧を かくすため）
 */
export function padTipTarget(name: string | null, craftPage: boolean): number | string | null {
  if (name === null || craftPage) return null;
  const at = name.indexOf(':');
  const kind = name.slice(0, at);
  const id = name.slice(at + 1);
  if (kind === 'slot') return Number(id);
  if (kind === 'equip') return id;
  if (kind === 'tile') return `card:${id}`;
  return name.startsWith('tansu:') ? name : null;
}
