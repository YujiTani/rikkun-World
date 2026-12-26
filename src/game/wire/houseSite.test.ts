import { Group, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { viewFarOf } from '../../world/render/config';
import { wireHouseSite } from './houseSite';

describe('PERF-DUO-1 D: 家を 建てる 上空の 視点', () => {
  it('上空で 描く 間だけ 80 まで 見える。終わったら（描きが こけても）もどす', () => {
    const config = { viewDist: 32, viewFloor: 0 };
    const seen: number[] = [];
    let boom = false;
    const game = {
      camera: new PerspectiveCamera(),
      scene: new Scene(),
      input: { onPress: () => {} },
      onUpdate: () => {},
      onBeforeRender: () => {},
      renderWorldFrame: () => {
        seen.push(viewFarOf(config as never));
        if (boom) throw new Error('boom');
      },
    };
    const { siteView } = wireHouseSite({
      game,
      renderer: { config },
      controller: { state: { position: { x: 0, y: 0, z: 0 } } },
      inventory: {},
      lighting: { registerTree: () => {} },
      rig: { doll: { group: new Group() } },
      fxSound: {},
    } as unknown as Parameters<typeof wireHouseSite>[0]);
    const flow = { version: 1, outer: () => ({ w: 3, d: 3 }), sites: () => [], cursor: () => null };
    siteView.attach({ build: { flow } } as never);
    siteView.drawSky();
    expect(seen).toEqual([80]);
    expect(viewFarOf(config as never)).toBe(32);
    boom = true;
    expect(() => siteView.drawSky()).toThrow('boom');
    expect(config.viewFloor).toBe(0);
  });
});
