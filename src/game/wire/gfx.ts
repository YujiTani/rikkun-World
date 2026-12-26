// GFX-1: せっていの「がめん」の 窓口を つなぐ。おもさ・かげ・がめんの こまかさ・ちかくの こまかさを、
// その場で 効かせる（Game.setResolution・setAutoRes・renderer.config の microRadius と paint・影の しくみを あとから 作る）。
import type { Game } from '../Game';
import type { WorldRenderer } from '../../world/render/WorldRenderer';
import { createGfx, type GfxPort } from '../../start/gfxController';
import { normalizeMicroR } from '../../world/render/voxel/tier';
import { RING_SMALL } from '../../world/stream/ring';
import { autoResAllowed, effectiveView, type GfxStore, type Weight } from '../../start/gfxPref';
import type { FrameClock } from '../../world/frameClock';
import type { WeightedStart } from '../../start/weightPref';

export function wireGfx(d: {
  game: Game;
  renderer: WorldRenderer;
  store: GfxStore | null;
  weighted: WeightedStart;
  weight: Weight;
  /** URL の ?以下（?nosave=1 は こまかさを 自動で 変えない） */
  search: string;
  clock: FrameClock;
  /** 世界の 用意が できたか（できるまでと その あと 少しは、こまかさを 下げる 数えに 入れない） */
  worldReady: () => boolean;
  setShadow: (on: boolean, persist?: boolean) => void;
  shadowOn: () => boolean;
}): GfxPort {
  d.game.setResolution(d.weighted.res); // はじめの がめんの こまかさ（起動の とき 1 回）
  d.renderer.config.paint = d.weighted.paint;
  const ring = d.weighted.ring === RING_SMALL ? 'small' : 'full';
  d.renderer.config.viewDist = effectiveView(d.weighted.view, ring);
  const autoRes = (on: boolean): void => d.game.setAutoRes(on && autoResAllowed(d.search, d.clock));
  d.game.setResScaleGate(d.worldReady);
  autoRes(d.weighted.autoRes);
  return createGfx({
    store: d.store,
    weight: d.weight,
    res: d.weighted.res,
    paint: d.weighted.paint,
    auto: d.weighted.autoRes,
    view: d.weighted.view,
    ring,
    shadowAllowed: d.weighted.shadowAllowed,
    live: { micro: () => normalizeMicroR(d.renderer.config.microRadius), shadow: d.shadowOn },
    apply: {
      micro: (r) => {
        d.renderer.config.microRadius = r; // F4 と 同じ 先
      },
      res: (r) => d.game.setResolution(r),
      paint: (p) => {
        d.renderer.config.paint = p;
      },
      view: (v) => {
        d.renderer.config.viewDist = v; // かすみ（Sky）と 描かない 判定（caveApply）が 読む
        d.game.redrawWorld(); // せっていを 開いて 世界が 止まって いても、すぐ 画面に 出す
      },
      autoRes,
      shadow: (on, persist) => d.setShadow(on, persist),
    },
  });
}
