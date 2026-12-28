/**
 * YUKI-1（#512）PR1 の ユニットテストの 共通の 準備（テストだけが 読む）。約束は docs/tickets/YUKI-1-contract.md。
 */
import type { DamageKind, PlayerCombat, Vec3, YokaiKind, YokaiTitle } from '../../contracts';
import type { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { CENTER, FEET, rig } from './nopperaTestKit';
import type { YokaiManagerOptions } from './managerTypes';

export { CENTER, FEET, flatWorld } from './nopperaTestKit';
export const KIND = 'yuki_jijii' as const;
export const OX = 40.25;

interface Hit {
  amount: number;
  by: YokaiKind;
  kind: DamageKind | undefined;
  /** PR2: 足が おそい・こおる（`damage` の 6 つ目） */
  effect?: 'slow' | 'freeze';
}

/** ゆきおんな（PR2 で 種類に 入る までは 型を ひろげる） */
export const ONNA = 'yuki_onna' as YokaiKind;

export function yukiRig(o: { seed?: number; world?: ArrayVoxelWorld; player?: Vec3; extra?: Partial<YokaiManagerOptions> } = {}) {
  const hits: Hit[] = [];
  const combat: PlayerCombat = {
    hp: () => 20,
    maxHp: () => 20,
    dead: () => false,
    invincibleTicks: () => 0,
    // 6 つ目（effect）は PR2 で 型に 入る
    damage: ((amount: number, by: YokaiKind, _from: Vec3, kind?: DamageKind, _knock?: unknown, effect?: Hit['effect']) => (hits.push({ amount, by, kind, ...(effect ? { effect } : {}) }), true)) as PlayerCombat['damage'],
    heal: () => 0,
    drainEvents: () => [],
  };
  const r = rig({ seed: o.seed, world: o.world, player: o.player ?? { x: OX + 2, y: FEET, z: CENTER }, extra: { combat, ...o.extra } });
  // 係は プレイヤーの 足もとを update で おぼえる。1 回も 進めずに `attackNow` すると 原点の 方を 向くので、先に 1 ステップ
  r.step(1);
  const spawn = (s: { kind?: YokaiKind; ai?: boolean; title?: YokaiTitle; x?: number; z?: number } = {}): number =>
    r.m.spawn(s.kind ?? KIND, s.x ?? OX, FEET, s.z ?? CENTER, { ai: s.ai ?? false, title: s.title ?? 'none', yawDeg: 90 });
  return { ...r, hits, spawn };
}

/** 条件が 成り立つまで 1 ステップずつ 進める。かかった ステップ数。max で 成り立たなければ -1 */
export function stepUntil(r: { step: (n?: number) => void }, cond: () => boolean, max: number): number {
  for (let i = 1; i <= max; i++) {
    r.step(1);
    if (cond()) return i;
  }
  return -1;
}

export type YukiRig = ReturnType<typeof yukiRig>;
