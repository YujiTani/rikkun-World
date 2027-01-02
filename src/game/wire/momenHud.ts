/**
 * MOMEN-1 §3.4: 昼の 一反木綿の ハートと たこの 手がかりの 中身を その 人の 分だけ 作る（1P・2P 同じ）。
 * 決まりは ui/momenHint.ts、頭の 上の 絵は ui/momenMarks.ts。毎ステップ 新しい 物は 作らない。
 */
import type { ItemStack, Vec3 } from '../../contracts';
import { HOTBAR_SIZE } from '../../inventory/items';
import { GADGET_ID } from '../../content/items/gadgetTuning';
import { momenKiteHint, type MomenHintInput } from '../../ui/momenHint';
import type { MomenMarkView } from '../../ui/momenMarks';
import type { MomenMark } from '../../yokai/ai/momenFriend';
import type { Shared } from './shared';

interface MomenHudOut {
  /** 頭の 上に 出す 物（なければ null） */
  view: MomenMarkView | null;
  /** 右クリックの ヒントに たこの 絵 */
  button: boolean;
  /** 明るくする 持ち物の 列の マス（なければ null） */
  slot: number | null;
}

interface MomenHudDeps {
  who: 1 | 2;
  manager: () => { momenMark(): MomenMark | null; hasMomenFriend(who: 1 | 2): boolean } | null;
  night: () => boolean;
}

interface MomenHudInput {
  position: Vec3;
  held: string | null;
  slots: () => ReadonlyArray<ItemStack | null>;
  flying: boolean;
  /** 遊びの 画面（もちもの などを 開いて いない） */
  visible: boolean;
}

export function createMomenHud(d: MomenHudDeps) {
  const view: MomenMarkView = { x: 0, y: 0, z: 0, heartsShown: false, hearts: 0, fill: 0, bubble: false };
  const out: MomenHudOut = { view: null, button: false, slot: null };
  const ask: MomenHintInput = { dist: null, night: false, flying: false, hasFriend: false, kite: 'none' };
  return (i: MomenHudInput): MomenHudOut => {
    out.view = null;
    out.button = false;
    out.slot = null;
    const m = i.visible ? (d.manager()?.momenMark() ?? null) : null;
    if (!m) return out;
    let slot = -1;
    if (i.held !== GADGET_ID.kite) {
      const slots = i.slots();
      for (let k = 0; k < HOTBAR_SIZE && slot < 0; k++) if (slots[k]?.item === GADGET_ID.kite) slot = k;
    }
    ask.dist = Math.hypot(m.x - i.position.x, m.z - i.position.z);
    ask.night = d.night();
    ask.flying = i.flying;
    ask.hasFriend = d.manager()!.hasMomenFriend(d.who);
    ask.kite = i.held === GADGET_ID.kite ? 'hand' : slot >= 0 ? 'hotbar' : 'none';
    const h = momenKiteHint(ask);
    view.x = m.x;
    view.y = m.y;
    view.z = m.z;
    view.heartsShown = m.heartsShown;
    view.hearts = m.hearts;
    view.fill = m.fill;
    view.bubble = h.bubble;
    out.view = view;
    out.button = h.button;
    out.slot = h.slot ? slot : null;
    return out;
  };
}

/** 2P の 分（参加して いる 間 毎ステップ）。頭の 上の 絵は 区画へ、マスの 明るさは HUD へ 入れて、右クリックの ヒントに 出すかを 返す */
export function createP2MomenHud(
  shared: Pick<Shared, 'yokaiManager' | 'duoPaneFeed' | 'p2'>,
  time: { phase(): string },
  body: () => { state: { position: Vec3 } },
  ui: { hotbarHint: number | null },
) {
  const hud = createMomenHud({ who: 2, manager: () => shared.yokaiManager, night: () => time.phase() === 'night' });
  const slots = (): ReadonlyArray<ItemStack | null> => shared.p2.inventory.slots();
  const input: MomenHudInput = { position: { x: 0, y: 0, z: 0 }, held: null, slots, flying: false, visible: false };
  return (held: string | null, flying: boolean, visible: boolean): boolean => {
    input.position = body().state.position;
    input.held = held;
    input.flying = flying;
    input.visible = visible;
    const out = hud(input);
    if (shared.duoPaneFeed) shared.duoPaneFeed.momen2 = out.view;
    ui.hotbarHint = out.slot;
    return out.button;
  };
}
