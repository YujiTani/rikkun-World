/**
 * 昼の 一反木綿の 頭の 上の 絵（MOMEN-1 §3.4）: ハート 3 つ と、たこの ふきだし。
 * 1 人に 1 組（2 人の ときは それぞれの 画面の 半分の 中）。世界の 場所は 毎ステップ update で 投げる。
 */
import { Vector3, type Camera } from 'three';
import { itemIconUrl } from './itemIcon';
import './momenMarks.css';

/** 画面の 矩形（2 人の ときの 区画。CSS px） */
interface MarkPane {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 出す 物（step.ts が 毎ステップ 入れる） */
export interface MomenMarkView {
  x: number;
  y: number;
  z: number;
  /** ハートを 出すか と 進みの わりあい 0〜1 */
  heartsShown: boolean;
  hearts: number;
  fill: number;
  /** この 人に たこの ふきだしを 出すか */
  bubble: boolean;
  /** 休み中の 友だちの ゲージ 0〜1（なければ 出さない）と ねむい 目（まだ 乗れない） */
  rest?: number;
  sleepy?: boolean;
}

const tmp = new Vector3();

export class MomenMarks {
  private readonly el: HTMLDivElement;
  private readonly bubble: HTMLDivElement;
  private readonly heartsEl: HTMLDivElement;
  private readonly hearts: HTMLSpanElement[] = [];
  private readonly restEl: HTMLDivElement;
  private readonly restFill: HTMLElement;
  private restShown = -1;
  private sleepy = false;
  private shown = '';
  private third = -1;
  private count = -1;
  private paneW = 0;
  private paneH = 0;
  private boxW = 0;
  private boxH = 0;
  private left = NaN;
  private top = NaN;

  constructor(parent: HTMLElement, who: 1 | 2 = 1) {
    this.el = document.createElement('div');
    this.el.className = 'momen-marks';
    this.el.setAttribute('data-testid', `momen-marks-p${who}`);
    this.bubble = document.createElement('div');
    this.bubble.className = 'momen-bubble';
    this.bubble.setAttribute('data-testid', 'momen-bubble');
    const img = document.createElement('img');
    img.alt = 'たこを あげる';
    img.src = itemIconUrl('kite');
    this.bubble.append(img);
    this.heartsEl = document.createElement('div');
    this.heartsEl.className = 'momen-hearts';
    this.heartsEl.setAttribute('data-testid', who === 1 ? 'momen-hearts' : 'momen-hearts-p2');
    for (let i = 0; i < 3; i++) {
      const h = document.createElement('span');
      h.className = 'momen-heart';
      h.setAttribute('data-testid', who === 1 ? 'momen-heart' : 'momen-heart-p2');
      this.hearts.push(h);
      this.heartsEl.append(h);
    }
    this.restEl = document.createElement('div');
    this.restEl.className = 'momen-rest';
    this.restEl.setAttribute('data-testid', who === 1 ? 'momen-rest' : 'momen-rest-p2');
    this.restEl.innerHTML = '<svg class="momen-rest__sleepy" viewBox="0 0 12 6" width="24" height="12" shape-rendering="crispEdges"><path d="M0 2h1v1h3V2h1v2H0zM7 2h1v1h3V2h1v2H7z" fill="#fff"/></svg><div class="momen-rest__bar"><i></i></div>';
    this.restFill = this.restEl.querySelector('i')!;
    this.restEl.hidden = true;
    this.el.append(this.bubble, this.heartsEl, this.restEl);
    this.el.hidden = true;
    parent.append(this.el);
  }

  hide(): void {
    this.el.hidden = true;
  }

  /** view = null で かくす。pane を 渡せば その 区画の 中だけに 出す */
  update(view: MomenMarkView | null, camera: Camera, pane?: MarkPane): void {
    if (!view || (!view.heartsShown && !view.bubble && view.rest === undefined)) {
      this.el.hidden = true;
      return;
    }
    tmp.set(view.x, view.y, view.z).project(camera);
    // ハートは 画面の 外へ 上がっても はしに のこす（たこの 高さで よろこぶ ので）。うしろと、ふきだしだけの ときは かくす
    if (tmp.z > 1 || (!view.heartsShown && (Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1))) {
      this.el.hidden = true;
      return;
    }
    const w = pane?.w ?? window.innerWidth;
    const h = pane?.h ?? window.innerHeight;
    this.el.hidden = false;
    const third = Math.floor(view.fill * 60); // 次の ハートの たまり具合（20 きざみ × 3）
    // 文字列は 毎ステップ 作らない: 出す 物の 組（4 通り）と 数で くらべる
    const shown = view.heartsShown ? (view.bubble ? 'both' : 'hearts') : view.bubble ? 'bubble' : 'rest';
    const count = view.heartsShown ? view.hearts : 0;
    const changed = shown !== this.shown || third !== this.third || count !== this.count;
    const rest = view.rest === undefined ? -1 : Math.round(Math.max(0, Math.min(1, view.rest)) * 100);
    const sleepy = view.sleepy === true;
    if (rest !== this.restShown || sleepy !== this.sleepy) {
      this.restShown = rest;
      this.sleepy = sleepy;
      this.restEl.hidden = rest < 0;
      this.restEl.toggleAttribute('data-sleepy', sleepy);
      this.restFill.style.width = `${Math.max(0, rest)}%`;
      this.boxW = 0;
    }
    if (changed) {
      this.shown = shown;
      this.third = third;
      this.count = count;
      this.bubble.hidden = !view.bubble;
      this.heartsEl.hidden = !view.heartsShown;
      for (let i = 0; i < this.hearts.length; i++) {
        this.hearts[i]!.setAttribute('data-on', i < view.hearts ? '1' : '0');
        this.hearts[i]!.style.setProperty('--fill', i === view.hearts ? `${(third - view.hearts * 20) * 5}%` : '0%');
      }
    }
    // 大きさを はかるのは 中身か 画面が かわった ときだけ（offsetWidth は レイアウトを 走らせる）
    if (changed || w !== this.paneW || h !== this.paneH || this.boxW === 0) {
      this.paneW = w;
      this.paneH = h;
      this.boxW = this.el.offsetWidth;
      this.boxH = this.el.offsetHeight;
    }
    // 画面の はしでは 中に おさめる
    const cx = ((tmp.x + 1) / 2) * w;
    const cy = ((1 - tmp.y) / 2) * h;
    const left = Math.round((pane?.x ?? 0) + Math.max(0, Math.min(w - this.boxW, cx - this.boxW / 2)));
    const top = Math.round((pane?.y ?? 0) + Math.max(0, Math.min(h - this.boxH, cy - this.boxH)));
    if (left !== this.left || top !== this.top) {
      this.left = left;
      this.top = top;
      this.el.style.transform = `translate(${left}px, ${top}px)`;
    }
  }
}
