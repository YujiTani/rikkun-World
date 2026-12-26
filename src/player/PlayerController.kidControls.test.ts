import { describe, expect, it } from 'vitest';
import type { BlockId, LockStatus, VoxelWorld } from '../contracts';
import { routeAttackInput } from '../combat/parry';
import { ActionState, type Action } from '../input/actions';
import { CombinedLook } from '../input/gamepad/combinedLook';
import { AlwaysLook, GamepadReader } from '../input/gamepad/reader';
import { fakePad } from '../input/gamepad/testPad';
import { KID_CONTROLS_DEFAULTS } from '../input/kidControls';
import { PlayerController } from './PlayerController';

/**
 * KIDCTRL-1（#507）: いつも はしる・じどう ジャンプ・はんてん。AC1・AC2・AC3・AC5・AC6・AC9。
 * つなぎ目: `PlayerController.controls`（既定 = KID_CONTROLS_DEFAULTS）。
 */

/** y<=8 は 石の 床（上面 y=9） */
class FakeWorld implements VoxelWorld {
  readonly size = { x: 64, y: 64, z: 64 };
  private readonly blocks = new Map<string, BlockId>();
  isLoaded(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < 64 && z < 64;
  }
  loadedBounds() {
    return { x0: 0, z0: 0, x1: 64, z1: 64 };
  }
  getBlock(x: number, y: number, z: number): BlockId | 'outside' {
    if (x < 0 || y < 0 || z < 0 || x >= 64 || y >= 64 || z >= 64) return 'outside';
    return this.blocks.get(`${x},${y},${z}`) ?? (y <= 8 ? 'stone' : 'air');
  }
  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    this.blocks.set(`${x},${y},${z}`, id);
    return true;
  }
  isSolid(x: number, y: number, z: number): boolean {
    const b = this.getBlock(x, y, z);
    return b !== 'outside' && b !== 'air' && b !== 'water' && b !== 'rope';
  }
}

function rig() {
  const world = new FakeWorld();
  const actions = new ActionState();
  const mouse = new AlwaysLook();
  const pad = new AlwaysLook();
  const look = new CombinedLook(mouse, pad);
  const lock: LockStatus = { locked: () => true, overlayVisible: () => false, realtimeAllowed: () => true, playInputEnabled: () => true };
  const player = new PlayerController(world, actions, look, lock, () => ({ x: 20.5, y: 9, z: 20.5, yawDeg: 90, pitchDeg: 0 }));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      player.update(1 / 60);
      actions.endFrame();
    }
  };
  step(2);
  const press = (...a: Action[]) => a.forEach((x) => actions.press(x));
  const release = (...a: Action[]) => a.forEach((x) => actions.release(x));
  const set = (c: Partial<typeof KID_CONTROLS_DEFAULTS>) => {
    player.controls = { ...KID_CONTROLS_DEFAULTS, ...c };
  };
  return { world, actions, mouse, pad, player, step, press, release, set };
}

/** 前へ 60 ステップ 進んだ きょり */
function walk(o: { alwaysRun: boolean; run: boolean }): { dist: number; running: boolean } {
  const r = rig();
  r.set({ alwaysRun: o.alwaysRun });
  const x0 = r.player.state.position.x;
  r.press('moveForward');
  if (o.run) r.press('run');
  r.step(60);
  return { dist: r.player.state.position.x - x0, running: r.player.state.running };
}

describe('AC1: 既定', () => {
  it('controls を つながなくても 既定', () => {
    expect(rig().player.controls).toEqual(KID_CONTROLS_DEFAULTS);
  });
});

describe('AC2: いつも はしる', () => {
  it('ON: run なしで OFF の 1.3 倍 以上。run を 押すと 歩く はやさ', () => {
    const off = walk({ alwaysRun: false, run: false });
    const on = walk({ alwaysRun: true, run: false });
    const onRun = walk({ alwaysRun: true, run: true });
    expect(on.dist).toBeGreaterThanOrEqual(off.dist * 1.3);
    expect(on.running).toBe(true);
    expect(onRun.dist).toBeCloseTo(off.dist, 6);
    expect(onRun.running).toBe(false);
  });
  it('ためわざ中（noRun）は ON でも 歩く。止まって いれば running で ない', () => {
    const r = rig();
    r.set({ alwaysRun: true });
    r.step(2);
    expect(r.player.state.running).toBe(false);
    r.player.motion.noRun = true;
    r.press('moveForward');
    r.step(30);
    expect(r.player.state.running).toBe(false);
  });
  it('ロープの 上では run（おりる）の 読み方は かわらない。走らない', () => {
    const r = rig();
    r.set({ alwaysRun: true });
    for (let y = 9; y <= 20; y++) r.world.setBlock(20, y, 20, 'rope');
    r.player.set({ position: { x: 20.5, y: 14, z: 20.5 }, velocity: { x: 0, y: 0, z: 0 } });
    r.step(10);
    expect(r.player.state.position.y, 'run を 押さなければ とまる').toBeCloseTo(14, 3);
    r.press('run');
    r.step(10);
    expect(r.player.state.position.y, 'run で おりる').toBeLessThan(14);
    expect(r.player.state.running).toBe(false);
  });
});

describe('AC3: run と いっしょに 使う わざは そのまま', () => {
  it('ON でも run の Action を 作らない: run＋primary は パリィ、primary だけは ふつう', () => {
    const route = (r: ReturnType<typeof rig>) =>
      routeAttackInput({ item: 'katana', run: r.actions.isHeld('run'), pressed: r.actions.wasPressed('primary'), held: r.actions.isHeld('primary') });
    const r = rig();
    r.set({ alwaysRun: true });
    r.press('moveForward');
    r.step(5);
    r.press('primary');
    expect(route(r)).toBe('normal');
    r.release('primary');
    r.step(1);
    r.press('run', 'primary');
    expect(route(r)).toBe('parry');
  });
});

describe('AC5: じどう ジャンプ', () => {
  const climb = (autoJump: boolean): number => {
    const r = rig();
    r.set({ autoJump });
    for (let z = 15; z <= 25; z++) r.world.setBlock(23, 9, z, 'stone');
    r.press('moveForward');
    let top = r.player.state.position.y;
    for (let i = 0; i < 90; i++) {
      r.step(1);
      top = Math.max(top, r.player.state.position.y);
    }
    return top;
  };
  it('OFF は 1 段の かべで y が 上がらない。ON は 今どおり 上がる', () => {
    expect(climb(true)).toBeGreaterThan(9.9);
    expect(climb(false)).toBeCloseTo(9, 6);
  });
});

/** 向きの かわった 量（-180〜180） */
const turned = (from: number, to: number) => ((to - from + 540) % 360) - 180;

describe('AC6: はんてん', () => {
  const byMouse = (c: { invertX?: boolean; invertY?: boolean }) => {
    const r = rig();
    r.set(c);
    const { yawDeg, pitchDeg } = r.player.state;
    r.mouse.push(100, 50);
    r.step(1);
    return { yaw: turned(yawDeg, r.player.state.yawDeg), pitch: r.player.state.pitchDeg - pitchDeg };
  };
  it('マウス: 左右・上下は 別々に 逆', () => {
    const off = byMouse({});
    expect(off.yaw).toBeGreaterThan(0);
    expect(off.pitch).toBeLessThan(0);
    const x = byMouse({ invertX: true });
    expect(x.yaw).toBeCloseTo(-off.yaw, 6);
    expect(x.pitch).toBeCloseTo(off.pitch, 6);
    const y = byMouse({ invertY: true });
    expect(y.yaw).toBeCloseTo(off.yaw, 6);
    expect(y.pitch).toBeCloseTo(-off.pitch, 6);
  });

  it('右スティック: 同じように 逆', () => {
    const byStick = (c: { invertX?: boolean; invertY?: boolean }) => {
      const r = rig();
      r.set(c);
      const reader = new GamepadReader(r.actions, r.pad, null);
      reader.getPads = () => [fakePad(0, { axes: [0, 0, 1, 1] })];
      const { yawDeg, pitchDeg } = r.player.state;
      reader.poll(0);
      r.step(1);
      return { yaw: turned(yawDeg, r.player.state.yawDeg), pitch: r.player.state.pitchDeg - pitchDeg };
    };
    const off = byStick({});
    const on = byStick({ invertX: true, invertY: true });
    expect(off.yaw).toBeGreaterThan(0);
    expect(off.pitch).toBeLessThan(0);
    expect(on.yaw).toBeCloseTo(-off.yaw, 6);
    expect(on.pitch).toBeCloseTo(-off.pitch, 6);
  });

  it('AC9: べつの 人の 体には うつらない', () => {
    const a = rig();
    const b = rig();
    b.set({ invertX: true });
    for (const r of [a, b]) {
      r.mouse.push(100, 0);
      r.step(1);
    }
    expect(turned(90, a.player.state.yawDeg)).toBeGreaterThan(0);
    expect(turned(90, b.player.state.yawDeg)).toBeLessThan(0);
  });
});
