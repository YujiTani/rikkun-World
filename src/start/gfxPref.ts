// GFX-1（docs/tickets/GFX-1.md）: おもさ（4 だん）の 表と、くわしく（かげ・がめんの こまかさ・ちかくの こまかさ）の おぼえ方。
// three にも DOM にも 依らない 純粋な 決め方。おもさ自体の 保存は weightPref.ts（rikkun.weight.v1）、かげの 保存は shadowPref.ts（rikkun.shadow.v1）。
import { RES_SCALER, type ResScale } from '../game/resScaler';
import type { FrameClock } from '../world/frameClock';
import { DEFAULT_MICRO_R, MICRO_RADII } from '../world/render/voxel/tier';

/** おもさ（保存の 値）。とても かるい ＜ かるい ＜ ふつう ＜ きれい */
export type Weight = 'min' | 'xlight' | 'light' | 'normal' | 'fine';
export const WEIGHTS: readonly Weight[] = ['min', 'xlight', 'light', 'normal', 'fine'];
/** 保存が ない・読めない ときの おもさ（?nosave=1 は 'fine'。weightPref.decideWeight） */
export const DEFAULT_WEIGHT: Weight = 'light';

/** がめんの こまかさ（pixelRatio の 上限） */
export type Res = 0.5 | 0.75 | 1 | 1.5 | 2;
export const RES_CHOICES: readonly Res[] = [2, 1.5, 1, 0.75, 0.5];
/** ブロックの ぬりかた（0 = ふつう、1 = かんたん、2 = もっと かんたん〔遠くは 絵を 引かない〕）。1・2 は 小ブロックなし・かげなしの ときだけ 効く（PERF-DUO-1 C） */
export type Paint = 0 | 1 | 2;
export const PAINT_CHOICES: readonly Paint[] = [0, 1, 2];
/** 「ちかくの こまかさ」で えらべる 値（0 = 小ブロックなし）。画面の ならびは この 順 */
export const MICRO_CHOICES: readonly number[] = [0, ...MICRO_RADII];

export type RingKind = 'small' | 'full';

/** どこまで みえるか（ブロック。かすみの far。PERF-DUO-1 D） */
export type ViewDist = 32 | 48 | 64 | 80 | 96;
export const VIEW_CHOICES: readonly ViewDist[] = [32, 48, 64, 80, 96];
/** 小さい 輪（small）で とどく いちばん 遠い 値（ブロック）。これより 遠い 値は 輪が full の ときだけ */
const VIEW_MAX_SMALL_RING: ViewDist = 80;

export interface WeightSpec {
  /** ちかくの こまかさ（小ブロックの 半径、ブロック。0 = なし） */
  microR: number;
  /** とおくまで 持つ 輪（起動の ときだけ 決まる） */
  ring: RingKind;
  /** かげを 出すか */
  shadow: boolean;
  /** がめんの こまかさの 上限（devicePixelRatio の 上限。1 = 画面の 点 1 つに 1 ドット） */
  res: Res;
  /** 重い ときだけ こまかさを 自動で 下げるか（game/resScaler.ts。PERF-DUO-1 B） */
  autoRes: boolean;
  /** ブロックの ぬりかた */
  paint: Paint;
  /** どこまで みえるか */
  view: ViewDist;
}

/** おもさの 表（GFX-1 §1）。数は ここだけに 書く */
export const WEIGHT_SPEC = {
  min: { microR: 0, ring: 'small', shadow: false, res: 0.75, autoRes: true, paint: 1, view: 48 },
  xlight: { microR: 0, ring: 'small', shadow: false, res: 1, autoRes: true, paint: 1, view: 80 },
  light: { microR: 12, ring: 'small', shadow: false, res: 1.5, autoRes: true, paint: 1, view: 80 },
  normal: { microR: 24, ring: 'full', shadow: true, res: 2, autoRes: false, paint: 0, view: 80 },
  fine: { microR: DEFAULT_MICRO_R, ring: 'full', shadow: true, res: 2, autoRes: false, paint: 0, view: 80 },
} as const satisfies Record<Weight, WeightSpec>;

export const isWeight = (v: unknown): v is Weight => typeof v === 'string' && (WEIGHTS as readonly string[]).includes(v);
const isRes = (v: unknown): v is Res => (RES_CHOICES as readonly unknown[]).includes(v);
export const isPaint = (v: unknown): v is Paint => (PAINT_CHOICES as readonly unknown[]).includes(v);
const isView = (v: unknown): v is ViewDist => (VIEW_CHOICES as readonly unknown[]).includes(v);
const isMicro = (v: unknown): v is number => typeof v === 'number' && MICRO_CHOICES.includes(v);

export interface GfxStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/** くわしくの 保存（がめんの こまかさ・ちかくの こまかさ・ぬりかた・じどう・どこまで みえるか）。localStorage `rikkun.gfx.v1`（JSON） */
export const GFX_STORAGE_KEY = 'rikkun.gfx.v1';
export interface GfxSaved {
  res?: Res;
  micro?: number;
  /** ブロックの ぬりかた */
  paint?: Paint;
  /** おもい ときに じどうで さげる */
  auto?: boolean;
  /** どこまで みえるか */
  view?: ViewDist;
}

export function readGfxSaved(store: GfxStore | null): GfxSaved {
  try {
    const raw = store?.getItem(GFX_STORAGE_KEY) ?? null;
    if (raw === null) return {};
    const o = JSON.parse(raw) as { res?: unknown; micro?: unknown; paint?: unknown; auto?: unknown; view?: unknown } | null;
    const out: GfxSaved = {};
    if (o && isRes(o.res)) out.res = o.res;
    if (o && isMicro(o.micro)) out.micro = o.micro;
    if (o && isPaint(o.paint)) out.paint = o.paint;
    if (o && typeof o.auto === 'boolean') out.auto = o.auto;
    if (o && isView(o.view)) out.view = o.view;
    return out;
  } catch {
    return {}; // 読めなくても 遊べる
  }
}

/** 1 つだけ 書きかえて 保存する（ほかは そのまま） */
export function saveGfxPart(store: GfxStore | null, patch: GfxSaved): void {
  try {
    store?.setItem(GFX_STORAGE_KEY, JSON.stringify({ ...readGfxSaved(store), ...patch }));
  } catch {
    // 書けなくても 遊べる
  }
}

/** くわしくの 保存を 消す（おもさを 押したとき）。かげの 保存（rikkun.shadow.v1）も 消す */
export function clearGfxDetail(store: GfxStore | null, shadowKey: string): void {
  try {
    store?.removeItem?.(GFX_STORAGE_KEY);
    store?.removeItem?.(shadowKey);
  } catch {
    // 消せなくても 遊べる
  }
}

/** はじめの がめんの こまかさ: URL `?res=1|1.5|2` ＞ くわしくの 保存 ＞ おもさ */
export function decideRes(search: string, saved: GfxSaved, weight: Weight): Res {
  const raw = new URLSearchParams(search).get('res');
  if (raw !== null && raw.trim() !== '') {
    const n = Number(raw);
    if (isRes(n)) return n;
  }
  return saved.res ?? WEIGHT_SPEC[weight].res;
}

/** はじめの ぬりかた: URL `?paint=0|1|2` ＞ くわしくの 保存 ＞ おもさ */
export function decidePaint(search: string, saved: GfxSaved, weight: Weight): Paint {
  const raw = new URLSearchParams(search).get('paint');
  if (raw !== null && raw.trim() !== '') {
    const n = Number(raw);
    if (isPaint(n)) return n;
  }
  return saved.paint ?? WEIGHT_SPEC[weight].paint;
}

/** はじめの どこまで みえるか: URL `?view=32|48|64|80|96` ＞ くわしくの 保存 ＞ おもさ */
export function decideView(search: string, saved: GfxSaved, weight: Weight): ViewDist {
  const n = Number(new URLSearchParams(search).get('view'));
  if (isView(n)) return n;
  return saved.view ?? WEIGHT_SPEC[weight].view;
}

/** 今の 輪で 効かせる 値（96 は 輪が full の ときだけ とどく） */
export const effectiveView = (view: ViewDist, ring: RingKind): ViewDist => (ring === 'small' && view > VIEW_MAX_SMALL_RING ? VIEW_MAX_SMALL_RING : view);

/** 画面の こまかさの 倍率の 固定（試し・見くらべ用）: URL `?resScale=1|0.85|0.75`。ほかは null（固定 しない） */
export function decideResScale(search: string): ResScale | null {
  const n = Number(new URLSearchParams(search).get('resScale'));
  return RES_SCALER.steps.find((s) => s === n) ?? null;
}

/** 倍率を 自動で 変えて よい 起動か。?nosave=1（perf の 前提）・count の 時計（E2E）では しない（PERF-DUO-1 B） */
export function autoResAllowed(search: string, clock: FrameClock): boolean {
  return new URLSearchParams(search).get('nosave') !== '1' && clock !== 'count';
}

/** 倍率を 自動で 上げ下げ するか: 起動が ゆるす ときだけ、くわしくの 保存 ＞ おもさ */
export function decideAutoRes(search: string, clock: FrameClock, saved: GfxSaved, weight: Weight): boolean {
  return autoResAllowed(search, clock) && (saved.auto ?? WEIGHT_SPEC[weight].autoRes);
}

/** つぎに あそぶ ときの 輪: とおくまで（96）を えらんで いれば full、ほかは おもさの 輪 */
export const ringNext = (weight: Weight, view: ViewDist): RingKind => (view > VIEW_MAX_SMALL_RING ? 'full' : WEIGHT_SPEC[weight].ring);

/** 輪の お知らせを 出すか: 今の 輪と、つぎの 輪が ちがう ときだけ */
export const ringNoteNeeded = (current: RingKind, weight: Weight, view: ViewDist = WEIGHT_SPEC[weight].view): boolean => ringNext(weight, view) !== current;
