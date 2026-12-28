import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { CENTER, FEET, KIND, OX, flatWorld, yukiRig, type YukiRig } from './yukiTestKit';

/** YUKI-1 PR1（§4.4）の 大きな 雪玉: AC5・AC6 */

const THROW = 63;
const LOCK = 42;

function throwAt(dist: number, o: { from?: number; vz?: number; world?: ReturnType<typeof flatWorld>; parry?: boolean } = {}) {
  const calls: string[] = [];
  const r = yukiRig({
    world: o.world,
    player: { x: OX + dist, y: FEET, z: CENTER },
    extra: o.parry ? { parry: { hit: (h) => (calls.push(h.by), { result: h.by === 'fireball' ? 'success' : 'none', amount: h.amount }) } } : {},
  });
  const id = r.spawn();
  r.m.attackNow(id, 'snowball');
  let k = 0;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      k++;
      if (o.from !== undefined && k >= o.from) r.player.position.z += (o.vz ?? 4) / 60;
      r.step(1);
    }
  };
  return { r, id, step, calls };
}
const balls = (r: YukiRig) => r.m.fireballList();
const len = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('AC5: 雪玉', () => {
  it('投げた ときの 出来事は shot が snow（音と 見た目の 合図）', () => {
    const t = throwAt(6);
    t.r.m.takeHookEvents();
    t.step(THROW);
    expect(t.r.m.takeHookEvents().filter((e) => e.type === 'fireball')).toMatchObject([{ id: t.id, shot: 'snow' }]);
  });

  it('63 ステップ目に 出る。1 秒に 7 ブロック。10 ブロックで 消える', () => {
    const t = throwAt(6);
    t.r.player.position.y = FEET + 3; // 玉は 水平に 飛ぶので 下を 通りぬける（当たらない）
    t.step(THROW - 1);
    expect(balls(t.r)).toHaveLength(0);
    t.step(1);
    expect(balls(t.r)).toHaveLength(1);
    expect(balls(t.r)[0]).toMatchObject({ shot: 'snow', speed: 7, reflected: false });
    const first = { ...balls(t.r)[0]!.position };
    t.r.player.position.z += 20; // 当たらないように どく
    t.step(60);
    expect(len(balls(t.r)[0]!.position, first)).toBeCloseTo(7, 1);
    let last = { ...balls(t.r)[0]!.position };
    for (let i = 0; i < 60 && balls(t.r).length; i++) {
      last = { ...balls(t.r)[0]!.position };
      t.step(1);
    }
    expect(balls(t.r)).toHaveLength(0);
    expect(len(last, first)).toBeGreaterThan(9.5);
    expect(len(last, first)).toBeLessThanOrEqual(10.2);
  });

  it('42 ステップ目の あとは 向きが かわらない（前は ついてくる）', () => {
    const dirAt = (from?: number) => {
      const t = throwAt(6, { from });
      t.step(THROW);
      return balls(t.r)[0]!.dir;
    };
    const still = dirAt();
    const late = dirAt(LOCK + 1);
    expect(late.x).toBeCloseTo(still.x, 6);
    expect(late.z).toBeCloseTo(still.z, 6);
    expect(Math.abs(dirAt(20).z - still.z), '対照: 決まる 前に 動けば ねらいも 動く').toBeGreaterThan(0.05);
  });

  for (const dist of [3, 6]) {
    it(`距離 ${dist}: 動かないと 1 回だけ 3（ball）、42 ステップ目から 横へ 歩くと 当たらない`, () => {
      const hit = throwAt(dist);
      hit.step(200);
      expect(hit.r.hits).toEqual([{ amount: 3, by: KIND, kind: 'ball' }]);
      const dodge = throwAt(dist, { from: LOCK });
      dodge.step(200);
      expect(dodge.r.hits).toEqual([]);
      expect(balls(dodge.r)).toHaveLength(0);
    });
  }

  it('固い ブロックで 消え、ブロックは かわらない', () => {
    const w = flatWorld();
    w.fill(Math.floor(OX) + 3, FEET, Math.floor(CENTER) - 3, Math.floor(OX) + 3, FEET + 5, Math.floor(CENTER) + 3, 'stone');
    let writes = 0;
    const set = w.setBlock.bind(w);
    w.setBlock = (...a: Parameters<typeof set>) => (writes++, set(...a));
    const t = throwAt(6, { world: w });
    t.r.m.takeHookEvents();
    t.step(200);
    const end = t.r.m.takeHookEvents().filter((e) => e.type === 'fireballEnd');
    expect(end).toMatchObject([{ shot: 'snow', hitPlayer: false }]);
    expect(t.r.hits).toEqual([]);
    expect(writes).toBe(0);
  });
});

describe('AC5: 雪玉の 高さ（§4.4）', () => {
  const table = () => YOKAI_DEFS[KIND].moves!.snowball!;
  /** x = OX + 2.75（あいだ）に、床から 高さ `high` の 石の 列を 置いた 世界 */
  function barrier(high: number) {
    const w = flatWorld();
    const x = Math.floor(OX) + 3;
    w.fill(x, FEET, Math.floor(CENTER) - 3, x, FEET + high - 1, Math.floor(CENTER) + 3, 'stone');
    return { w, x };
  }

  for (const title of ['none', 'oyabun', 'taisho', 'nushi'] as const) {
    it(`${title}: 足もと ＋1.2（±0.05）・体の 中心から 0.6 前で 出て、水平の まま`, () => {
      const t = table();
      const r = yukiRig({ player: { x: OX + 9, y: FEET + 3, z: CENTER } });
      const id = r.spawn({ title });
      r.m.attackNow(id, 'snowball');
      r.step(t.hitStep);
      const at = r.info(id).position;
      const first = balls(r)[0]!;
      const ahead = Math.hypot(first.position.x - at.x, first.position.z - at.z);
      expect(ahead).toBeGreaterThanOrEqual(t.releaseForward - 0.05);
      expect(ahead).toBeLessThanOrEqual(t.releaseForward + t.speed / 60 + 0.05);
      let n = 0;
      while (balls(r).length && n++ < 200) {
        const b = balls(r)[0]!;
        expect(Math.abs(b.position.y - (FEET + t.releaseHeight))).toBeLessThanOrEqual(0.05);
        expect(b.dir.y).toBeCloseTo(0, 6);
        r.step(1);
      }
      expect(n).toBeGreaterThan(60);
    });
  }

  for (const up of [0, 3]) {
    it(`あいだに 高さ 2 の ブロック: プレイヤーが ${up} 段 高くても、そこで 消えて 体力が へらない`, () => {
      const { w, x } = barrier(2);
      const t = throwAt(6, { world: w });
      t.r.player.position.y = FEET + up;
      t.r.m.takeHookEvents();
      t.step(200);
      const end = t.r.m.takeHookEvents().filter((e) => e.type === 'fireballEnd');
      expect(end).toHaveLength(1);
      expect((end[0] as { position: Vec3 }).position.x).toBeLessThan(x + 1);
      expect(balls(t.r)).toHaveLength(0);
      expect(t.r.hits).toEqual([]);
    });
  }

  it('高さ 1 の ブロックは 越えて 当たる', () => {
    const t = throwAt(6, { world: barrier(1).w });
    t.step(200);
    expect(t.r.hits).toHaveLength(1);
  });

  for (const [up, count] of [
    [1, 1],
    [2, 0],
  ] as const) {
    it(`${up} 段 高い 所の プレイヤーに 当たる 回数は ${count}`, () => {
      const t = throwAt(6);
      t.r.player.position.y = FEET + up;
      t.step(THROW);
      expect(balls(t.r)).toHaveLength(1);
      t.step(140);
      expect(t.r.hits).toHaveLength(count);
    });
  }
});

describe('AC6: 雪玉を パリィで はね返す', () => {
  it('投げた ゆきじじいへ 飛び、当たると 体力が へって 90 ステップ よろける', () => {
    const t = throwAt(6, { parry: true });
    const hp = t.r.info(t.id).hp;
    let reflected = false;
    let n = 0;
    while (n++ < 300 && t.r.info(t.id).hp === hp) {
      t.step(1);
      reflected ||= balls(t.r).some((b) => b.reflected);
    }
    expect(t.calls).toContain('fireball');
    expect(reflected).toBe(true);
    expect(t.r.info(t.id).hp).toBeLessThan(hp);
    expect(t.r.m.stagger(t.id)!.ticksLeft).toBeGreaterThanOrEqual(89);
    expect(t.r.hits).toEqual([]);
  });
});
