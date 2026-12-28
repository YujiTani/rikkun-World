import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { ICE_WALL_TUNING } from './iceWallTuning';
import { CENTER, FEET, OX, flatWorld, stepUntil, yukiRig, type YukiRig } from './yukiTestKit';

/** YUKI-1 PR1（§4.3・§4.5）の 氷の 壁: AC7〜AC10 */

const CX = Math.floor(OX);
const CZ = Math.floor(CENTER);
const columns = (cells: { x: number; z: number }[]) => new Set(cells.map((c) => `${c.x},${c.z}`)).size;

/** ゆきじじいが プレイヤー（+x 側）へ 向けて 壁を 1 まい 出し、隙が 終わるまで 進める */
function walled(o: Parameters<typeof yukiRig>[0] = {}) {
  const r = yukiRig({ player: { x: OX + 6, y: FEET, z: CENTER }, ...o });
  const id = r.spawn();
  r.m.attackNow(id, 'wall');
  r.step(31);
  return { r, id };
}
const only = (r: YukiRig) => {
  const list = r.m.iceWalls();
  expect(list).toHaveLength(1);
  return list[0]!;
};

describe('ICE_WALL_TUNING', () => {
  it('仕様の 数', () => {
    expect(ICE_WALL_TUNING).toMatchObject({
      width: 3, height: 2, thickness: 0.4, forward: 1.5, lifeSteps: 360, meltSteps: 30, hits: 3, minColumns: 2,
      chance: 0.7, aimSteps: 15, selfMinDistance: 4, cooldownSteps: 720, retrySteps: 120,
    });
  });
});

describe('AC7: 壁が 出て とける', () => {
  it('30 ステップ目に はば 3・高さ 2、360 ステップで 消える。ブロックは 1 つも かわらない', () => {
    const world = flatWorld();
    let writes = 0;
    const set = world.setBlock.bind(world);
    world.setBlock = (...a: Parameters<typeof set>) => (writes++, set(...a));
    const fill = world.fill.bind(world);
    world.fill = (...a: Parameters<typeof fill>) => (writes++, fill(...a));
    const r = yukiRig({ world, player: { x: OX + 6, y: FEET, z: CENTER } });
    const id = r.spawn();
    r.m.attackNow(id, 'wall');
    r.step(29);
    expect(r.m.iceWalls()).toHaveLength(0);
    r.m.takeHookEvents();
    r.step(1);
    const w = only(r);
    expect(w).toMatchObject({ owner: id, faces: 'x', hitsLeft: 3 });
    expect(w.cells).toHaveLength(6);
    expect(columns(w.cells)).toBe(3);
    for (const c of w.cells) {
      expect(Math.abs(c.x + 0.5 - (OX + 1.5))).toBeLessThanOrEqual(1);
      expect([CZ - 1, CZ, CZ + 1]).toContain(c.z);
      expect([FEET, FEET + 1]).toContain(c.y);
      expect(r.m.iceWallAt(c.x, c.y, c.z)).toBe(true);
    }
    expect(w.box.max.x - w.box.min.x).toBeCloseTo(0.4, 6);
    expect(w.box.max.z - w.box.min.z).toBeCloseTo(3, 6);
    expect(w.box.max.y - w.box.min.y).toBeCloseTo(2, 6);
    // 板は 当たりの マス（`cells`）の 中に ある（ずれると 歩きと 置くの 当たりが 見た目と ちがう）
    for (const k of ['x', 'y', 'z'] as const) {
      expect(w.box.min[k], k).toBeGreaterThanOrEqual(Math.min(...w.cells.map((c) => c[k])) - 1e-6);
      expect(w.box.max[k], k).toBeLessThanOrEqual(Math.max(...w.cells.map((c) => c[k])) + 1 + 1e-6);
    }
    expect(r.m.takeHookEvents()).toContainEqual(expect.objectContaining({ type: 'iceWall', owner: id, id: w.id }));
    r.step(359);
    expect(r.m.iceWalls()).toHaveLength(1);
    r.step(2);
    expect(r.m.iceWalls()).toHaveLength(0);
    for (const c of w.cells) expect(r.m.iceWallAt(c.x, c.y, c.z)).toBe(false);
    expect(r.m.takeHookEvents()).toContainEqual(expect.objectContaining({ type: 'iceWallEnd', id: w.id, why: 'melt' }));
    expect(writes).toBe(0);
  });
});

describe('AC8: こわし方', () => {
  for (const by of ['hand', 'arrow'] as const) {
    it(`${by}: 3 回目で われる。落とす物は 0`, () => {
      const { r } = walled();
      const id = only(r).id;
      r.m.takeHookEvents();
      expect(r.m.hitIceWall(id, by)).toBe('crack');
      expect(only(r).hitsLeft).toBe(2);
      expect(r.m.hitIceWall(id, by)).toBe('crack');
      expect(r.m.hitIceWall(id, by)).toBe('broken');
      expect(r.m.iceWalls()).toHaveLength(0);
      expect(r.m.hitIceWall(id, by)).toBeNull();
      const ev = r.m.takeHookEvents();
      expect(ev.filter((e) => e.type === 'iceWallHit').length).toBeGreaterThanOrEqual(2);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'iceWallEnd', why: 'broken' }));
      expect(r.scattered).toEqual([]);
      expect(r.added).toEqual([]);
    });
  }
  for (const by of ['pickaxe', 'legend', 'reflect'] as const) {
    it(`${by}: 1 回で われる`, () => {
      const { r } = walled();
      expect(r.m.hitIceWall(only(r).id, by)).toBe('broken');
      expect(r.m.iceWalls()).toHaveLength(0);
    });
  }
  it('pierce（黒龍）は 1 回と 数える', () => {
    const { r } = walled();
    expect(r.m.hitIceWall(only(r).id, 'pierce')).toBe('crack');
    expect(only(r).hitsLeft).toBe(2);
  });
  it('iceWallRay: 当たる いちばん 近い 壁と 距離。上を こえる 線は 当たらない', () => {
    const { r } = walled();
    const w = only(r);
    const from: Vec3 = { x: OX + 6, y: FEET + 1, z: CENTER };
    const hit = r.m.iceWallRay(from, { x: -1, y: 0, z: 0 }, 20);
    expect(hit?.id).toBe(w.id);
    expect(hit!.distance).toBeCloseTo(from.x - w.box.max.x, 6);
    expect(r.m.iceWallRay(from, { x: -1, y: 0, z: 0 }, 1)).toBeNull();
    expect(r.m.iceWallRay({ ...from, y: FEET + 2.5 }, { x: -1, y: 0, z: 0 }, 20)).toBeNull();
  });
  for (const up of [0, 3]) {
    it(`妖怪の 雪玉は、プレイヤーが ${up} 段 高くても 壁で 止まり、壁は へらない`, () => {
      const { r, id } = walled();
      expect(stepUntil(r, () => r.info(id).state !== 'attack', 200)).toBeGreaterThan(0);
      const w = only(r);
      r.player.position.y = FEET + up;
      r.m.takeHookEvents();
      r.m.attackNow(id, 'snowball');
      r.step(150);
      const end = r.m.takeHookEvents().filter((e) => e.type === 'fireballEnd');
      expect(end).toHaveLength(1);
      expect((end[0] as { position: Vec3 }).position.x, '壁の 所で 消える').toBeLessThanOrEqual(w.box.max.x + 0.1);
      expect(r.hits).toEqual([]);
      expect(r.m.fireballList()).toHaveLength(0);
      expect(only(r).hitsLeft).toBe(3);
    });
  }
  it('ほかの 妖怪の 火の玉も 壁で 止まり、壁は へらない（§4.5）', () => {
    /** ちょうちんを 壁の うしろに 置いて、火の玉を 1 こ うたせる */
    const shoot = (r: YukiRig) => {
      const c = r.m.spawn('chochin', OX - 0.5, FEET, CENTER + 1, { ai: false, yawDeg: 90 });
      r.m.attackNow(c);
      r.step(200);
    };
    const { r } = walled();
    shoot(r);
    expect(r.hits).toEqual([]);
    expect(r.m.fireballList()).toHaveLength(0);
    expect(only(r).hitsLeft).toBe(3);
    const open = yukiRig({ player: { x: OX + 6, y: FEET, z: CENTER } });
    shoot(open);
    expect(open.hits.map((h) => h.by), '対照: 壁が なければ 当たる').toEqual(['chochin']);
  });
  it('はね返した 雪玉は 壁で 止まり、1 回で われる。投げた 妖怪の 体力は へらない', () => {
    const r = yukiRig({ player: { x: OX + 9, y: FEET, z: CENTER } });
    const a = r.spawn();
    const b = r.spawn({ z: CENTER + 1.2 }); // b の 壁が a の 線を ふさぐ
    r.m.attackNow(a, 'snowball');
    r.step(63);
    expect(r.m.fireballList()).toHaveLength(1);
    r.m.attackNow(b, 'wall');
    r.step(30);
    const w = r.m.iceWalls()[0]!;
    expect(r.m.fireballList()[0]!.position.x, '玉は 壁より 先に いる').toBeGreaterThan(w.box.max.x + 0.5);
    const hp = r.info(a).hp;
    expect(r.m.reflectFireball(0)).toBe(true);
    r.step(120);
    expect(r.m.iceWalls()).toHaveLength(0);
    expect(r.m.fireballList()).toHaveLength(0);
    expect(r.info(a).hp).toBe(hp);
  });
});

describe('AC9: 出る 所', () => {
  it('プレイヤーと 重なる 列は 出さない', () => {
    const { r } = walled({ player: { x: OX + 1.5, y: FEET, z: CENTER } });
    const w = only(r);
    expect(w.cells).toHaveLength(4);
    for (const c of w.cells) expect(c.z).not.toBe(CZ);
  });
  it('はば 1 の 坑道（1 列）では 出ない', () => {
    const world = flatWorld();
    world.fill(CX - 4, FEET, CZ - 1, CX + 10, FEET + 2, CZ - 1, 'stone');
    world.fill(CX - 4, FEET, CZ + 1, CX + 10, FEET + 2, CZ + 1, 'stone');
    const { r } = walled({ world });
    expect(r.m.iceWalls()).toHaveLength(0);
    expect(r.m.takeHookEvents().filter((e) => e.type === 'iceWall')).toHaveLength(0);
  });
  it('ブロックが ある 列・床の ない 列・動物の いる 列は 出さない（2 列なら 4 マス）', () => {
    const blocked = flatWorld();
    blocked.fill(CX + 1, FEET, CZ + 1, CX + 2, FEET + 1, CZ + 1, 'stone');
    const hole = flatWorld();
    hole.fill(CX + 1, FEET - 1, CZ + 1, CX + 2, FEET - 1, CZ + 1, 'air');
    for (const o of [{ world: blocked }, { world: hole }, { extra: { animalAt: (_x: number, _y: number, z: number) => z === CZ + 1 } }]) {
      const { r } = walled(o);
      const w = only(r);
      expect(w.cells).toHaveLength(4);
      for (const c of w.cells) expect(c.z).not.toBe(CZ + 1);
    }
  });
  it('妖怪は すりぬける', () => {
    const { r } = walled();
    const x = only(r).box.max.x;
    r.player.position = { x: OX + 8, y: FEET, z: CENTER + 8 };
    const k = r.m.spawn('karakasa', x + 2, FEET, CENTER, { ai: true, yawDeg: 270 });
    r.player.position = { x: OX - 4, y: FEET, z: CENTER };
    expect(stepUntil(r, () => r.info(k).position.x < x - 1, 340)).toBeGreaterThan(0);
    expect(r.m.iceWalls(), '通った 時に 壁は まだ ある').toHaveLength(1);
  });
});

/** `dist`（ふつう 5）ブロックの 所で、杖の あと（次の 攻撃まで ＝ 動ける 間）に 弓で ねらう */
function aimTrial(seed: number, moving = false, dist = 5) {
  const r: YukiRig = yukiRig({
    seed,
    player: { x: OX + 2, y: FEET, z: CENTER },
    extra: { bowAim: () => (aiming ? { origin: eye(), dir: toward() } : null) },
  });
  let aiming = false;
  const id = r.spawn({ ai: true });
  const eye = (): Vec3 => ({ x: r.player.position.x, y: r.player.position.y + 1.6, z: r.player.position.z });
  const toward = (): Vec3 => {
    const p = r.info(id).position;
    const e = eye();
    const d = { x: p.x - e.x, y: p.y + 0.9 - e.y, z: p.z - e.z };
    const n = Math.hypot(d.x, d.y, d.z);
    return { x: d.x / n, y: d.y / n, z: d.z / n };
  };
  const place = () => {
    const p = r.info(id).position;
    r.player.position = { x: p.x + dist, y: FEET, z: p.z };
  };
  r.m.attackNow(id, 'staff');
  expect(stepUntil(r, () => r.info(id).state !== 'attack', 600)).toBeGreaterThan(0);
  place();
  return {
    r,
    id,
    aim: (on: boolean) => (aiming = on),
    step: () => {
      if (moving) place();
      r.step(1);
    },
  };
}
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

describe('AC10: 弓で ねらうと 壁を えらぶ', () => {
  it('15 ステップで 70%（±15）。えらばなかった 回は 120 ステップ 見なおさない', () => {
    let chosen = 0;
    for (const seed of SEEDS) {
      const t = aimTrial(seed);
      t.aim(true);
      let wall = false;
      for (let k = 1; k <= 17 && !wall; k++) {
        t.step();
        wall = t.r.m.moveInfo(t.id)?.move === 'wall';
        if (wall) expect(k, `seed ${seed}: 15 より 前には えらばない`).toBeGreaterThanOrEqual(15);
      }
      if (wall) chosen++;
      else {
        for (let k = 0; k < 100; k++) {
          t.step();
          expect(t.r.m.moveInfo(t.id)?.move, `seed ${seed}`).not.toBe('wall');
        }
      }
    }
    expect(chosen).toBeGreaterThanOrEqual(55);
    expect(chosen).toBeLessThanOrEqual(85);
  });
  it('14 ステップでは 0 回', () => {
    for (const seed of SEEDS) {
      const t = aimTrial(seed);
      t.aim(true);
      for (let k = 0; k < 14; k++) t.step();
      t.aim(false);
      for (let k = 0; k < 20; k++) {
        t.step();
        expect(t.r.m.moveInfo(t.id)?.move, `seed ${seed}`).not.toBe('wall');
      }
    }
  });
  it('ねらって いる 人が 4 ブロックより 近いと 自分は 守らない（§4.3）', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const t = aimTrial(seed, true, 3.5);
      t.aim(true);
      for (let k = 0; k < 30; k++) {
        t.step();
        expect(t.r.m.moveInfo(t.id)?.move, `seed ${seed}`).not.toBe('wall');
      }
    }
  });
  it('自分が 攻撃・隙の 間は、ねらわれても 当てられても 壁を えらばない（§4.3）', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const t = aimTrial(seed, true);
      t.r.m.attackNow(t.id, 'staff');
      t.aim(true);
      let n = 0;
      while (t.r.info(t.id).state === 'attack' && n++ < 300) {
        expect(t.r.m.moveInfo(t.id)?.move, `seed ${seed}`).toBe('staff');
        expect(t.r.m.iceWalls(), `seed ${seed}`).toHaveLength(0);
        if (t.r.m.moveInfo(t.id)?.phase === 'recover' && n % 60 === 0) t.r.m.damage(t.id, 1, { ...t.r.player.position });
        t.step();
      }
      expect(n, '攻撃の 終わりまで 見た').toBeGreaterThan(180);
    }
  });
  it('よろけの 間は、ねらわれても 壁を えらばない（§4.3）', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const t = aimTrial(seed, true);
      expect(t.r.m.applyStagger(t.id, 'parry')).toBe(true);
      t.aim(true);
      for (let k = 0; k < 80; k++) {
        t.step();
        expect(t.r.m.stagger(t.id), `seed ${seed}`).not.toBeNull();
        expect(t.r.m.moveInfo(t.id)?.move, `seed ${seed}`).not.toBe('wall');
        expect(t.r.m.iceWalls(), `seed ${seed}`).toHaveLength(0);
      }
    }
  });
  it('出してから 720 ステップは 出さない', () => {
    const t = aimTrial(3, true);
    t.aim(true);
    const appeared: number[] = [];
    let last = 0;
    for (let k = 1; k <= 2400; k++) {
      t.step();
      const w = t.r.m.iceWalls()[0];
      if (w && w.id !== last) (appeared.push(k), (last = w.id));
    }
    expect(appeared.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < appeared.length; i++) expect(appeared[i]! - appeared[i - 1]!).toBeGreaterThanOrEqual(720);
  });
  it('当てられて 体力が へっても（4 より 遠い）自分を 守る', () => {
    let chosen = 0;
    for (const seed of SEEDS) {
      const t = aimTrial(seed);
      t.r.m.damage(t.id, 1, { ...t.r.player.position });
      for (let k = 0; k < 20; k++) {
        t.step();
        if (t.r.m.moveInfo(t.id)?.move === 'wall') {
          chosen++;
          break;
        }
      }
    }
    expect(chosen).toBeGreaterThanOrEqual(55);
    expect(chosen).toBeLessThanOrEqual(85);
  });
});
