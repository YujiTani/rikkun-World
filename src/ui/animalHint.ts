import type { AnimalEvent, AnimalHintKind } from '../contracts';
import { animalIconUrl } from './animalArt';
import { ANIMAL_HINT_VIEW, AnimalHintModel } from './animalHintModel';
import { heartPixels } from './heartsModel';
import { drawPixels, itemIconUrl } from './itemIcon';
import { createChip } from './theme';
import { padBindsFor } from './padSource';
import { textFor } from './padText';
import type { BindMap } from '../input/gamepad/binds';
import './animalHint.css';

/**
 * にわとり の 合図のチップ（左に `--rk-info` の帯）。DOM: `#animal-hint`（`data-hint`）。
 * つなぎ込み: `animalHint.feed(animals.events())` を 流し、毎ステップ `step()`
 */
export class AnimalHint {
  readonly el: HTMLDivElement;
  readonly model = new AnimalHintModel();
  private shownKind: string | null = null;
  private shownBinds: Readonly<BindMap> | null = null;

  /** idSuffix: 2P の 半分の 分は '-p2'（`#animal-hint-p2`）。`who` = どちらの 人の 合図を 拾うか（COOP-1 5c。出来事の `by`） */
  constructor(
    parent: HTMLElement,
    idSuffix = '',
    private readonly who: 1 | 2 = 1,
  ) {
    this.el = document.createElement('div');
    this.el.id = `animal-hint${idSuffix}`;
    this.el.setAttribute('role', 'status');
    this.el.hidden = true;
    parent.append(this.el);
  }

  show(kind: AnimalHintKind): void {
    this.model.show(kind);
    this.sync();
  }

  /** 出来事の列から 合図を 拾って 出す */
  feed(events: readonly AnimalEvent[]): void {
    this.model.feed(events, this.who);
    this.sync();
  }

  step(): void {
    this.model.step();
    this.sync();
  }

  private sync(): void {
    const k = this.model.current();
    this.el.hidden = k === null;
    const binds = k === null ? null : padBindsFor(this.who); // 持ちかえたら 出ている 合図も 書きなおす
    if (k === this.shownKind && binds === this.shownBinds) return;
    this.shownKind = k;
    this.shownBinds = binds;
    this.el.replaceChildren();
    if (k === null) return;
    this.el.dataset.hint = k;
    const view = ANIMAL_HINT_VIEW[k];
    const chip = createChip({ html: textFor(view.html, binds), tone: 'info', head: true });
    const text = chip.querySelector('.rk-chip__text')!;
    for (const a of view.art) {
      const img = document.createElement('img');
      img.className = 'rk-chip__art rk-art';
      img.alt = '';
      if (a === 'heart') {
        const c = document.createElement('canvas');
        drawPixels(c, heartPixels('full'));
        img.src = c.toDataURL();
      } else if (a === 'chicken' || a === 'chickenRibbon' || a === 'sun' || a === 'chick' || a === 'zzz' || a === 'hourglass' || a === 'hand') {
        img.src = animalIconUrl(a);
      } else {
        img.src = itemIconUrl(a);
      }
      chip.insertBefore(img, text);
    }
    this.el.append(chip);
  }
}
