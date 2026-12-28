import './frostEdge.css';

/**
 * こおって いる 間の 画面の ふちの 白い 霜（YUKI-1 §4.6）。中央は 透明のまま・点滅しない・動かない（「動きを 減らす」でも 同じ）。
 * 太さと こさは frostEdge.css（ふちから 画面の 1 割まで・不透明度 0.25 まで）。
 */
export class FrostEdge {
  readonly el: HTMLDivElement;

  /** who = 2: 2 人の とき 2P の 半分の ふち */
  constructor(parent: HTMLElement, private readonly who: 1 | 2 = 1) {
    this.el = document.createElement('div');
    this.el.id = who === 1 ? 'frost-edge' : 'frost-edge-p2';
    if (who === 2) this.el.className = 'frost-edge--p2';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.hidden = true;
    parent.append(this.el);
  }

  /** 2 人の あいだ だけ UI 検査の 目印を つける */
  mark(on: boolean): void {
    if (on) this.el.setAttribute('data-testid', `duo-frost-edge-p${this.who}`);
    else this.el.removeAttribute('data-testid');
  }

  set(on: boolean): void {
    this.el.hidden = !on;
  }
}
