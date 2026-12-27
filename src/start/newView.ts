// WORLD-1 §2.3・§3.1: はじめから「あたらしい せかい」の 画面（HTML）。動きは startModel.ts。ここは 描くだけ。
import './newView.css';
import { GEN_CONFIG } from '../world/gen/config';
import type { StrengthLevel } from '../yokai/stats';
import type { StartModel, StartViewState } from './startModel';
import { KANA_KEYS, toKata } from './worldName';

const LEVELS: Record<StrengthLevel, { stars: string; label: string }> = {
  easy: { stars: '★', label: 'やさしい' },
  normal: { stars: '★★', label: 'ふつう' },
  hard: { stars: '★★★', label: 'つよい' },
};
const NOTE = 'おなじ シードでも べつの せかいが できるよ';
const WARN = 'ひらがなと カタカナで かいてね';
const DIGITS = '1234567890';

/** data-testid は start-<name>、data-press は <press> */
const key = (name: string, press: string, label: string, cls = ''): string =>
  `<button type="button" class="sm-btn sm-k ${cls}" data-testid="start-${name}" data-press="${press}">${label}</button>`;
const kanaKey = (id: string, label: string, cls = ''): string => key(`kana-${id}`, `kana-${id}`, label, cls);

export function mountNewView(model: () => StartModel, root: HTMLElement): { render(s: StartViewState): void; shake(target: 'name' | 'seed'): void } {
  root.insertAdjacentHTML(
    'beforeend',
    `<div class="sm-panel sm-new" data-testid="start-new-screen" hidden>
  <h1 class="sm-head">あたらしい せかい</h1>
  <div class="sm-line sm-l-name"><span class="sm-lab">なまえ</span>
    <input type="text" class="sm-field sm-name" data-testid="start-name" placeholder="おまかせ" aria-label="なまえ" autocomplete="off" spellcheck="false">
    <button type="button" class="sm-btn sm-dice" data-testid="start-name-random" data-press="name-random" aria-label="おまかせ"><span class="sm-ico">🎲</span></button>
  </div>
  <div class="sm-keys" data-kana>
    ${[...KANA_KEYS].map((c) => kanaKey(c, c, 'sm-chr')).join('')}
    ${kanaKey('dakuten', '゛')}${kanaKey('handakuten', '゜')}${kanaKey('ー', 'ー')}${kanaKey('back', '⌫')}
    ${kanaKey('toggle', 'カナ', 'sm-wide')}${kanaKey('small', 'ちいさく', 'sm-wide')}${kanaKey('space', 'あける', 'sm-wide')}
  </div>
  <div class="sm-keys" data-digits hidden>
    ${[...DIGITS].map((d) => key(`key-${d}`, `key-${d}`, d)).join('')}
    ${key('key-back', 'key-back', '⌫')}
  </div>
  <div class="sm-line sm-l-seed"><span class="sm-lab">シード</span>
    <button type="button" class="sm-field sm-seed" data-testid="start-seed" data-press="seed-field"></button>
    <button type="button" class="sm-btn" data-testid="start-random" data-press="random" style="min-width:172px"><span class="sm-ico">🎲</span><span>ランダム</span></button>
  </div>
  <div class="sm-note"><span>🌱</span><span data-note>${NOTE}</span></div>
  <div class="sm-line sm-l-str"><span class="sm-lab">つよさ</span>
    ${(Object.keys(LEVELS) as StrengthLevel[])
      .map((l) => `<button type="button" class="sm-btn" data-g="s" data-testid="start-strength-${l}" data-press="strength-${l}" aria-pressed="false"><span class="sm-star">${LEVELS[l].stars}</span><span>${LEVELS[l].label}</span></button>`)
      .join('')}
  </div>
  <div class="sm-actions">
    <button type="button" class="sm-btn back" data-testid="start-back" data-press="back"><span class="sm-ico">◀</span><span>もどる</span></button>
    <button type="button" class="sm-btn sm-main" data-testid="start-go" data-press="go"><span class="sm-ico">▶</span><span>スタート</span></button>
  </div>
</div>`,
  );
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const panel = q('[data-testid="start-new-screen"]');
  const name = q<HTMLInputElement>('[data-testid="start-name"]');
  const seed = q('[data-testid="start-seed"]');
  const kanaPad = q('[data-kana]');
  const digitPad = q('[data-digits]');
  const noteEl = q('[data-note]');
  const chars = [...panel.querySelectorAll<HTMLButtonElement>('.sm-chr')];
  const toggle = q('[data-testid="start-kana-toggle"]');
  let composing = false;
  let focusN = 0;
  let kana: StartViewState['kana'] = 'hira';

  name.addEventListener('compositionstart', () => (composing = true));
  name.addEventListener('compositionend', () => {
    composing = false;
    model().typed(name.value);
  });
  name.addEventListener('input', (e) => {
    if (!composing && !(e as InputEvent).isComposing) model().typed(name.value);
  });
  name.addEventListener('focus', () => model().press('name-field'));
  seed.addEventListener('focus', () => model().press('seed-field'));
  // Mac の Safari は クリックで ボタンに フォーカスが 移らない
  seed.addEventListener('click', () => seed.focus({ preventScroll: true }));
  // かなの ボタンを クリックしても なまえの まどに のこる（変換の とちゅうは 決めて もらう）
  panel.addEventListener('mousedown', (e) => {
    const b = (e.target as HTMLElement).closest('[data-press^="kana-"], [data-press="name-random"]');
    if (b && !composing) e.preventDefault();
  });

  return {
    render(s) {
      panel.hidden = s.screen !== 'new';
      if (!composing && name.value !== s.nameText) name.value = s.nameText;
      name.classList.toggle('on', s.field === 'name');
      seed.classList.toggle('on', s.field === 'seed');
      seed.textContent = s.seedText === '' ? String(GEN_CONFIG.defaultSeed) : s.seedText;
      seed.classList.toggle('ph', s.seedText === '');
      kanaPad.hidden = s.field !== 'name';
      digitPad.hidden = s.field !== 'seed';
      if (s.kana !== kana) {
        kana = s.kana;
        for (const b of chars) {
          const c = b.dataset.press!.slice('kana-'.length);
          b.textContent = kana === 'kata' ? toKata(c) : c;
        }
        toggle.textContent = kana === 'kata' ? 'かな' : 'カナ';
      }
      noteEl.textContent = s.nameNote ? WARN : NOTE;
      for (const l of Object.keys(LEVELS)) q(`[data-testid="start-strength-${l}"]`).setAttribute('aria-pressed', String(s.strength === l));
      if (!panel.hidden && s.newFocus.n !== focusN) {
        focusN = s.newFocus.n;
        (s.newFocus.target === 'name' ? name : q('[data-testid="start-go"]')).focus({ preventScroll: true });
      }
    },
    shake(target) {
      const el = target === 'name' ? name : seed;
      el.classList.remove('sm-shake');
      void el.offsetWidth;
      el.classList.add('sm-shake');
    },
  };
}
