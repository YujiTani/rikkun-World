// WORLD-1 §2.5: 保存の お知らせ（画面の 上の まん中。右に「ファイルに かきだす」）。
import { SaveNoticeModel, type NoticeKind } from './saveNoticeModel';
import './saveNotice.css';

const TEXT = {
  fail: '⚠️ ほぞん できなかったよ。おとなの ひとを よんでね',
  space: '⚠️ ほぞんする ばしょが すくなく なって きたよ。おとなの ひとを よんでね',
} satisfies Record<NoticeKind, string>;

export function createSaveNotice(parent: HTMLElement, o: { sound: () => void; onExport: (() => void) | null }) {
  const model = new SaveNoticeModel(o.sound);
  const box = document.createElement('div');
  box.className = 'save-notice';
  box.dataset.testid = 'save-notice';
  box.hidden = true;
  const text = document.createElement('span');
  text.className = 'save-notice-text';
  box.appendChild(text);
  if (o.onExport) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'save-notice-export';
    b.dataset.testid = 'save-notice-export';
    b.textContent = 'ファイルに かきだす';
    b.addEventListener('click', (e) => {
      e.stopPropagation(); // あそびは 始めない
      b.blur(); // フォーカスを のこさない（歩く キーが すぐ きく）
      o.onExport?.();
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); // ボタンを 押す キーだけ ゲームに わたさない
    });
    box.appendChild(b);
  }
  parent.appendChild(box);
  let shown: NoticeKind | null = null;
  return {
    update(failed: boolean, lowSpace: boolean, guide: boolean): void {
      model.setFailed(failed);
      model.setLowSpace(lowSpace);
      const k = model.view(guide);
      if (k === shown) return;
      shown = k;
      box.hidden = k === null;
      if (k !== null) text.textContent = TEXT[k];
    },
    step: (): void => model.step(),
  };
}
