/**
 * 追いかけ方の「動きの記録」（#529 段階 0）。追いかけ方を 共通の 部品と 表に 分けても、1 ステップも 変わらない ことを 見る。
 * 毎ステップの 位置・向き・状態・わざ・攻撃の 始まりを ハッシュに まとめ、30 ステップごとの 位置と いっしょに 記録する。
 * 記録は __fixtures__/approach-golden.json。わざと 動きを 変える ときだけ `npx vitest run approachGolden -u` で 作りなおす。
 */
import { describe, expect, it } from 'vitest';
import type { Vec3, YokaiKind } from '../../contracts';
import type { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { CENTER, FEET, flatWorld, rig } from './nopperaTestKit';
import type { YokaiPartner } from './target';

const KINDS: readonly YokaiKind[] = ['karakasa', 'chochin', 'nurikabe', 'rokurokubi', 'yuki_jijii', 'yuki_onna', 'noppera_tsurutsuru', 'noppera_kazekiri', 'noppera_oowaraji'];
const RETREATERS: readonly YokaiKind[] = ['chochin', 'rokurokubi', 'yuki_onna'];
const SEEDS = [1, 7] as const;
const STEPS = 900;
const SAMPLE = 30;

/** 妖怪の 出る 所（= CENTER）から d ブロック・angle 度の 所 */
const at = (d: number, angle = 0, y = FEET): Vec3 => ({ x: CENTER + d * Math.cos((angle * Math.PI) / 180), y, z: CENTER + d * Math.sin((angle * Math.PI) / 180) });

interface Scene {
  name: string;
  build?: (w: ArrayVoxelWorld) => void;
  player: (t: number) => Vec3;
  partner?: (t: number) => Vec3;
  wander?: boolean;
}

const SCENES: readonly Scene[] = [
  { name: 'near', player: () => at(2) },
  { name: 'far', player: () => at(13, 30) },
  {
    name: 'inOutSide',
    player: (t) => (t < 300 ? at(14 - (13 * t) / 300) : t < 600 ? at(1 + (13 * (t - 300)) / 300) : at(6, ((t - 600) * 360) / 300)),
  },
  {
    name: 'wall',
    build: (w) => w.fill(CENTER + 2.5, FEET, CENTER - 4.5, CENTER + 2.5, FEET + 3, CENTER + 3.5, 'stone'),
    player: (t) => ({ x: CENTER + 6, y: FEET, z: CENTER + 9 * Math.sin(t / 90) }),
  },
  {
    name: 'height',
    build: (w) => w.fill(CENTER + 3.5, FEET, CENTER - 2.5, CENTER + 7.5, FEET + 1, CENTER + 2.5, 'stone'),
    player: (t) => (t % 450 < 150 ? at(9) : t % 450 < 300 ? at(5, 0, FEET + 2) : at(4, 0, FEET + 6)),
  },
  {
    name: 'lose',
    build: (w) => w.fill(CENTER + 8.5, FEET, CENTER - 12.5, CENTER + 8.5, FEET + 4, CENTER + 12.5, 'stone'),
    player: (t) => (t < 200 ? at(6) : t < 400 ? at(40, 90) : t < 550 ? at(6, 20) : at(11)),
  },
  {
    name: 'cornered',
    build: (w) => {
      w.fill(CENTER - 3.5, FEET, CENTER - 3.5, CENTER - 1.5, FEET + 3, CENTER + 3.5, 'stone');
      w.fill(CENTER - 1.5, FEET, CENTER - 3.5, CENTER + 5.5, FEET + 3, CENTER - 1.5, 'stone');
      w.fill(CENTER - 1.5, FEET, CENTER + 1.5, CENTER + 5.5, FEET + 3, CENTER + 3.5, 'stone');
    },
    player: (t) => at(2.6 + 1.4 * Math.sin(t / 70)),
  },
  { name: 'two', player: (t) => at(6 + 4.5 * Math.sin(t / 80)), partner: (t) => at(7 - 5 * Math.sin(t / 110), 150) },
  { name: 'wander', wander: true, player: (t) => (t < 450 ? at(35, 45) : at(8, 45)) },
];

interface Stats {
  attacks: number;
  retreat: number;
  search: number;
}

function record(kind: YokaiKind, scene: Scene, seed: number, stats: Stats): object {
  const world = flatWorld();
  scene.build?.(world);
  const mate = scene.partner ? { position: scene.partner(0), targetable: true, hurt: () => true } satisfies YokaiPartner : null;
  const r = rig({ seed, world, player: scene.player(0), extra: mate ? { partner: () => mate } : {} });
  r.m.config.yokaiWander = scene.wander ?? false;
  const id = r.m.spawn(kind, CENTER, FEET, CENTER, { ai: true, yawDeg: 90 });
  let hash = 0x811c9dc5;
  const add = (s: string): void => {
    for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 0x01000193) >>> 0;
  };
  const samples: string[] = [];
  const starts: number[] = [];
  for (let t = 1; t <= STEPS; t++) {
    r.player.position = scene.player(t);
    if (mate) mate.position = scene.partner!(t);
    r.step(1);
    for (const ev of r.m.takeHookEvents()) {
      if (ev.type !== 'attackStart') continue;
      starts.push(t);
      stats.attacks++;
    }
    const e = r.info(id);
    if (e.state === 'retreat') stats.retreat++;
    if (e.state === 'search') stats.search++;
    const p = e.position;
    const row = `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)},${e.yawDeg.toFixed(4)},${e.state},${r.m.moveInfo(id)?.move ?? '-'}`;
    add(`${row};${starts.length};${r.hits.length}|`);
    if (t % SAMPLE === 0) samples.push(row);
  }
  return { hash: hash.toString(16), starts, hits: r.hits.length, samples };
}

describe('追いかけ方の 動きの 記録（#529）', () => {
  it('9 種 × 場面 × 種 2 つ の 動きが 記録の とおり', async () => {
    const out: Record<string, object> = {};
    for (const kind of KINDS) {
      const stats: Stats = { attacks: 0, retreat: 0, search: 0 };
      for (const scene of SCENES) for (const seed of SEEDS) out[`${kind}/${scene.name}/${seed}`] = record(kind, scene, seed, stats);
      // 空の 記録で ない こと
      expect(stats.attacks, `${kind} 攻撃`).toBeGreaterThan(0);
      expect(stats.search, `${kind} 見失う`).toBeGreaterThan(0);
      if (RETREATERS.includes(kind)) expect(stats.retreat, `${kind} 下がる`).toBeGreaterThan(0);
    }
    await expect(`${JSON.stringify(out, null, 1)}\n`).toMatchFileSnapshot('__fixtures__/approach-golden.json');
  }, 180_000);
});
