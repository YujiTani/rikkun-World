/**
 * NOPPERA-1（#511）の ユニットテストの 共通の 準備（テストだけが 読む）。
 * 約束は docs/tickets/NOPPERA-1-contract.md。
 */
import type { DayPhase, Inventory, ItemId, ItemStack, PlayerCombat, TimeOfDay, Vec3, YokaiKind } from '../../contracts';
import { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { YokaiManager } from './YokaiManager';
import type { YokaiManagerOptions } from './managerTypes';

export const KIND = 'noppera_tsurutsuru' as const;
/** 平らな 地面の 足の 高さ（床は y 8〜12 の 石） */
export const FEET = 13;
export const CENTER = 48.5;

const makeTime = (phase: DayPhase): TimeOfDay =>
  ({ dayTick: () => 0, day: () => 0, phase: () => phase, skyColor: () => '#000', brightness: () => 1, dollBrightness: () => 1, set: () => {}, update: () => {}, onPhaseChange: () => () => {} }) as unknown as TimeOfDay;

export function flatWorld(sizeX = 96, sizeZ = 96): ArrayVoxelWorld {
  const w = new ArrayVoxelWorld({ x: sizeX, y: 32, z: sizeZ });
  w.fill(0, 8, 0, sizeX - 1, FEET - 1, sizeZ - 1, 'stone');
  return w;
}

interface Hit {
  amount: number;
  by: YokaiKind;
}

export function rig(o: { seed?: number; world?: ArrayVoxelWorld; player?: Vec3; phase?: DayPhase; extra?: Partial<YokaiManagerOptions> } = {}) {
  const world = o.world ?? flatWorld();
  const player = { position: { ...(o.player ?? { x: CENTER, y: FEET, z: CENTER }) } };
  const hits: Hit[] = [];
  const combat: PlayerCombat = {
    hp: () => 20,
    maxHp: () => 20,
    dead: () => false,
    invincibleTicks: () => 0,
    damage: (amount, by) => (hits.push({ amount, by }), true),
    heal: () => 0,
    drainEvents: () => [],
  };
  const added: { item: ItemId; count: number }[] = [];
  const inventory = { add: (item: ItemId, count: number) => (added.push({ item, count }), 0), count: () => 0 } as unknown as Inventory;
  const scattered: ItemStack[] = [];
  const m = new YokaiManager({
    world,
    time: makeTime(o.phase ?? 'night'),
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
  const spawn = (x = CENTER + 12, z = CENTER, y = FEET): number => m.spawn(KIND, x, y, z, { ai: true, yawDeg: 270 });
  const info = (id: number) => m.list().find((e) => e.id === id)!;
  return { world, m, player, hits, added, scattered, step, spawn, info };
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

/** NOPPERA-1 PR3: のっぺら小僧 3 種 */
export const KAZEKIRI = 'noppera_kazekiri' as YokaiKind;
export const OOWARAJI = 'noppera_oowaraji' as YokaiKind;
export const NOPPERA_KINDS: readonly YokaiKind[] = [KIND, KAZEKIRI, OOWARAJI];
export const isNoppera = (k: YokaiKind): boolean => NOPPERA_KINDS.includes(k);
