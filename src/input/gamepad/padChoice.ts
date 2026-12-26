/**
 * COOP-1 作業 2.5（#401。docs/design/COOP-1.md §2.7・§9.6）: 「つかう コントローラー」の えらびを あつかう 部品。
 *
 * ---- developer への つなぎ目の 約束 ----
 *   PAD_CHOICE_KEY      localStorage の キー(この 機械に 1 つ。世界の セーブには 入れない)
 *   PadChoice           { p1, p2 } 番号は Gamepad.index(0〜3 の 整数)。null = パッドなし
 *   readPadChoice       保存を 読む。なし・JSON でない・形が ちがう・知らない 値(0〜3 の 整数 以外)・2 つが 同じ 番号・両方 null・
 *                       storage が 投げる・storage が null → null(はじめの 動き)。エラーは 投げない。何も 書かない
 *   writePadChoice      決めた ときだけ 呼ぶ。storage が 投げても 投げ返さない
 *   defaultPadChoice    はじめの 動き: 1P = 番号の いちばん 小さい つながっている 物、2P = その つぎ。足りない 方は null
 *   decidePadChoice     1P か 2P に index を 決める(AC49)。相手と 同じ なら 相手は「のこりの つながっている 物の いちばん 小さい 番号」(なければ null)
 *   KEYBOARD_SIDE_KEY   KIDCTRL-1（#507）: キーボード・マウスの 持ち主(1 か 2)の localStorage の キー。パッドの えらびとは 別の 1 つの 値
 *   decideKeyboard      1P か 2P に キーボードを 当てる。2P で パッドが 0 本なら refused。1P に パッドが なく なる ときは 1P に 1 本 わたす
 *   keyboardOwner       今 キー・マウスが 動かす 人。2P が 参加して いて 持ち主が 2 の ときだけ 2
 *   listPads            つながっている コントローラーの 一覧。名前は 並び(index の 小さい 順)で「コントローラー 1」「コントローラー 2」…
 */

export const PAD_CHOICE_KEY = 'rikkun.duo.pads.v1';

export interface PadChoice {
  p1: number | null;
  p2: number | null;
}

export interface PadDecision {
  choice: PadChoice;
  /** もう 片方が 自動で かわった(ヘルプ帯は「1P と 2P を いれかえたよ」) */
  swapped: boolean;
}

export const KEYBOARD_SIDE_KEY = 'rikkun.duo.keyboard.v1';

/** 1P か 2P */
export type PlayerSide = 1 | 2;

export interface KeyboardDecision {
  /** パッドの えらび（かわらなければ もとと 同じ 中身） */
  choice: PadChoice;
  /** 当てられなかった（パッドが 0 本で 1P が 何も つかえなく なる） */
  refused: boolean;
}

export interface PadListItem {
  /** Gamepad.index */
  index: number;
  /** 「コントローラー 1」 */
  name: string;
}

const isIndex = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 3;
const isSlot = (v: unknown): v is number | null => v === null || isIndex(v);

export function readPadChoice(storage: Storage | null): PadChoice | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PAD_CHOICE_KEY);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    const { p1, p2 } = v as Record<string, unknown>;
    if (!isSlot(p1) || !isSlot(p2)) return null;
    if (p1 === p2) return null; // 同じ 番号・両方 null は こわれた 値
    return { p1, p2 };
  } catch {
    return null;
  }
}

export function writePadChoice(storage: Storage | null, choice: PadChoice): void {
  if (!storage) return;
  try {
    storage.setItem(PAD_CHOICE_KEY, JSON.stringify({ p1: choice.p1, p2: choice.p2 }));
  } catch {
    // 書けなくても 遊びは つづける
  }
}

export function defaultPadChoice(connected: readonly number[]): PadChoice {
  return { p1: connected[0] ?? null, p2: connected[1] ?? null };
}

export function decidePadChoice(current: PadChoice, who: 1 | 2, index: number, connected: readonly number[]): PadDecision {
  const before = who === 1 ? current.p2 : current.p1;
  const other = before !== index ? before : (connected.find((c) => c !== index) ?? null);
  const choice: PadChoice = who === 1 ? { p1: index, p2: other } : { p1: other, p2: index };
  return { choice, swapped: other !== before };
}

/** 保存の キーボードの 持ち主。なし・こわれた・storage が 使えない → 1 */
export function readKeyboardSide(storage: Storage | null): PlayerSide {
  try {
    return storage?.getItem(KEYBOARD_SIDE_KEY) === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

export function writeKeyboardSide(storage: Storage | null, side: PlayerSide): void {
  try {
    storage?.setItem(KEYBOARD_SIDE_KEY, String(side));
  } catch {
    // 書けなくても 遊びは つづける
  }
}

export function decideKeyboard(current: PadChoice, who: PlayerSide, connected: readonly number[]): KeyboardDecision {
  const same = { p1: current.p1, p2: current.p2 };
  if (who === 1) return { choice: same, refused: false };
  if (connected.length === 0) return { choice: same, refused: true };
  if (current.p1 !== null && connected.includes(current.p1)) return { choice: same, refused: false };
  // 1P の パッドが ない: 2P の 物で ない 1 本を わたす。それも なければ 2P の 物を 1P へ
  const p1 = connected.find((c) => c !== current.p2) ?? connected[0]!;
  return { choice: { p1, p2: current.p2 === p1 ? null : current.p2 }, refused: false };
}

export function keyboardOwner(side: PlayerSide, joined: boolean): PlayerSide {
  return joined && side === 2 ? 2 : 1;
}

const PAD_NAMES = ['コントローラー 1', 'コントローラー 2', 'コントローラー 3', 'コントローラー 4'] as const;
const nameOf = (n: number): string => PAD_NAMES[n] ?? `コントローラー ${n + 1}`;

/** listPads と 同じ 中身を out に 入れる(out の 物を 使いまわす。毎フレーム 呼ぶ 所用) */
export function listPadsInto(out: PadListItem[], pads: ReadonlyArray<Gamepad | null>): PadListItem[] {
  let n = 0;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !p.connected) continue;
    const it = out[n];
    if (it) {
      it.index = i;
      it.name = nameOf(n);
    } else out[n] = { index: i, name: nameOf(n) };
    n++;
  }
  out.length = n;
  return out;
}

export function listPads(pads: ReadonlyArray<Gamepad | null>): PadListItem[] {
  return listPadsInto([], pads);
}
