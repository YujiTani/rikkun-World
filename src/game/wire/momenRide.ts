/**
 * 一反木綿に 乗る（MOMEN-1 §4.5〜§4.9）の つなぎ込み（1P・2P で 1 つずつ）: 入力を 読んで 止める・体を 置く・カメラ・
 * すわる 絵・ゲージと 操作の 絵・「乗る」の 手がかり。決まりは yokai/ai/momenRide.ts と ui/momenRideHint.ts。
 */
import type { Scene } from 'three';
import type { Vec3 } from '../../contracts';
import type { ActionState } from '../../input/actions';
import { lookDirection } from '../../dig/raycast';
import { facesForAction } from '../../input/gamepad/rebind';
import { TEXT } from '../../ui/settings/padBadge';
import { SitRider } from '../../char/sitRider';
import type { CharKind } from '../../char';
import type { Lighting } from '../../sky/lighting';
import { MomenRideHud, type MomenRideHudView, type RideKeyLabels } from '../../ui/momenRideHud';
import { momenFlyHint, momenRideHint, type MomenRideHintView } from '../../ui/momenRideHint';
import { RIDE_TUNING as R } from '../../yokai/ai/rideTuning';
import { createRideCamera, hopAt, newRideInput, readRideInput, RIDE_BLOCKED } from '../../yokai/ai/rideControls';
import type { MomenMarkView } from '../../ui/momenMarks';
import type { YokaiManager } from '../../yokai/ai/YokaiManager';
import type { Shared } from './shared';
import { charBasePath } from './player';

/** この 角度（度）より 大きい 差は カメラに 足さない（1 ステップの A・D は 1.5 度。時間切れで さがす 間は 見まわせる） */
const YAW_FOLLOW_MAX = 2;

interface RideBody {
  position: Vec3;
  velocity: Vec3;
  onGround: boolean;
  yawDeg: number;
  pitchDeg: number;
  facingDeg: number;
}

interface RideWireDeps {
  who: 1 | 2;
  actions: Pick<ActionState, 'isDown' | 'wasPressed' | 'block'>;
  manager: () => YokaiManager | null;
  body: () => RideBody;
  /** ねらいの 線が 出る 肩の 点を out に */
  aimOrigin: (out: Vec3) => void;
  /** 遊びの 画面で 入力が きく */
  playing: () => boolean;
  /** だっこ中（右クリックは そちらが 先） */
  carrying: () => boolean;
  /** 乗った ステップ（たこを おろす） */
  onMount: () => void;
  /** すわる 絵の キャラ（null = 箱の 体。絵を 出さず 体も かくさない） */
  kind: () => CharKind | null;
  basePath: (kind: CharKind) => string;
  scene: Scene;
  lighting: Lighting;
  hud: HTMLElement;
  duo: () => boolean;
  device: () => 'key' | 'pad';
  /** パッドの 面の 字 [うえ, した, おりる] */
  padLabels: () => RideKeyLabels;
  /** 立って いる 体を かくす／もどす */
  setHidden: (on: boolean) => void;
  /** カメラの 向きを 度 だけ 回す */
  turnCamera: (deg: number) => void;
  /** 落ちた 高さを 数えなおす（とびおりる 見た目で 落下ダメージを 受けない。§4.7） */
  resetFall: () => void;
}

const KEY_LABELS: RideKeyLabels = ['スペース', 'シフト', 'みぎクリック'];

/** すわる 絵の キャラ（箱の 体の ときは null） */
export const rideKind = (kind: CharKind | 'block', blockDollOnly: boolean): CharKind | null => (blockDollOnly || kind === 'block' ? null : kind);

/** うえ・した・おりる の パッドの 面の 字（今の わりあて） */
export function ridePadLabels(binds: Parameters<typeof facesForAction>[0]): RideKeyLabels {
  const label = (a: 'jump' | 'run' | 'secondary'): string => {
    const face = facesForAction(binds, a)[0];
    return (face && TEXT[face]) || '';
  };
  return [label('jump'), label('run'), label('secondary')];
}

export function createRideWire(d: RideWireDeps) {
  const keys = newRideInput();
  const camera = createRideCamera();
  const rider = new SitRider(d.scene, d.lighting, d.basePath);
  const ui = new MomenRideHud(d.hud, d.who);
  const view: MomenRideHudView = { ratio: 0, low: false, duo: false, hint: null, labels: KEY_LABELS, up: false, down: false, off: false };
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  const dir: Vec3 = { x: 0, y: 0, z: 0 };
  let blockedAll = false;
  let blockedSecondary = false;
  /** 右クリックを はなすまで ゲームに わたさない（乗る・ことわる・降りた あと） */
  let holdSecondary = false;
  let shown = false;
  let hidden = false;
  /** 乗って からの ステップと、とびのる 前の 足もと */
  let since = 0;
  const from: Vec3 = { x: 0, y: 0, z: 0 };
  /** 降りる とび（見た目）: すわって いた 所 → 着く 所。t < 0 は とんで いない */
  const seat: Vec3 = { x: 0, y: 0, z: 0 };
  const land: Vec3 = { x: 0, y: 0, z: 0 };
  let hopT = -1;
  let hopDelay = 0;
  /** 休み中の 友だちの 頭の 上の ゲージ */
  const rest: MomenMarkView = { x: 0, y: 0, z: 0, heartsShown: false, hearts: 0, fill: 0, bubble: false, rest: 0, sleepy: false };
  let resting = false;
  const MOVE = ['moveForward', 'moveBack', 'moveLeft', 'moveRight', 'jump'] as const;
  let fedYaw = 0;
  let extra = 0;
  let hint: MomenRideHintView | null = null;
  /** 毎ステップ 作らない ための 入れ物 */
  const hintView: MomenRideHintView = { show: false, strong: false, icon: 'ride', button: 'mouse' };
  const hintIn = { pinned: true, aimed: false, dist: 0, gauge: 0, minGauge: 0, pad: false };
  const flyIn: Parameters<typeof momenFlyHint>[0] = { seat: 'front', rides: 0, step: 0, pad: false };
  /** パッドの 面の 字（乗る たびに 作りなおす） */
  let padLabels: RideKeyLabels | null = null;

  const riding = (): boolean => {
    const info = d.manager()?.momenRide(d.who);
    return !!info && info.stage !== 'off';
  };
  const aim = (): void => {
    const b = d.body();
    d.aimOrigin(origin);
    lookDirection(b.yawDeg, b.pitchDeg, dir);
  };
  const unblock = (): void => {
    if (blockedAll) for (const a of RIDE_BLOCKED) d.actions.block(a, false);
    else if (blockedSecondary) d.actions.block('secondary', false);
    blockedAll = blockedSecondary = false;
  };
  const mount = (): void => {
    const m = d.manager();
    if (!m || riding() || !d.playing() || d.carrying() || !d.actions.wasPressed('secondary')) return;
    aim();
    const p = d.body().position;
    from.x = p.x;
    from.y = p.y;
    from.z = p.z;
    const res = m.momenMount(d.who, origin, dir);
    if (res === 'none') return;
    holdSecondary = true;
    if (res === 'front' || res === 'back') {
      keys.getOff = false;
      since = 0;
      hopT = -1;
      d.onMount();
    }
  };
  /** 降りる とびを 1 ステップ（歩こうと したら すぐ 着く） */
  const hopDown = (): void => {
    const b = d.body();
    let stop = !d.playing();
    for (const a of MOVE) stop ||= d.actions.isDown(a);
    const k = stop ? 1 : Math.max(0, Math.min(1, (++hopT - hopDelay) / R.farewellSlide));
    hopAt(seat, land, k, R.hopOffHeight, b.position);
    b.velocity.x = b.velocity.z = 0;
    b.velocity.y = k > 0 && k < 1 ? (k < 0.5 ? R.upSpeed : -R.downSpeed) : 0;
    b.onGround = k <= 0 || k >= 1;
    d.resetFall();
    if (k >= 1) hopT = -1;
  };
  const updateHint = (): void => {
    hint = null;
    resting = false;
    const m = d.manager();
    if (!m) return;
    const kind = d.kind();
    if (kind !== null && (m.momenFriend(1) !== null || m.momenFriend(2) !== null)) rider.preload(kind);
    if (shown || !d.playing()) return;
    aim();
    const h = m.momenRideHintState(d.who, origin, dir);
    if (h.near) {
      const gauge = m.momenGauge(d.who);
      resting = true;
      rest.x = h.x;
      rest.y = h.y;
      rest.z = h.z;
      rest.rest = gauge / m.config.momenGaugeSteps;
      rest.sleepy = gauge < m.config.momenRideMinSteps;
    }
    if (!h.pinned) return;
    hintIn.aimed = h.aimed;
    hintIn.dist = h.dist;
    hintIn.gauge = m.momenGauge(d.who);
    hintIn.minGauge = m.config.momenRideMinSteps;
    hintIn.pad = d.device() === 'pad';
    hint = momenRideHint(hintIn, hintView);
  };

  return {
    riding,
    /** 乗って いる か、降りる ぴょん の とちゅう */
    aboard: (): boolean => riding() || hopT >= 0,
    /** カメラの 距離に 足す 分（`base` = 乗って いない ときの 距離） */
    cameraExtra: (base: number): number => (extra = camera.step(riding(), base)),
    hint: (): MomenRideHintView | null => hint,
    /** 頭の 上の 絵: 昼の 子の ハート・たこが なければ、休み中の 友だちの ゲージ */
    marks: (view: MomenMarkView | null): MomenMarkView | null => (resting && !view?.heartsShown && !view?.bubble ? rest : view),
    /** 毎ステップ、入力を 読む 物より 前 */
    input(): void {
      unblock(); // 前の ステップに 止めた 分を もどして から 読む
      const down = d.actions.isDown('secondary');
      if (holdSecondary && !down) holdSecondary = false;
      if (riding()) readRideInput(d.actions, 0, keys);
      else if (!holdSecondary) mount();
      if (riding()) {
        for (const a of RIDE_BLOCKED) d.actions.block(a, true);
        blockedAll = true;
      } else if (holdSecondary) {
        d.actions.block('secondary', true);
        blockedSecondary = true;
      }
    },
    /** 向きが 決まった あと・妖怪の 更新の 前に */
    feed(): void {
      if (!riding() || !d.playing()) return;
      keys.yawDeg = fedYaw = d.body().yawDeg;
      d.manager()!.momenRideInput(d.who, keys);
    },
    /** 妖怪の 更新と 体の 更新の あとに */
    place(): void {
      const m = d.manager();
      const info = m?.momenRide(d.who) ?? null;
      const on = info !== null && info.stage !== 'off';
      since = on ? since + 1 : 0;
      if (!on) padLabels = null;
      // とびのる とちゅう（見た目だけ。乗る・飛ぶの 決まりは もう はじまって いる）
      const k = on ? Math.max(0, Math.min(1, (since - R.mountHopFrom) / R.mountHopSteps)) : 1;
      if (info && on) {
        const b = d.body();
        const h = info.hold;
        hopAt(from, h, k, R.mountHopHeight, b.position);
        if (k >= 1) Object.assign(b.position, h);
        b.velocity.x = b.velocity.y = b.velocity.z = 0;
        b.onGround = k <= 0 || k >= 1;
        Object.assign(seat, h);
        b.facingDeg = ((info.yawDeg % 360) + 360) % 360;
        const turn = ((((info.yawDeg - fedYaw) % 360) + 540) % 360) - 180;
        if (info.seat === 'front' && turn !== 0 && Math.abs(turn) <= YAW_FOLLOW_MAX) d.turnCamera(turn);
      } else if (info) {
        // 降りた ステップ: 着く 所は info.hold。見た目は 布が どく 間に ぴょんと とびおりる
        Object.assign(land, info.hold);
        hopDelay = R.farewellWait + (info.seat === 'back' ? R.farewellBackDelay : 0);
        hopT = 0;
      }
      if (!on && hopT >= 0) hopDown();
      if (on !== shown) {
        shown = on;
        if (!on) holdSecondary = true;
      }
      const kind = d.kind();
      const seated = on && k >= 1 && kind !== null;
      if (seated !== hidden) {
        hidden = seated;
        d.setHidden(seated);
      }
      if (seated && m!.momenSit(d.who, rider.pose)) rider.show(kind!, info!.seat);
      else rider.hide();
      updateHint();
      if (!on) {
        ui.update(null);
        return;
      }
      const pad = d.device() === 'pad';
      const flight = m!.momenFlight(d.who);
      view.ratio = info!.gauge / m!.config.momenGaugeSteps;
      view.low = info!.gauge <= m!.config.momenNoticeSteps;
      view.duo = d.duo();
      flyIn.seat = info!.seat;
      flyIn.rides = flight.rides;
      flyIn.step = flight.steps;
      flyIn.pad = pad;
      view.hint = momenFlyHint(flyIn);
      view.labels = pad ? (padLabels ??= d.padLabels()) : KEY_LABELS;
      view.up = d.actions.isDown('jump');
      view.down = d.actions.isDown('run');
      view.off = info!.stage === 'down';
      ui.update(view);
    },
    /** いまの 足す 分（place の あと） */
    extra: (): number => extra,
    /** 2P が やめた */
    dispose(): void {
      unblock();
      if (hidden) d.setHidden(false);
      rider.dispose();
      ui.dispose();
    },
  };
}

export type RideWire = ReturnType<typeof createRideWire>;

// ---------------------------------------------------------------- 乗れる 人か

interface RiderDeps {
  shared: Pick<Shared, 'yokaiManager' | 'shop' | 'gashaCarried' | 'rideWho' | 'vendors'>;
  body: { onRope(): boolean; readonly motion: { hoverY: number | null }; readonly state: { onGround: boolean } };
  screenOpen: () => boolean;
  down: () => boolean;
  knocked: () => boolean;
  carrying: () => boolean;
  sitting: () => boolean;
}

/** §4.5 の 乗る 条件（ゲージ・場所の 広さは 妖怪の 側が 見る）を マネージャへ わたす 口に 登録する */
export function registerRider(who: 1 | 2, d: RiderDeps): void {
  d.shared.rideWho[who] = {
    allowed: () =>
      d.body.state.onGround &&
      !d.body.onRope() &&
      d.body.motion.hoverY === null &&
      !d.screenOpen() &&
      !d.shared.shop.openBy(who) &&
      !d.down() &&
      !d.knocked() &&
      !d.carrying() &&
      !d.sitting() &&
      !(d.shared.vendors?.ofuda.state(who).charging ?? false) &&
      d.shared.yokaiManager?.grabInfo()?.who !== who &&
      !d.shared.gashaCarried(who),
    down: d.down,
  };
}

// ---------------------------------------------------------------- 2P の 組み立て

interface P2RideDeps {
  c: {
    deps: {
      shared: RiderDeps['shared'] & Pick<Shared, 'p2House' | 'p2' | 'duoJoined'>;
      game: { scene: Scene };
      lighting: Lighting;
      animals: { carrying(who: 2): unknown };
      gamepadApi: { router: { keyboardOwner(): 1 | 2; reader2: { getBinds(): Parameters<typeof facesForAction>[0] } } };
    };
    actions: RideWireDeps['actions'];
    lock: { playInputEnabled(): boolean };
    invOpen: () => boolean;
    shoulder2: (out: Vec3) => void;
    kind: () => CharKind | null;
    setSeated: (on: boolean) => void;
    lookBy: (deg: number) => void;
  };
  ctl: RiderDeps['body'] & { readonly state: RideBody; set(v: { yawDeg: number }): void };
  down: () => boolean;
  knocked: () => boolean;
  resetFall: () => void;
  gadgets: { seat: { sitting(): unknown }; kite: { onHeld(item: null): void } };
}

/** 参加する たびに 1 つ */
export function createP2Ride({ c, ctl, down, knocked, resetFall, gadgets }: P2RideDeps): RideWire {
  const { shared, game, lighting, animals, gamepadApi } = c.deps;
  const carrying = (): boolean => animals.carrying(2) !== null;
  registerRider(2, {
    shared,
    body: ctl,
    screenOpen: () => c.invOpen() || shared.p2House.panelOpen(),
    down,
    knocked,
    carrying,
    sitting: () => gadgets.seat.sitting() !== null,
  });
  return createRideWire({
    who: 2,
    actions: c.actions,
    manager: () => shared.yokaiManager,
    body: () => ctl.state,
    aimOrigin: c.shoulder2,
    playing: () => c.lock.playInputEnabled(),
    carrying,
    onMount: () => gadgets.kite.onHeld(null),
    kind: c.kind,
    basePath: charBasePath,
    scene: game.scene,
    lighting,
    hud: document.getElementById('hud')!,
    duo: () => true,
    device: () => (gamepadApi.router.keyboardOwner() === 2 ? 'key' : 'pad'),
    padLabels: () => ridePadLabels(gamepadApi.router.reader2.getBinds()),
    setHidden: c.setSeated,
    resetFall,
    // 2P の 向きは 毎ステップ カメラから もどされる ので、カメラと 体の 両方を 回す
    turnCamera: (deg) => {
      c.lookBy(deg);
      ctl.set({ yawDeg: ctl.state.yawDeg + deg });
    },
  });
}
