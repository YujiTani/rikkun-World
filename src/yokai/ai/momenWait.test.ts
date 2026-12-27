import { describe, expect, it } from 'vitest';
import type { Vec3, YokaiTitle } from '../../contracts';
import { KIND_AI } from './config';
import { CENTER, FEET, KIND, blocks, flat, rig, stepUntil, until, type Rig } from './momenTestKit';
import { SENSE } from './senseTuning';
import { SOAR_TUNING as T } from './soarTuning';

/**
 * MOMEN-1（docs/design/MOMEN-1.md §4.3・§6）PR1 の ユニット: AC79・80（山を よける・反対まわり）・82・83（忘れる・去る）。
 */

/** プレイヤーの 頭の 上の 小さい 屋根（5×5・足から 3）。線が 通らず、攻撃が 始まらなく なる */
function smallRoof(r: Rig): void {
  const p = r.player.position;
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  r.world.fill(x - 2, p.y + 3, z - 2, x + 2, p.y + 3, z + 2, 'stone');
}

/** 輪の 北と 南の 両がわに、上の面が 足から top の 山を 置いて、まわらせる。each に 毎ステップの ようすを 渡す */
function circleWithMountains(top: number, each: (s: { p: Vec3; over: boolean; i: number }) => void) {
  const r = rig();
  const id = r.spawn();
  r.step(5);
  expect(r.phase(id)).toBe('circle');
  smallRoof(r);
  const C = Math.floor(CENTER);
  for (const [z0, z1] of [[C - 11, C - 6], [C + 6, C + 11]] as const) r.world.fill(C - 2, FEET, z0, C + 2, FEET + top - 1, z1, 'stone');
  const before = blocks(r);
  for (let i = 0; i < 560; i++) {
    r.step(1);
    expect(r.phase(id), `${i}: まわりつづける`).toBe('circle');
    const p = r.info(id).position;
    const half = KIND_AI[KIND].radius - 1e-3;
    for (let x = Math.floor(p.x - half); x <= Math.floor(p.x + half); x++)
      for (let z = Math.floor(p.z - half); z <= Math.floor(p.z + half); z++)
        for (let y = Math.floor(p.y + 1e-3); y <= Math.floor(p.y + KIND_AI[KIND].height - 1e-3); y++) expect(r.world.isSolid(x, y, z), `${i}: 体が ブロックに 重ならない`).toBe(false);
    const over = r.world.isSolid(Math.floor(p.x), FEET + top - 1, Math.floor(p.z));
    each({ p: { ...p }, over, i });
  }
  expect(blocks(r), 'ブロックは 変わらない').toBe(before);
}

describe('AC79: 山を 上へ よける', () => {
  it('山の 上は 足から 14（あき 4）、すぎると 12 に もどる', () => {
    const top = 10;
    let overCount = 0;
    let backCount = 0;
    circleWithMountains(top, ({ p, over, i }) => {
      const h = p.y - FEET;
      if (over) {
        overCount++;
        expect(h - top, `${i}: 真下との あき`).toBeGreaterThanOrEqual(T.minGroundGap - 0.1);
        expect(h, `${i}`).toBeLessThanOrEqual(top + T.minGroundGap + 0.5);
      } else if (overCount > 0 && Math.abs(p.z - CENTER) < 1.5) {
        backCount++;
        expect(Math.abs(h - T.circleHeight), `${i}: もどる`).toBeLessThanOrEqual(0.5);
      }
    });
    expect(overCount, '山の 上を 通る').toBeGreaterThan(0);
    expect(backCount, '山を すぎた 所も 通る').toBeGreaterThan(0);
  });
});

describe('AC80: 反対まわり', () => {
  it('足から 16 より 上がれない 山では、向きを 反対にして まわりつづける', () => {
    let prevAngle: number | null = null;
    let dir = 0;
    let turns = 0;
    let late = 0;
    circleWithMountains(13, ({ p, i }) => {
      expect(p.y - FEET, `${i}`).toBeLessThanOrEqual(T.circleHeight + T.climbMax + 0.1);
      const a = Math.atan2(p.z - CENTER, p.x - CENTER);
      if (prevAngle !== null) {
        const d = Math.atan2(Math.sin(a - prevAngle), Math.cos(a - prevAngle));
        if (Math.abs(d) > 1e-4) {
          if (dir !== 0 && Math.sign(d) !== dir) turns++;
          dir = Math.sign(d);
        }
        if (i >= 360) late += Math.abs(d);
      }
      prevAngle = a;
    });
    expect(turns).toBeGreaterThanOrEqual(1);
    expect(turns, '山の 間を 行き来する だけ（毎ステップ 向きを かえない）').toBeLessThanOrEqual(6);
    expect(late, '終わりの 200 ステップも まわって いる（ラジアン）').toBeGreaterThan(1);
  });
});

type LoseBy = 'far' | 'high';
/** プレイヤーを 子から「よこに はなれすぎ」か「高さの 差が 大きすぎ」の 所へ 動かす */
function loseBy(r: Rig, id: number, by: LoseBy): void {
  const e = r.info(id).position;
  const P = r.player.position;
  if (by === 'high') {
    P.y = e.y - (T.chaseDy + 1);
    return;
  }
  // 子から 見て、今の 場所と 反対の がわへ（忘れた 子が さがしに 行っても 近づかない）
  const d = flat(e, P);
  const far = SENSE.kinds[KIND].giveUp + 1;
  r.player.position = { x: e.x + ((e.x - P.x) / d) * far, y: P.y, z: e.z + ((e.z - P.z) / d) * far };
}
/** 高さの 差を 作れる ように、足の 高さから 20 上に いる プレイヤーを まわって いる 子 */
function circlingHigh(title: YokaiTitle = 'none'): { r: Rig; id: number } {
  const base = FEET + 20;
  const r = rig({ player: { x: CENTER, y: base, z: CENTER } });
  const id = r.m.spawn(KIND, CENTER + 8, base + T.circleHeight, CENTER, { ai: true, yawDeg: 270, title });
  r.step(10);
  expect(r.phase(id)).toBe('circle');
  return { r, id };
}

describe('AC82: 高さの 差で 忘れる', () => {
  for (const by of ['far', 'high'] as const) {
    it(`${by === 'high' ? '差 25' : 'よこ 33'}: 2 ステップ 以内に 忘れて 攻撃しない。もどると また 気づく`, () => {
      const { r, id } = circlingHigh();
      const base = r.player.position.y;
      loseBy(r, id, by);
      r.step(2);
      expect(r.info(id).state).toBe('search');
      expect(r.phase(id)).toBe('idle');
      for (let i = 0; i < 200; i++) {
        r.step(1);
        expect(r.info(id).state, `${i}`).not.toBe('attack');
      }
      const e = r.info(id).position;
      r.player.position = { x: e.x - 8, y: Math.min(base, e.y - T.circleHeight), z: e.z };
      expect(stepUntil(r, () => r.info(id).state === 'chase', 5), 'また 気づく').toBeGreaterThan(0);
    });
  }
});

/** AC83 の 4 つの 場面を 作る。k = 数え始めから 返すまでに もう すすんだ ステップ（なければ 0） */
const WAITING: readonly (readonly [string, (title: YokaiTitle) => { r: Rig; id: number; k?: number }])[] = [
  [
    '① 一度も 気づかない（よこ 40）',
    (title) => {
      const r = rig();
      return { r, id: r.spawn(40, T.circleHeight, { title }) };
    },
  ],
  ...(['far', 'high'] as const).map(
    (by) =>
      [
        `② 追って いる 間に ${by === 'high' ? '高さの 差 25' : 'よこ 33'}`,
        (title: YokaiTitle) => {
          const got = circlingHigh(title);
          smallRoof(got.r);
          got.r.step(100);
          loseBy(got.r, got.id, by);
          return got;
        },
      ] as const,
  ),
  [
    '③ 出て 300 ステップで 気づき、攻撃を 始められない',
    (title) => {
      const r = rig({ player: { x: CENTER - 32, y: FEET, z: CENTER } });
      const id = r.m.spawn(KIND, CENTER + 8, FEET + T.circleHeight, CENTER, { ai: true, yawDeg: 270, title });
      r.step(300);
      expect(r.phase(id)).toBe('idle');
      r.player.position.x = CENTER;
      r.step(1);
      expect(r.phase(id), '気づく').toBe('circle');
      smallRoof(r);
      return { r, id };
    },
  ],
  [
    '④ 1 回 攻撃した あと、攻撃を 始められない',
    (title) => {
      const r = rig();
      const id = r.spawn(8, T.circleHeight, { title });
      r.step(5);
      expect(r.phase(id)).toBe('circle');
      // 攻撃の 前に 屋根の 下で 100 ステップ まつ（攻撃の おわりで 0 に もどさず、止めるだけ だと 早く 去る）
      smallRoof(r);
      r.step(100);
      const p = r.player.position;
      r.world.fill(Math.floor(p.x) - 2, p.y + 3, Math.floor(p.z) - 2, Math.floor(p.x) + 2, p.y + 3, Math.floor(p.z) + 2, 'air');
      expect(r.m.attackNow(id), '合図を 始められる').not.toBeNull();
      until(r, id, 'recover');
      until(r, id, 'rise');
      // 上がり始めは 子が 屋根の 高さに いる ので、屋根より 上に 出てから 置く
      const k = stepUntil(r, () => r.info(id).position.y - p.y >= 5, 120);
      expect(k).toBeGreaterThan(0);
      smallRoof(r);
      return { r, id, k };
    },
  ],
];

describe('AC83: 去るまでの 数え方', () => {
  const leaveWhys = (r: Rig) => r.m.takeHookEvents().flatMap((e) => (e.type === 'leave' ? [e.why] : []));

  for (const [name, setup] of WAITING) {
    it(`${name}: そこから 600 ステップ（±5）で 去る`, () => {
      const { r, id, k = 0 } = setup('none');
      expect(leaveWhys(r)).toEqual([]);
      const why: unknown[] = [];
      const n = stepUntil(r, () => why.length > 0, T.giveUpSteps + 100, () => {
        expect(r.soar(id)?.phase === 'windup').toBe(false);
        why.push(...leaveWhys(r));
      });
      expect(why).toEqual(['forget']);
      expect(Math.abs(n + k - T.giveUpSteps), `${n} + ${k}`).toBeLessThanOrEqual(5);
    });

    it(`${name}: ヌシは 1,200 ステップ たっても 去らず、朝には 去る`, () => {
      const { r, id } = setup('nushi');
      r.m.takeHookEvents();
      r.step(1200);
      expect(leaveWhys(r)).toEqual([]);
      expect(r.info(id).state).not.toBe('leaving');
      r.clock.phase = 'dawn';
      r.step(r.m.config.yokaiLeaveTicks);
      expect(leaveWhys(r)).toEqual(['dawn']);
    });
  }
});
