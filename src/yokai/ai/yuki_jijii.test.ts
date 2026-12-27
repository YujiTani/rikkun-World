import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { CENTER, FEET, KIND, OX, stepUntil, yukiRig, type YukiRig } from './yukiTestKit';

/**
 * YUKI-1 PR1（§3.2・§4.3・§4.4）の ユニット: AC2（動き）・AC3・AC4・杖の パリィ（AC6）。
 * わざは `attackNow(id, move)` で 始め、`moveInfo(id)` に 聞く。
 */

const TITLES = ['none', 'oyabun', 'taisho', 'nushi'] as const;
const info = (r: YukiRig, id: number) => r.info(id);
const attacking = (r: YukiRig, id: number) => info(r, id).state === 'attack';
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const MOVES = ['staff', 'snowball', 'wall'] as const;
/** わざごとの 始める 距離（当たり・投げる・壁が 出せる 所） */
const DIST = { staff: 2, snowball: 6, wall: 6 } as const;

function start(move: (typeof MOVES)[number], o: { ai?: boolean; seed?: number } = {}) {
  const r = yukiRig({ seed: o.seed, player: { x: OX + DIST[move], y: FEET, z: CENTER } });
  const id = r.spawn({ ai: o.ai });
  const res = r.m.attackNow(id, move);
  return { r, id, res };
}

describe('AC2: わざごとの ステップ', () => {
  for (const move of MOVES) {
    it(`${move}: hitInSteps・合図・隙の 長さ・火の玉は 0`, () => {
      const t = YOKAI_DEFS[KIND].moves![move]!;
      const { r, id, res } = start(move);
      expect(res).toEqual({ hitInSteps: t.hitStep });
      const count = { windup: 0, active: 0, recover: 0 };
      let fire = 0;
      let n = 0;
      expect(r.m.moveInfo(id)).toMatchObject({ move });
      while (attacking(r, id) && n < 600) {
        r.step(1);
        n++;
        const mi = r.m.moveInfo(id)!;
        if (mi.phase) count[mi.phase]++;
        fire += r.m.fireballList().filter((f) => f.shot === 'fire').length;
      }
      expect(Math.abs(n - (t.windup + t.active + t.recover)), '全部の 長さ').toBeLessThanOrEqual(1);
      expect(Math.abs(count.windup - t.windup), '合図').toBeLessThanOrEqual(1);
      expect(Math.abs(count.active - t.active), '攻撃').toBeLessThanOrEqual(1);
      expect(Math.abs(count.recover - t.recover), '隙').toBeLessThanOrEqual(1);
      expect(fire).toBe(0);
      expect(r.m.moveInfo(id)).toMatchObject({ move: null, phase: null, step: 0 });
    });
  }

  it('次の 攻撃までは 36〜60 ステップ（毎回 かわる）', () => {
    const got = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const { r, id } = start('staff', { seed });
      expect(stepUntil(r, () => !attacking(r, id), 600)).toBeGreaterThan(0);
      const cool = r.m.moveInfo(id)!.cool;
      expect(cool, `seed ${seed}`).toBeGreaterThanOrEqual(35);
      expect(cool, `seed ${seed}`).toBeLessThanOrEqual(60);
      got.add(cool);
    }
    expect(got.size).toBeGreaterThan(5);
  });
});

describe('乱数の 列は 1 体ずつ べつ（§4.3）', () => {
  /** 2 体め の「次の 攻撃まで」を 5 回 ならべる。`busy` 回 だけ 先に 1 体めが 攻撃する */
  function cools(busy: number): number[] {
    const r = yukiRig({ seed: 7 });
    const a = r.spawn({ x: OX - 8 });
    const b = r.spawn();
    const run = (id: number) => {
      r.m.attackNow(id, 'staff');
      expect(stepUntil(r, () => !attacking(r, id), 600)).toBeGreaterThan(0);
      return r.m.moveInfo(id)!.cool;
    };
    for (let i = 0; i < busy; i++) run(a);
    return Array.from({ length: 5 }, () => run(b));
  }
  it('ほかの ゆきじじいが 何回 攻撃しても、自分の 数の ならびは 同じ', () => {
    expect(cools(3)).toEqual(cools(0));
  });
});

describe('attackNow で わざを 書かない（約束の 文書）', () => {
  for (const [dist, want] of [
    [2, 'staff'],
    [2.6, 'staff'],
    [2.9, 'staff'],
    [3, 'snowball'],
    [6, 'snowball'],
    [12, 'snowball'],
  ] as const) {
    it(`距離 ${dist} は ${want}（歩かずに すぐ 始める）`, () => {
      const r = yukiRig({ player: { x: OX + dist, y: FEET, z: CENTER } });
      const id = r.spawn({ ai: true });
      expect(r.m.attackNow(id)).toEqual({ hitInSteps: YOKAI_DEFS[KIND].moves![want]!.hitStep });
      expect(r.m.moveInfo(id)).toMatchObject({ move: want });
    });
  }

  it('壁を えらばず 乱数も 使わない: わざを 書いた ときと「次の 攻撃まで」の ならびが 同じ', () => {
    const cools = (explicit: boolean) => {
      const r = yukiRig({ seed: 11 });
      const id = r.spawn();
      return Array.from({ length: 6 }, () => {
        r.m.attackNow(id, explicit ? 'staff' : undefined);
        expect(r.m.moveInfo(id)?.move).toBe('staff');
        expect(stepUntil(r, () => !attacking(r, id), 600)).toBeGreaterThan(0);
        return r.m.moveInfo(id)!.cool;
      });
    };
    expect(cools(false)).toEqual(cools(true));
  });
});

describe('moveInfo の 窓口', () => {
  it('わざの 表が ない 妖怪・いない id は null', () => {
    const r = yukiRig();
    const k = r.m.spawn('karakasa', OX, FEET, CENTER, { ai: false });
    expect(r.m.moveInfo(k)).toBeNull();
    expect(r.m.moveInfo(9999)).toBeNull();
  });
});

describe('§4.3: わざの えらび方', () => {
  it('2.2〜3 は 近づいてから 杖', () => {
    const r = yukiRig({ player: { x: OX + 2.6, y: FEET, z: CENTER } });
    const id = r.spawn({ ai: true });
    expect(stepUntil(r, () => r.m.moveInfo(id)?.move != null, 180)).toBeGreaterThan(0);
    expect(r.m.moveInfo(id)!.move).toBe('staff');
    expect(flat(info(r, id).position, r.player.position)).toBeLessThanOrEqual(2.2 + 1e-6);
  });
  for (const [name, dist, want] of [
    ['2.2 以内は 杖', 2, 'staff'],
    ['3 より 遠いと 雪玉', 6, 'snowball'],
  ] as const) {
    it(name, () => {
      const r = yukiRig({ player: { x: OX + dist, y: FEET, z: CENTER } });
      const id = r.spawn({ ai: true });
      expect(stepUntil(r, () => r.m.moveInfo(id)?.move != null, 180)).toBeGreaterThan(0);
      expect(r.m.moveInfo(id)!.move).toBe(want);
    });
  }
});

describe('AC3: 隙の あいだ', () => {
  for (const move of MOVES) {
    it(`${move}: 歩かない・向きが 同じ・ふれても 体力が へらない・たたくと へる`, () => {
      const { r, id } = start(move, { ai: true });
      expect(stepUntil(r, () => r.m.moveInfo(id)?.phase === 'recover', 200)).toBeGreaterThan(0);
      const at = { ...info(r, id).position };
      const yaw = info(r, id).yawDeg;
      const hits = r.hits.length;
      // 後ろへ 回りこんでも 向かない（体には ふれない 所）
      r.player.position = { x: at.x - 4, y: FEET, z: at.z + 3 };
      let n = 0;
      while (r.m.moveInfo(id)?.phase === 'recover' && n < 40) {
        r.step(1);
        n++;
        expect(flat(info(r, id).position, at)).toBeLessThan(1e-9);
        expect(info(r, id).yawDeg).toBeCloseTo(yaw, 9);
      }
      expect(n).toBe(40);
      r.player.position = { ...info(r, id).position }; // 体に 重なる
      r.step(5);
      expect(attacking(r, id)).toBe(true);
      expect(r.hits.length).toBe(hits);
      const hp = info(r, id).hp;
      expect(r.m.damage(id, 1, { x: at.x + 1, y: FEET, z: at.z })).toBe(1);
      expect(info(r, id).hp).toBe(hp - 1);
      expect(attacking(r, id), 'たたいても 隙は 止まらない').toBe(true);
    });
  }
});

/** 杖を 始めて、from ステップ目から (vx, vz) ブロック/秒で 歩く。戻りは 受けた 当たり */
function walkStaff(o: { title?: (typeof TITLES)[number]; dist: number; from: number; vx: number; vz: number }) {
  const r = yukiRig({ player: { x: OX + o.dist, y: FEET, z: CENTER } });
  const id = r.spawn({ title: o.title });
  r.m.attackNow(id, 'staff');
  const hitAt: number[] = [];
  for (let k = 1; k <= 140; k++) {
    if (k >= o.from) {
      r.player.position.x += o.vx / 60;
      r.player.position.z += o.vz / 60;
    }
    const before = r.hits.length;
    r.step(1);
    if (r.hits.length > before) hitAt.push(k);
  }
  return { r, hitAt };
}

describe('AC4: つえで なぐる', () => {
  it('動かないと 60 ステップ目に 1 回だけ 当たり、体力が 4', () => {
    const { r, hitAt } = walkStaff({ dist: 2, from: 999, vx: 0, vz: 0 });
    expect(hitAt).toEqual([60]);
    expect(r.hits.map((h) => [h.amount, h.by])).toEqual([[4, KIND]]);
  });
  for (const title of TITLES) {
    it(`${title}: 18 ステップ目から 横へ 歩く（4.0）と 当たらない`, () => {
      expect(walkStaff({ title, dist: 2, from: 18, vx: 0, vz: 4 }).r.hits).toEqual([]);
      expect(walkStaff({ title, dist: 2, from: 999, vx: 0, vz: 0 }).r.hits, '対照: 止まっていると 当たる').toHaveLength(1);
    });
  }
  it('二つ名なし: 体が ふれる 所から 18 ステップ目に うしろへ 歩くと 当たらない', () => {
    expect(walkStaff({ dist: 0.9, from: 18, vx: 4, vz: 0 }).r.hits).toEqual([]);
  });
});

describe('AC6: 杖の パリィ', () => {
  it('成功: 体力が へらない・よろけ 90 ステップ・次の 1 回が 2 倍', () => {
    const r = yukiRig({ extra: { parry: { hit: () => ({ result: 'success', amount: 0 }) } } });
    const id = r.spawn();
    r.m.attackNow(id, 'staff');
    r.step(60);
    expect(r.hits).toEqual([]);
    expect(attacking(r, id)).toBe(false);
    expect(r.m.stagger(id)).toMatchObject({ double: true });
    expect(r.m.stagger(id)!.ticksLeft).toBeGreaterThanOrEqual(89);
    const hp = info(r, id).hp;
    r.m.damage(id, 1, { x: CENTER, y: FEET, z: CENTER });
    expect(info(r, id).hp).toBe(hp - 2);
  });
});
