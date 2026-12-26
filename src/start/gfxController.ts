// GFX-1: せっていの「がめん」が 呼ぶ 窓口。おもさ・くわしくを かえて、保存して、すぐ 効かせる。
// 効かせる 先（renderer・Game・ShadowSystem）は apply で 受ける（three に 依らない ので ユニットテストできる）。
import { clearGfxDetail, effectiveView, ringNext, ringNoteNeeded, saveGfxPart, WEIGHT_SPEC, type GfxStore, type Paint, type Res, type RingKind, type ViewDist, type Weight } from './gfxPref';
import { SHADOW_STORAGE_KEY } from '../world/render/shadow/shadowPref';
import { saveWeight } from './weightPref';

export interface GfxState {
  weight: Weight;
  /** 今の かげ（オン = true） */
  shadow: boolean;
  /** かげを あとから 作って よいか（?shadow=0 は false） */
  shadowAllowed: boolean;
  /** がめんの こまかさの 上限 */
  res: Res;
  /** 今の ちかくの こまかさ（F4 で かわった 値も 読む） */
  microR: number;
  /** ブロックの ぬりかた（えらんだ 値。効いて いるとは かぎらない） */
  paint: Paint;
  /** おもい ときに じどうで さげる（オン = true） */
  auto: boolean;
  /** どこまで みえるか（えらんだ 値。96 は 輪が full に なるまで 80 で 効く） */
  view: ViewDist;
  /** 今の 輪（起動の とき 決まった） */
  ring: RingKind;
  /** つぎに あそぶ ときの 輪（今の おもさ・どこまで みえるか の 輪） */
  ringNext: RingKind;
  /** 「とおくの ひろさは つぎに あそぶ ときから」の お知らせを 出すか */
  ringNote: boolean;
}

export interface GfxPort {
  state(): GfxState;
  setWeight(w: Weight): void;
  setShadow(on: boolean): void;
  setRes(r: Res): void;
  setMicro(r: number): void;
  setPaint(p: Paint): void;
  setAuto(on: boolean): void;
  setView(v: ViewDist): void;
}

export function createGfx(d: {
  store: GfxStore | null;
  weight: Weight;
  res: Res;
  paint: Paint;
  auto: boolean;
  view: ViewDist;
  ring: RingKind;
  shadowAllowed: boolean;
  live: { micro(): number; shadow(): boolean };
  apply: {
    micro(r: number): void;
    res(r: Res): void;
    paint(p: Paint): void;
    /** 今の 輪で とどく 値を 渡す */
    view(v: ViewDist): void;
    /** こまかさの 自動の オン・オフ。画面の こまかさの 倍率は 1 に もどして 数えなおす（PERF-DUO-1 B） */
    autoRes(on: boolean): void;
    /** persist = false は おもさで そろえる とき（かげの 保存は おもさの ほうで 消す） */
    shadow(on: boolean, persist: boolean): void;
  };
}): GfxPort {
  let weight = d.weight;
  let res = d.res;
  let paint = d.paint;
  let auto = d.auto;
  let view = d.view;
  /** 遊びの 途中で おもさか どこまで みえるか を 押した（押すまでは お知らせを 出さない） */
  let pressed = false;
  return {
    state: () => ({
      weight,
      shadow: d.live.shadow(),
      shadowAllowed: d.shadowAllowed,
      res,
      microR: d.live.micro(),
      paint,
      auto,
      view,
      ring: d.ring,
      ringNext: ringNext(weight, view),
      ringNote: pressed && ringNoteNeeded(d.ring, weight, view),
    }),
    setWeight(w) {
      weight = w;
      pressed = true;
      saveWeight(d.store, w);
      clearGfxDetail(d.store, SHADOW_STORAGE_KEY);
      const spec = WEIGHT_SPEC[w];
      res = spec.res;
      paint = spec.paint;
      auto = spec.autoRes;
      view = spec.view;
      d.apply.micro(spec.microR);
      d.apply.paint(spec.paint);
      d.apply.view(effectiveView(view, d.ring));
      d.apply.autoRes(spec.autoRes);
      d.apply.res(spec.res);
      if (d.shadowAllowed) d.apply.shadow(spec.shadow, false);
    },
    setShadow(on) {
      if (d.shadowAllowed) d.apply.shadow(on, true);
    },
    setRes(r) {
      res = r;
      saveGfxPart(d.store, { res: r });
      d.apply.res(r);
    },
    setMicro(r) {
      saveGfxPart(d.store, { micro: r });
      d.apply.micro(r);
    },
    setPaint(p) {
      paint = p;
      saveGfxPart(d.store, { paint: p });
      d.apply.paint(p);
    },
    setAuto(on) {
      auto = on;
      saveGfxPart(d.store, { auto: on });
      d.apply.autoRes(on);
    },
    setView(v) {
      view = v;
      pressed = true;
      saveGfxPart(d.store, { view: v });
      d.apply.view(effectiveView(v, d.ring));
    },
  };
}
