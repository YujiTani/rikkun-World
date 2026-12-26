// 作る／やく の コントローラー操作（yuzu 2026-12-26）: マスで × → 右の「つくる」ボタンへ → そこで 十字の 左右 = ページ送り → × で 作る。
// ボタンと 画面の あいだは DOM の イベントだけで つなぐ（1P の focusNav と 2P の PadNav が 同じ 判定を 使う）

/** 「つくる」ボタンに とどける ページ送りの イベント（detail = -1 / 1） */
export const PAD_PAGE = 'rk-pad-page';

/** 十字 1 回を ページ送りに するか。するなら ボタンに 知らせて true（えらびは 動かさない。はしでは ボタンの 持ち主が 止める） */
export function padPage(el: Element | null | undefined, dir: 'up' | 'down' | 'left' | 'right'): boolean {
  if ((dir !== 'left' && dir !== 'right') || !el?.classList.contains('cp-press')) return false;
  el.dispatchEvent(new CustomEvent(PAD_PAGE, { detail: dir === 'left' ? -1 : 1 }));
  return true;
}

/** えらびが どこに あるか: せつめいの 中（'detail'）・レシピの 一覧（'list'）・ほか（null） */
export function craftPlace(el: Element | null | undefined): 'detail' | 'list' | null {
  if (!el) return null;
  if (el.closest('.cp-detail')) return 'detail';
  return el.closest('.cp-left') ? 'list' : null;
}
