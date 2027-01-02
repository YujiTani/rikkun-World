/**
 * 「たこを あげる」の 手がかり（MOMEN-1 §3.4・AC72）の 決まり。出す 物は momenMarks.ts・actionHintModel.ts・ホットバー。
 */
/** この きょり（よこ・ブロック）までの 昼の 子に 出す */
const HINT_RANGE = 12;

export type KiteWhere = 'hand' | 'hotbar' | 'none';

export interface MomenHintInput {
  /** 昼の 子までの よこの きょり（いなければ null） */
  dist: number | null;
  night: boolean;
  flying: boolean;
  hasFriend: boolean;
  kite: KiteWhere;
}

export interface MomenHint {
  /** 一反木綿の 頭の 上の たこの ふきだし */
  bubble: boolean;
  /** 右クリックの ヒントに たこの 絵 */
  button: boolean;
  /** 持ち物の 列の たこの マスを 明るく */
  slot: boolean;
}

export function momenKiteHint(i: MomenHintInput): MomenHint {
  const on = i.dist !== null && i.dist <= HINT_RANGE && !i.night && !i.flying && !i.hasFriend;
  return { bubble: on, button: on && i.kite === 'hand', slot: on && i.kite === 'hotbar' };
}
