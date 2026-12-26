/** LOCK-1: 「がめん」タブの 「がめんを こてい」の 行と、Esc を 押して いる あいだの 案内 */
import type { ScreenLock } from '../../input/screenLock/screenLock';
import './screenLockRow.css';

export function createScreenLockRow(screenLock: ScreenLock): HTMLElement {
  const row = document.createElement('div');
  row.className = 'lock-row';
  row.innerHTML =
    `<span class="lock-lab">がめんを こてい</span>` +
    `<button type="button" class="set-text-btn lock-btn" data-testid="screen-lock-toggle" data-help="ui:screenLock" data-menu-item></button>`;
  const button = row.querySelector('button')!;
  const paint = (): void => {
    const on = screenLock.isOn();
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'オン' : 'オフ';
  };
  button.addEventListener('click', () => screenLock.toggle());
  screenLock.onChange(paint);
  paint();
  return row;
}

export function mountScreenLockHint(screenLock: ScreenLock, parent: HTMLElement): void {
  const hint = document.createElement('div');
  hint.className = 'lock-hint';
  hint.dataset.testid = 'screen-lock-hint';
  hint.textContent = 'Esc を おしつづけると こていが とけるよ';
  hint.hidden = true;
  parent.append(hint);
  screenLock.onHold((holding) => {
    hint.hidden = !holding;
  });
}
