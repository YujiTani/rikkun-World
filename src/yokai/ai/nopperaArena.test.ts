import { describe, expect, it } from 'vitest';
import type { PlayerCombat } from '../../contracts';
import { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { rig } from './nopperaTestKit';

/**
 * NOPPERA-1 AC29（e2e/noppera1.spec.ts）と 同じ 条件: 床 4〜44（y 8）・プレイヤー (24.5, 24.5)・出る 所 (34.5, 24.5)・向き 270・ひる。
 * CI で まわらなかった（段が approach だけ）原因は、E2E の 準備で プレイヤーが 落ちて やられて いた こと（やられた 人は 追わない）。
 */
function run(dead: boolean) {
  const world = new ArrayVoxelWorld({ x: 64, y: 32, z: 64 });
  world.fill(4, 8, 4, 44, 8, 44, 'stone');
  const combat = { hp: () => (dead ? 0 : 20), maxHp: () => 20, dead: () => dead, invincibleTicks: () => 0, damage: () => !dead, heal: () => 0, drainEvents: () => [] } as PlayerCombat;
  const r = rig({ world, player: { x: 24.5, y: 9, z: 24.5 }, phase: 'day', extra: { combat } });
  const id = r.spawn(34.5, 24.5, 9);
  const phases: string[] = [];
  for (let i = 0; i < 1200; i++) {
    r.step(1);
    const phase = r.m.circleInfo(id)!.phase;
    if (r.info(id).state !== 'attack' && phases[phases.length - 1] !== phase) phases.push(phase);
    if (r.info(id).state === 'attack') break;
  }
  return { phases, state: r.info(id).state };
}

describe('NOPPERA-1 AC29 の 場面', () => {
  it('立って いる プレイヤー: 近づく → まわる → とびこむ → 攻撃', () => {
    expect(run(false)).toEqual({ phases: ['approach', 'circle', 'pounce'], state: 'attack' });
  });
  it('やられて いる プレイヤー: 追わないので 段は はじめの まま', () => {
    expect(run(true)).toEqual({ phases: ['approach'], state: 'idle' });
  });
});
