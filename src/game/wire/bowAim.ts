// KIDCTRL-1（#507）段 D2: 弓の オートエイム（camera/bowAutoAim.ts）を 1 人ぶん 本物の ゲームに つなぐ（1P は combat.ts、2P は duoPlay.ts）。
import { BowAutoAim, type BowAimInput, type BowAimTargets } from '../../camera/bowAutoAim';
import type { BowSystem, ItemId, PlayerState, Vec3, VoxelWorld, W2Settings } from '../../contracts';
import { raycastBlocks } from '../../dig/raycast';
import type { KidControls } from '../../input/kidControls';

export interface BowAimWire {
  /** 体（視点の 入力を 足した 直後の 口 aimHook に つなぐ） */
  ctl: {
    readonly state: PlayerState;
    readonly settings: { eyeHeight: number };
    aimHook: ((look: { yawDeg: number; pitchDeg: number }, manualDeg: number) => void) | null;
  };
  controls: Readonly<Pick<KidControls, 'bowAutoAim'>>;
  /** step を つつんで、はなした ステップの 矢の 向きを 差しかえる */
  tools: { step(primary: boolean, eye: Vec3, dir: Vec3, active?: boolean): void; bow(): BowSystem };
  world: VoxelWorld;
  yokai: () => { aimBoxes(): ReturnType<BowAimTargets['boxes']>; has(id: number): boolean };
  settings: W2Settings;
  held: () => ItemId | undefined;
  /** ＋の 印の 線が 通る 点を out に 入れる */
  origin: (out: Vec3) => void;
}

export function wireBowAutoAim(d: BowAimWire): void {
  const ray = { x: 0, y: 0, z: 0 };
  const aim = new BowAutoAim({
    boxes: () => d.yokai().aimBoxes(),
    alive: (id) => d.yokai().has(id),
    blocked: (from, to) => {
      ray.x = to.x - from.x;
      ray.y = to.y - from.y;
      ray.z = to.z - from.z;
      const len = Math.hypot(ray.x, ray.y, ray.z);
      if (len < 1e-6) return false;
      return raycastBlocks(d.world, from.x, from.y, from.z, ray.x / len, ray.y / len, ray.z / len, len, true) !== null;
    },
  });
  const input: BowAimInput = { enabled: false, drawing: false, manualDeg: 0, eye: { x: 0, y: 0, z: 0 }, origin: { x: 0, y: 0, z: 0 }, range: 0 };
  const straightRange = (held: ItemId | undefined): number | undefined => (held === undefined ? undefined : d.settings.bowStraightByItem[held]);
  /** 手の 弓の 射程（マス）。まっすぐな 弓は その きょり、ほかは いっぱいに 引いた 矢の 速さ² ÷ 重力 */
  const bowRange = (): number => straightRange(d.held()) ?? d.settings.bowSpeed[2] ** 2 / d.settings.arrowGravity;
  d.ctl.aimHook = (look, manualDeg) => {
    const p = d.ctl.state.position;
    input.enabled = d.controls.bowAutoAim;
    // state() は 毎回 新しい 物を 作るので 設定 ON の ときだけ 読む
    input.drawing = input.enabled && d.tools.bow().state().drawing;
    input.manualDeg = manualDeg;
    input.eye.x = p.x;
    input.eye.y = p.y + d.ctl.settings.eyeHeight;
    input.eye.z = p.z;
    if (input.enabled && input.drawing) {
      d.origin(input.origin);
      input.range = bowRange();
    }
    aim.step(input, look);
  };
  const out = { x: 0, y: 0, z: 0 };
  const step = d.tools.step.bind(d.tools);
  d.tools.step = (primary, eye, dir, active) => {
    let use = dir;
    if (!primary && d.controls.bowAutoAim) {
      const stage = d.tools.bow().pose().stage;
      const gravity = straightRange(d.held()) !== undefined ? 0 : d.settings.arrowGravity;
      if (stage > 0 && aim.arrowDir(eye, d.settings.bowSpeed[stage - 1]!, gravity, out)) use = out;
    }
    step(primary, eye, use, active);
  };
}
