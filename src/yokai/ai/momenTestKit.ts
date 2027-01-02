/**
 * MOMEN-1（#513）の ユニットテストの 共通の 準備（テストだけが 読む）。
 * 約束は docs/tickets/MOMEN-1-contract.md。世界の 高さは 64（高さ 12 を 飛ぶので、nopperaTestKit の 32 では せまい）。
 */
import type { DayPhase, Inventory, ItemStack, PlayerCombat, TimeOfDay, Vec3, YokaiKind, YokaiTitle } from '../../contracts';
import { expect } from 'vitest';
import { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { YokaiManager } from './YokaiManager';
import type { YokaiManagerOptions } from './managerTypes';
import * as soarTuning from './soarTuning';
import { SOAR_TUNING } from './soarTuning';

export const KIND = 'ittan_momen' as const;
/** 平らな 地面の 足の 高さ（床は y 8〜12 の 石） */
export const FEET = 13;
export const CENTER = 48.5;
/** 仕様 §6 の「歩く」（ブロック/秒） */
export const WALK = 4.0;
/** 影が 出てから 歩き始めるまでの おくれ（ステップ。仕様 §4.3 の 0.2 秒） */
export const REACT_STEPS = 12;

export function flatWorld(sizeX = 96, sizeZ = 96): ArrayVoxelWorld {
  const w = new ArrayVoxelWorld({ x: sizeX, y: 64, z: sizeZ });
  w.fill(0, 8, 0, sizeX - 1, FEET - 1, sizeZ - 1, 'stone');
  return w;
}

interface Hit {
  amount: number;
  by: YokaiKind;
}

export function rig(o: { seed?: number; world?: ArrayVoxelWorld; player?: Vec3; phase?: DayPhase; extra?: Partial<YokaiManagerOptions>; view?: { yaw: number } } = {}) {
  const world = o.world ?? flatWorld();
  const player = { position: { ...(o.player ?? { x: CENTER, y: FEET, z: CENTER }) } };
  /** 1P が 受けた 当たり（0 の ダメージは 数えない） */
  const hits: Hit[] = [];
  const clock: { phase: DayPhase } = { phase: o.phase ?? 'night' };
  const time = { dayTick: () => 0, day: () => 0, phase: () => clock.phase, skyColor: () => '#000', brightness: () => 1, dollBrightness: () => 1, set: () => {}, update: () => {}, onPhaseChange: () => () => {} } as unknown as TimeOfDay;
  // MOMEN-1 PR5: setGrabbed・grabLand は まきつきの 窓口（本物は PlayerCombatImpl）
  const combat: PlayerCombat & { setGrabbed(on: boolean): void; grabLand(amount: number, by: YokaiKind): number } = {
    setGrabbed: () => {},
    grabLand: (amount, by) => {
      if (amount > 0) hits.push({ amount, by });
      return amount;
    },
    hp: () => 20,
    maxHp: () => 20,
    dead: () => false,
    invincibleTicks: () => 0,
    damage: (amount, by) => {
      if (amount > 0) hits.push({ amount, by });
      return amount > 0;
    },
    heal: () => 0,
    drainEvents: () => [],
  };
  // PR 2: 見て いる 向き（度。0 = 北・90 = 東）。o.view の 時だけ（まきつきの テストは 今のまま）
  const view = o.view;
  if (view) Object.assign(combat, { viewYawDeg: () => view.yaw });
  const inventory = { add: () => 0, count: () => 0 } as unknown as Inventory;
  const scattered: ItemStack[] = [];
  const m = new YokaiManager({
    world,
    time,
    getPlayer: () => player,
    combat,
    inventory,
    seed: o.seed ?? 1,
    drops: { scatter: (_p: Vec3, stacks: ItemStack[]) => (scattered.push(...stacks), 0) },
    ...o.extra,
  });
  m.config.yokaiAutoSpawn = false;
  m.config.yokaiWander = false;
  const step = (n = 1): void => {
    for (let i = 0; i < n; i++) m.update(1 / 60);
  };
  /** よこ d（プレイヤーの 東）・高さ h（地面の 足の 高さから）に 出す */
  const spawn = (d = 8, h = 12, opts: { ai?: boolean; title?: YokaiTitle; m?: number } = {}): number =>
    m.spawn(KIND, player.position.x + d, FEET + h, player.position.z, { ai: true, yawDeg: 270, ...opts });
  const info = (id: number) => m.list().find((e) => e.id === id)!;
  const soar = (id: number) => m.soarInfo(id);
  const phase = (id: number) => m.soarInfo(id)?.phase ?? null;
  return { world, m, player, hits, clock, scattered, step, spawn, info, soar, phase };
}

export type Rig = ReturnType<typeof rig>;

/** 条件が 成り立つまで 1 ステップずつ 進める。かかった ステップ数。max で 成り立たなければ -1 */
export function stepUntil(r: Rig, cond: () => boolean, max: number, each?: () => void): number {
  for (let i = 1; i <= max; i++) {
    r.step(1);
    each?.();
    if (cond()) return i;
  }
  return -1;
}

export const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** よこ d・高さ 12 に 出して、すぐ 合図を 始めさせる */
export function attackFrom(r: Rig, d: number, title: YokaiTitle = 'none'): number {
  const id = r.spawn(d, SOAR_TUNING.circleHeight, { title });
  r.step(1);
  expect(r.m.attackNow(id), '合図を 始められる').not.toBeNull();
  return id;
}
export function until(r: Rig, id: number, phase: string, max = 900): void {
  if (r.phase(id) === phase) return;
  expect(stepUntil(r, () => r.phase(id) === phase, max), `${phase} に なる`).toBeGreaterThan(0);
}
/** ブロックの 写し（こわれて いないかを くらべる） */
export function blocks(r: Rig): string {
  const out: string[] = [];
  for (let y = 8; y < 30; y++) for (let x = 30; x < 70; x++) for (let z = 38; z < 60; z++) out.push(String(r.world.getBlock(x, y, z)));
  return out.join(',');
}

/** 段階 1（昼）の 調整表 `MOMEN_DAY`（docs/tickets/MOMEN-1-contract.md）。実装前は undefined */
export interface MomenDayTuning {
  intervalSteps: number;
  chance: number;
  minDist: number;
  maxDist: number;
  height: number;
  bob: number;
  speed: number;
  fleeDistance: number;
  changeSteps: number;
  lonelyRange: number;
  lonelySteps: number;
}
export const momenDay = (): MomenDayTuning | undefined => (soarTuning as unknown as { MOMEN_DAY?: MomenDayTuning }).MOMEN_DAY;

/** 昼の くじの 数を 一時的に 書きかえて f を 回す */
export function withDay<T>(change: Partial<MomenDayTuning>, f: () => T): T {
  const day = momenDay();
  expect(day, '昼の 調整表 MOMEN_DAY が ある').toBeDefined();
  const was = { ...day! };
  Object.assign(day!, change);
  try {
    return f();
  } finally {
    Object.assign(day!, was);
  }
}
