/**
 * MOMEN-1 §3.4: 乗って いる 間の ゲージ（数字は 出さない）と、はじめの 3 回の 操作の 絵。1 人に 1 組。
 * 変わった ときだけ 書く。
 */
import type { MomenFlyHintView } from './momenRideHint';
import './momenRideHud.css';

/** 操作の 札の 字（キー か パッドの 面）: [うえ, した, おりる] */
export type RideKeyLabels = readonly [string, string, string];

const ITEM_WORD = ['うえ', 'した', 'おりる'] as const;
const ICON =
  '<svg width="44" height="40" viewBox="0 0 13 12" shape-rendering="crispEdges"><path d="M1 1h9v6h1v2h1v2h-3v-1h-2v-1H1z" fill="#335"/><path d="M2 2h7v6h1v2h-1V9H7V8H2z" fill="#fff"/><path d="M3 4h1v2H3zM6 4h1v2H6z" fill="#223"/></svg>';

export interface MomenRideHudView {
  /** 0〜1 */
  ratio: number;
  /** のこり 1 分から */
  low: boolean;
  duo: boolean;
  hint: MomenFlyHintView | null;
  labels: RideKeyLabels;
  /** 押して いる 札（うえ・した・おりる） */
  up: boolean;
  down: boolean;
  off: boolean;
}

export class MomenRideHud {
  private readonly gauge: HTMLDivElement;
  private readonly fill: HTMLElement;
  private readonly hint: HTMLDivElement;
  private readonly chips: { el: HTMLDivElement; key: HTMLElement }[] = [];
  private width = -1;

  constructor(parent: HTMLElement, who: 1 | 2) {
    this.gauge = document.createElement('div');
    this.gauge.className = `momen-gauge momen-gauge--p${who}`;
    this.gauge.setAttribute('data-testid', who === 1 ? 'momen-gauge' : 'momen-gauge-p2');
    this.gauge.innerHTML = `${ICON}<div class="momen-gauge__bar"><i data-testid="momen-gauge-fill"></i></div>`;
    this.gauge.hidden = true;
    this.fill = this.gauge.querySelector('i')!;
    this.hint = document.createElement('div');
    this.hint.className = `momen-fly momen-fly--p${who}`;
    this.hint.setAttribute('data-testid', who === 1 ? 'momen-fly-hint' : 'momen-fly-hint-p2');
    this.hint.hidden = true;
    for (const word of ITEM_WORD) {
      const el = document.createElement('div');
      el.className = 'momen-fly__chip';
      const key = document.createElement('b');
      el.append(key, word);
      this.chips.push({ el, key });
      this.hint.append(el);
    }
    parent.append(this.gauge, this.hint);
  }

  /** null で かくす */
  update(v: MomenRideHudView | null): void {
    this.set(this.gauge, 'hidden', v === null);
    this.set(this.hint, 'hidden', !v?.hint);
    if (!v) return;
    this.flag(this.gauge, 'data-duo', v.duo);
    this.flag(this.hint, 'data-duo', v.duo);
    this.flag(this.gauge, 'data-low', v.low);
    const width = Math.round(Math.max(0, Math.min(1, v.ratio)) * 1000);
    if (width !== this.width) {
      this.width = width;
      this.fill.style.width = `${width / 10}%`;
    }
    if (!v.hint) return;
    for (let i = 0; i < this.chips.length; i++) {
      const c = this.chips[i]!;
      if (c.key.textContent !== v.labels[i]) c.key.textContent = v.labels[i]!;
      this.flag(c.el, 'data-on', i === 0 ? v.up : i === 1 ? v.down : v.off);
    }
  }

  dispose(): void {
    this.gauge.remove();
    this.hint.remove();
  }

  private set(el: HTMLElement, key: 'hidden', value: boolean): void {
    if (el[key] !== value) el[key] = value;
  }

  private flag(el: HTMLElement, name: string, on: boolean): void {
    if (el.hasAttribute(name) === on) return;
    if (on) el.setAttribute(name, '1');
    else el.removeAttribute(name);
  }
}
