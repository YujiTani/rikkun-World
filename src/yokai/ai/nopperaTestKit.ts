/**
 * NOPPERA-1（#511）の ユニットテストの 共通の 準備（テストだけが 読む）。
 * 約束は docs/tickets/NOPPERA-1-contract.md。
 */
import { expect } from 'vitest';
import type { DayPhase, Inventory, ItemId, ItemStack, PlayerCombat, TimeOfDay, Vec3, YokaiKind, YokaiTitle } from '../../contracts';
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
  /** PR3b: ふっとばしの 指定（なければ undefined = 今の 怯み） */
  knock?: { dir?: { x: number; z: number }; distance?: number };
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
    damage: (amount, by, _from, _kind, knock?: Hit['knock']) => (hits.push({ amount, by, knock }), true),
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

/** PR3b: かぜきりの ダッシュの 今の 区間（約束の 窓口 `dashInfo(id)`） */
export interface DashInfo {
  part: 'cue' | 'dash' | 'gap' | 'roll' | 'recover' | 'stop';
  /** その 区間の 何ステップ目か（1〜） */
  step: number;
  /** 何回目の ダッシュか（1〜。合図は 1） */
  dash: number;
  total: number;
  /** この 攻撃の おわりの ステップ（attackTick） */
  end: number;
}

export const dashInfo = (r: Rig, id: number): DashInfo | null => (r.m as unknown as { dashInfo?(id: number): DashInfo | null }).dashInfo?.(id) ?? null;

export const flatDist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);

export interface KazeOptions {
  seed?: number;
  title?: YokaiTitle;
  world?: ArrayVoxelWorld;
  /** 攻撃の はじめの プレイヤーまでの 距離（ブロック） */
  d?: number;
  /** 出す 向き（プレイヤーから 見た 角度。度） */
  angle?: number;
  /** true なら プレイヤーを 軸の 向きに 置きなおす（壁の 確かめ用） */
  axis?: boolean;
  /** この 回数の ダッシュに なる シードを さがす */
  dashes?: number;
  extra?: Partial<YokaiManagerOptions>;
}

/** かぜきりが 攻撃を 始めた ステップで 止め、プレイヤーを d はなして 置きなおす */
export function kazeAttack(o: KazeOptions = {}) {
  const a = ((o.angle ?? 0) * Math.PI) / 180;
  for (let seed = o.seed ?? 1; seed < (o.seed ?? 1) + 60; seed++) {
    const r = rig({ seed, world: o.world, extra: o.extra });
    const yawDeg = ((Math.atan2(-Math.cos(a), Math.sin(a)) * 180) / Math.PI + 360) % 360;
    const id = r.m.spawn(KAZEKIRI, CENTER + 12 * Math.cos(a), FEET, CENTER + 12 * Math.sin(a), { ai: true, yawDeg, title: o.title ?? 'none' });
    if (stepUntil(r, () => r.info(id).state === 'attack', 1200) < 0) throw new Error(`seed ${seed}: 攻撃を 始めない`);
    if (!dashInfo(r, id)) r.step(1); // 区間の 窓口は 攻撃を 始めた つぎの ステップまでに 出る
    const total = dashInfo(r, id)?.total;
    if (o.dashes !== undefined && total !== undefined && total !== o.dashes) continue;
    if (o.dashes !== undefined) expect(total, 'dashInfo(id).total').toBe(o.dashes);
    const from = { ...r.info(id).position };
    let ux = r.player.position.x - from.x;
    let uz = r.player.position.z - from.z;
    if (o.axis) {
      if (Math.abs(ux) >= Math.abs(uz)) uz = 0;
      else ux = 0;
    }
    const len = Math.hypot(ux, uz);
    const u = { x: ux / len, z: uz / len };
    const d = o.d ?? 7;
    r.player.position = { x: from.x + u.x * d, y: FEET, z: from.z + u.z * d };
    return { r, id, from, u, seed };
  }
  throw new Error(`${o.dashes} 回の 攻撃に なる シードが ない`);
}

export interface Row {
  t: number;
  pos: Vec3;
  yaw: number;
  info: DashInfo | null;
}

/** 攻撃の おわりまで 進め、ステップごとの 記録を 返す（rows[0] は 呼んだ ときの 状態） */
export function recordAttack(r: Rig, id: number, each?: (row: Row) => void): Row[] {
  const row = (): Row => ({ t: r.info(id).attackTick, pos: { ...r.info(id).position }, yaw: r.info(id).yawDeg, info: dashInfo(r, id) });
  const rows = [row()];
  each?.(rows[0]!);
  stepUntil(r, () => r.info(id).state !== 'attack', 600, () => {
    if (r.info(id).state !== 'attack') return;
    rows.push(row());
    each?.(rows[rows.length - 1]!);
  });
  return rows;
}

export const partRows = (rows: readonly Row[], part: DashInfo['part'], dash?: number): Row[] =>
  rows.filter((x) => x.info?.part === part && (dash === undefined || x.info.dash === dash));

/** 区間の あいだに 動いた 長さ（その 区間の ステップの 動きを 足す） */
export function pathOf(rows: readonly Row[], part: DashInfo['part'], dash?: number): number {
  let sum = 0;
  for (let i = 1; i < rows.length; i++) {
    const x = rows[i]!;
    if (x.info?.part === part && (dash === undefined || x.info.dash === dash)) sum += flatDist(x.pos, rows[i - 1]!.pos);
  }
  return sum;
}

/** 当たりを 受けない 戦いの 役（むてきと 同じ = よけた ことに なる）。calls = damage が 呼ばれた 回数 */
export function noHitCombat() {
  const box = { calls: 0 };
  const combat: PlayerCombat = {
    hp: () => 20,
    maxHp: () => 20,
    dead: () => false,
    invincibleTicks: () => 0,
    damage: () => (box.calls++, false),
    heal: () => 0,
    drainEvents: () => [],
  };
  return { box, combat };
}
