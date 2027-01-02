import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../contracts';
import { createLiveSettings } from '../contracts';
import { ArrayVoxelWorld } from '../world/VoxelWorld';
import { AnimalManager } from './AnimalManager';

/** MOMEN-1 §4.6: 乗っている 間は にわとりは ワープして こない。その場で 待ち、降りたら 今の 決まりで 来る */
function setup(p2: Vec3 | null = null) {
  const world = new ArrayVoxelWorld({ x: 200, y: 40, z: 100 });
  for (let x = 0; x < 200; x++) for (let z = 0; z < 100; z++) world.setBlock(x, 8, z, 'grass');
  const settings = createLiveSettings();
  settings.animalAutoSpawn = false;
  const player = { position: { x: 20.5, y: 9, z: 50.5 } };
  const mate = p2 ? { position: { ...p2 } } : null;
  const aboard = { 1: false, 2: false };
  const m = new AnimalManager({
    world,
    getPlayer: () => player,
    ...(mate ? { partner: () => mate } : {}),
    deps: { seed: 7, settings, dropEgg: () => {}, addItem: () => true, carriedBefore: () => false, day: () => 0, phase: () => 'day', countryAt: () => ({ kind: 'harappa' }), riding: (who) => aboard[who] },
  });
  const id = m.spawn(20.5, 9, 52.5, { friend: true })!;
  const step = (n: number) => void Array.from({ length: n }, () => m.update());
  const one = () => m.list().find((a) => a.id === id)!;
  const warped = () => m.events().some((e) => e.type === 'warp');
  step(5);
  m.events();
  return { m, player, mate, aboard, step, one, warped };
}

describe('乗っている 間の にわとり', () => {
  it('遠くへ 飛んでも ワープせず その場で 待つ（ついてくる 時間も へらない）。降りたら ワープして 来る', () => {
    const s = setup();
    s.aboard[1] = true;
    const at = { ...s.one() };
    s.player.position.x = 80.5;
    s.player.position.y = 20;
    s.step(600);
    expect(s.warped()).toBe(false);
    expect(s.one().x).toBeCloseTo(at.x, 5);
    expect(s.one().z).toBeCloseTo(at.z, 5);
    expect(s.one().follow).toBe(at.follow);
    s.aboard[1] = false;
    s.player.position.y = 9;
    s.step(60);
    expect(s.warped()).toBe(true);
  });

  it('近い 方の 人が 乗って いなければ 今の 決まりの まま', () => {
    const s = setup({ x: 20.5, y: 9, z: 60.5 });
    s.aboard[1] = true;
    s.player.position.x = 150.5;
    s.step(400);
    expect(Math.hypot(s.one().x - s.mate!.position.x, s.one().z - s.mate!.position.z)).toBeLessThanOrEqual(3.6);
  });
});
