/**
 * まきつき落とし（MOMEN-1 §4.12）の れんだの 絵: ジャンプの ボタン（キーは スペース・パッドは 割り当ての ボタン名）を ぽちぽち ＋ 丸 4 つ。
 * つかまった 人の 画面の、持ち物の列の 上。出す ときに 作って、消す ときに 外す（絵は 仮）。
 */
import { GRAB_TUNING } from '../yokai/ai/soarTuning';
import './momenMash.css';
import { padBindsFor } from './padSource';
import { padLabel } from './padText';

export class MomenMashUi {
  private el: HTMLDivElement | null = null;
  private key: HTMLSpanElement | null = null;
  private readonly dots: HTMLSpanElement[] = [];
  private shown = -1;
  private labelShown = '';

  constructor(
    private readonly parent: HTMLElement,
    private readonly who: 1 | 2,
  ) {}

  /** presses = 押した 数。null = 出さない（絵は 1 回 作って 使い回す） */
  update(presses: number | null): void {
    if (presses === null) {
      if (this.shown >= 0) this.el?.remove();
      this.shown = -1;
      return;
    }
    const binds = padBindsFor(this.who);
    const label = binds ? padLabel(binds, 'jump') : 'スペース';
    const el = this.el ?? this.build();
    if (this.shown < 0) this.parent.append(el);
    else if (this.shown === presses && this.labelShown === label) return;
    this.shown = presses;
    this.labelShown = label;
    this.key!.textContent = label;
    this.key!.classList.toggle('momen-mash-key-pad', binds !== null);
    for (let i = 0; i < this.dots.length; i++) this.dots[i]!.setAttribute('data-on', i < presses ? '1' : '0');
  }

  dispose(): void {
    this.el?.remove();
    this.shown = -1;
  }

  private build(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `momen-mash momen-mash-p${this.who}`;
    el.setAttribute('data-testid', 'momen-mash');
    el.setAttribute('aria-label', 'ボタンを れんだして ほどく');
    const key = document.createElement('span');
    key.className = 'momen-mash-key';
    el.append(key);
    for (let i = 0; i < GRAB_TUNING.mashCount; i++) {
      const dot = document.createElement('span');
      dot.className = 'momen-mash-dot';
      dot.setAttribute('data-testid', 'momen-mash-dot');
      el.append(dot);
      this.dots.push(dot);
    }
    this.el = el;
    this.key = key;
    return el;
  }
}
