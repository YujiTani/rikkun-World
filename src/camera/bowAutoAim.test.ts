import { describe, expect, it } from 'vitest';
import { createW2Settings, type BlockId, type Vec3, type VoxelWorld, type YokaiWorld } from '../contracts';
import { P2Camera } from '../duo/p2Camera';
import { p2CameraPose, type P2Pose } from '../duo/p2Pose';
import { ActionState } from '../input/actions';
import { KID_CONTROLS_KEY, KidControlsStore } from '../input/kidControls';
import { PlayerController } from '../player/PlayerController';
import { createBowSystem } from '../tools/bow/BowSystem';
import { UI_HELP } from '../ui/settings/helpText';
import { rayHitsBox } from './aimAssist';
import { BowAutoAim, type BowAimInput } from './bowAutoAim';

/** KIDCTRL-1（#507）段 D2: 弓の オートエイム（EC1〜EC7） */

const EYE = { x: 0.5, y: 10.62, z: 0.5 };
const DEG = Math.PI / 180;
/** ふつうの 弓の 射程（段 3 の 速さ² ÷ 重力 = 39.2 マス） */
const RANGE = createW2Settings().bowSpeed[2] ** 2 / createW2Settings().arrowGravity;

interface Box { id: number; min: Vec3; max: Vec3 }
/** 中心 (x,y,z)・はば 0.8・高さ 1.2 の 妖怪の 箱 */
const box = (id: number, x: number, y: number, z: number): Box => ({ id, min: { x: x - 0.4, y: y - 0.6, z: z - 0.4 }, max: { x: x + 0.4, y: y + 0.6, z: z + 0.4 } });
/** 目から 正面（北 = -Z）の dist マス、右へ side マス */
const at = (id: number, dist: number, side = 0, up = 0): Box => box(id, EYE.x + side, EYE.y + up, EYE.z - dist);
const center = (b: Box) => ({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 });
const move = (b: Box, dx: number, dz = 0) => {
  b.min.x += dx; b.max.x += dx; b.min.z += dz; b.max.z += dz;
};
/** 正面から 水平に deg 度 右・水平の きょり flat マス */
const side = (id: number, deg: number, flat: number, up = 0): Box => at(id, flat * Math.cos(deg * DEG), flat * Math.sin(deg * DEG), up);
/** 目から 点への 向きと look の 角度の 差（度） */
function errorDeg(look: { yawDeg: number; pitchDeg: number }, to: Vec3, from: Vec3 = EYE): number {
  const d = { x: Math.sin(look.yawDeg * DEG) * Math.cos(look.pitchDeg * DEG), y: Math.sin(look.pitchDeg * DEG), z: -Math.cos(look.yawDeg * DEG) * Math.cos(look.pitchDeg * DEG) };
  const v = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  return Math.acos(Math.min(1, (d.x * v.x + d.y * v.y + d.z * v.z) / Math.hypot(v.x, v.y, v.z))) / DEG;
}

function setup(boxes: Box[]) {
  const dead = new Set<number>();
  let wall = false;
  const aim = new BowAutoAim({
    boxes: () => boxes,
    alive: (id) => !dead.has(id) && boxes.some((b) => b.id === id),
    blocked: () => wall,
  });
  const look = { yawDeg: 0, pitchDeg: 0 };
  const input: BowAimInput = { enabled: true, drawing: true, manualDeg: 0, eye: EYE, origin: EYE, range: RANGE };
  let maxTurn = 0;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      const y = look.yawDeg;
      const p = look.pitchDeg;
      aim.step(input, look);
      maxTurn = Math.max(maxTurn, Math.abs(((look.yawDeg - y + 540) % 360) - 180), Math.abs(look.pitchDeg - p));
    }
  };
  return { aim, look, input, step, dead, setWall: (v: boolean) => (wall = v), maxTurn: () => maxTurn };
}

describe('EC1: うごかない とき', () => {
  const still = (t: ReturnType<typeof setup>) => {
    t.step(40);
    expect([t.look.yawDeg, t.look.pitchDeg]).toEqual([0, 0]);
  };
  it('OFF', () => {
    const t = setup([at(1, 8, 3)]);
    t.input.enabled = false;
    still(t);
  });
  it('引いて いない', () => {
    const t = setup([at(1, 8, 3)]);
    t.input.drawing = false;
    still(t);
  });
  it('妖怪 なし', () => still(setup([])));
  it('かべの 向こう', () => {
    const t = setup([at(1, 8, 3)]);
    t.setWall(true);
    still(t);
  });
  it('左右 71° は 合わない', () => {
    still(setup([side(1, 71, 8)]));
    still(setup([side(1, -71, 8)]));
  });
  it('射程の 外', () => still(setup([at(1, 40, 1)])));
});

describe('えらぶ はんい: 水平に 左右 70°・弓の 射程内', () => {
  const aims = (b: Box, range = RANGE) => {
    const t = setup([b]);
    t.input.range = range;
    t.step(25);
    expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(1);
  };
  it('左右 69° は 合う', () => {
    aims(side(1, 69, 8));
    aims(side(1, -69, 8));
  });
  it('上下の 角は 見ない（ピッチ 60° でも 水平が 中なら 合う）', () => {
    aims(side(1, 50, 5, 5 * Math.tan(60 * DEG)));
    aims(side(1, 0, 5, -5 * Math.tan(60 * DEG)));
  });
  it('真上は 合い、yaw は まわらない', () => {
    const t = setup([at(1, 0, 0, 8)]);
    t.step(25);
    expect(t.look.yawDeg).toBe(0);
    expect(t.look.pitchDeg).toBeCloseTo(90, 6);
  });
  it('射程の 内（39 マス）', () => aims(at(1, 39, 1)));
  it('黒龍の 弓の 射程（48 マス）', () => {
    const range = createW2Settings().bowStraightByItem.kokuryu!;
    expect(range).toBe(48);
    aims(at(1, 45, 3), range);
    const t = setup([at(1, 49, 1)]);
    t.input.range = range;
    t.step(25);
    expect([t.look.yawDeg, t.look.pitchDeg]).toEqual([0, 0]);
  });
});

describe('EC2: 25 ステップで なめらかに 合う', () => {
  it('誤差 1° 以下・1 ステップに とばない', () => {
    const b = at(1, 8, 5, 2);
    const t = setup([b]);
    t.step(1);
    expect(errorDeg(t.look, center(b))).toBeGreaterThan(20);
    t.step(24);
    expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(1);
    expect(t.maxTurn()).toBeLessThan(4);
  });
  it('360° を またいでも 近い 方へ', () => {
    const b = at(1, 8, 1);
    const t = setup([b]);
    t.look.yawDeg = 350;
    t.step(25);
    expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(1);
    expect(t.maxTurn()).toBeLessThan(2);
  });
  it('いちばん 近い 妖怪。きめたら かえない。たおれたら えらび直して また なめらかに', () => {
    const near = at(1, 6, -2);
    const far = at(2, 10, 3);
    const boxes = [far, near];
    const t = setup(boxes);
    t.step(30);
    expect(errorDeg(t.look, center(near))).toBeLessThanOrEqual(1);
    move(far, -3, 6);
    t.step(10);
    expect(errorDeg(t.look, center(near))).toBeLessThanOrEqual(1);
    move(far, 3, -6);
    t.dead.add(1);
    const before = t.look.yawDeg;
    t.step(1);
    expect(Math.abs(((t.look.yawDeg - before + 540) % 360) - 180)).toBeLessThan(2);
    t.step(29);
    expect(errorDeg(t.look, center(far))).toBeLessThanOrEqual(1);
  });
  it('射程の 1.1 倍を こえるまでは はなさない', () => {
    const b = at(1, 8, 3);
    const t = setup([b]);
    t.step(30);
    move(b, 3, -33); // 約 41.4 マス（39.2 と 43.1 の 間）
    t.step(30);
    expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(1);
  });
  it('かくれて 30 ステップ 続くまでは かえない・射程の 1.1 倍を こえたら はなす', () => {
    const b = at(1, 8, 3);
    const t = setup([b]);
    t.step(30);
    t.setWall(true);
    t.step(29);
    move(b, 1);
    t.step(1);
    expect(errorDeg(t.look, center(b))).toBeLessThan(8);
    move(b, 1);
    const held = t.look.yawDeg;
    t.step(5);
    expect(t.look.yawDeg, '30 ステップ かくれたら はなす').toBeCloseTo(held, 6);
    t.setWall(false);
    t.step(30);
    move(b, 0, -40);
    const far = t.look.yawDeg;
    t.step(5);
    expect(t.look.yawDeg).toBeCloseTo(far, 6);
  });
  it('箱が 2 つの 体は 視線に 近い 箱を 追う', () => {
    const body = at(1, 8, 2, -1.5);
    const head = at(1, 8, 0.5, 0.2);
    const t = setup([body, head]);
    t.step(30);
    expect(errorDeg(t.look, center(head))).toBeLessThanOrEqual(1);
  });
});

describe('肩の 出どころは yaw と いっしょに まわる（近い 相手でも まわりつづけない）', () => {
  for (const flat of [0.3, 0.5, 0.69, 0.9, 1.2, 1.5, 2, 2.5]) {
    it(`水平 ${flat} マス`, () => {
      for (const up of [-0.5, 0, 0.5]) {
        const b = side(1, 20, flat, up);
        const t = setup([b]);
        const origin = { x: 0, y: 0, z: 0 };
        t.input.origin = origin;
        let turned = 0;
        for (let i = 0; i < 200; i++) {
          // CameraRig の 肩と 同じ 式（目より 少し 下・右へ 0.7 × cos(pitch)）
          const s = 0.7 * Math.cos(t.look.pitchDeg * DEG);
          origin.x = EYE.x + Math.cos(t.look.yawDeg * DEG) * s;
          origin.y = EYE.y - 0.22;
          origin.z = EYE.z + Math.sin(t.look.yawDeg * DEG) * s;
          const y = t.look.yawDeg;
          t.step(1);
          if (i >= 100) turned += Math.abs(((t.look.yawDeg - y + 540) % 360) - 180);
        }
        expect(turned, `高さの差 ${up}`).toBeLessThanOrEqual(2);
      }
    });
  }
  it('追う 段で 1 ステップに 回るのは 12° まで', () => {
    const b = at(1, 8);
    const t = setup([b]);
    t.step(30);
    move(b, 8, 8); // 正面から 右 90°へ とぶ
    const y = t.look.yawDeg;
    t.step(1);
    expect(t.look.yawDeg - y).toBeCloseTo(12, 6);
  });
});

describe('2P: 本物の p2CameraPose の 肩の 点を 出どころに する', () => {
  const air = () => false;
  const feet = { x: EYE.x, y: EYE.y - 1.62, z: EYE.z };
  for (const flat of [1.5, 3, 6]) {
    it(`${flat} マス・右 60° の 相手に 25 ステップで 合う`, () => {
      const b = side(1, 60, flat);
      const t = setup([b]);
      const pose: P2Pose = { x: 0, y: 0, z: 0, yawDeg: 0, pitchDeg: 0 };
      const origin = { x: 0, y: 0, z: 0 };
      t.input.origin = origin;
      const shoulder = () => {
        p2CameraPose(feet, t.look.yawDeg, t.look.pitchDeg, 4, air, pose);
        origin.x = pose.sx!;
        origin.y = pose.sy!;
        origin.z = pose.sz!;
      };
      for (let i = 0; i < 25; i++) {
        shoulder(); // 前の ステップの 向きの 肩（本物と 同じ 1 ステップ おくれ）
        t.step(1);
      }
      shoulder();
      // 水平 1.2〜2.0 マスは 目から 肩へ 混ぜた 点から ねらう
      const w = Math.min(1, Math.max(0, (flat - 1.2) / 0.8));
      const k = w * w * (3 - 2 * w);
      const from = { x: EYE.x + (origin.x - EYE.x) * k, z: EYE.z + (origin.z - EYE.z) * k };
      const c = center(b);
      const want = Math.atan2(c.x - from.x, -(c.z - from.z)) / DEG;
      expect(Math.abs(((want - t.look.yawDeg + 540) % 360) - 180)).toBeLessThanOrEqual(2);
    });
  }
});

describe('EC3: 動く 妖怪に 付いて いく', () => {
  it('横に 3 マス/秒で 動いても 誤差 3° 以下', () => {
    const b = at(1, 6);
    const t = setup([b]);
    for (let i = 0; i < 90; i++) {
      move(b, 3 / 60);
      t.step(1);
      if (i >= 30) expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(3);
    }
  });
});

describe('EC4: 自分で 動かしたら その 引きの 間は 止まる', () => {
  it('合計 1° 以上で 止まり、次の 引きで 働く。1° 未満は 続ける', () => {
    const b = at(1, 8, 4);
    const t = setup([b]);
    t.input.manualDeg = 0.4;
    t.step(1);
    t.input.manualDeg = 0;
    t.step(2);
    const moved = t.look.yawDeg;
    expect(moved).toBeGreaterThan(0);
    t.input.manualDeg = 0.7;
    t.step(1);
    t.input.manualDeg = 0;
    const stopped = t.look.yawDeg;
    t.step(40);
    expect(t.look.yawDeg).toBe(stopped);
    expect(t.aim.arrowDir(EYE, 28, 20, { x: 0, y: 0, z: 0 })).toBe(false);
    t.input.drawing = false;
    t.step(1);
    t.input.drawing = true;
    t.step(25);
    expect(errorDeg(t.look, center(b))).toBeLessThanOrEqual(1);
  });
});

describe('EC5: 矢は 当たる（ほんものの BowSystem）', () => {
  const world = { getBlock: (): BlockId => 'air', isLoaded: () => true, isSolid: () => false } as unknown as VoxelWorld;

  function shoot(dist: number, vx: number, item: 'yumi' | 'kokuryu' = 'yumi'): boolean {
    const settings = createW2Settings();
    const b = at(1, dist, -1, -0.5);
    let hit = false;
    const yokai = {
      raycast(o: Vec3, d: Vec3, max: number) {
        const c = center(b);
        const along = (c.x - o.x) * d.x + (c.y - o.y) * d.y + (c.z - o.z) * d.z;
        if (along > max + 0.6 || !rayHitsBox(o, d, b.min, b.max) || along - 0.6 > max) return null;
        return { id: 1, kind: 'chochin', distance: Math.max(0, along - 0.4) };
      },
      damage: () => {
        hit = true;
      },
    } as unknown as YokaiWorld;
    const bow = createBowSystem({ world, yokai: () => yokai, settings, inventory: { count: () => 9, remove: () => 1, add: () => 0, canAdd: () => true }, onShot: () => {}, tick: () => 0 });
    const t = setup([b]);
    t.input.range = settings.bowStraightByItem[item] ?? RANGE;
    const dir = { x: 0, y: 0, z: -1 };
    const ctx = { item, pressed: true, held: true, eye: EYE, dir, position: { x: 0.5, y: 9, z: 0.5 }, active: true };
    const tick = () => {
      move(b, vx / 60);
      t.input.drawing = bow.state().drawing;
      t.step(1);
    };
    for (let i = 0; i < 60; i++) {
      tick();
      bow.update(ctx);
      ctx.pressed = false;
    }
    expect(bow.state().stage).toBe(3);
    tick();
    const gravity = settings.bowStraightByItem[item] !== undefined ? 0 : settings.arrowGravity;
    expect(t.aim.arrowDir(EYE, settings.bowSpeed[2], gravity, dir)).toBe(true);
    ctx.held = false;
    bow.update(ctx);
    for (let i = 0; i < 90 && !hit; i++) {
      move(b, vx / 60);
      bow.update(ctx);
    }
    return hit;
  }

  for (const dist of [6, 10, 15, 30]) {
    it(`${dist} マスの 止まって いる・横に 動く 妖怪`, () => {
      expect(shoot(dist, 0)).toBe(true);
      expect(shoot(dist, 3)).toBe(true);
    });
  }
  it('まっすぐな 弓は 重力なしで 当たる', () => {
    expect(shoot(12, 3, 'kokuryu')).toBe(true);
  });
  it('とどかない ときは まっすぐ 妖怪の 方', () => {
    const b = at(1, 15);
    const t = setup([b]);
    t.step(30);
    const out = { x: 0, y: 0, z: 0 };
    expect(t.aim.arrowDir(EYE, 12, 20, out)).toBe(true);
    expect(out.y).toBeCloseTo(0, 6);
    expect(out.z).toBeCloseTo(-1, 6);
  });
});

describe('EC6: 2P は 2P の カメラを 通る・1P とは 別', () => {
  const world = {
    size: { x: 64, y: 64, z: 64 }, isLoaded: () => true, getBlock: (): BlockId => 'air', isSolid: (_x: number, y: number) => y <= 8,
  } as unknown as VoxelWorld;
  const lock = { locked: () => true, overlayVisible: () => false, realtimeAllowed: () => true, playInputEnabled: () => true };

  it('duo.ts の 道（カメラの 向き → 体 → 差を 次の カメラへ）でも 行きすぎず 合う。1P は うごかない', () => {
    const b = box(1, 4.5, 10.62, -7.5);
    const t = setup([b]);
    let input = { dx: 0, dy: 0 };
    const make = () => new PlayerController(world, new ActionState(), { consume: () => input }, lock, () => ({ x: 0.5, y: 9, z: 0.5, yawDeg: 0, pitchDeg: 0 }));
    const c1 = make();
    const c2 = make();
    let manual = -1;
    c2.aimHook = (state, manualDeg) => {
      manual = manualDeg;
      t.input.manualDeg = manualDeg;
      t.aim.step(t.input, state);
    };
    const cam = new P2Camera();
    let pending = 0;
    let prevCam = 0;
    for (let i = 0; i < 60; i++) {
      const yaw0 = cam.step({ screenYawDeg: 0, lookDeltaDeg: pending }).camYawDeg;
      expect(yaw0, '行きすぎて ゆれない').toBeGreaterThanOrEqual(prevCam - 1e-9);
      prevCam = yaw0;
      c2.state.yawDeg = yaw0;
      c2.update(1 / 60);
      pending = ((c2.state.yawDeg - yaw0 + 540) % 360) - 180;
      c1.update(1 / 60);
    }
    expect(errorDeg(c2.state, center(b))).toBeLessThanOrEqual(1);
    expect(c1.state.yawDeg).toBe(0);
    expect(manual).toBe(0);
    input = { dx: 10, dy: 0 };
    c2.update(1 / 60);
    expect(manual).toBeCloseTo(10 * c2.settings.mouseSensitivity, 6);
  });
});

describe('EC7: 設定と ヘルプ', () => {
  it('既定 OFF・人ごとに 保存', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } as unknown as Storage;
    const a = new KidControlsStore(storage);
    expect(a.get(1).bowAutoAim).toBe(false);
    a.set(2, { bowAutoAim: true });
    expect(mem.get(KID_CONTROLS_KEY)).toContain('bowAutoAim');
    const b = new KidControlsStore(storage);
    expect([b.get(1).bowAutoAim, b.get(2).bowAutoAim]).toEqual([false, true]);
  });
  it('ヘルプの 文', () => {
    expect(UI_HELP.kidBowAutoAim).toBe('ゆみを ひくと、ちかくの ようかいを じどうで ねらうよ');
  });
});
