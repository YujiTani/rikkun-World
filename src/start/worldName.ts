// WORLD-1 §2.3: 世界の なまえ（使える字・゛゜ちいさく・おまかせ）。
/** なまえの 字の 数（あきも 1 字） */
export const NAME_MAX = 10;
/** おまかせを 引き直す 回数の 上限 */
const OMAKASE_RETRY = 20;

export type NameMark = 'dakuten' | 'handakuten' | 'small';

/** 画面の かなボタン（6 段目より 上。空の 所は ない） */
export const KANA_KEYS = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよわんらりるれろを';

const OMAKASE_FRONT = ['りっくんの', 'ふしぎな', 'きらきら', 'わくわく', 'まんまる', 'たのしい', 'ひみつの', 'にじいろ', 'ぽかぽか', 'おおきな', 'かぜの', 'ほしの'] as const;
const OMAKASE_BACK = ['おしろ', 'たんけん', 'むら', 'もり', 'しま', 'やま', 'おか', 'うみ', 'はらっぱ', 'くに', 'にわ', 'まち'] as const;

const KATA_OFFSET = 0x60; // ひらがな → カタカナ の 文字コードの 差
export const toKata = (s: string): string => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + KATA_OFFSET));

const SMALL_PAIRS = 'あぁいぃうぅえぇおぉつっやゃゆゅよょわゎ';
const SMALL = new Map<string, string>();
for (let i = 0; i < SMALL_PAIRS.length; i += 2) {
  const [big, small] = [SMALL_PAIRS[i]!, SMALL_PAIRS[i + 1]!];
  for (const [a, b] of [[big, small], [toKata(big), toKata(small)]] as const) {
    SMALL.set(a, b);
    SMALL.set(b, a);
  }
}
for (const [a, b] of [['カ', 'ヵ'], ['ケ', 'ヶ']] as const) {
  SMALL.set(a, b);
  SMALL.set(b, a);
}

const MARKS = { dakuten: '\u3099', handakuten: '\u309a' } as const;

function changeChar(c: string, mark: NameMark): string | null {
  if (mark === 'small') return SMALL.get(c) ?? null;
  const [base, now] = [...c.normalize('NFD')];
  if (now === MARKS[mark]) return base!;
  const next = (base! + MARKS[mark]).normalize('NFC');
  return next.length === 1 ? next : null;
}

/** 最後の 字を 変える（もう一度で 戻る）。変えられない・空なら null */
export function transformLast(text: string, mark: NameMark): string | null {
  const last = text.slice(-1);
  const next = last ? changeChar(last, mark) : null;
  return next === null ? null : text.slice(0, -1) + next;
}

/** キーボードで 打たれた 字: 使える字だけ 残して 10 字まで */
export function filterTyped(raw: string): { text: string; removed: boolean; over: boolean } {
  const full = raw.replace(/[\uff61-\uff9f]+/g, (s) => s.normalize('NFKC')).normalize('NFC').replace(/\u3000/g, ' ');
  const kept = full.replace(/[^ぁ-ゖァ-ヺー ]/g, '');
  return { text: kept.slice(0, NAME_MAX), removed: kept.length !== full.length, over: kept.length > NAME_MAX };
}

/** スタートの とき: 前後の あきを 取り、続いた あきは 1 つ */
export const cleanName = (s: string): string => s.replace(/ +/g, ' ').trim();

export const omakaseAll = (): string[] => OMAKASE_FRONT.flatMap((f) => OMAKASE_BACK.map((b) => `${f} ${b}`));

/** おまかせの 名前。今ある名前と 同じなら 20 回まで 引き直す */
export function pickOmakase(random: () => number, taken: readonly string[]): string {
  const one = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
  let name = `${one(OMAKASE_FRONT)} ${one(OMAKASE_BACK)}`;
  for (let i = 0; i < OMAKASE_RETRY && taken.includes(name); i++) name = `${one(OMAKASE_FRONT)} ${one(OMAKASE_BACK)}`;
  return name;
}
