/**
 * NOPPERA-1 PR3b の ユニットの 共通の 準備（テストだけが 読む）: じっさいの PlayerController と PlayerCombatImpl を game/step.ts と 同じ 順で 回す。
 */
import type { LockStatus, Vec3 } from '../contracts';
import { ActionState } from '../input/actions';
import { InventoryImpl } from '../inventory/Inventory';
import { PlayerController } from '../player/PlayerController';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { PlayerCombatImpl, type CombatDeps } from './PlayerCombat';

export interface Knock {
  dir?: { x: number; z: number };
  distance?: number;
}
export interface KnockState {
  phase: 'none' | 'fly' | 'fall' | 'down' | 'getup';
  left: number;
}

export const FEET = 9;
export const START = { x: 16.5, y: FEET, z: 16.5 };

export function flat(): ArrayVoxelWorld {
  const w = new ArrayVoxelWorld({ x: 40, y: 32, z: 40 });
  w.fill(0, 0, 0, 39, FEET - 1, 39, 'stone');
  return w;
}

export function rig(o: { world?: ArrayVoxelWorld; at?: Vec3; inventory?: InventoryImpl; yokai?: unknown; noMoveInput?: (c: PlayerCombatImpl) => boolean; /** player.set を 本物の controller.set に する（onGround を 決め直す） */ realSet?: boolean; deps?: Partial<CombatDeps> & Record<string, unknown> } = {}) {
  const world = o.world ?? flat();
  const actions = new ActionState();
  const lock = { playInputEnabled: () => true, overlayVisible: () => false } as unknown as LockStatus;
  const controller = new PlayerController(world, actions, { consume: () => ({ dx: 0, dy: 0 }) }, lock, () => ({ ...START, yawDeg: 0, pitchDeg: 0 }));
  const st = controller.state;
  Object.assign(st.position, o.at ?? START);
  const combat = new PlayerCombatImpl({
    world,
    player: {
      get: () => st,
      set: (v) => {
        if (o.realSet) return controller.set(v);
        if (v.position) Object.assign(st.position, v.position);
        if (v.velocity) Object.assign(st.velocity, v.velocity);
        if (v.yawDeg !== undefined) st.yawDeg = v.yawDeg;
        if (v.pitchDeg !== undefined) st.pitchDeg = v.pitchDeg;
      },
    },
    inventory: o.inventory ?? new InventoryImpl(),
    yokai: () => (o.yokai ?? { list: () => [], raycast: () => null, damage: () => {}, occupies: () => false, drainEvents: () => [] }) as never,
    spawn: () => ({ ...START, yawDeg: 0, pitchDeg: 0 }),
    ...o.deps,
  });
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      controller.motion.noMoveInput = o.noMoveInput ? o.noMoveInput(combat) : combat.flinchTicks() > 0; // 既定は game/step.ts（1P）と 同じ
      controller.update(1 / 60);
      combat.update();
      actions.endFrame();
    }
  };
  const extra = combat as unknown as { knockState?(): KnockState; knockedDown?(): boolean };
  const state = (): KnockState => extra.knockState?.() ?? { phase: 'none', left: 0 };
  const hit = (knock: Knock | undefined = {}, from: Vec3 = { x: st.position.x - 1, y: st.position.y, z: st.position.z }, amount = 1): boolean =>
    (combat.damage as unknown as (...a: unknown[]) => boolean).call(combat, amount, 'karakasa', from, 'normal', knock);
  /** むてきの 確かめ: ほかの 妖怪の 攻撃（指定なし） */
  const poke = (): boolean => combat.damage(1, 'chochin', { x: st.position.x, y: st.position.y, z: st.position.z - 1 });
  const land = () => step(20);
  if (st.position.y === FEET) land();
  return { world, lock, actions, controller, st, combat, step, state, hit, poke, extra };
}

