// WORLD-1 §2.2・§2.4・§3: 世界の 一覧と 消す 確認の 画面（HTML）。動きは listModel.ts。ここは 描くだけ。
import './worldList.css';
import type { WorldRow } from '../save/worldTypes';
import type { ExportState } from './listModel';
import type { StartModel, StartViewState } from './startModel';
import { formatDama, formatDate, formatPlayTime, UNKNOWN } from './worldFormat';

const EXPORT_LABEL: Record<ExportState | 'idle', string> = { idle: '📄 ファイルに かきだす', busy: 'かきだして いるよ', done: 'ファイルに だしたよ', fail: 'かきだせなかったよ' };
const NOTE_LABEL = { unreadable: 'この せかいは いま ひらけないよ。おとなの ひとを よんでね', 'remove-failed': 'けせなかったよ' } as const;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const seedText = (seed: number | null): string => (seed === null ? UNKNOWN : String(seed));
const PLACEHOLDER = '<span class="wr-ph">🌱</span>';

function rowHtml(w: WorldRow, adult: boolean, note: string | null, now: number): string {
  const id = esc(w.saveId);
  const head = `<div class="wr-th" data-thumb="${id}">${PLACEHOLDER}</div><div class="wr-name">${esc(w.name)}</div><div class="wr-c">${seedText(w.seed)}</div>`;
  const tail = adult
    ? `<div class="wr-adult">
<button type="button" class="sm-btn wr-btn" data-testid="start-export-${id}" data-press="export:${id}" data-focus="export:${id}"></button>
<button type="button" class="sm-btn wr-btn wr-del" data-testid="start-delete-${id}" data-press="delete:${id}" data-focus="delete:${id}">🗑 けす</button></div>`
    : `<div class="wr-c">${formatDate(w.lastPlayedAt, now)}</div><div class="wr-c wr-time">${formatPlayTime(w.playSec)
        .map((t) => `<span>${t}</span>`)
        .join('')}</div><div class="wr-c wr-dama"><i class="wr-ball"></i><span>${formatDama(w.dama)}</span></div>`;
  // 大人の モードでは 行は 押せる 物では ない（中の ボタンを 押す）
  const press = adult ? '' : ` data-press="world:${id}" data-focus="row:${id}" role="button"`;
  return `<div class="wr wr-row" data-testid="start-world-${id}" data-row="${id}"${press}>${head}${tail}</div>${note ? `<div class="wl-note">${note}</div>` : ''}`;
}

const HEADER = `<div class="wr wr-h" aria-hidden="true"><div></div><div>なまえ</div><div>シード</div>
<div data-h><span class="wr-wide">さいごに あそんだ ひ</span><span class="wr-narrow">あそんだ ひ</span></div><div data-h>あそんだ じかん</div><div data-h>ようかいダマ</div></div>`;

export function mountListView(model: () => StartModel, root: HTMLElement): { render(s: StartViewState): void } {
  root.insertAdjacentHTML(
    'beforeend',
    `<div class="sm-panel wl-panel" data-testid="start-list-screen" hidden>
  <h1 class="sm-head" data-title></h1>
  ${HEADER}
  <div class="wl-scroll"></div>
  <div class="wl-more">▼ まだ あるときは したに ならぶよ</div>
  <div class="wl-actions">
    <button type="button" class="sm-btn wl-back" data-testid="start-list-back" data-press="list-back" data-focus="back"><span class="sm-ico">◀</span><span>もどる</span></button>
    <button type="button" class="sm-btn wl-adult" data-testid="start-adult" data-press="adult" data-focus="adult" aria-pressed="false">🔧 おとなの ボタン（けす・かきだす）</button>
  </div>
</div>
<div class="wc-scrim" hidden>
  <div class="wc-box" data-testid="start-confirm" role="dialog" aria-modal="true">
    <div class="wr-th wc-th"></div>
    <div class="wc-name"></div>
    <div class="wc-seed"></div>
    <div class="wc-text"></div>
    <div class="wc-btns">
      <button type="button" class="sm-btn" data-testid="start-confirm-no" data-press="confirm-no" data-focus="no">やめる</button>
      <button type="button" class="sm-btn wr-del" data-testid="start-confirm-yes" data-press="confirm-yes" data-focus="yes"></button>
    </div>
  </div>
</div>`,
  );
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const panel = q('[data-testid="start-list-screen"]');
  const scroll = q('.wl-scroll');
  const more = q('.wl-more');
  const title = q('[data-title]');
  const adultBtn = q('[data-testid="start-adult"]');
  const scrim = q('.wc-scrim');
  const box = q('.wc-box');
  let built = '';
  let lastFocus = '';
  let confirmShown = '';

  const updateMore = (): void => {
    more.style.visibility = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight > 8 ? 'visible' : 'hidden';
  };
  scroll.addEventListener('scroll', updateMore);
  // まどの 大きさで 行の 高さが かわる: えらんでいる 行を 見える 所に もどす
  const onResize = (): void => {
    if (!root.isConnected) {
      window.removeEventListener('resize', onResize);
      return;
    }
    scroll.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    updateMore();
  };
  window.addEventListener('resize', onResize);

  panel.addEventListener('focusin', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-focus]')?.dataset.focus;
    if (f) model().focused(f);
  });
  // 半分 見えている 行を おした とき、フォーカスで 行が ずれて べつの 行を おさないように（フォーカスは クリックの あとで 合わせる）
  panel.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('[data-press]')) e.preventDefault();
  });
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) model().press('confirm-no');
  });

  function setThumb(el: HTMLElement, url: string | undefined): void {
    const now = el.querySelector('img')?.getAttribute('src');
    if (now === (url ?? undefined)) return;
    el.innerHTML = url ? `<img src="${url}" alt="" draggable="false">` : PLACEHOLDER;
    // こわれた 絵は 代わりの 絵に
    el.querySelector('img')?.addEventListener('error', () => (el.innerHTML = PLACEHOLDER));
  }

  function focusOn(el: HTMLElement | null): void {
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
  }

  function renderList(s: StartViewState): void {
    title.textContent = s.adult ? 'おとなの ボタン' : 'どの せかいで あそぶ？';
    panel.classList.toggle('adult', s.adult);
    adultBtn.setAttribute('aria-pressed', String(s.adult));
    const key = JSON.stringify([s.worlds.map((w) => [w.saveId, w.name]), s.adult, s.rowNote]);
    if (key !== built) {
      const top = scroll.scrollTop;
      const now = Date.now();
      scroll.innerHTML = s.worlds.map((w) => rowHtml(w, s.adult, s.rowNote?.saveId === w.saveId ? NOTE_LABEL[s.rowNote.kind] : null, now)).join('');
      scroll.scrollTop = top;
      built = key;
      lastFocus = '';
    }
    for (const row of scroll.querySelectorAll<HTMLElement>('[data-row]')) {
      const id = row.dataset.row!;
      const on = id === s.selected;
      row.classList.toggle('sel', on);
      // Tab の 止まる 所は えらんでいる 行だけ
      if (!s.adult) row.tabIndex = on ? 0 : -1;
      for (const b of row.querySelectorAll<HTMLButtonElement>('button')) b.tabIndex = on ? 0 : -1;
      setThumb(row.querySelector<HTMLElement>('[data-thumb]')!, s.thumbs.get(id));
      const exp = row.querySelector<HTMLElement>('[data-press^="export:"]');
      if (exp) {
        const state = s.exports.get(id) ?? 'idle';
        exp.textContent = EXPORT_LABEL[state];
        exp.setAttribute('aria-disabled', String(state === 'busy'));
      }
    }
    if (s.confirm === 0) {
      const target = panel.querySelector<HTMLElement>(`[data-focus="${CSS.escape(s.listFocus)}"]`);
      focusOn(target);
      if (s.listFocus !== lastFocus) {
        target?.closest('[data-row]')?.scrollIntoView({ block: 'nearest' });
        scroll.querySelector('.wl-note')?.scrollIntoView({ block: 'nearest' });
        lastFocus = s.listFocus;
      }
    }
    updateMore();
  }

  function renderConfirm(s: StartViewState): void {
    const row = s.screen === 'list' && s.confirm !== 0 ? s.confirmRow : null;
    scrim.hidden = row === null;
    if (!row) {
      confirmShown = '';
      return;
    }
    const key = `${row.saveId} ${s.confirm}`;
    if (key !== confirmShown) {
      confirmShown = key;
      setThumb(box.querySelector<HTMLElement>('.wc-th')!, s.thumbs.get(row.saveId));
      box.querySelector('.wc-name')!.textContent = row.name;
      box.querySelector('.wc-seed')!.textContent = `シード ${seedText(row.seed)}`;
      box.querySelector('.wc-text')!.textContent = s.confirm === 1 ? 'この せかいを けす？' : 'ほんとうに けす？ もう もどせないよ';
      box.querySelector('[data-focus="yes"]')!.textContent = s.confirm === 1 ? '🗑 けす' : '🗑 ほんとうに けす';
      box.classList.toggle('second', s.confirm === 2);
    }
    focusOn(box.querySelector<HTMLElement>(`[data-focus="${s.confirmFocus}"]`));
  }

  return {
    render(s) {
      const wasHidden = panel.hidden;
      panel.hidden = s.screen !== 'list';
      if (wasHidden) lastFocus = '';
      if (!panel.hidden) renderList(s);
      renderConfirm(s);
    },
  };
}
