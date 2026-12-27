// START-1: スタートメニューの 画面（HTML。仕様 §3）。動きは startModel.ts。ここは 描いて、押された ものを 渡すだけ。
// 漢字は 使わない（ひらがな・カタカナ・数字・絵文字）ので ruby() は いらない。
import './startMenu.css';
import { isHeldEnter } from './startMenuPolicy';
import { WEIGHTS, type Weight } from './gfxPref';
import { mountListView } from './listView';
import { mountNewView } from './newView';
import type { StartButton, StartModel, StartViewState } from './startModel';
import { formatCount } from './worldFormat';

export interface StartMenuView {
  /** startModel の onChange から 呼ぶ（画面を 合わせる） */
  render(): void;
  /** まどを 1 回 ゆらす（入らない 字・10 けた目） */
  shake(target: 'name' | 'seed'): void;
  /** 画面を 消す（キーの 受けつけも やめる） */
  close(): void;
}

const weightMarks = (n: number): string => `<span class="sm-w">${'✦'.repeat(n)}</span>`;
/** 5 つを 1 行に 入れるので、長い 名前は 2 行に わける */
/** おもさの 名前（長い 物は ことばの 区切りで 2 行。1 行ずつ 別の span） */
const WEIGHT_LABEL: Record<Weight, readonly string[]> = { min: ['いちばん', 'かるい'], xlight: ['とても', 'かるい'], light: ['かるい'], normal: ['ふつう'], fine: ['きれい'] };
function faceImg(kind: 'girl' | 'boy'): string {
  // 公開ビルドは 相対パス（GitHub Pages）。読めないときは 絵を 消して 字だけ
  return `<img class="sm-face" src="./models/char/${kind}/face.png" alt="" onerror="this.style.display='none'">`;
}

/** 画面が 受ける キー（ほかは ブラウザに まかせる） */
const LIST_KEYS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Escape', 'Enter'];

export function mountStartMenu(model: () => StartModel, parent: HTMLElement = document.body): StartMenuView {
  const root = document.createElement('div');
  root.className = 'sm-root';
  const charRow = model().state().charRow; // ?char=block は キャラの 行を 作らない
  root.innerHTML = `
<div class="sm-panel" data-testid="start-menu">
  <h1 class="sm-title">りっくんワールド</h1>
  <button type="button" class="sm-btn sm-main sm-card" data-testid="start-continue" data-press="continue" style="margin-top:16px">
    <span class="l"><span class="sm-ico">▶</span><span class="sm-ico">🏠</span><span>つづきから</span></span>
    <span class="r" data-r></span>
  </button>
  <button type="button" class="sm-btn sm-begin" data-testid="start-new" data-press="new" style="margin-top:16px">
    <span class="sm-ico">✨</span><span>はじめから</span>
  </button>
  ${
    charRow
      ? `<div class="sm-row" style="margin-top:24px"><span class="sm-lab">キャラ</span>
    <button type="button" class="sm-btn" data-testid="start-char-girl" data-press="char-girl" aria-pressed="false" style="width:204px">${faceImg('girl')}<span>おんなのこ</span></button>
    <button type="button" class="sm-btn" data-testid="start-char-boy" data-press="char-boy" aria-pressed="false" style="width:204px">${faceImg('boy')}<span>おとこのこ</span></button>
  </div>`
      : ''
  }
  <div class="sm-row" style="margin-top:${charRow ? 16 : 24}px"><span class="sm-lab">おもさ</span>
    ${WEIGHTS.map(
      (w, i) => `<button type="button" class="sm-btn" data-g="w" data-testid="start-weight-${w}" data-press="weight-${w}" aria-pressed="false">${weightMarks(i + 1)}${WEIGHT_LABEL[w].map((t) => `<span class="sm-wl">${t}</span>`).join('')}</button>`,
    ).join('\n    ')}
  </div>
</div>`;
  const newView = mountNewView(model, root);
  const listView = mountListView(model, root);
  parent.appendChild(root);

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const p1 = q('[data-testid="start-menu"]');
  const btn = (id: string): HTMLButtonElement => q<HTMLButtonElement>(`[data-testid="${id}"]`);
  const contR = q('[data-r]');
  let lastScreen: StartViewState['screen'] | null = null;
  let lastFocus: StartViewState['focus'] | null = null;
  let closed = false;

  const setPressed = (id: string, on: boolean): void => btn(id).setAttribute('aria-pressed', String(on));

  function render(): void {
    if (closed) return;
    const s = model().state();
    p1.hidden = s.screen !== 'menu';
    const cont = btn('start-continue');
    cont.disabled = s.continue === null;
    contR.textContent = s.continue ? formatCount(s.continue.count) : '';
    contR.hidden = s.continue === null;
    const nw = btn('start-new');
    nw.classList.toggle('sm-main', s.continue === null);
    nw.classList.toggle('sm-sub', s.continue !== null);
    if (charRow) {
      setPressed('start-char-girl', s.char === 'girl');
      setPressed('start-char-boy', s.char === 'boy');
    }
    for (const w of WEIGHTS) setPressed(`start-weight-${w}`, s.weight === w);
    newView.render(s);
    listView.render(s);
    // 1 枚目の キーボードの 選択（フォーカス）。はじめから・一覧は それぞれの 画面が 合わせる
    if (s.screen !== lastScreen || s.focus !== lastFocus) {
      if (s.screen === 'menu') (s.focus === 'continue' && s.continue ? cont : nw).focus({ preventScroll: true });
      lastScreen = s.screen;
      lastFocus = s.focus;
    }
  }

  // クリック: 押せない 物（disabled）は 下の 要素に 落ちるので、場所で さがして 押した ことに する（dry）
  root.addEventListener('click', (e) => {
    const m = model();
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-press]');
    if (hit) {
      m.press(hit.dataset.press as StartButton);
      return;
    }
    for (const b of root.querySelectorAll<HTMLButtonElement>('button[disabled][data-press]')) {
      const r = b.getBoundingClientRect();
      if (r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        m.press(b.dataset.press as StartButton);
        return;
      }
    }
  });

  const onKey = (e: KeyboardEvent): void => {
    if (closed || e.ctrlKey || e.metaKey || e.altKey) return;
    // 日本語入力の 変換の とちゅうの キー（Enter・Esc・Backspace も）は 日本語入力の もの
    if (e.isComposing || e.keyCode === 229) return;
    const st = model().state();
    const el = e.target instanceof Element ? e.target : null;
    const handled = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (isHeldEnter(e.key, e.repeat)) {
      handled();
      return;
    }
    if (st.screen === 'list') {
      if (!LIST_KEYS.includes(e.key)) return;
      handled();
      model().key(e.key, e.shiftKey);
      return;
    }
    if (e.key === 'Enter') {
      handled();
      // Enter は フォーカスの ある ボタンを 押す（Tab で 移した ときも）。まどの 中は スタートへ 移るだけ
      const press = el?.closest<HTMLElement>('[data-press]')?.dataset.press as StartButton | undefined;
      if (press && press !== 'seed-field') {
        if (st.screen === 'menu' && st.checking) return; // 調べている あいだは Enter が きかない
        model().press(press);
      } else model().key(e.key);
    } else if (e.key === 'Escape') {
      handled();
      model().key(e.key);
    } else if ((/^[0-9]$/.test(e.key) || e.key === 'Backspace') && !(el instanceof HTMLInputElement)) {
      handled();
      model().key(e.key);
    }
  };
  window.addEventListener('keydown', onKey, true);

  render();
  return {
    render,
    shake: (target) => newView.shake(target),
    close() {
      closed = true;
      window.removeEventListener('keydown', onKey, true);
      root.remove();
    },
  };
}
