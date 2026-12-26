/**
 * KIDCTRL-1（#507）: せっていの「うごき」タブの 中身と「カメラ」タブに 足す 物、上の「1P / 2P」の 切りかえ。
 * 値は KidControlsStore に すぐ 保存する。画面の 出し入れ（タブ）は settingsPanel が する。
 */
import { MOUSE_SPEED, KID_CONTROLS_DEFAULTS, type KidControls, type KidControlsStore } from '../../input/kidControls';

type SwitchKey = Exclude<keyof KidControls, 'mouseSpeed'>;
type Who = 1 | 2;

/** スイッチの 名前と 置く タブ・ヘルプの キー（helpText.ts の UI_HELP） */
const SWITCHES = {
  alwaysRun: { tab: 'move', label: 'いつも はしる', help: 'kidAlwaysRun' },
  digNoRepress: { tab: 'move', label: 'ひびが いっぱいで こわれる', help: 'kidDigNoRepress' },
  autoJump: { tab: 'move', label: 'かべで じどう ジャンプ', help: 'kidAutoJump' },
  invertX: { tab: 'camera', label: 'ひだり・みぎ はんてん', help: 'kidInvertX' },
  invertY: { tab: 'camera', label: 'うえ・した はんてん', help: 'kidInvertY' },
  bowFirstPerson: { tab: 'camera', label: 'ゆみは めの たかさで ねらう', help: 'kidBowFirstPerson' },
  bowAutoAim: { tab: 'camera', label: 'ゆみの オートエイム', help: 'kidBowAutoAim' },
} as const satisfies Record<SwitchKey, { tab: 'move' | 'camera'; label: string; help: string }>;

export interface KidPanel {
  readonly whoRow: HTMLElement;
  readonly move: HTMLElement;
  readonly camera: HTMLElement;
  /** えらんで いる 人 */
  who(): Who;
  /** せっていを 開いた とき: 1P に もどして 描きなおす */
  reset(): void;
  resetMouseSpeed(): void;
}

function div(cls: string, html: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = cls;
  el.innerHTML = html;
  return el;
}

const switchHtml = (tab: 'move' | 'camera'): string =>
  Object.entries(SWITCHES)
    .filter(([, s]) => s.tab === tab)
    .map(
      ([k, s]) =>
        `<button type="button" class="set-text-btn kid-switch" role="switch" data-testid="kid-${k}" data-kid="${k}" data-help="ui:${s.help}" data-menu-item>` +
        `<span>${s.label}</span><span class="kid-state" aria-hidden="true"></span></button>`,
    )
    .join('');

export function createKidPanel(store: KidControlsStore, onWho: () => void): KidPanel {
  let who: Who = 1;
  const whoRow = div(
    'kid-who',
    ([1, 2] as const).map((w) => `<button type="button" class="set-tab kid-who-btn" data-testid="kid-who-${w}" data-help="ui:kidWho" data-menu-item>${w}P</button>`).join(''),
  );
  whoRow.hidden = true;
  const move = div('kid-switches', switchHtml('move'));
  const camera = div(
    'kid-camera',
    `<div class="kid-switches">${switchHtml('camera')}</div>` +
      `<h3 class="set-h">マウスの はやさ</h3>` +
      `<div class="set-slider" data-help="ui:kidMouseSpeed" data-slider-row data-menu-item tabindex="0">` +
      `<span>おそい</span>` +
      `<input type="range" min="${MOUSE_SPEED.min}" max="${MOUSE_SPEED.max}" step="${MOUSE_SPEED.step}" data-testid="mouse-speed" aria-label="マウスの はやさ">` +
      `<span>はやい</span>` +
      `<span class="set-num" data-testid="mouse-value"></span>` +
      `</div>`,
  );
  const whoButtons = [...whoRow.querySelectorAll<HTMLButtonElement>('button')];
  const switches = [move, camera].flatMap((el) => [...el.querySelectorAll<HTMLButtonElement>('[data-kid]')]);
  const mouse = camera.querySelector<HTMLInputElement>('[data-testid="mouse-speed"]')!;
  const mouseValue = camera.querySelector<HTMLElement>('[data-testid="mouse-value"]')!;

  const paint = (): void => {
    const c = store.get(who);
    whoButtons.forEach((b, i) => {
      const on = i + 1 === who;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-on', on);
    });
    for (const b of switches) {
      const on = c[b.dataset.kid as SwitchKey];
      b.setAttribute('aria-checked', String(on));
      b.querySelector('.kid-state')!.textContent = on ? 'オン' : 'オフ';
    }
    mouse.value = String(c.mouseSpeed);
    // 表示は はじめの はやさを 1.0 と した 倍率
    mouseValue.textContent = (c.mouseSpeed / KID_CONTROLS_DEFAULTS.mouseSpeed).toFixed(1);
  };
  const choose = (w: Who): void => {
    who = w;
    paint();
    onWho();
  };
  whoButtons.forEach((b, i) => b.addEventListener('click', () => choose(i === 0 ? 1 : 2)));
  for (const b of switches) {
    b.addEventListener('click', () => {
      const key = b.dataset.kid as SwitchKey;
      store.set(who, { [key]: !store.get(who)[key] });
      paint();
    });
  }
  mouse.addEventListener('input', () => {
    store.set(who, { mouseSpeed: Number(mouse.value) });
    paint();
  });

  return {
    whoRow,
    move,
    camera,
    who: () => who,
    reset: () => choose(1),
    resetMouseSpeed: () => {
      store.set(who, { mouseSpeed: KID_CONTROLS_DEFAULTS.mouseSpeed });
      paint();
    },
  };
}
