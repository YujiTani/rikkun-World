import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../contracts';
import { pairApi } from './yukiPairTestKit';
import { CENTER, FEET, ONNA, flatWorld, yukiRig } from './yukiTestKit';

/**
 * YUKI-1 AC20（§4.4「ためし方」）: 見てから よける 子が、2 つの わざが どう 重なっても 1 回も 当たらない。
 * 子は 合図が 始まった 18 ステップ あとに 1 回だけ、16 方向と 止まる から「ゆとり」が いちばん 大きい 向きを えらび、4.0 で まっすぐ 歩く。
 * 当たる 所の 大きさは §4.4 の 表（体の ゆとり 込み）。むてきは ない（damage が 呼ばれた 回数を 数える）。
 */

type OnnaMove = 'breath' | 'icicle' | 'freeze';
type JijiiMove = 'staff' | 'snowball';
interface XZ {
  x: number;
  z: number;
}
interface Box {
  min: Vec3;
  max: Vec3;
}
interface Shadow extends XZ {
  owner: number;
}

const P0: XZ = { x: 48.5, z: CENTER };
const WALK = 4 / 60;
const BODY = 0.3;
const BIG = 9;

/** 2 点の 線が 壁の 板（上から 見た 形）を 通るか */
function crosses(a: XZ, b: XZ, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const k of ['x', 'z'] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < box.min[k] || a[k] > box.max[k]) return false;
      continue;
    }
    let u = (box.min[k] - a[k]) / d;
    let v = (box.max[k] - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}
const unit = (from: XZ, to: XZ): XZ => {
  const n = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  return { x: (to.x - from.x) / n, z: (to.z - from.z) / n };
};
/** 向き u から 見た 前後 a・横 l */
const local = (o: XZ, u: XZ, p: XZ) => ({ a: (p.x - o.x) * u.x + (p.z - o.z) * u.z, l: Math.abs((p.x - o.x) * u.z - (p.z - o.z) * u.x) });

/** 1 歩: 壁は じくごとに 止まり、妖怪の 体は ふちを すべる */
function walk(p: XZ, d: XZ, walls: Box[], bodies: (XZ & { r: number })[]): XZ {
  const q = { ...p };
  for (const k of ['x', 'z'] as const) {
    const t = { ...q, [k]: q[k] + d[k] * WALK };
    if (!walls.some((w) => t.x > w.min.x - BODY && t.x < w.max.x + BODY && t.z > w.min.z - BODY && t.z < w.max.z + BODY)) q[k] = t[k];
  }
  for (const b of bodies) {
    const n = Math.hypot(q.x - b.x, q.z - b.z);
    if (n < b.r && n > 1e-6) {
      q.x = b.x + ((q.x - b.x) / n) * b.r;
      q.z = b.z + ((q.z - b.z) / n) * b.r;
    }
  }
  return q;
}
const DIRS: XZ[] = [...Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 8), z: Math.sin((i * Math.PI) / 8) })), { x: 0, z: 0 }];

interface Cast {
  move: OnnaMove | JijiiMove;
  start: number;
  origin: XZ;
  /** 始まりの ときの プレイヤーの 方 */
  aim: XZ;
  /** 雪玉の 向きが 決まった あとの 向き */
  locked?: XZ;
}
/** 今（k）から 見て わかって いる 当たる 所: (ステップ, 場所) → ゆとり */
function threats(c: Cast, k: number, now: XZ, walls: Box[], shadows: Shadow[]): { from: number; to: number; margin: (p: XZ, at: number) => number | null }[] {
  const s = c.start;
  const seen = (p: XZ) => !walls.some((w) => crosses(c.origin, p, w));
  switch (c.move) {
    case 'staff':
      return [{ from: s + 60, to: s + 60, margin: (p) => (({ a, l }) => Math.max(l - 1.3, a - 3.1, -a))(local(c.origin, c.aim, p)) }];
    case 'freeze': // 輪は 氷の 壁に 関係ない
      return [{ from: s + 94, to: s + 94, margin: (p) => Math.hypot(p.x - c.origin.x, p.z - c.origin.z) - 3 }];
    case 'icicle':
      return shadows.map((sh, i) => {
        const at = s + [76, 80, 84][i]!;
        return { from: at, to: at, margin: (p: XZ) => Math.hypot(p.x - sh.x, p.z - sh.z) - 0.9 };
      });
    case 'breath':
      return [
        {
          from: s + 55,
          to: s + 114,
          margin: (p, at) => {
            if (!seen(p)) return BIG;
            const { a, l } = local(c.origin, c.aim, p);
            const reach = Math.min(5, (5 * (at - s - 54)) / 18);
            return Math.max(l - (a * Math.tan((20 * Math.PI) / 180) + 0.7), a - reach, -a);
          },
        },
      ];
    case 'snowball': {
      const u = k >= s + 42 && c.locked ? c.locked : unit(c.origin, now);
      // 玉は s+63 に 0.6 前から 7 で 飛ぶ。玉が 場所の よこを 通る ステップだけ 見る
      return [
        {
          from: s + 63,
          to: s + 63 + Math.ceil((14 * 60) / 7),
          margin: (p, at) => {
            const { a, l } = local(c.origin, u, p);
            const ball = 0.6 + ((at - s - 63) * 7) / 60;
            if (Math.abs(ball - a) > 7 / 60) return null;
            return seen(p) ? l - 0.8 : BIG;
          },
        },
      ];
    }
  }
}
/** その 向きへ 歩き続けた ときの ゆとり（小さい 方） */
function score(dir: XZ, k: number, pos: XZ, casts: Cast[], walls: Box[], bodies: (XZ & { r: number })[], shadows: Shadow[]): number {
  const list = casts.flatMap((c) => threats(c, k, pos, walls, shadows)).filter((t) => t.to > k);
  if (!list.length) return 0;
  const end = Math.max(...list.map((t) => t.to));
  let p = pos;
  let min = BIG;
  for (let at = k + 1; at <= end; at++) {
    p = walk(p, dir, walls, bodies);
    for (const t of list) {
      if (at < t.from || at > t.to) continue;
      const m = t.margin(p, at);
      if (m !== null && m < min) min = m;
    }
  }
  return min;
}

type Wall = 'none' | 'onna' | 'jijii';
interface Combo {
  onna: OnnaMove;
  jijii: JijiiMove;
  offset: number;
  dO: number;
  dJ: number;
  deg: number;
  wall: Wall;
}
/** はじめの 距離・壁で、先に 始まる わざが 使えない 組は はぶく */
function usable(c: Combo): boolean {
  const onnaFirst = c.offset >= 0;
  const jijiiFirst = c.offset <= 0;
  if (onnaFirst && c.onna === 'freeze' && c.dO > 3) return false;
  if (onnaFirst && c.onna === 'breath' && c.wall === 'onna') return false;
  if (jijiiFirst && c.jijii === 'staff' && c.dJ > 2.2) return false;
  if (jijiiFirst && c.jijii === 'snowball' && (c.dJ < 3 || c.wall === 'jijii')) return false;
  return true;
}

function sim(r: ReturnType<typeof yukiRig>, c: Combo): { hits: number; decisions: number; second: boolean } | null {
  r.m.clear();
  r.m.takeHookEvents();
  r.hits.length = 0;
  r.player.position = { x: P0.x, y: FEET, z: P0.z };
  const rad = (c.deg * Math.PI) / 180;
  const o = { x: P0.x + c.dO, z: P0.z };
  const j = { x: P0.x + c.dJ * Math.cos(rad), z: P0.z + c.dJ * Math.sin(rad) };
  const onnaId = r.spawn({ kind: ONNA, x: o.x, z: o.z });
  const jijiiId = r.spawn({ x: j.x, z: j.z });
  if (c.wall !== 'none') {
    const at = c.wall === 'onna' ? o : j;
    // 壁が プレイヤーと 重なる 所（近すぎる）では 出せないので、その 組は ためさない
    if (!pairApi(r.m).placeIceWall(jijiiId, { x: at.x, y: FEET, z: at.z }, { x: P0.x, y: FEET, z: P0.z })) return null;
  }
  const walls: Box[] = r.m.iceWalls().map((w) => w.box);
  const bodies = [
    { ...o, r: 0.35 + BODY },
    { ...j, r: 0.6 + BODY },
  ];
  const startO = Math.max(0, -c.offset);
  const startJ = Math.max(0, c.offset);
  const casts: Cast[] = [];
  let shadows: Shadow[] = [];
  let dir: XZ = { x: 0, z: 0 };
  let decisions = 0;
  let appeared = 0;
  const last = Math.max(startO, startJ) + 180;
  for (let k = 0; k < last; k++) {
    const pos = { x: r.player.position.x, z: r.player.position.z };
    for (const [id, move, start, origin] of [
      [onnaId, c.onna, startO, o],
      [jijiiId, c.jijii, startJ, j],
    ] as const) {
      if (k === start) {
        r.m.attackNow(id, move as never);
        if ((r.m.moveInfo(id)?.move as string) === move) appeared++;
        casts.push({ move, start, origin, aim: unit(origin, pos) });
      }
    }
    for (const x of casts) if (x.move === 'snowball' && k === x.start + 42) x.locked = unit(x.origin, pos);
    if (k === startO + 18 || k === startJ + 18) {
      shadows = (r.m as unknown as { icicleShadows(): Shadow[] }).icicleShadows().filter((s) => s.owner === onnaId);
      let best = -Infinity;
      for (const d of DIRS) {
        const v = score(d, k, pos, casts, walls, bodies, shadows);
        if (v > best + 1e-9) {
          best = v;
          dir = d;
        }
      }
      decisions++;
    }
    const next = walk(pos, dir, walls, bodies);
    r.player.position = { x: next.x, y: FEET, z: next.z };
    r.step(1);
  }
  return { hits: r.hits.length, decisions, second: appeared === 2 };
}

const OFFSETS = Array.from({ length: 13 }, (_, i) => -120 + i * 20);
const ANGLES = Array.from({ length: 7 }, (_, i) => i * 30);
/** つららの 影の 向きは 10 こ（同じ 係で 出しなおすと 体の id が かわり、別の 列に なる）。1 本 5 秒の ために シードの ちがう 2 本（5 こずつ）に わける */
const CASES = (['breath', 'icicle', 'freeze'] as const).flatMap((onna) =>
  (['staff', 'snowball'] as const).flatMap((jijii) => OFFSETS.flatMap((offset) => (onna === 'icicle' ? [0, 1] : [0]).map((half) => [onna, jijii, offset, half] as const))),
);

describe('AC20: 重なった ときの よけ場所', () => {
  it.each(CASES)('%s × %s ずれ %i（%i）: 当たり 0', (onna, jijii, offset, half) => {
    // id は 1 本の 中で 数百まで なので、シードを 大きく はなすと 2 本の 列は 重ならない
    const r = yukiRig({ world: flatWorld(), seed: 1 + half * 100_000 });
    // 壁の 組が 黙って 全部 はぶかれない ように、使える 組と 実際に ためした 組を 数える
    const walled = { onna: { usable: 0, tried: 0 }, jijii: { usable: 0, tried: 0 } };
    const bad: string[] = [];
    for (const dO of [3, 5])
      for (const dJ of [2, 4])
        for (const deg of ANGLES)
          for (const wall of ['none', 'onna', 'jijii'] as const) {
            const c: Combo = { onna, jijii, offset, dO, dJ, deg, wall };
            if (!usable(c)) continue;
            if (wall !== 'none') walled[wall].usable++;
            for (let n = 0; n < (onna === 'icicle' ? 5 : 1); n++) {
              const got = sim(r, c);
              if (!got) break;
              if (wall !== 'none' && n === 0) walled[wall].tried++;
              const tag = `${dO}/${dJ}/${deg}/${wall}#${n}`;
              if (!got.second) bad.push(`${tag} わざが 出ない`);
              if (got.decisions !== (offset === 0 ? 1 : 2)) bad.push(`${tag} 向き ${got.decisions} 回`);
              if (got.hits) bad.push(`${tag} 当たり ${got.hits}`);
            }
          }
    expect(bad).toEqual([]);
    for (const k of ['onna', 'jijii'] as const) if (walled[k].usable > 0) expect(walled[k].tried, `${k} の 前の 壁を ためした 組`).toBeGreaterThan(0);
  });
});
