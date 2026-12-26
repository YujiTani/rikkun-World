import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIXED_DT, Game } from './Game';
import { wireCaveView } from './wire/caveView';

// WebGL の ない 所で Game を 作る（描く 道だけ にせもの）
vi.mock('three', async (orig) => {
  class FakeRenderer {
    readonly domElement = {};
    readonly info = { render: { calls: 0, triangles: 0, points: 0, frame: 0 }, memory: { geometries: 0, textures: 0 } };
    setOpaqueSort(): void {}
    setTransparentSort(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
  }
  return { ...(await orig<typeof import('three')>()), WebGLRenderer: FakeRenderer };
});

/** 入れ物（大きさを 読んだ 回数を 数える） */
const box = { w: 800, h: 600, reads: 0 };
const container = {
  get clientWidth(): number {
    box.reads++;
    return box.w;
  },
  get clientHeight(): number {
    return box.h;
  },
  appendChild: () => {},
} as unknown as HTMLElement;

let frame: (now: number) => void = () => {};
let resize: () => void = () => {};
let now = 0;

beforeEach(() => {
  Object.assign(box, { w: 800, h: 600, reads: 0 });
  now = 0;
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    location: { search: '' },
    innerWidth: 800,
    innerHeight: 600,
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'resize') resize = fn;
    },
    removeEventListener: () => {},
  });
  vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => {
    frame = fn;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(performance, 'now').mockReturnValue(0);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 実時間の コマを 1 つ（steps こぶんの 時間が たった） */
function runFrame(steps: number): void {
  now += steps * FIXED_DT * 1000 + 0.001;
  frame(now);
}

describe('画面の 大きさは 1 コマに 1 回だけ 読む（PERF-DUO-1 A3）', () => {
  it('同じ コマの 中では 何度 呼んでも 読むのは 1 回。out にも 同じ 値', () => {
    const game = new Game(container);
    box.reads = 0;
    expect(game.viewSize()).toEqual({ w: 800, h: 600 });
    const once = box.reads;
    const out = { w: 0, h: 0 };
    expect(game.viewSize(out)).toBe(out);
    expect(out).toEqual({ w: 800, h: 600 });
    game.viewSize();
    expect(box.reads).toBe(once);
  });

  it('次の 実時間の コマ（止まっている 間も）・step()・resize・renderNow() の あとは 新しい 値', () => {
    const game = new Game(container);
    game.start();
    const renew: [string, () => void][] = [
      ['実時間の コマ', () => runFrame(1)],
      ['一時停止の コマ', () => { game.paused = true; runFrame(1); game.paused = false; }],
      ['step()', () => game.step(1)],
      ['resize', () => resize()],
      ['renderNow()', () => game.renderNow()],
    ];
    let w = 800;
    for (const [name, run] of renew) {
      expect(game.viewSize().w, name).toBe(w);
      box.w = ++w;
      run();
      expect(game.viewSize().w, name).toBe(w);
    }
  });
});

describe('このコマの 何ステップ目か（PERF-DUO-1 A4）', () => {
  it('実時間の コマは 0 から 数える。step() は いつも 0', () => {
    const game = new Game(container);
    const seen: number[] = [];
    game.onUpdate(() => seen.push(game.frameStep));
    game.start();
    runFrame(5);
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    seen.length = 0;
    game.step(3);
    expect(seen).toEqual([0, 0, 0]);
  });

  it('ヒットストップで 世界が 止まった ステップは 数えない', () => {
    const game = new Game(container);
    const seen: number[] = [];
    game.onUpdate(() => seen.push(game.frameStep));
    game.start();
    game.hitStop(2);
    runFrame(5);
    expect(seen).toEqual([0, 1, 2]);
  });
});

describe('区画を 描く コマは 地下を かくす 計算を 前もって しない（PERF-DUO-1 A2）', () => {
  function setup(world: boolean, view: boolean) {
    const game = new Game(container);
    const applyView = vi.fn();
    wireCaveView(game, { applyView });
    game.setWorldPass({ active: () => world, render: () => {} });
    game.setViewPass({ active: () => view, render: () => {} });
    game.renderWorldFrame();
    return { game, applyView };
  }

  it('分割の 道が 描く コマは 呼ばない', () => {
    expect(setup(false, true).applyView).not.toHaveBeenCalled();
  });

  it('1 人・全面の 光の 道では game.camera で 呼ぶ', () => {
    for (const [world, view] of [[false, false], [true, false], [true, true]] as const) {
      const { game, applyView } = setup(world, view);
      expect(applyView, `worldPass=${world} viewPass=${view}`).toHaveBeenCalledTimes(1);
      expect(applyView).toHaveBeenCalledWith(game.camera);
    }
  });
});
