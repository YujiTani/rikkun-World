// PERF-DUO-1 B（#498）: Game の 実時間の 道と 画面の こまかさの 倍率。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from './Game';

const log: string[] = [];
vi.mock('three', async (orig) => {
  class FakeRenderer {
    readonly domElement = {};
    readonly info = { render: { calls: 0, triangles: 0, points: 0, frame: 0 }, memory: { geometries: 0, textures: 0 } };
    setOpaqueSort(): void {}
    setTransparentSort(): void {}
    setPixelRatio(v: number): void {
      log.push(`ratio ${v}`);
    }
    setSize(): void {}
    render(): void {
      log.push('render');
    }
  }
  return { ...(await orig<typeof import('three')>()), WebGLRenderer: FakeRenderer };
});

const container = { clientWidth: 800, clientHeight: 600, appendChild: () => {} } as unknown as HTMLElement;
let frame: (now: number) => void = () => {};
let now = 0;
let search = '';

beforeEach(() => {
  now = 0;
  search = '';
  log.length = 0;
  vi.stubGlobal('window', {
    devicePixelRatio: 2,
    innerWidth: 800,
    innerHeight: 600,
    location: {
      get search(): string {
        return search;
      },
    },
    addEventListener: () => {},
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

/** 30 ms の コマを n 回 */
function frames(n: number, dt = 30): void {
  for (let i = 0; i < n; i++) frame((now += dt));
}
function started(auto = true): Game {
  const game = new Game(container);
  game.setAutoRes(auto);
  game.start();
  log.length = 0;
  return game;
}

describe('実時間の 道', () => {
  it('重いと 下がる。描く 前に 同じ コマで pixelRatio を 直す', () => {
    const game = started();
    frames(80);
    expect(game.resScale).toBe(0.85);
    const i = log.indexOf('ratio 1.7');
    expect(i).toBeGreaterThan(-1);
    expect(log[i + 1]).toBe('render');
  });
  it('がめんの こまかさの 上限と かける', () => {
    const game = started();
    frames(80);
    log.length = 0;
    game.setResolution(1);
    expect(log).toContain('ratio 0.85');
  });
  it('切って いる（ふつう・きれい・nosave・count）ときは 1 の まま', () => {
    const game = started(false);
    frames(400);
    expect(game.resScale).toBe(1);
  });
  it('一時停止・step()・本・ロックなし・時間が 0 の コマは 数えない', () => {
    const game = started();
    game.paused = true;
    frames(200);
    game.paused = false;
    game.step(500);
    game.setRealtimeGate(() => false);
    frames(200);
    game.setRealtimeGate(() => true);
    game.setTimeScale(() => 0);
    frames(200);
    game.setTimeScale(() => 1);
    game.setModal({ active: () => true, tick: () => {}, render: () => {} });
    frames(200);
    expect(game.resScale).toBe(1);
  });
  it('入れなおすと その場で 1 に もどる', () => {
    const game = started();
    frames(80);
    log.length = 0;
    game.setAutoRes(true);
    expect(game.resScale).toBe(1);
    expect(log).toContain('ratio 2');
  });
  it('?resScale= は 固定', () => {
    search = '?resScale=0.75';
    const game = new Game(container);
    expect(game.resScale).toBe(0.75);
    expect(log).toContain('ratio 1.5');
  });
});
