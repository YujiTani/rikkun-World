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
    expect(RES_SCALER).toMatchObject({ steps: [1, 0.85, 0.75], slowMs: 22, slowHoldMs: 2000, fastMs: 20.5, fastHoldMs: 15000, relapseMs: 10000, settleMs: 1000, ignoreMs: 250 });
    expect(RES_SCALER).toMatchObject({ averageCapMs: 50, fastPenalty: 4, warmupMs: 5000, trialMs: 5000, trialGain: 0.05 });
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
    expect(run(s, 30, 60_000)).toBe(0.75); // 下げて 速く なった (下の 「速く ならない」は 別)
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
  it('20.5 ms 以下が 15 秒 つづくと 1 段 もどる', () => {
    const s = lowered();
    expect(run(s, 16, 1000 + 14_900)).toBe(0.85);
    expect(run(s, 16, 200)).toBe(1);
  });
  it('20.5 と 22 の 間は どちらも しない', () => {
    const s = lowered();
    expect(run(s, 21, 60_000)).toBe(0.85);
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

describe('はね・ひっかかりに 強い', () => {
  const HZ60 = 1000 / 60;
  const lowered = (): ResScaler => {
    const s = on();
    run(s, 30, 2040);
    expect(s.scale).toBe(0.85);
    return s;
  };
  /** 10 秒ごとに はね（spikes）を はさみながら 60 秒 */
  function withSpikes(s: ResScaler, spikes: number[]): number {
    for (let i = 0; i < 6; i++) {
      run(s, HZ60, 10_000);
      for (const ms of spikes) s.push(ms);
    }
    return s.scale;
  }
  it('60Hz で 10 秒に 1 回 33 ms の はねが あっても もどる', () => {
    expect(withSpikes(lowered(), [33])).toBe(1);
  });
  it('平均が 境目を こえる はね（50 ms が 3 つ）が 10 秒ごとに あっても もどる（数えは 0 に しない）', () => {
    expect(withSpikes(lowered(), [50, 50, 50])).toBe(1);
  });
  it('50Hz（20 ms）でも もどる', () => {
    expect(run(lowered(), 20, 17_000)).toBe(1);
  });
  it('200〜250 ms の ひっかかり 2 回 だけでは 下がらない', () => {
    const s = on();
    run(s, HZ60, 3000);
    s.push(250);
    run(s, HZ60, 500);
    s.push(200);
    expect(run(s, HZ60, 10_000)).toBe(1);
  });
});

describe('下げても 速く ならない とき（30fps 固定など）', () => {
  const HZ30 = 1000 / 30;
  it('いちばん 下で 5 秒 たったら 1 に もどして、その 遊びの 間は 止める', () => {
    const s = on();
    run(s, HZ30, 2100);
    run(s, HZ30, 3100);
    expect(s.scale).toBe(0.75);
    expect(run(s, HZ30, 4800)).toBe(0.75);
    expect(run(s, HZ30, 300)).toBe(1);
    expect(run(s, HZ30, 60_000)).toBe(1);
    expect(run(s, 40, 60_000)).toBe(1);
    s.setEnabled(true); // 入れなおすと 数えなおす
    expect(run(s, 40, 2100)).toBe(0.85);
  });
  it('5% 以上 速く なって いれば 下げた まま', () => {
    const s = on();
    run(s, 40, 2000);
    run(s, 40, 3040);
    expect(s.scale).toBe(0.75);
    expect(run(s, 30, 60_000)).toBe(0.75);
  });
});

describe('用意が できるまで 数えない', () => {
  it('用意の 前と、その あと 5 秒は 数えない', () => {
    const s = on();
    let ready = false;
    s.setGate(() => ready);
    expect(run(s, 40, 30_000)).toBe(1);
    ready = true;
    expect(run(s, 40, 6900)).toBe(1); // 5 秒 ＋ 2 秒 に 少し 足りない
    expect(run(s, 40, 200)).toBe(0.85);
  });
});
