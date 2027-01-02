import { afterEach, describe, expect, it, vi } from 'vitest';
import { IttanMomen } from '../models/ittan_momen';
import { hopAt } from './rideControls';
import { ride } from './momenRideKit';
import { CENTER, FEET, flatWorld } from './momenTestKit';
import { findRideSpot } from './rideSpot';

/** MOMEN-1 §4.5・§3.4・§4.8 と 見本の 降りかた（見た目）: 首ふり・休み中の ゲージ・あくび・降りた あとの 友だち */
afterEach(() => void vi.restoreAllMocks());

describe('乗れない ときの 首ふり（§4.5）', () => {
  it('ゲージが 足りないと 首を ふる。乗れる ときは ふらない', () => {
    const shake = vi.spyOn(IttanMomen.prototype, 'shake');
    const s = ride();
    const id = s.friend(1, 3);
    s.pin(id);
    s.api.setMomenGauge(1, 10);
    expect(s.mount(1, id)).toBe('sleepy');
    expect(shake).toHaveBeenCalledTimes(1);
    s.api.setMomenGauge(1, 100000);
    expect(s.mount(1, id)).toBe('front');
    expect(shake).toHaveBeenCalledTimes(1);
  });
});

describe('のこり 1 分の あくび（1 飛行 1 回）', () => {
  it('知らせの ステップに 1 回だけ', () => {
    const yawn = vi.spyOn(IttanMomen.prototype, 'yawn');
    const s = ride();
    s.board();
    s.api.setMomenGauge(1, s.config.momenNoticeSteps! + 5);
    s.step(60);
    expect(yawn).toHaveBeenCalledTimes(1);
  });
});

describe('降りた あとの 友だち（見本: 横へ どいて、前で こちらを 向く）', () => {
  it('人の 着く所は そのまま。友だちは 前へ まわって 6 ブロック 以内で こちらを 向く', () => {
    const s = ride();
    const id = s.board();
    s.press(1, { getOff: true });
    s.until(() => s.info(1) === null, 300);
    const landed = { ...s.person(1) };
    s.step(90);
    const f = s.friendPos(id);
    expect(s.person(1)).toEqual(landed);
    expect(landed.y).toBeCloseTo(FEET, 1);
    const d = Math.hypot(f.x - landed.x, f.z - landed.z);
    expect(d).toBeGreaterThan(2.5);
    expect(d).toBeLessThan(6);
  });
});

describe('休み中の ゲージを 出す 時（§3.4）', () => {
  it('6 ブロック 以内で 自分の 友だちを ねらった ときだけ', () => {
    const s = ride();
    const id = s.friend(1, 3);
    s.pin(id);
    const api = s.r.m;
    expect(api.momenRideHintState(1, ...s.aim(1, id)).near).toBe(true);
    const [origin] = s.aim(1, id);
    expect(api.momenRideHintState(1, origin, { x: 0, y: 1, z: 0 }).near).toBe(false);
    s.person(1).x -= 5;
    expect(api.momenRideHintState(1, ...s.aim(1, id)).near, '6 より 遠い').toBe(false);
  });
});

describe('ぴょんと とぶ 道（見た目だけ）', () => {
  it('はじめと おわりは その 場所、まん中は 山の ぶん 高い', () => {
    const a = { x: 0, y: 2, z: 0 };
    const b = { x: 4, y: 0, z: 2 };
    const out = { x: 0, y: 0, z: 0 };
    expect(hopAt(a, b, 0, 0.6, out)).toEqual(a);
    expect(hopAt(a, b, 1, 0.6, out)).toEqual(b);
    expect(hopAt(a, b, 0.5, 0.6, out)).toEqual({ x: 2, y: 1.6, z: 1 });
  });
});

describe('高い 所から 降りる 所は、上から 下りて こられる 所', () => {
  it('体の はばが 木の 葉に かかる 列は えらばない。葉より 低い 所を 飛んで いれば 下でも よい', () => {
    const w = flatWorld();
    const x = Math.floor(CENTER);
    // 真下の 列は 空いて いて、となりの 列だけに 葉
    w.fill(x + 1, FEET + 6, x, x + 1, FEET + 7, x, 'leaves');
    const high = findRideSpot(w, { x: CENTER, y: FEET + 12, z: CENTER }, { range: 48 })!;
    expect(Math.hypot(high.x - CENTER, high.z - CENTER)).toBeGreaterThan(0.5);
    const low = findRideSpot(w, { x: CENTER, y: FEET + 1, z: CENTER }, { range: 48 })!;
    expect(Math.hypot(low.x - CENTER, low.z - CENTER)).toBeLessThan(0.5);
  });
});
