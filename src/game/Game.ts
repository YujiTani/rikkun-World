import * as THREE from 'three';
import { ActionState } from '../input/actions';
import { stableOpaqueSort, stableTransparentSort } from '../world/render/drawOrder';
import { FrameStats } from '../debug/frameStats';
import { createStepClock, MAX_STEPS_PER_FRAME } from './stepClock';
import { liveViewSize } from '../duo/viewRects';
import { decideResScale } from '../start/gfxPref';
import { createResScaler, type ResScale } from './resScaler';

/** ゲームの更新は 1/60 秒きざみ（固定）。テストで同じ結果を再現しやすくするため。 */
export const FIXED_DT = 1 / 60;

export interface RenderStats {
  fps: number;
  frameMsAvg: number;
  frameMsWorst: number;
  drawCalls: number;
  triangles: number;
  /** 点の 描画の 数（three の info.render.points。土と 草の つぶ・手もとの 光） */
  points: number;
  geometries: number;
  textures: number;
  /** 世界の renderer が 描いた 累計の 回数（three の info.render.frame。本が 出ている 間は ふえない） */
  frames: number;
}

/**
 * 世界の 上に のる 画面（BOOK-1 の 本）。active の 間は 世界の 更新も 描画も しない
 * （景色は 最後の 1 まいが 残る。時間も 進まない）。tick は 1/60 秒で 呼ばれ、render は 本の 絵だけを 描く。
 */
export interface GameModal {
  active(): boolean;
  /** inFrame: 実時間の コマ（frame）から。step()（テスト）の 道では false */
  tick(inFrame?: boolean): void;
  render(): void;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly input = new ActionState();
  readonly frameStats = new FrameStats();

  /** 更新した回数（固定ステップ単位） */
  tick = 0;
  /** true のとき自動では進まない（テスト用。step() で進める） */
  paused = false;
  /** true のあいだは 絵を描かない（テスト用: 画面の文字だけ見るテストを 機械の速さに よらなくする） */
  renderSuspended = false;
  private renderDirty = false;

  private readonly clock = createStepClock();
  private lastTime = 0;
  private rafId = 0;
  private readonly updaters: Array<(dt: number) => void> = [];
  private readonly idleUpdaters: Array<(dt: number) => void> = [];
  /** 実時間の 毎コマ（ステップ 0 回でも）、ステップの 前に 呼ぶ 処理 */
  private readonly frameUpdaters: Array<(dt: number, worldRuns: boolean) => void> = [];
  /** ヒットストップで 止まっている ステップに 呼ぶ 処理（カメラの ゆれだけ 動かす） */
  private readonly frozenUpdaters: Array<(dt: number) => void> = [];
  /** ヒットストップ: あと 何ステップ 世界を 止めるか */
  private stopLeft = 0;
  /** 描く直前に呼ぶ処理（#144 影の試作: 影の地図を先に描く） */
  private readonly preRenders: Array<() => void> = [];
  /** 世界を 描いた 直後に 呼ぶ処理（WORLD-1: サムネイル。同じ コマの うちに キャンバスを 写す） */
  private readonly afterRenders: Array<() => void> = [];
  private realtimeGate: () => boolean = () => true;
  /** 止まっている間の絵がもう描いてあるか（変化がないコマは描き直さない） */
  private idleDrawn = false;
  private timeScale: () => number = () => 1;
  private modal: GameModal | null = null;
  private modalAcc = 0;
  /** 本が 出ている 間に 画面の 大きさが かわって、世界の 絵が きえた */
  private worldStale = false;
  /** pixelRatio の 上限（ふだん 2。せっていの「がめんの こまかさ」で かわる） */
  private resMax = 2;
  /** 画面の こまかさの 倍率（重い ときだけ 自動で 下げる。PERF-DUO-1 B） */
  private readonly resScaler = createResScaler(decideResScale(window.location.search));
  private viewPass: { active(): boolean; render(): void } | null = null;
  /** 全面の 光の 道（worldPass）で 描いた コマの 数（COOP-1 4d-0 の 試験の 口 `duo.state().fullPass` が 引き算で 読む） */
  worldPassFrames = 0;
  private worldPass: { active(): boolean; render(r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera): void } | null = null;
  /** 覚えた 画面の 大きさ（viewSize）。false の sizeKnown は 次に 読みなおす */
  private readonly size = { w: 0, h: 0 };
  private sizeKnown = false;
  private frameSteps = 0;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // 描く順番を セクションの場所で決める（機械の速さで つなぎ目の 1 ピクセルが かわらないように）
    this.renderer.setOpaqueSort(stableOpaqueSort);
    this.renderer.setTransparentSort(stableTransparentSort);
    this.applyPixelRatio();
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 500);

    window.addEventListener('resize', this.onResize);
  }

  /** 毎ステップ呼ばれる処理を登録する */
  onUpdate(fn: (dt: number) => void): void {
    this.updaters.push(fn);
  }

  /**
   * 実時間の 毎コマ（固定ステップの 回数が 0 でも）、ステップを 進める 前に 呼ばれる 処理を登録する（COOP-1 4d-1。ゆっくりの あいだの 短い 押しを 取りこぼさない ため）。
   * 2 つ目の 引数 worldRuns = 世界が 動いている（時間の 倍率が 0 より 大きい）。本・案内の あいだは 呼ばれない（ヒットストップの コマは 呼ばれる。止めの あいだは endFrame しない ので 押しは のこる）
   */
  onFrame(fn: (dt: number, worldRuns: boolean) => void): void {
    this.frameUpdaters.push(fn);
  }

  /** ヒットストップ中（世界の 更新が 止まっている ステップ）に 毎ステップ呼ばれる処理を登録する */
  onFrozenUpdate(fn: (dt: number) => void): void {
    this.frozenUpdaters.push(fn);
  }

  /**
   * #276 ヒットストップ: このステップの 次から ticks ステップ 世界の 更新を 止める。
   * 同じ ステップに 何回 呼んでも 長い ほう 1 回 だけ（max）。止まっている 間は tick も 進まず、input.endFrame() も 呼ばない
   * （押した ボタンは 止まりが 終わった ステップで 受けつける）。
   */
  hitStop(ticks: number): void {
    const n = Math.floor(ticks);
    if (n > this.stopLeft) this.stopLeft = n;
  }

  /** ヒットストップの のこり ステップ（テスト用） */
  hitStopLeft(): number {
    return this.stopLeft;
  }

  /**
   * 実時間のゲームループを進めてよいか（M1-02 §2.4）。false の間は更新しない（描画は続ける）。
   * step() にはかかわらない。
   */
  setRealtimeGate(fn: () => boolean): void {
    this.realtimeGate = fn;
  }

  /** 実時間の進む速さの倍率（もちもの画面で 0.25 など）。step() には関係しない */
  setTimeScale(fn: () => number): void {
    this.timeScale = fn;
  }

  /** 世界の 上に のる 画面（本）を 1 つ 決める */
  setModal(m: GameModal): void {
    this.modal = m;
  }

  /** ART-PIPE-1（試作）: 落雷の 間だけ 世界を 絵に 描く 道（深さを 読む 雷・まわりを 明るく） */
  setWorldPass(p: { active(): boolean; render(r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera): void }): void {
    this.worldPass = p;
  }

  /** COOP-1: 2 人で 区画を わけて 描く 道（2P が いる あいだ・見せ方の とちゅうだけ active）。落雷の 道が 先 */
  setViewPass(p: { active(): boolean; render(): void }): void {
    this.viewPass = p;
  }

  /** このコマを 区画を わけて 描くか（全面の 光の 道が 先。PERF-DUO-1 A2） */
  drawsPanes(): boolean {
    return !this.worldPass?.active() && (this.viewPass?.active() ?? false);
  }

  /** 実時間の このコマで 何ステップ目か（0 から。世界が 進んだ ステップだけ 数える）。step() の 中では いつも 0（PERF-DUO-1 A4） */
  get frameStep(): number {
    return this.frameSteps;
  }

  private drawWorld(): void {
    const wp = this.worldPass;
    const vp = this.viewPass;
    if (wp && wp.active()) {
      this.worldPassFrames++;
      wp.render(this.renderer, this.scene, this.camera);
    }
    else if (vp && vp.active()) vp.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** 描く直前（renderer.render の前）に毎回呼ばれる処理（#144 影の試作） */
  onBeforeRender(fn: () => void): void {
    this.preRenders.push(fn);
  }

  /** 世界を 描いた 直後（本が 出て いない 描画）に毎回呼ばれる処理 */
  onAfterRender(fn: () => void): void {
    this.afterRenders.push(fn);
  }

  /** 実時間のループが止まっている間も毎コマ呼ばれる処理（F3 の性能表示など） */
  onIdle(fn: (dt: number) => void): void {
    this.idleUpdaters.push(fn);
  }

  start(): void {
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
  }

  /** 決まった回数だけ更新して描画する（テスト用） */
  step(count = 1): void {
    this.idleDrawn = false;
    this.sizeKnown = false;
    for (let i = 0; i < count; i++) {
      this.frameSteps = 0;
      this.update();
    }
    this.frameSteps = 0;
    // 描画はまとめる: step を何千回も呼ぶテストで毎回描かない。
    // 次のコマ（一時停止中でも）か getRenderStats() で、たまっていれば 1 回だけ描く
    this.renderDirty = true;
  }

  /** いま 1 回 世界だけを 描く（本・メニューが 世界を 止めて いる 間に、上空の 視点などを 見せる とき。HOUSE-1C） */
  renderWorldFrame(): void {
    for (const fn of this.preRenders) fn();
    this.drawWorld();
  }

  /** 世界の 絵を 描きなおす 合図。止めて いる 間に キャンバスを 上書きした 画面（エディターの 見本）が とじた とき */
  redrawWorld(): void {
    this.idleDrawn = false;
    this.renderDirty = true;
  }

  /** step() で描かずにためた分があれば、いま 1 回描く */
  flushRender(): void {
    if (!this.renderDirty) return;
    this.renderDirty = false;
    this.render();
  }

  /** いま 1 回 描く（テスト用: 画素を読む前に最新の絵にする） */
  renderNow(): void {
    this.sizeKnown = false;
    this.render();
  }

  getRenderStats(): RenderStats {
    this.flushRender();
    const info = this.renderer.info;
    return {
      fps: this.frameStats.fps,
      frameMsAvg: this.frameStats.averageMs,
      frameMsWorst: this.frameStats.worstMs,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      frames: info.render.frame,
    };
  }

  private readonly frame = (now: number) => {
    this.rafId = requestAnimationFrame(this.frame);
    const elapsed = now - this.lastTime;
    this.lastTime = now;
    this.sizeKnown = false;
    this.frameSteps = 0;
    if (this.paused) {
      this.flushRender();
      return;
    }

    if (this.modal?.active()) {
      // 本: 世界は 止まる。本の 動きだけ 1/60 秒で 数える
      this.modalAcc = Math.min(this.modalAcc + Math.min(elapsed, 100) / 1000, FIXED_DT * MAX_STEPS_PER_FRAME);
      while (this.modalAcc >= FIXED_DT && this.modal.active()) {
        this.modal.tick(true);
        this.modalAcc -= FIXED_DT;
      }
      for (const fn of this.idleUpdaters) fn(Math.min(elapsed / 1000, 0.1));
      this.input.endFrame();
      this.render();
      // 本が とじた: そのコマで 世界を 描いたので、止まっている 間の 絵は もう描いてある
      if (!this.modal.active()) this.idleDrawn = true;
      return;
    }
    this.modalAcc = 0;

    if (!this.realtimeGate()) {
      // ロックなし: 時間は止める。描画と F3 だけ続ける
      this.clock.reset();
      for (const fn of this.idleUpdaters) fn(Math.min(elapsed / 1000, 0.1));
      this.input.endFrame();
      if (!this.idleDrawn) {
        this.render();
        this.idleDrawn = true;
      }
      return;
    }
    this.idleDrawn = false;

    const start = performance.now();
    // 何ステップ進めるかは 時計が決める（スローの倍率も かけ算で入る。WEAPON-5 AC8）
    const scale = this.timeScale();
    for (const fn of this.frameUpdaters) fn(Math.min(elapsed / 1000, 0.1), scale > 0);
    const n = this.clock.advance(elapsed / 1000, scale);
    for (let i = 0; i < n; i++) this.update();
    this.frameSteps = 0;
    // 世界が 動いて いる コマだけ 数える。変わったら 描く 前に 直す（setPixelRatio は 絵を 消すので 同じ コマで 描く）
    if (scale > 0) {
      const before = this.resScaler.scale;
      if (this.resScaler.push(elapsed) !== before) {
        this.applyPixelRatio();
        this.worldStale = true; // 同じ コマで 本が 開いても、うしろの 世界を 描く
      }
    }
    this.render();
    this.frameStats.add(Math.max(elapsed, performance.now() - start));
  };

  private update(): void {
    if (this.modal?.active()) {
      // 本が 出ている 間: 世界の 更新は しない（時間も 進めない）。本の 動きだけ 1 コマ
      this.modal.tick();
      this.input.endFrame();
      if (!this.modal.active()) {
        // 本が とじた: 世界の 絵を 描きなおす
        this.idleDrawn = false;
        this.renderDirty = true;
      }
      return;
    }
    if (this.stopLeft > 0) {
      // ヒットストップ: 世界は 止める（tick・入力の 「押した」も そのまま）。カメラの ゆれだけ 動く
      this.stopLeft--;
      for (const fn of this.frozenUpdaters) fn(FIXED_DT);
      return;
    }
    for (const fn of this.updaters) fn(FIXED_DT);
    this.input.endFrame();
    this.tick++;
    this.frameSteps++;
  }

  private render(): void {
    this.renderDirty = false;
    if (this.renderSuspended) return;
    if (this.modal?.active()) {
      // 本: 世界は 描きなおさない（画面の 大きさが かわって きえたときだけ 1 まい）。本は 動きの 間だけ 描く
      if (this.worldStale) {
        this.worldStale = false;
        for (const fn of this.preRenders) fn();
        this.drawWorld();
      }
      this.modal.render();
      return;
    }
    for (const fn of this.preRenders) fn();
    this.drawWorld();
    this.worldStale = false;
    for (const fn of this.afterRenders) fn();
  }

  /**
   * 今の 画面の 大きさ（CSS px）。resize を 待たずに わかる（キャンバスの style は あとから かわる）。
   * 読むと レイアウトの 計算が 走るので 1 コマに 1 回だけ 読む（実時間の コマ・step()・resize・renderNow() で 読みなおす。PERF-DUO-1 A3）
   */
  viewSize(out: { w: number; h: number } = { w: 0, h: 0 }): { w: number; h: number } {
    if (!this.sizeKnown) {
      liveViewSize(this.container, window, this.size);
      this.sizeKnown = true;
    }
    out.w = this.size.w;
    out.h = this.size.h;
    return out;
  }

  /** がめんの こまかさ: pixelRatio の 上限を かえて、画面の 大きさの 作りなおしと 同じ 流れで 描きなおす（GFX-1） */
  setResolution(max: number): void {
    this.resMax = max;
    this.applyPixelRatio();
    this.onResize();
  }

  /** 今の 画面の こまかさの 倍率（F3・テストの 窓口） */
  get resScale(): ResScale {
    return this.resScaler.scale;
  }

  /** こまかさの 倍率を 数えて よいかを 聞く 口（中身は 渡す 側が 決める） */
  setResScaleGate(ready: () => boolean): void {
    this.resScaler.setGate(ready);
  }

  /** こまかさの 自動の 上げ下げを 入れる・切る。倍率は 1 に もどして 数えなおす（おもさを 決める ときに 呼ぶ） */
  setAutoRes(on: boolean): void {
    const before = this.resScaler.scale;
    this.resScaler.setEnabled(on);
    if (this.resScaler.scale === before) return;
    this.applyPixelRatio();
    this.onResize();
  }

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.resMax) * this.resScaler.scale);
  }

  private readonly onResize = () => {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.sizeKnown = false;
    this.idleDrawn = false;
    this.worldStale = true;
  };
}
