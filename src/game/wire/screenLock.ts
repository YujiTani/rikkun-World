// LOCK-1: がめんを こてい を 作る。スタートメニューより 前に 呼ぶ（メニューの 最初の クリックでも 全画面に 入る）
import { createBrowserScreenLock, type ScreenLock } from '../../input/screenLock/screenLock';
import { mountScreenLockBadge } from '../../ui/screenLockBadge';
import { mountScreenLockHint } from '../../ui/settings/screenLockRow';

export function wireScreenLock(): ScreenLock {
  const screenLock = createBrowserScreenLock();
  mountScreenLockHint(screenLock, document.body);
  mountScreenLockBadge(screenLock, document.getElementById('hud') ?? document.body);
  return screenLock;
}
