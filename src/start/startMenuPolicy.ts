// START-1 §4.1（2.4）: スタートメニューを 出すか。
// いつも 出す。出さない: ?menu=0、または 環境変数 off（?menu=1 が あれば 環境変数 off でも 出す）。

/** 押しっぱなしで くりかえす Enter（前の 画面の Enter が 次の 画面を 進めない ように すてる） */
export const isHeldEnter = (key: string, repeat: boolean): boolean => key === 'Enter' && repeat;

export function shouldShowStartMenu(search: string, envStartMenu: string | undefined): boolean {
  const menu = new URLSearchParams(search).get('menu');
  if (menu === '1') return true;
  if (menu === '0') return false;
  return envStartMenu !== 'off';
}
