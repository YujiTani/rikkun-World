// PERF-DUO-1 B（#498）: 重い ときだけ 画面の こまかさを 下げる。実時間の コマの 間隔（ms）を 入れて、倍率が 出る。
import { describe, expect, it } from 'vitest';
import { RES_SCALER, createResScaler, type ResScaler } from './resScaler';

/** dt ms の コマを 合わせて ms ぶん 入れる */
function run(s: ResScaler, dt: number, ms: number): number {
  for (let t = 0; t < ms; t += dt) s.push(dt);
  return s.scale;
}
function on(): ResScaler {
  const s = createResScaler(null);
  s.setEnabled(true);
  return s;
}

describe('数の 表', () => {
  it('段と しきい値', () => {
    expect(RES_SCALER).toMatchObject({ steps: [1, 0.85, 0.75], slowMs: 22, slowHoldMs: 2000, fastMs: 17.8, fastHoldMs: 15000, relapseMs: 10000, settleMs: 1000, ignoreMs: 250 });
  });
});

describe('下げる', () => {
  it('22 ms より 長い コマが 2 秒 つづくと 1 段 下がる', () => {
    const s = on();
    expect(run(s, 30, 1950)).toBe(1);
    expect(run(s, 30, 90)).toBe(0.85);
  });
  it('22 ms ちょうどは 下げない', () => {
    expect(run(on(), 22, 60_000)).toBe(1);
  });
  it('段を 変えた 直後 1 秒は 数えない。いちばん 下は 0.75', () => {
    const s = on();
    run(s, 40, 2000);
    expect(s.scale).toBe(0.85);
    expect(run(s, 40, 2960)).toBe(0.85); // 1 秒 ＋ 2 秒 に 少し 足りない
    expect(run(s, 40, 80)).toBe(0.75);
    expect(run(s, 40, 60_000)).toBe(0.75);
  });
  it('とちゅうで 軽く なると 2 秒は 数えなおし', () => {
    const s = on();
    run(s, 30, 1500);
    run(s, 16, 2000);
    expect(run(s, 30, 1500)).toBe(1);
  });
  it('250 ms を こえる コマ（タブの 切りかえ・読みこみ）・0 以下は 数えない', () => {
    const s = on();
    for (let i = 0; i < 100; i++) s.push(251);
    s.push(0);
    s.push(-5);
    expect(s.scale).toBe(1);
  });
  it('重い コマが 1 つ だけ なら 下げない', () => {
    const s = on();
    run(s, 16.7, 3000);
    s.push(250);
    expect(run(s, 16.7, 10_000)).toBe(1);
  });
});

describe('もどす', () => {
  const lowered = (): ResScaler => {
    const s = on();
    run(s, 30, 2040);
    expect(s.scale).toBe(0.85);
    return s;
  };
  it('17.8 ms 以下が 15 秒 つづくと 1 段 もどる', () => {
    const s = lowered();
    expect(run(s, 16, 1000 + 14_900)).toBe(0.85);
    expect(run(s, 16, 200)).toBe(1);
  });
  it('17.8 と 22 の 間は どちらも しない', () => {
    const s = lowered();
    expect(run(s, 20, 60_000)).toBe(0.85);
  });
  it('もどした 後 10 秒 以内に また 下がったら、もう もどさない', () => {
    const s = lowered();
    run(s, 16, 16_100);
    expect(s.scale).toBe(1);
    run(s, 30, 4000);
    expect(s.scale).toBe(0.85);
    expect(run(s, 16, 120_000)).toBe(0.85);
  });
  it('もどした 後 10 秒を すぎて 下がった ときは、また もどす', () => {
    const s = lowered();
    run(s, 16, 16_100);
    run(s, 16, 11_000);
    run(s, 30, 3100);
    expect(s.scale).toBe(0.85);
    expect(run(s, 16, 16_200)).toBe(1);
  });
});

describe('切る・固定', () => {
  it('はじめは 切れて いて 1 の まま', () => {
    expect(run(createResScaler(null), 100, 60_000)).toBe(1);
  });
  it('setEnabled は いつも 1 に もどして 数えなおす（もどさない 印も 消える）', () => {
    const s = on();
    run(s, 30, 2040);
    run(s, 16, 16_100);
    run(s, 30, 4000);
    s.setEnabled(true);
    expect(s.scale).toBe(1);
    run(s, 30, 2040);
    expect(run(s, 16, 16_100)).toBe(1);
    s.setEnabled(false);
    expect(run(s, 40, 10_000)).toBe(1);
  });
  it('固定の 倍率は 切って いても 効き、コマで 変わらない', () => {
    const s = createResScaler(0.75);
    expect(s.scale).toBe(0.75);
    s.setEnabled(true);
    expect(run(s, 16, 60_000)).toBe(0.75);
  });
});
