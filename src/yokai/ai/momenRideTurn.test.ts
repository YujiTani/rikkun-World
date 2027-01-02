import { describe, expect, it } from 'vitest';
import { ride } from './momenRideKit';
import { CENTER, flat, flatWorld } from './momenTestKit';
import { RIDE_TUNING } from './rideTuning';

/**
 * MOMEN-1 §4.5（オーナー 2027-01-03）: 乗る とき 友だちは 向きを 変えない。カメラも 回さない。
 * 前・うしろ・左右の 入力が 入ってから、なめらかに カメラの 向きへ 向く。
 */
const diff = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** 東に いる 友だち（こちら = 西を 向いて 固定）に、カメラ 東向き の まま 乗る */
function boarded() {
  const s = ride({ world: flatWorld(320, 96) });
  const id = s.friend(1, 3);
  s.pin(id);
  s.step(60); // こちらを 向き終わる まで
  const before = s.r.info(id).yawDeg;
  expect(s.mount(1, id)).toBe('front');
  s.step(2);
  return { s, id, before };
}

describe('乗る とき 向きを 変えない', () => {
  it('乗っても 友だちは こちらを 向いた まま。カメラを 回しても、上下しても 変わらない', () => {
    const { s, id, before } = boarded();
    expect(diff(before, 270)).toBeLessThan(10);
    expect(diff(s.info(1)!.yawDeg, before)).toBeLessThan(0.01);
    s.step(60);
    s.cam[1] = 20;
    s.press(1, { up: true });
    s.step(60);
    expect(diff(s.info(1)!.yawDeg, before)).toBeLessThan(0.01);
    expect(diff(s.r.info(id).yawDeg, before)).toBeLessThan(0.01);
    expect(s.cam[1], 'カメラは 勝手に 回らない').toBe(20);
  });

  it('前を 押すと なめらかに カメラの 向きへ。カメラは 回らない', () => {
    const { s, id, before } = boarded();
    s.press(1, { forward: true });
    s.step(1);
    expect(diff(s.info(1)!.yawDeg, before)).toBeGreaterThan(1);
    expect(diff(s.info(1)!.yawDeg, before)).toBeLessThanOrEqual(RIDE_TUNING.alignDegPerSec / 60 + 0.01);
    s.step(60);
    expect(diff(s.info(1)!.yawDeg, 90)).toBeLessThan(0.01);
    expect(s.cam[1]).toBe(90);
    const a = s.friendPos(id);
    s.step(60);
    expect(flat(a, s.friendPos(id))).toBeGreaterThan(6);
    // 向いた あとは 今の 決まり: カメラに ついて くる
    s.cam[1] = 200;
    s.step(1);
    expect(diff(s.info(1)!.yawDeg, 200)).toBeLessThan(0.01);
  });

  it('A・D は カメラも いっしょに 90 度/秒。向き終わる 時の 差は カメラに 入れない', () => {
    const { s } = boarded();
    s.press(1, { right: true });
    s.step(60);
    expect(diff(s.cam[1], 180)).toBeLessThan(2);
    expect(diff(s.info(1)!.yawDeg, s.cam[1])).toBeLessThan(2);
  });

  it('動かさずに 降りる 間も 向きは 変わらない', () => {
    const { s, before } = boarded();
    s.press(1, { getOff: true });
    s.step(1);
    for (let i = 0; i < 200 && s.info(1)?.stage !== 'off' && s.info(1); i++) {
      expect(diff(s.info(1)!.yawDeg, before)).toBeLessThan(0.01);
      s.step(1);
    }
  });

  it('2 人乗り: うしろの 人の 入力では 向きは 変わらない', () => {
    const s = ride({ two: true });
    const id = s.friend(1, 3);
    s.pin(id);
    s.mount(1, id);
    s.step(2);
    const before = s.info(1)!.yawDeg;
    Object.assign(s.p2.position, { x: CENTER, y: s.p2.position.y, z: CENTER + 2 });
    s.board2(id);
    s.press(2, { forward: true, right: true });
    s.step(60);
    expect(diff(s.info(1)!.yawDeg, before)).toBeLessThan(0.01);
    expect(diff(s.info(2)!.yawDeg, before)).toBeLessThan(0.01);
  });
});
