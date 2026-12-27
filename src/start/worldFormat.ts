// WORLD-1 §3.2: 一覧の 日時・時間・ようかいダマ・世界の 数の 表し方。
/** 分からない ときの 字 */
export const UNKNOWN = '－';

const WEEK = ['にち', 'げつ', 'か', 'すい', 'もく', 'きん', 'ど'] as const;
const MIN_S = 60; // 1 分の 秒
const HOUR_MIN = 60; // 1 時間の 分
const DAY_MIN = 24 * HOUR_MIN; // 1 日の 分

/** 「ふん」に なる 分の 1 の位（ほかは ぷん） */
const FUN_DIGITS: readonly number[] = [2, 5, 7, 9];
const minutes = (m: number): string => `${m}${FUN_DIGITS.includes(m % 10) ? 'ふん' : 'ぷん'}`;

/** 遊んだ 時間（秒）。1 日 以上は 2 行 */
export function formatPlayTime(sec: number | null): string[] {
  if (sec === null) return [UNKNOWN];
  const total = Math.floor(sec / MIN_S);
  if (total < 1) return ['1ぷん みまん'];
  if (total < HOUR_MIN) return [minutes(total)];
  const clock = `${Math.floor((total % DAY_MIN) / HOUR_MIN)}じかん ${minutes(total % HOUR_MIN)}`;
  return total < DAY_MIN ? [clock] : [`${Math.floor(total / DAY_MIN)}にち`, clock];
}

/** 最後に 遊んだ 日時（その パソコンの 時刻）。今年で なければ 年つき・時刻なし */
export function formatDate(at: number | null, now: number): string {
  if (at === null) return UNKNOWN;
  const d = new Date(at);
  const day = `${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]})`;
  if (d.getFullYear() !== new Date(now).getFullYear()) return `${d.getFullYear()}/${day}`;
  return `${day} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDama(n: number | null): string {
  return n === null ? UNKNOWN : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 1 枚目の「つづきから」の 右（1〜9 は「つ」、10 からは「こ」） */
export const formatCount = (n: number): string => `せかい ${n}${n < 10 ? 'つ' : 'こ'}`;
