import { describe, expect, it } from 'vitest';
import type { PlayerCombat, YokaiKind, YokaiTitle } from '../../contracts';
import { createRng } from '../../world/gen/random';
import * as dash from './dash';
import { CENTER, FEET, KAZEKIRI, OOWARAJI, dashInfo, flatDist, flatWorld, kazeAttack, noHitCombat, partRows, pathOf, recordAttack, rig, stepUntil, type Row } from './nopperaTestKit';
import { currentTarget } from './target';
import type { YokaiField } from './entity';

/**
 * NOPPERA-1 PR3b（docs/design/NOPPERA-1.md §4.4）: かぜきりの 連続ダッシュ（AC40〜42・49・50）と、ふっとばしの 指定が 妖怪から 届くこと（AC46）。
 * 約束は docs/tickets/NOPPERA-1-contract.md「PR3b」。
 */

const TITLES: readonly YokaiTitle[] = ['none', 'oyabun', 'taisho', 'nushi'];
const angleDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** 「妖怪から 見て 真横」（妖怪の 向きに 直角。§4.4 の 計算の u）へ speed で 走り（歩き）つづけた ときの 当たり（当たった ダッシュの 番号）。3 回の 攻撃 */
function runSide(speed: number, o: { title: YokaiTitle; d: number; side: 1 | -1; angle?: number }) {
  const a = kazeAttack({ title: o.title, d: o.d, angle: o.angle, dashes: 3 });
  const hitOn: number[] = [];
  let seen = 0;
  recordAttack(a.r, a.id, (x) => {
    if (a.r.hits.length > seen) {
      seen = a.r.hits.length;
      hitOn.push(x.info?.dash ?? 0);
    }
    const p = a.r.player.position;
    const yaw = (x.yaw * Math.PI) / 180;
    a.r.player.position = { x: p.x + (Math.cos(yaw) * o.side * speed) / 60, y: FEET, z: p.z + (Math.sin(yaw) * o.side * speed) / 60 };
  });
  return hitOn;
}

describe('AC40: 走れば よけられる・歩くと 当たる（3 回の ダッシュ）', () => {
  for (const title of TITLES) {
    for (const d of [7, 8]) {
      it(`${title}・距離 ${d}: 5.6 と 6.44 で 横へ 走ると 当たらない（右も 左も）`, () => {
        for (const side of [1, -1] as const) for (const v of [5.6, 6.44]) expect(runSide(v, { title, d, side }), `${v} ${side}`).toEqual([]);
      });
      it(`${title}・距離 ${d}: 歩く（4.0）・立ち止まると 1 回目に 当たる`, () => {
        for (const side of [1, -1] as const) expect(runSide(4.0, { title, d, side }), `歩く ${side}`).toEqual([1]);
        expect(runSide(0, { title, d, side: 1 }), '立ち止まる').toEqual([1]);
      });
    }
  }

  it.each([0, 45, 90, 135, 180, 225, 270, 315])('出す 向き %i 度でも 同じ', (angle) => {
    expect(runSide(5.6, { title: 'none', d: 7, side: 1, angle })).toEqual([]);
    expect(runSide(4.0, { title: 'none', d: 7, side: 1, angle })).toEqual([1]);
  });
});

describe('AC41: 回数と 間', () => {
  type Count = (rng: () => number, strike: NonNullable<ReturnType<typeof dash.dashOf>>) => number;
  const rolls = (seed: number, n: number) => {
    const rng = createRng(seed);
    const f = (dash as unknown as { dashCount: Count }).dashCount;
    return Array.from({ length: n }, () => f(rng, dash.dashOf(KAZEKIRI)!));
  };

  it('3,000 回で 1・2・3 が それぞれ 33%（±4）。同じ シードなら 同じ 並び', () => {
    const got = rolls(5, 3000);
    for (const k of [1, 2, 3]) expect(Math.abs(got.filter((x) => x === k).length / 3000 - 1 / 3), `${k}`).toBeLessThanOrEqual(0.04);
    expect(got.every((x) => x === 1 || x === 2 || x === 3)).toBe(true);
    expect(rolls(5, 3000)).toEqual(got);
  });

  it('じっさいの 攻撃でも 1・2・3 が 出て、同じ シードなら 同じ 回数', () => {
    const total = (seed: number) => {
      const a = kazeAttack({ seed });
      return dashInfo(a.r, a.id)?.total;
    };
    const got = Array.from({ length: 15 }, (_, i) => total(i + 1));
    expect(new Set(got)).toEqual(new Set([1, 2, 3]));
    expect(total(3)).toBe(got[2]);
  });

  it('間は 30 ステップ。距離 3.8 なら 18 ステップの うちに 5 以上 とびのき、さいごの 12 は 動かず、2 回目は プレイヤーの 方へ', () => {
    const a = kazeAttack({ dashes: 2, extra: { combat: noHitCombat().combat } });
    let placed = false;
    const rows = recordAttack(a.r, a.id, (x) => {
      if (placed || x.info?.part !== 'gap') return;
      placed = true;
      const p = a.r.player.position;
      const len = flatDist(p, x.pos);
      a.r.player.position = { x: x.pos.x + ((p.x - x.pos.x) / len) * 3.8, y: FEET, z: x.pos.z + ((p.z - x.pos.z) / len) * 3.8 };
    });
    expect(placed).toBe(true);
    const gap = partRows(rows, 'gap');
    expect(gap.length).toBeGreaterThanOrEqual(29);
    expect(gap.length).toBeLessThanOrEqual(30);
    const p = a.r.player.position;
    expect(flatDist(gap[17]!.pos, p)).toBeGreaterThanOrEqual(4.95);
    for (let i = gap.length - 11; i < gap.length; i++) expect(flatDist(gap[i]!.pos, gap[i - 1]!.pos), `${i}`).toBeLessThan(1e-6);
    const next = partRows(rows, 'dash', 2)[0]!;
    const want = (Math.atan2(p.x - next.pos.x, -(p.z - next.pos.z)) * 180) / Math.PI;
    expect(angleDiff(next.yaw, want)).toBeLessThanOrEqual(2);
  });
});

/** k 回目の ダッシュに なるまで 当たりを 受けつけない 戦いの 役（むてきと 同じ） */
function onlyOnDash(k: number) {
  const box: { at: () => number } = { at: () => 0 };
  const taken: { amount: number; knock: { dir?: { x: number; z: number }; distance?: number } | undefined }[] = [];
  const combat: PlayerCombat = {
    hp: () => 20,
    maxHp: () => 20,
    dead: () => false,
    invincibleTicks: () => 0,
    damage: (amount: number, _by: YokaiKind, _from: unknown, _kind?: unknown, knock?: { dir?: { x: number; z: number }; distance?: number }) => {
      if (box.at() !== k) return false;
      taken.push({ amount, knock });
      return true;
    },
    heal: () => 0,
    drainEvents: () => [],
  };
  return { box, taken, combat };
}

describe('AC42: 当てたら つづきは 出ない', () => {
  it.each([
    [1, 126],
    [2, 201],
    [3, 276],
  ])('%i 回目で 当てる: 1 回だけ 体力 4・60 ステップ 止まる・ころばない・合計 %i', (k, total) => {
    const fake = onlyOnDash(k);
    const a = kazeAttack({ dashes: 3, extra: { combat: fake.combat } });
    fake.box.at = () => dashInfo(a.r, a.id)?.dash ?? 0;
    const rows = recordAttack(a.r, a.id);
    expect(fake.taken.map((h) => h.amount)).toEqual([4]);
    expect(partRows(rows, 'dash', k).length, 'その ダッシュは 走りきる').toBe(45);
    expect(partRows(rows, 'dash', k + 1)).toEqual([]);
    expect(partRows(rows, 'roll')).toEqual([]);
    const stop = partRows(rows, 'stop');
    expect(stop.length).toBeGreaterThanOrEqual(59);
    expect(stop.length).toBeLessThanOrEqual(60);
    for (const x of stop) expect(flatDist(x.pos, stop[0]!.pos), `${x.t}`).toBeLessThan(1e-6);
    expect(Math.abs(rows[rows.length - 1]!.t - total)).toBeLessThanOrEqual(1);
    // ふっとばす: ダッシュの 向きへ 6 ブロック
    const knock = fake.taken[0]!.knock!;
    expect(knock.distance).toBe(6);
    const yaw = (partRows(rows, 'dash', k)[0]!.yaw * Math.PI) / 180;
    const d = knock.dir!;
    expect((d.x * Math.sin(yaw) + d.z * -Math.cos(yaw)) / Math.hypot(d.x, d.z)).toBeGreaterThan(0.9);
  });

  it.each([
    [1, 273],
    [2, 348],
    [3, 423],
  ])('%i 回を ぜんぶ よける（当たりを 受けない）と 合計 %i・隙 180', (n, total) => {
    const fake = onlyOnDash(0);
    const a = kazeAttack({ dashes: n, extra: { combat: fake.combat } });
    fake.box.at = () => -1;
    const rows = recordAttack(a.r, a.id);
    expect(fake.taken).toEqual([]);
    expect(Math.abs(rows[rows.length - 1]!.t - total)).toBeLessThanOrEqual(1);
    expect(Math.abs(partRows(rows, 'recover').length - 180)).toBeLessThanOrEqual(1);
  });
});

describe('AC49: 始める 距離', () => {
  it('シード 20 こで 合図の はじまりの 距離は いつも 7〜8', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = rig({ seed });
      const id = r.m.spawn(KAZEKIRI, CENTER + 12, FEET, CENTER, { ai: true, yawDeg: 270 });
      expect(stepUntil(r, () => r.info(id).state === 'attack', 1200), `seed ${seed}`).toBeGreaterThan(0);
      const d = flatDist(r.info(id).position, r.player.position);
      expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(6.9);
      expect(d, `seed ${seed}`).toBeLessThanOrEqual(8.1);
    }
  });

  it('まわって いる とちゅうで 距離 2 に 来られても、7 以上 はなれるまで 合図を 始めない（広い 所）', () => {
    let checked = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = rig({ seed });
      const id = r.m.spawn(KAZEKIRI, CENTER + 12, FEET, CENTER, { ai: true, yawDeg: 270 });
      expect(stepUntil(r, () => r.m.circleInfo(id)?.phase === 'circle' && r.m.circleInfo(id)!.swept > 80, 900), `seed ${seed}`).toBeGreaterThan(0);
      if (r.info(id).state === 'attack') continue;
      const p = r.info(id).position;
      const q = r.player.position;
      const len = flatDist(p, q);
      r.player.position = { x: p.x + ((q.x - p.x) / len) * 2, y: FEET, z: p.z + ((q.z - p.z) / len) * 2 };
      expect(stepUntil(r, () => r.info(id).state === 'attack', 900), `seed ${seed}`).toBeGreaterThan(0);
      expect(flatDist(r.info(id).position, r.player.position), `seed ${seed}`).toBeGreaterThanOrEqual(6.9);
      checked++;
    }
    expect(checked).toBeGreaterThan(4);
  });
});

describe('AC50: 連続が やめに なる・つづく', () => {
  it('1 回目の ダッシュ中に ほかの 理由で 体力 0: 走りきって 2 回目は 出ず、ころがって 隙 180', () => {
    let dead = false;
    const combat: PlayerCombat = { hp: () => 20, maxHp: () => 20, dead: () => dead, invincibleTicks: () => 0, damage: () => false, heal: () => 0, drainEvents: () => [] };
    const a = kazeAttack({ dashes: 3, extra: { combat } });
    const rows = recordAttack(a.r, a.id, (x) => {
      if (x.info?.part === 'dash' && x.info.step === 5) dead = true;
    });
    expect(partRows(rows, 'dash').length).toBe(45);
    expect(partRows(rows, 'roll').length).toBeGreaterThanOrEqual(26);
    expect(Math.abs(rows[rows.length - 1]!.t - 273)).toBeLessThanOrEqual(1);
  });

  it('1 回目が 壁で 止まっても、間 30 の あと 2 回目が 出て 長さは 同じ', () => {
    const w = flatWorld();
    const a = kazeAttack({ world: w, axis: true, dashes: 2 });
    const c0 = a.u.x !== 0 ? a.from.x : a.from.z;
    const s = a.u.x + a.u.z;
    const n = s > 0 ? Math.ceil(c0 + 4) : Math.floor(c0 - 4) - 1;
    const rows = recordAttack(a.r, a.id, (x: Row) => {
      if (x.info?.part !== 'cue' || x.info.step !== 8) return;
      for (let k = -8; k <= 8; k++)
        for (let y = FEET; y <= FEET + 1; y++) w.setBlock(a.u.x !== 0 ? n : Math.floor(a.from.x) + k, y, a.u.x !== 0 ? Math.floor(a.from.z) + k : n, 'stone');
    });
    expect(a.r.hits).toEqual([]);
    expect(pathOf(rows, 'dash', 1)).toBeLessThan(6);
    expect(partRows(rows, 'dash', 2).length).toBe(45);
    expect(Math.abs(rows[rows.length - 1]!.t - 348)).toBeLessThanOrEqual(1);
  });

  it('うしろが 壁で とびのけなくても、間は 30 で 2 回目が 出る', () => {
    const w = flatWorld();
    const fake = onlyOnDash(0);
    const a = kazeAttack({ world: w, axis: true, dashes: 2, extra: { combat: fake.combat } });
    fake.box.at = () => -1;
    let built = false;
    const rows = recordAttack(a.r, a.id, (x: Row) => {
      if (built || x.info?.part !== 'gap') return;
      built = true;
      // プレイヤーは 前に 3、妖怪の すぐ うしろに 壁
      a.r.player.position = { x: x.pos.x + a.u.x * 3, y: FEET, z: x.pos.z + a.u.z * 3 };
      const bx = Math.floor(x.pos.x - a.u.x * 1.1);
      const bz = Math.floor(x.pos.z - a.u.z * 1.1);
      for (let k = -4; k <= 4; k++) for (let y = FEET; y <= FEET + 1; y++) w.setBlock(a.u.x !== 0 ? bx : bx + k, y, a.u.x !== 0 ? bz + k : bz, 'stone');
    });
    expect(built).toBe(true);
    const gap = partRows(rows, 'gap').length;
    expect(gap).toBeGreaterThanOrEqual(29);
    expect(gap).toBeLessThanOrEqual(30);
    expect(partRows(rows, 'dash', 2).length).toBe(45);
  });
});

describe('AC46: ふっとばしの 指定は 2P にも 届く', () => {
  it('2P を ねらって いる ときの ダメージの 窓口は、指定を そのまま partner.hurt に わたす', () => {
    const got: unknown[][] = [];
    const f = { who: 2, p2: { on: true } } as unknown as YokaiField;
    const p1 = { dead: () => false, damage: () => false };
    const c = currentTarget(f, p1, () => ({ position: { x: 0, y: 0, z: 0 }, targetable: true, hurt: (...a: unknown[]) => (got.push(a), true) }));
    const damage = c.damage as unknown as (...a: unknown[]) => boolean;
    damage(4, KAZEKIRI, { x: 1, y: 2, z: 3 }, 'normal', { distance: 6 });
    expect(got[0]![4]).toEqual({ distance: 6 });
  });

  it('大わらじの 当たりは ふっとばしを 指定しない（今の 怯みの まま）', () => {
    const r = rig();
    const id = r.m.spawn(OOWARAJI, CENTER + 12, FEET, CENTER, { ai: true, yawDeg: 270 });
    expect(stepUntil(r, () => r.hits.length > 0, 900)).toBeGreaterThan(0);
    expect(r.info(id)).toBeDefined();
    expect(r.hits[0]!.knock).toBeUndefined();
  });
});
