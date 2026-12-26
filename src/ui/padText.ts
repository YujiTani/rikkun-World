/**
 * コントローラーで 遊ぶ 時の 文（yuzu 2026-12-26）: 文の 中の キーボード・マウスの 名前を、その 人の 割り当ての PS の ボタン名に 言いかえる。
 * もとの 文（アイテム・本・合図の 定義）は キーボードの ままで、画面に 出す 直前に ここを 通す。DOM なし。
 * 言いかえの 足し忘れは padText.test.ts（全部の 文を 通す）で 落ちる。
 */
import type { Action } from '../input/actions';
import type { BindMap } from '../input/gamepad/binds';
import { PAD_FACES, type PadFace } from '../input/gamepad/mapping';
import { TEXT } from './settings/padBadge';

/** 十字は 印の 表に 字が ないので ことばで 書く */
const DPAD_WORDS: Partial<Record<PadFace, string>> = {
  dpadUp: 'じゅうじ の うえ',
  dpadDown: 'じゅうじ の した',
  dpadLeft: 'じゅうじ の ひだり',
  dpadRight: 'じゅうじ の みぎ',
};
const UNBOUND = 'ボタンなし';
/** メニューの「きめる」は 割り当てに よらず いつも 下の ボタン（input/gamepad/reader.ts） */
const CONFIRM = TEXT.faceBottom!;

function faceOf(binds: BindMap, action: Action): PadFace | undefined {
  return PAD_FACES.find((f) => binds[f] === action);
}

/** その 操作の ボタンの 名前 */
function padLabel(binds: BindMap, action: Action): string {
  const f = faceOf(binds, action);
  return f ? (TEXT[f] ?? DPAD_WORDS[f] ?? UNBOUND) : UNBOUND;
}

/** 規則では 言いかえられない 文だけ（1 行に 1 つ）。パッドで できない ことは 書かない */
const EXCEPTIONS: readonly [RegExp, (binds: BindMap) => string][] = [
  // つなぎロープの のぼり下りは「はしる」と 同時押し。ぶら下がると ○ は おりる 専用に なり、はじめの 割り当てでは できない
  [/。ぶらさがり は シフト＋スペース で のぼる・シフト＋C で おりる/g, () => ''],
  // パッドに シフトクリックは ない。たんすの ボタンで まとめて しまう
  [/シフト を おしながら クリック で いっきに うつす/g, () => `「ぜんぶ しまう」を ${CONFIRM} で おすと いっきに しまえる`],
  // 防具: ぬぐ のは そうびの マスを えらぶ
  [/ダブルクリック で (<ruby>着<rt>き<\/rt><\/ruby>|［着｜き］)る・ぬぐ/g, (b) => `てに もって ${padLabel(b, 'secondary')} で きる。ぬぐ ときは そうび の マス で ${CONFIRM}`],
  [/ダブルクリック か、/g, () => ''],
  [/（E でも）/g, () => ''],
];

/** 「［右｜みぎ］クリック すると」などの 1 まとまり。ふりがなは HTML でも ［漢字｜よみ］でも よい */
const CLICK = /(を )?(<ruby>[左右]<rt>(?:ひだり|みぎ)<\/rt><\/ruby>|［[左右]｜(?:ひだり|みぎ)］|ひだり|みぎ)?クリック( ?すると| ?して)?/g;

function clickText(binds: BindMap, wo: string | undefined, dir: string | undefined, tail: string | undefined, rest: string): string {
  const key = dir === undefined ? CONFIRM : padLabel(binds, /左|ひだり/.test(dir) ? 'primary' : 'secondary');
  const head = wo ? 'に むけて ' : '';
  if (tail) return `${head}${key} を ${tail.trim() === 'すると' ? 'おすと' : 'おして'}`;
  const atEnd = rest === '' || /^[。、（）]/.test(rest);
  return `${head}${key}${atEnd ? ' を おす' : rest.startsWith('で') ? ' ' : ''}`; // 「クリックで」は「L2 で」と あける
}

/** かまえの R は コントローラーに 割り当てが ない（せっていでも かえられない） */
function stanceText(text: string, binds: BindMap): string {
  if (faceOf(binds, 'stanceNext')) return text.replace(/(?<![A-Za-z0-9])R(?![A-Za-z0-9])/g, padLabel(binds, 'stanceNext'));
  if (text === 'R で かまえ を かえる') return 'かまえ は キーボード の R で かえる';
  return text.replace(/。?R で かまえ を かえると わざ が かわる/g, '');
}

/** 文の 中の キーの 名前を binds の ボタンの 名前に する */
export function toPadText(text: string, binds: BindMap): string {
  let s = text;
  for (const [re, to] of EXCEPTIONS) s = s.replace(re, () => to(binds));
  s = stanceText(s, binds);
  s = s.replace(CLICK, (m: string, wo: string | undefined, dir: string | undefined, tail: string | undefined, at: number, all: string) =>
    clickText(binds, wo, dir, tail, all.slice(at + m.length)),
  );
  return s
    .replace(/スペース/g, () => padLabel(binds, 'jump'))
    .replace(/シフト(?=を)/g, () => `${padLabel(binds, 'run')} `)
    .replace(/シフト/g, () => padLabel(binds, 'run'))
    .replace(/W A S D/g, 'ひだりスティック')
    .replace(/マウス/g, 'みぎスティック')
    .replace(/(1〜9 か )?ホイール/g, () => `${padLabel(binds, 'hotbarPrev')}・${padLabel(binds, 'hotbarNext')}`)
    .replace(/(?<![A-Za-z0-9])E(?![A-Za-z0-9])/g, () => padLabel(binds, 'toggleInventory'))
    .replace(/(?<![A-Za-z0-9])Q(?![A-Za-z0-9])/g, () => padLabel(binds, 'drop'))
    .replace(/(?<![A-Za-z0-9])L(?![A-Za-z0-9])/g, () => padLabel(binds, 'openLog'));
}

/** binds が null（キーボード・マウス）なら もとの まま */
export function textFor(text: string, binds: BindMap | null): string {
  return binds ? toPadText(text, binds) : text;
}

/** アイテムの 説明の 3 つの 文（use・how・special）を まとめて 言いかえる。binds が null なら もとの 物を 返す */
export function padInfo<T extends { use: string; how: string; special?: string | null }>(info: T, binds: BindMap | null): T {
  if (!binds) return info;
  return { ...info, use: toPadText(info.use, binds), how: toPadText(info.how, binds), ...(info.special ? { special: toPadText(info.special, binds) } : {}) };
}
