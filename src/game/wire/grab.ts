/**
 * まきつき落とし（MOMEN-1 §4.12）の つなぎ込み（1P・2P で 1 つずつ）: れんだと 止める ボタン・体を 置く・カメラの ひき・れんだの 絵。
 * 決まりは yokai/ai/grabControls.ts（純粋な 部品）と grabber.ts。
 */
import type { Action, ActionState } from '../../input/actions';
import { MomenMashUi } from '../../ui/momenMash';
import type { Shared } from './shared';
import { ridingNow } from './momenRidePorts';
import type { Vec3 } from '../../contracts';
import { createGrabControl, newGrabControlOut } from '../../yokai/ai/grabControls';
import type { GrabInfo, GrabStage } from '../../yokai/ai/grabber';

/** つかまって いる 間だけ 止める 行動（ジャンプ・たたく・右クリックは 部品が 決める） */
const HELD_BLOCK: readonly Action[] = ['drop', 'dropStack', 'run'];

interface GrabWireDeps {
  who: 1 | 2;
  actions: Pick<ActionState, 'isDown' | 'block'>;
  manager: () => { grabInfo(): GrabInfo | null; grabPress(who: 1 | 2): void } | null;
  /** もちものなどの 画面が 開いて いる */
  screenOpen: () => boolean;
  body: () => { position: Vec3; velocity: Vec3; onGround: boolean };
  /** つかまった ステップに 1 回（いすを 立つ・だっこを おろす・たこを おろす） */
  onCatch: () => void;
  ui: MomenMashUi;
}

export function createGrabWire(d: GrabWireDeps) {
  const control = createGrabControl();
  const input = { stage: null as GrabStage | null, jump: false, primary: false, secondary: false, screenOpen: false };
  const out = newGrabControlOut();
  let held = false;
  let extra = 0;
  const mine = (): GrabInfo | null => {
    const g = d.manager()?.grabInfo() ?? null;
    return g?.who === d.who ? g : null;
  };
  return {
    held: (): boolean => held,
    /** カメラの 距離に 足す 分 */
    cameraExtra: (): number => extra,
    /** 毎ステップ、入力を 読む 前に */
    input(): void {
      const g = mine();
      input.stage = g?.stage ?? null;
      input.jump = d.actions.isDown('jump');
      input.primary = d.actions.isDown('primary');
      input.secondary = d.actions.isDown('secondary');
      input.screenOpen = d.screenOpen();
      control.step(input, out);
      if (out.press) d.manager()?.grabPress(d.who);
      d.actions.block('jump', input.jump && !out.jump);
      d.actions.block('primary', input.primary && !out.primary);
      d.actions.block('secondary', input.secondary && !out.secondary);
      for (const a of HELD_BLOCK) d.actions.block(a, g !== null);
      extra = out.cameraExtra;
    },
    /** 妖怪の 更新と 体の 更新の あとに: つかまって いれば 体を 置く */
    place(): void {
      const g = mine();
      if (g) {
        if (!held) d.onCatch();
        const b = d.body();
        b.position.x = g.hold.x;
        b.position.y = g.hold.y;
        b.position.z = g.hold.z;
        b.velocity.x = b.velocity.y = b.velocity.z = 0;
        b.onGround = g.stage === 'land';
      }
      held = g !== null;
      d.ui.update(g && (g.stage === 'wrap' || g.stage === 'lift' || g.stage === 'top') ? g.presses : null);
    },
    /** 2P が やめた */
    dispose(): void {
      for (const a of ['jump', 'primary', 'secondary', ...HELD_BLOCK] as const) d.actions.block(a, false);
      d.ui.dispose();
    },
  };
}

export type GrabWire = ReturnType<typeof createGrabWire>;

// ---------------------------------------------------------------- 1P・2P の 組み立て

/** まきつきを 始めて・つかまえて よい 人か を 見る 体と 画面 */
interface Standing {
  onRope(): boolean;
  readonly motion: { hoverY: number | null };
}

const standing = (body: Standing, screenOpen: boolean, down: boolean): boolean => !screenOpen && !down && !body.onRope() && body.motion.hoverY === null;

/** まきつける 人か。乗って いる 人は つかまない（MOMEN-1 §4.6。乗る 前に 始まった 急降下も） */
export function grabAllowedFor(
  who: 1 | 2,
  d: { shared: Pick<Shared, 'yokaiManager' | 'gashaCarried'>; body: Standing; down: () => boolean },
  screenOpen: () => boolean,
): boolean {
  return standing(d.body, screenOpen(), d.down()) && !d.shared.gashaCarried(who) && !ridingNow(d.shared.yokaiManager, who);
}

interface PersonDeps {
  shared: Pick<Shared, 'yokaiManager' | 'shop' | 'gashaCarried' | 'grabAllowed'>;
  actions: GrabWireDeps['actions'];
  body: Standing & { state: ReturnType<GrabWireDeps['body']> };
  screenOpen: () => boolean;
  down: () => boolean;
  onCatch: () => void;
}

/** 2P の 組み立て（参加する たびに 1 つ） */
export function createP2Grab(d: {
  shared: PersonDeps['shared'] & Pick<Shared, 'p2House'>;
  actions: PersonDeps['actions'];
  body: PersonDeps['body'];
  invOpen: () => boolean;
  down: () => boolean;
  animals: { carrying(who: 2): unknown; dropCarried(at: Vec3, who: 2): unknown };
  gadgets: { stand(): void; kite: { onHeld(item: null): void } };
}): GrabWire {
  return createPersonGrab(2, {
    shared: d.shared,
    actions: d.actions,
    body: d.body,
    screenOpen: () => d.invOpen() || d.shared.p2House.panelOpen(),
    down: d.down,
    onCatch: () => {
      d.gadgets.stand();
      const p = d.body.state.position;
      if (d.animals.carrying(2) !== null) d.animals.dropCarried({ x: p.x, y: p.y, z: p.z }, 2);
      d.gadgets.kite.onHeld(null);
    },
  });
}

export function createPersonGrab(who: 1 | 2, d: PersonDeps): GrabWire {
  const screenOpen = (): boolean => d.screenOpen() || d.shared.shop.openBy(who);
  d.shared.grabAllowed[who] = () => grabAllowedFor(who, d, screenOpen);
  return createGrabWire({
    who,
    actions: d.actions,
    manager: () => d.shared.yokaiManager,
    screenOpen,
    body: () => d.body.state,
    onCatch: d.onCatch,
    ui: new MomenMashUi(document.getElementById('hud')!, who),
  });
}
