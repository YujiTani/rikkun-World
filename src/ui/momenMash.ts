/**
 * まきつき落とし（MOMEN-1 §4.12）の れんだの 絵: ジャンプの ボタン（キーは スペース・パッドは B の 丸）を ぽちぽち ＋ 丸 4 つ。
 * つかまった 人の 画面の、持ち物の列の 上。出す ときに 作って、消す ときに 外す（絵は 仮）。
 */
import { GRAB_TUNING } from '../yokai/ai/soarTuning';
import './momenMash.css';

export class MomenMashUi {
  private el: HTMLDivElement | null = null;
  private key: HTMLSpanElement | null = null;
  private dots: HTMLSpanElement[] = [];
  private shown = -1;
  private padShown = false;

  constructor(
    private readonly parent: HTMLElement,
    private readonly who: 1 | 2,
    /** パッドで 遊んで いる（ボタンの 絵を かえる） */
    private readonly pad: () => boolean,
  ) {}

  /** presses = 押した 数。null = 出さない */
  update(presses: number | null): void {
    if (presses === null) {
      this.dispose();
      return;
    }
    const pad = this.pad();
    if (!this.el) this.build();
    if (this.shown === presses && this.padShown === pad) return;
    this.shown = presses;
    this.padShown = pad;
    this.key!.textContent = pad ? 'B' : 'スペース';
    this.key!.classList.toggle('momen-mash-key-pad', pad);
    this.dots.forEach((d, i) => d.setAttribute('data-on', i < presses ? '1' : '0'));
  }

  dispose(): void {
    this.el?.remove();
    this.el = null;
    this.key = null;
    this.dots = [];
    this.shown = -1;
  }

  private build(): void {
    const el = document.createElement('div');
    el.className = `momen-mash momen-mash-p${this.who}`;
    el.setAttribute('data-testid', 'momen-mash');
    el.setAttribute('aria-label', 'ボタンを れんだして ほどく');
    const key = document.createElement('span');
    key.className = 'momen-mash-key';
    el.append(key);
    this.dots = Array.from({ length: GRAB_TUNING.mashCount }, () => {
      const dot = document.createElement('span');
      dot.className = 'momen-mash-dot';
      dot.setAttribute('data-testid', 'momen-mash-dot');
      el.append(dot);
      return dot;
    });
    this.parent.append(el);
    this.el = el;
    this.key = key;
  }
}
