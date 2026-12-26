/**
 * LOCK-1: こてい中だと 分かる アイコン。
 * data-state="locked"（固定中で 全画面）= とじた 錠だけ / "waiting"（ON だが 全画面が とけた）= あいた 錠と 短い 字。OFF は かくす。
 * 状態が かわった ときだけ 描きなおす（毎フレームの 処理は しない）。
 */
import type { ScreenLock } from '../input/screenLock/screenLock';
import { drawPixels } from './itemIcon';
import { lockIconPixels, type LockIconState } from './screenLockIcon';
import './screenLockBadge.css';

function iconUrl(state: LockIconState): string {
  const c = document.createElement('canvas');
  drawPixels(c, lockIconPixels(state));
  return c.toDataURL();
}

export function mountScreenLockBadge(screenLock: ScreenLock, parent: HTMLElement): void {
  const el = document.createElement('div');
  el.id = 'screen-lock-badge';
  el.dataset.testid = 'screen-lock-badge';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'がめん こてい中');
  const img = document.createElement('img');
  img.alt = '';
  const text = document.createElement('span');
  text.className = 'lock-badge-text';
  text.textContent = 'クリックで ぜんがめん';
  el.append(img, text);
  parent.append(el);

  const urls: Record<LockIconState, string> = { locked: iconUrl('locked'), waiting: iconUrl('waiting') };
  const paint = (): void => {
    const state: LockIconState = screenLock.isFullscreen() ? 'locked' : 'waiting';
    el.hidden = !screenLock.isOn();
    el.dataset.state = state;
    img.src = urls[state];
    text.hidden = state === 'locked';
  };
  screenLock.onChange(paint);
  screenLock.onFullscreenChange(paint);
  paint();
}
