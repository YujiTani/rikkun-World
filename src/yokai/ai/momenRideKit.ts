/**
 * MOMEN-1 PR 3（乗る・飛ぶ・降りる）の ユニットテストの 共通の 準備（テストだけが 読む）。
 * 約束は docs/tickets/MOMEN-1-contract.md「PR 3」。つなぎ込みの かわりに、毎ステップ 人を `hold` に 置く。
 */
import type { Vec3 } from '../../contracts';
import { expect } from 'vitest';
import { CENTER, FEET, flatWorld, rig, stepUntil, type Rig } from './momenTestKit';
import type { YokaiManagerOptions } from './managerTypes';

type Who = 1 | 2;
interface RideInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  getOff: boolean;
  yawDeg: number;
}
interface RideInfo {
  id: number;
  owner: Who;
  seat: 'front' | 'back';
  stage: 'fly' | 'down' | 'auto' | 'off';
  hold: Vec3;
  yawDeg: number;
  camTurnDeg: number;
  speed: number;
  gauge: number;
}
type Mount = 'front' | 'back' | 'sleepy' | 'refuse' | 'wait' | 'none';
interface RideApi {
  momenFriend(who: Who): number | null;
  hasMomenFriend(who: Who): boolean;
  restoreMomen(data: unknown): void;
  serializeMomen(): Record<'p1' | 'p2', (Vec3 & { gauge?: number; noticed?: boolean; rides?: number }) | null> | null;
  momenBond(id: number): { pinned: boolean; friendOf: Who | null } | null;
  momenRideTarget(origin: Vec3, dir: Vec3, who: Who): number | null;
  momenMount(who: Who, origin: Vec3, dir: Vec3): Mount;
  momenRideInput(who: Who, input: RideInput): void;
  momenRide(who: Who): RideInfo | null;
  momenGauge(who: Who): number;
  setMomenGauge(who: Who, n: number): void;
  momenSaveSpot(who: Who): Vec3 | null;
}

type Keys = Partial<Omit<RideInput, 'yawDeg'>>;

interface RideSetup {
  world?: ReturnType<typeof flatWorld>;
  phase?: 'day' | 'night';
  two?: boolean;
  options?: Record<string, unknown>;
}

export function ride(o: RideSetup = {}) {
  const view = { yaw: 90 };
  const p2 = { on: o.two ?? false, targetable: true, down: false, position: { x: CENTER, y: FEET, z: CENTER + 2 } };
  const down = { 1: false, 2: false };
  const log = { riding2: [] as boolean[], mount: [] as [Who, string][], notice: [] as Who[], steps: [] as Who[], refuse: [] as Who[] };
  const extra = {
    partner: () => (p2.on ? { position: p2.position, targetable: p2.targetable, hurt: () => true, viewYawDeg: () => 90, setRiding: (on: boolean) => log.riding2.push(on) } : null),
    rideDown: (who: Who) => down[who],
    onMomenMount: (who: Who, seat: string) => log.mount.push([who, seat]),
    onMomenNotice: (who: Who) => log.notice.push(who),
    onMomenRideStep: (who: Who) => log.steps.push(who),
    onMomenRefuse: (who: Who) => log.refuse.push(who),
    ...o.options,
  } as unknown as Partial<YokaiManagerOptions>;
  const r: Rig = rig({ phase: o.phase ?? 'day', world: o.world, extra, view });
  const api = r.m as unknown as RideApi;
  const config = r.m.config as unknown as Record<string, number>;
  /** カメラの 向き（つなぎ込みと 同じ: 前の 人は ride の 向きを 書きもどす） */
  const cam = { 1: 90, 2: 90 };
  const held: Record<Who, Keys> = { 1: {}, 2: {} };
  const person = (who: Who): Vec3 => (who === 1 ? r.player.position : p2.position);
  const info = (who: Who = 1): RideInfo | null => {
    expect(api.momenRide, 'momenRide が ある').toBeDefined();
    return api.momenRide(who);
  };
  const feed = (who: Who): void => {
    const k = held[who];
    api.momenRideInput(who, { forward: false, back: false, left: false, right: false, up: false, down: false, getOff: false, ...k, yawDeg: cam[who] });
    if (k.getOff) k.getOff = false; // 押した 瞬間は 1 回
  };
  /** 入力を 入れながら n ステップ。人は hold に 置く */
  const step = (n = 1, each?: () => void): void => {
    for (let i = 0; i < n; i++) {
      for (const who of [1, 2] as const) if (info(who)) feed(who);
      r.step(1);
      for (const who of [1, 2] as const) {
        const s = info(who);
        if (!s) continue;
        Object.assign(person(who), s.hold);
        if (s.seat === 'front') cam[who] += s.camTurnDeg;
      }
      each?.();
    }
  };
  const until = (cond: () => boolean, max: number): number => {
    for (let i = 0; i <= max; i++) {
      if (cond()) return i;
      step(1);
    }
    return -1;
  };
  /** 友だちを よこ d（東）に 読みこんで 出し、見て 固定させる */
  const friend = (who: Who = 1, d = 3, record: Record<string, unknown> = {}): number => {
    const p = person(who);
    const at = { x: p.x + d, y: FEET + 1.5, z: p.z, ...record };
    r.step(20); // 止まって いる ことに してから 出す（出て すぐ 見て 固定できる）
    const other = api.serializeMomen();
    api.restoreMomen({ p1: who === 1 ? at : (other?.p1 ?? null), p2: who === 2 ? at : (other?.p2 ?? null) });
    r.step(1);
    const id = api.momenFriend(who);
    expect(id, '友だちが 出る').not.toBeNull();
    return id!;
  };
  /** 人の 目から 友だちの まん中への 線 */
  const aim = (who: Who, id: number): [Vec3, Vec3] => {
    const p = person(who);
    const e = r.info(id).position;
    const origin = { x: p.x, y: p.y + 1.6, z: p.z };
    const d = { x: e.x - origin.x, y: e.y + 0.5 - origin.y, z: e.z - origin.z };
    const len = Math.hypot(d.x, d.y, d.z);
    return [origin, { x: d.x / len, y: d.y / len, z: d.z / len }];
  };
  const mount = (who: Who, id: number): Mount => {
    expect(api.momenMount, 'momenMount が ある').toBeDefined();
    return api.momenMount(who, ...aim(who, id));
  };
  const pin = (id: number): void => {
    expect(stepUntil(r, () => api.momenBond(id)?.pinned === true, 300), '固定する').toBeGreaterThanOrEqual(0);
  };
  /** 1P が 友だちに 乗る。返り値は 友だちの id */
  const board = (record: Record<string, unknown> = {}): number => {
    const id = friend(1, 3, record);
    pin(id);
    // 乗っても 向きは 変わらない（§4.5）ので、飛ぶ テストは 友だちを カメラの 向きに そろえてから 乗る
    const ent = (r.m as unknown as { f: { ents: { id: number; yaw: number }[] } }).f.ents.find((e) => e.id === id)!;
    ent.yaw = (cam[1] * Math.PI) / 180;
    expect(mount(1, id)).toBe('front');
    step(2);
    expect(info(1)?.seat).toBe('front');
    return id;
  };
  /** 2P を うしろに 乗せる */
  const board2 = (id: number): void => {
    const s = info(1)!;
    Object.assign(p2.position, { x: s.hold.x, y: FEET, z: s.hold.z + 2 });
    expect(mount(2, id)).toBe('back');
    step(2);
  };
  const press = (who: Who, k: Keys): void => void (held[who] = { ...k });
  const friendPos = (id: number): Vec3 => ({ ...r.info(id).position });
  return { r, api, config, view, cam, p2, down, log, step, until, info, friend, aim, mount, pin, board, board2, press, person, friendPos };
}

/** 地面（足の 高さ FEET）に 立っている */
export function onGround(p: Vec3, feet = FEET): void {
  expect(p.y, '地面の 上').toBeCloseTo(feet, 1);
}

/** 表 `RIDE_TUNING`（実装前は なし） */
const files = import.meta.glob<Record<string, unknown>>('./rideTuning.ts', { eager: true });
export function tuning(): Record<string, number> {
  const t = files['./rideTuning.ts']?.RIDE_TUNING as Record<string, number> | undefined;
  expect(t, 'RIDE_TUNING が ある').toBeDefined();
  return t!;
}
export function withTuning<T>(change: Record<string, number>, f: () => T): T {
  const t = tuning();
  const was = { ...t };
  Object.assign(t, change);
  try {
    return f();
  } finally {
    Object.assign(t, was);
  }
}
