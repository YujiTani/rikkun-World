import type { ChunkColumn } from '../../contracts';
import { COUNT_LIGHT_TOTAL_MAX, COUNT_MESH_MAX, type FrameClock } from '../frameClock';
import { RingLayout, type RingCenter } from './layout';
import { MAX_COLUMNS, R_DRAW, R_GEN, R_LIGHT, canLight, colKey, getRing, ringCount, setRing, type RingSpec } from './ring';

/**
 * 列の読みこみ・捨て・光・メッシュの進め方（VOX-D §2・§8。docs/tickets/VOX-D.md）。three を使わない。
 * 列は「なし → 読みこみ中 → 生成ずみ → 光ずみ → メッシュずみ」と段を進む。中心から近い順に作り、遠くなったら捨てる。
 */

export type Stage = 'none' | 'loading' | 'generated' | 'lit' | 'meshed';
export type Phase = 'boot' | 'play' | 'wait';

/** 世界の窓口（ChunkedVoxelWorld が合う） */
export interface StreamWorld {
  loadColumn(column: ChunkColumn): void;
  unloadColumn(cx: number, cz: number): boolean;
  column(cx: number, cz: number): ChunkColumn | undefined;
  isSaveDirty(cx: number, cz: number): boolean;
  requeueSaveDirty(cols: readonly { cx: number; cz: number }[]): void;
}

/** 光の窓口。1 列ぶんを まとめて計算する */
export interface StreamLight {
  lightColumn(cx: number, cz: number): void;
}

/** メッシュの窓口（WorldRenderer のつなぎ）。仕事 1 つ = セクション 1 つのメッシュ（または列 1 つの LOD） */
export interface StreamMesh {
  /** 描く輪の中心（プレイヤーのいる列）を伝える */
  setRing(pcx: number, pcz: number): void;
  /** 中心が 2 つ以上 あるとき・輪の 大きさが かわったとき（COOP-1。layout.ts）。無ければ setRing(centers[0]) で 代える */
  setLayout?(centers: readonly RingCenter[], spec: RingSpec): void;
  /** 光ずみで、まだ作っていない仕事の数 */
  pendingJobs(): number;
  /** 次の仕事の近さ（チェビシェフ。プレイヤーが変えた所は −1）。無ければ null */
  nextJobDist(): number | null;
  /** 1 つ進める。進めたら true。deadline（now() の値）があれば、小ブロックの 1 セクションは そこまで進めて 途中で止める（PERF-2。count の道・work 指定では 渡さない） */
  runJob(deadline?: number): boolean;
  /** 'true' = その列の本当の段まで・'drawn' = 何かの絵を出している・'none' = まだ */
  columnState(cx: number, cz: number): 'none' | 'drawn' | 'true';
  /** 箱から小ブロックへの差しかえを してよいか（開始のあと） */
  allowUpgrades?(on: boolean): void;
  /** 前の runJob で作ったメッシュの数と、小ブロックを作ったか（count の時計用。#179） */
  lastJob?(): { meshes: number; micro: boolean };
}

/** 列の出どころ・保存先（保存は SaveManager がつなぐ） */
export interface StreamIO {
  generate(cx: number, cz: number): ChunkColumn;
  /** 保存（IndexedDB のキーの一覧・ページの中の入れ物）に この列があるか */
  has(cx: number, cz: number): boolean;
  /** 保存から読む。こわれている・読めない → null。非同期でもよい */
  read(cx: number, cz: number): ChunkColumn | null | Promise<ChunkColumn | null>;
  /** true = 保存は IndexedDB（書き終わりを待つ）。false = ページの中の入れ物（keep でその場で預かる） */
  persistent(): boolean;
  /** 捨てる列の中身を ページの中の入れ物に預ける（persistent() が false のとき） */
  keep(col: ChunkColumn): void;
  /** 保存を始める（さわった列を書く）。いま始めてよいか */
  canFlush(): boolean;
  flush(): void;
  /** この列を いま書いている最中か / 保存が書いている途中か */
  writing(cx: number, cz: number): boolean;
  saving(): boolean;
}

export interface StreamDeps {
  world: StreamWorld;
  light: StreamLight;
  mesh: StreamMesh;
  io: StreamIO;
  now?: () => number;
  /** 1 コマの仕事を 時間で決めるか 数で決めるか（#179。E2E のサーバーは count） */
  clock?: FrameClock;
  /** true の列は 光を計算しない（S4: 置きものを書くまで待つ） */
  holdLight?: (cx: number, cz: number) => boolean;
  /** 列を世界に入れたとき（how: 作った / 保存から） */
  onLoaded?: (cx: number, cz: number, how: 'generated' | 'saved') => void;
  /** 開始の前に 読みこんでおく列（K6 の保険） */
  required?: () => readonly { cx: number; cz: number }[];
  /** 開始の条件がそろった（kind: 起動 / 待ち） */
  onReady?: (kind: 'boot' | 'wait') => void;
}

/** B1・B2 */
export const BUDGET_STREAM_MS = 4;
export const BUDGET_TOTAL_MS = 8;
/** 遊んでいる間、ここの仕事は 8 ms から これだけ引いた所で止める（そのほかの仕事＋1 単位のはみ出しの見こみ。PERF-2 続き） */
export const BUDGET_RESERVE_MS = 3;
/** 足もと（列の輪 ≤ NEAR_RING）の仕事が待っているときは 引く量を これに減らす（足もとの差しかえを遅らせない） */
export const BUDGET_RESERVE_NEAR_MS = 2;
const NEAR_RING = 1;
export const BUDGET_PREP_MS = 30;
/** K3 */
/** 捨てる前の保存を また始めるまでの、最小の update の回数 */
export const FLUSH_GAP = 30;
export const START_JOBS = 169 + 121 + 81;

interface Col {
  cx: number;
  cz: number;
  stage: 'loading' | 'generated' | 'lit';
}

export interface StreamInfo {
  ready: boolean;
  phase: Phase;
  progress: number;
  center: { cx: number; cz: number };
  columns: { loading: number; generated: number; lit: number; meshed: number };
  queued: number;
  saving: boolean;
  unloadPending: number;
  totals: { generated: number; readFromSave: number; unloaded: number; savedBeforeUnload: number };
  frameMs: { last: number; max: number };
}

/** 保険の列を ready のあと捨てない コマ数 */
const REQ_KEEP_FRAMES = 600;

const START_GEN = 6;

export class ChunkStream {
  private readonly cols = new Map<number, Col>();
  private readonly arrivals: { cx: number; cz: number; col: ChunkColumn | null }[] = [];
  private cx = 0;
  private cz = 0;
  /** 輪の 中心（COOP-1）。[0] = 1P（cx, cz と 同じ）、[1] = 2P（あれば）。1 人のときは 長さ 1 */
  private centers: RingCenter[] = [{ cx: 0, cz: 0 }];
  /** centers と 今の 輪(getRing())から 作った 判定。中心か 輪が かわったら 作りなおす */
  private lay: RingLayout | null = null;
  /** 生成の 輪の 列(近い順)。lay と 同じ 時に 作りなおす */
  private genList: ReadonlyArray<{ cx: number; cz: number; dist: number }> = [];
  private _ready = false;
  private _phase: Phase = 'boot';
  private _progress = 0;
  private work: number | null = null;
  private waitFrames = 0;
  /** 保険の列(K6)を ready のあと しばらく（コマ数で）捨てずに おく: ready の直後に 当たったマスを 読めるように */
  private tick = 0;
  private reqSeen = new Set<number>();
  private keepReq: { keys: Set<number>; until: number } | null = null;
  private unloadWait = 0;
  private blockedWait = 0;
  /** 前の flush から 数えた update の回数（書けないときに 毎コマ 保存を始めないため） */
  private sinceFlush = 1e9;
  private readonly totals = { generated: 0, readFromSave: 0, unloaded: 0, savedBeforeUnload: 0 };
  private readonly frame = { last: 0, max: 0 };
  /** 保存を待たせた列（待っていた列の数え用） */
  private readonly waited = new Set<number>();
  private readonly now: () => number;

  constructor(private readonly d: StreamDeps) {
    this.now = d.now ?? (() => performance.now());
    d.mesh.setRing(0, 0);
  }

  // ------------------------------------------------------------ 中心・段階

  /** 歩いて中心の列が変わった（開始のやりなおしはしない）。待っている仕事は新しい中心で並べなおされる（S5） */
  setCenter(cx: number, cz: number): void {
    if (this.centers.length === 1 && cx === this.cx && cz === this.cz) return;
    this.setLayout([{ cx, cz }], getRing());
  }

  /**
   * 輪の 中心（1 つか 2 つ）と 大きさを まとめて かえる（COOP-1 §5。遊んでいる 最中に 呼んでよい）。
   * centers[0] = 1P。setCenter(cx, cz) は setLayout([{cx, cz}], 今の 輪) と 同じ。外に なった 列は update の 仕事の 中で 少しずつ 捨てる。
   */
  setLayout(centers: readonly RingCenter[], spec: RingSpec): void {
    const first = centers[0];
    if (first === undefined) return;
    this.centers = centers.map((c) => ({ cx: c.cx, cz: c.cz }));
    this.cx = first.cx;
    this.cz = first.cz;
    if (spec !== getRing()) setRing(spec);
    this.lay = null;
    if (this.d.mesh.setLayout) this.d.mesh.setLayout(this.centers, spec);
    else this.d.mesh.setRing(first.cx, first.cz);
  }

  /** 今の 輪の 中心（読むだけ。COOP-1） */
  ringCenters(): readonly RingCenter[] {
    return this.centers;
  }

  /** 今の 中心と 輪の 判定（中心か 輪が かわったときだけ 作りなおす） */
  private layout(): RingLayout {
    const spec = getRing();
    if (this.lay === null || this.lay.spec !== spec) {
      this.lay = new RingLayout(this.centers, spec);
      this.genList = this.lay.genColumns().map((c) => ({ cx: c.cx, cz: c.cz, dist: this.lay!.dist(c.cx, c.cz) }));
    }
    return this.lay;
  }

  /** 中心を変えて 開始をやりなおす（起動・テレポート・遠くへもどる）。進みぐあいは 0 から */
  restart(cx: number, cz: number, kind: 'boot' | 'wait'): void {
    this.cx = cx;
    this.cz = cz;
    this.centers = [{ cx, cz }, ...this.centers.slice(1)];
    this.lay = null;
    if (this.centers.length > 1 && this.d.mesh.setLayout) this.d.mesh.setLayout(this.centers, getRing());
    else this.d.mesh.setRing(cx, cz);
    this._ready = false;
    this._phase = kind;
    this._progress = 0;
    this.waitFrames = 0;
    this.reqSeen.clear();
    this.keepReq = null;
  }

  /** テスト用: 1 コマの仕事を ちょうど n こにする（null = ms の予算）。0 は止める */
  setWork(n: number | null): void {
    this.work = n;
  }

  get ready(): boolean {
    return this._ready;
  }
  get phase(): Phase {
    return this._phase;
  }
  get progress(): number {
    return this._progress;
  }
  get center(): { cx: number; cz: number } {
    return { cx: this.cx, cz: this.cz };
  }
  /** 待ちが続いたコマ数（じゅんびちゅうのカードを出すかどうかに使う） */
  get waitedFrames(): number {
    return this.waitFrames;
  }

  /** その中心で 開始の条件（K1・K2）がもう そろっているか（遠くへもどるかの判定。保険の列は見ない） */
  isAreaReady(cx: number, cz: number): boolean {
    return this.startCount(cx, cz) === START_JOBS;
  }

  stageOf(cx: number, cz: number): Stage {
    const c = this.cols.get(colKey(cx, cz));
    if (c === undefined) return 'none';
    if (c.stage === 'lit' && this.layout().inDraw(cx, cz) && this.d.mesh.columnState(cx, cz) !== 'none') return 'meshed';
    return c.stage;
  }

  /** 描く輪の中で メッシュずみの列か（妖怪の出る場所） */
  isDrawn(cx: number, cz: number): boolean {
    return this.stageOf(cx, cz) === 'meshed';
  }

  isGenerated(cx: number, cz: number): boolean {
    const c = this.cols.get(colKey(cx, cz));
    return c !== undefined && c.stage !== 'loading';
  }

  isLit(cx: number, cz: number): boolean {
    return this.cols.get(colKey(cx, cz))?.stage === 'lit';
  }

  loadedCount(): number {
    let n = 0;
    for (const c of this.cols.values()) if (c.stage !== 'loading') n++;
    return n;
  }

  /** 世界に入っていて stream が知らない列（テスト・保険で先に入れた列）を 生成ずみとして受けとる */
  adopt(cx: number, cz: number): void {
    const k = colKey(cx, cz);
    if (!this.cols.has(k) && this.d.world.column(cx, cz)) this.cols.set(k, { cx, cz, stage: 'generated' });
  }

  // ------------------------------------------------------------ 進み

  /** 開始のすすみぐあいの数（K3。371 で そろい）。開始の半径は輪の大きさによらず 生成 6・光 5・メッシュ 4（small の輪でも ぎりぎり入る。#203） */
  private startCount(pcx: number, pcz: number): number {
    let n = 0;
    for (let dz = -START_GEN; dz <= START_GEN; dz++) {
      for (let dx = -START_GEN; dx <= START_GEN; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const r = Math.max(Math.abs(dx), Math.abs(dz));
        const c = this.cols.get(colKey(cx, cz));
        if (c === undefined || c.stage === 'loading') continue;
        n++; // 生成（半径 6）
        if (r > 5) continue;
        if (c.stage === 'lit') n++; // 光（半径 5）
        if (r > 4 || c.stage !== 'lit') continue;
        const m = this.d.mesh.columnState(cx, cz);
        if (m !== 'none') n++; // メッシュ（K1・K2: 何かの絵。半径 2 も 箱でよい）
      }
    }
    return n;
  }

  /**
   * 1 コマ進める。budget: 遊んでいる間は 4 / 8 ms、じゅんびちゅうの間は 30 ms（B1・B2）。work が決まっていれば ちょうどそのこ数。
   * stepInFrame: 実時間の このコマの 何ステップ目か（0 から。restsOn）
   */
  update(stepInFrame = 0): void {
    const t0 = this.now();
    this.drainArrivals();
    this.d.mesh.allowUpgrades?.(this._ready);
    const prep = this._phase !== 'play';
    const reserveFor = (md: number | null): number => (md !== null && md <= NEAR_RING ? BUDGET_RESERVE_NEAR_MS : BUDGET_RESERVE_MS);
    let totalMs = prep ? BUDGET_PREP_MS : BUDGET_TOTAL_MS - reserveFor(this.d.mesh.nextJobDist());
    const streamMs = prep ? BUDGET_PREP_MS : BUDGET_STREAM_MS;
    let done = 0;
    let streamUsed = 0;
    const count = this.d.clock === 'count';
    let made = 0;
    let madeMicro = false;
    this.unloadWait = 0;
    let flushed = false;
    const rest = this.restsOn(stepInFrame);
    while (!rest) {
      if (this.work !== null) {
        if (done >= this.work) break;
      } else if (count) {
        // count: 時間は見ない。メッシュ 8 個まで（小ブロックは 1 個で おしまい）・仕事は 64 こまで
        if (done >= COUNT_LIGHT_TOTAL_MAX || made > COUNT_MESH_MAX - 2 || madeMicro) break;
      } else if (done > 0 && this.now() - t0 >= totalMs) break;
      let sj = this.work === null && !count && done > 0 && streamUsed >= streamMs ? null : this.pickStreamJob();
      const md = this.d.mesh.nextJobDist();
      if (!prep) totalMs = BUDGET_TOTAL_MS - reserveFor(md);
      // 光・生成は 分けられない 1 回の仕事。コマの終わりがけで 見こみが 予算をこえるなら 始めない（コマのはじめは いつも始める）
      if (sj !== null && done > 0 && this.work === null && !count && (sj.kind === 'light' || sj.kind === 'gen') && this.now() - t0 + this.jobEstimate(sj.kind) > totalMs) sj = null;
      let ran = false;
      if (sj !== null && sj.kind === 'unload') {
        const ts = this.now();
        ran = this.doUnload(sj.c);
        streamUsed += this.now() - ts;
      } else if (sj !== null && (md === null || sj.dist <= md)) {
        const ts = this.now();
        this.runStreamJob(sj);
        const spent = this.now() - ts;
        streamUsed += spent;
        if (sj.kind === 'light' || sj.kind === 'gen') this.learnJob(sj.kind, spent);
        ran = true;
      } else if (md !== null) {
        ran = this.work === null && !count ? this.d.mesh.runJob(t0 + totalMs) : this.d.mesh.runJob();
        if (ran && count) {
          const j = this.d.mesh.lastJob?.() ?? { meshes: 1, micro: false };
          made += j.meshes;
          madeMicro = j.micro;
        }
      }
      if (!ran) {
        // 捨てたいけれど 保存の書き終わりを待っている列: 保存を始める
        break;
      }
      done++;
    }
    // 捨てる待ち（保存の書き終わりを待つ列）の数え直しと、保存の開始
    this.countUnloadWait();
    this.sinceFlush++;
    if (!flushed && this.blockedWait > 0 && this.sinceFlush >= FLUSH_GAP && !this.d.io.saving() && this.d.io.canFlush()) {
      this.d.io.flush();
      flushed = true;
      this.sinceFlush = 0;
    }
    this.tick++;
    this.updateReady();
    if (this._phase === 'wait') this.waitFrames++;
    this.frame.last = this.now() - t0;
    if (this.frame.last > this.frame.max) this.frame.max = this.frame.last;
  }

  /**
   * このステップは 仕事を 休むか（PERF-DUO-1 A4: 重くて 1 コマに 何ステップも 走る とき、さらに 重く しない）。
   * 遊んでいる 時間の 時計だけ: 1 ステップ目は する・2 ステップ目は 足もとの メッシュが 待つ ときだけ・3 ステップ目 からは しない
   */
  private restsOn(stepInFrame: number): boolean {
    if (stepInFrame === 0 || this._phase !== 'play' || this.work !== null || this.d.clock === 'count') return false;
    if (stepInFrame > 1) return true;
    const md = this.d.mesh.nextJobDist();
    return md === null || md > NEAR_RING;
  }

  /** いまの中心で 開始の条件（K1・K2）が そろっているか（count の時計で 止めている間に進めるかを決める。#179） */
  startSettled(): boolean {
    return this.startCount(this.cx, this.cz) === START_JOBS;
  }

  private updateReady(): void {
    if (this._ready) return;
    const n = this.startCount(this.cx, this.cz);
    const req = this.d.required?.() ?? [];
    for (const r of req) this.reqSeen.add(colKey(r.cx, r.cz));
    const reqOk = req.every((r) => this.isGenerated(r.cx, r.cz));
    const full = n === START_JOBS;
    const p = Math.min(n / START_JOBS, full && !reqOk ? 0.999 : 1);
    if (p > this._progress) this._progress = p;
    if (full && reqOk) {
      this._progress = 1;
      this._ready = true;
      if (this.reqSeen.size > 0) this.keepReq = { keys: new Set(this.reqSeen), until: this.tick + REQ_KEEP_FRAMES };
      const kind = this._phase === 'boot' ? 'boot' : 'wait';
      this._phase = 'play';
      this.d.mesh.allowUpgrades?.(true);
      this.d.onReady?.(kind);
    }
  }

  // ------------------------------------------------------------ 仕事えらび

  /** 光・生成の 1 回の時間の動く平均（ms）。コマの終わりがけに 始めるかを決める */
  private readonly jobAvg = { light: 0, gen: 0 };

  private jobEstimate(kind: 'light' | 'gen'): number {
    return this.jobAvg[kind];
  }

  private learnJob(kind: 'light' | 'gen', ms: number): void {
    const a = this.jobAvg[kind];
    this.jobAvg[kind] = a === 0 ? ms : a * 0.8 + ms * 0.2;
  }

  private pickStreamJob(): StreamJob | null {
    const lay = this.layout();
    if (!this._ready) for (const r of this.d.required?.() ?? []) this.reqSeen.add(colKey(r.cx, r.cz)); // 1 回だけ作る
    // 1. 捨てる（いちばん遠いものから。保存を待つものは とばす）
    let far: Col | null = null;
    let farD = -1;
    for (const c of this.cols.values()) {
      if (c.stage === 'loading') continue;
      const dd = lay.dist(c.cx, c.cz);
      if (dd <= lay.spec.keep) continue;
      if (!this.canDiscard(c.cx, c.cz) || this.isRequiredNow(c.cx, c.cz)) continue;
      if (dd > farD) {
        far = c;
        farD = dd;
      }
    }
    // そろうまでは、生成・光を 先にする（テレポートのあと 古い列を捨てるのを待たずに 開始できるように）
    if (far !== null && this._ready) return { kind: 'unload', c: far, dist: farD, col: far.cx, row: far.cz };
    // 2. 開始の前に要る保険の列（K6）は、輪の外でも先に読みこむ
    if (!this._ready) {
      for (const r of this.d.required?.() ?? []) {
        this.reqSeen.add(colKey(r.cx, r.cz));
        if (!this.cols.has(colKey(r.cx, r.cz))) return { kind: 'gen', cx: r.cx, cz: r.cz, dist: -1, col: r.cx, row: r.cz };
      }
    }
    // 3. 生成・光（近い順。genList は 近い順なので、いちばん 近い 距離の 組だけ 見れば よい）
    let best: StreamJob | null = null;
    for (const e of this.genList) {
      if (best !== null && e.dist > best.dist) break;
      const { cx, cz, dist } = e;
      const c = this.cols.get(colKey(cx, cz));
      let cand: StreamJob | null = null;
      if (c === undefined) {
        cand = { kind: 'gen', cx, cz, dist, col: cx, row: cz };
      } else if (c.stage === 'generated' && dist <= lay.spec.light && !(this.d.holdLight?.(cx, cz) ?? false) && canLight((a, b) => this.isGenerated(a, b), cx, cz)) {
        cand = { kind: 'light', c, dist, col: cx, row: cz };
      }
      if (cand === null) continue;
      if (best === null || (cand.dist === best.dist && cand.kind === 'light' && best.kind !== 'light')) best = cand;
    }
    if (best === null && far !== null) return { kind: 'unload', c: far, dist: farD, col: far.cx, row: far.cz };
    return best;
  }

  /** 開始の前で、保険の列として要る列か（輪の外でも 捨てない） */
  private isRequiredNow(cx: number, cz: number): boolean {
    const k = colKey(cx, cz);
    if (this._ready) return this.keepReq !== null && this.tick < this.keepReq.until && this.keepReq.keys.has(k);
    // 読みこんで 当てた列は required から消える。ready までは reqSeen で覚えておく（pickStreamJob が 毎回 1 回だけ足す）
    return this.reqSeen.has(k);
  }

  private runStreamJob(j: StreamJob): void {
    if (j.kind === 'light') {
      this.d.light.lightColumn(j.c.cx, j.c.cz);
      j.c.stage = 'lit';
      return;
    }
    if (j.kind === 'gen') this.startLoad(j.cx, j.cz);
  }

  private startLoad(cx: number, cz: number): void {
    const io = this.d.io;
    const k = colKey(cx, cz);
    if (io.has(cx, cz)) {
      const r = io.read(cx, cz);
      if (r instanceof Promise) {
        this.cols.set(k, { cx, cz, stage: 'loading' });
        r.then(
          (col) => this.arrivals.push({ cx, cz, col }),
          () => this.arrivals.push({ cx, cz, col: null }),
        );
        return;
      }
      this.install(cx, cz, r, true);
      return;
    }
    this.install(cx, cz, null, false);
  }

  /** col が null なら 作る。fromSave: 保存にあった列（null = こわれていた → 作って さわった扱い） */
  private install(cx: number, cz: number, col: ChunkColumn | null, fromSave: boolean): void {
    let c = col;
    let how: 'generated' | 'saved' = 'saved';
    if (c === null) {
      c = this.d.io.generate(cx, cz);
      how = 'generated';
    }
    this.d.world.loadColumn(c);
    this.cols.set(colKey(cx, cz), { cx, cz, stage: 'generated' });
    if (how === 'saved') this.totals.readFromSave++;
    else {
      this.totals.generated++;
      if (fromSave) this.d.world.requeueSaveDirty([{ cx, cz }]); // こわれた列は 作りなおして 次の保存で上書き
    }
    this.d.onLoaded?.(cx, cz, how);
  }

  private drainArrivals(): void {
    if (this.arrivals.length === 0) return;
    const list = this.arrivals.splice(0);
    for (const a of list) {
      const k = colKey(a.cx, a.cz);
      const c = this.cols.get(k);
      if (c === undefined || c.stage !== 'loading') continue;
      if (!this.layout().inKeep(a.cx, a.cz) && !this.isRequiredNow(a.cx, a.cz)) {
        this.cols.delete(k); // 輪の外になった: 取り消す
        continue;
      }
      this.install(a.cx, a.cz, a.col, true);
    }
  }

  // ------------------------------------------------------------ 捨てる

  private canDiscard(cx: number, cz: number): boolean {
    const io = this.d.io;
    if (!io.persistent()) return true; // ページの中の入れ物には その場で預けられる
    return !this.d.world.isSaveDirty(cx, cz) && !io.writing(cx, cz);
  }

  private doUnload(c: Col): boolean {
    const w = this.d.world;
    const io = this.d.io;
    const k = colKey(c.cx, c.cz);
    if (!io.persistent() && w.isSaveDirty(c.cx, c.cz)) {
      const col = w.column(c.cx, c.cz);
      if (col !== undefined) io.keep(col);
      this.totals.savedBeforeUnload++;
    }
    if (this.waited.delete(k)) this.totals.savedBeforeUnload++;
    w.unloadColumn(c.cx, c.cz);
    this.cols.delete(k);
    this.totals.unloaded++;
    return true;
  }

  /**
   * 輪の外（> keep）で まだ捨てていない列の数（unloadPending）。そのうち、保存の書き終わりを待って いま捨てられない列は
   * 「待たせた列」として覚える。blocked = 待たせている列の数
   */
  private countUnloadWait(): void {
    let n = 0;
    let blocked = 0;
    const lay = this.layout();
    for (const c of this.cols.values()) {
      if (c.stage === 'loading') continue;
      if (lay.inKeep(c.cx, c.cz)) continue;
      n++;
      if (!this.canDiscard(c.cx, c.cz)) {
        blocked++;
        this.waited.add(colKey(c.cx, c.cz));
      }
    }
    this.unloadWait = n;
    this.blockedWait = blocked;
  }

  // ------------------------------------------------------------ 見る（窓口）

  info(): StreamInfo {
    const columns = { loading: 0, generated: 0, lit: 0, meshed: 0 };
    const lay = this.layout();
    for (const c of this.cols.values()) {
      if (c.stage === 'loading') columns.loading++;
      else if (c.stage === 'generated') columns.generated++;
      else if (lay.inDraw(c.cx, c.cz) && this.d.mesh.columnState(c.cx, c.cz) !== 'none') columns.meshed++;
      else columns.lit++;
    }
    return {
      ready: this._ready,
      phase: this._phase,
      progress: this._progress,
      center: { cx: this.cx, cz: this.cz },
      columns,
      queued: this.queuedCount(),
      saving: this.d.io.saving(),
      unloadPending: this.unloadWait,
      totals: { ...this.totals },
      frameMs: { ...this.frame },
    };
  }

  /** 待っている仕事の数（0 = 輪が ぜんぶそろった） */
  queuedCount(): number {
    let n = 0;
    const lay = this.layout();
    for (const e of this.genList) {
      const c = this.cols.get(colKey(e.cx, e.cz));
      if (c === undefined) n++;
      else if (c.stage === 'loading') n++;
      else if (c.stage === 'generated' && e.dist <= lay.spec.light) n++;
    }
    for (const c of this.cols.values()) if (c.stage !== 'loading' && !lay.inKeep(c.cx, c.cz)) n++;
    return n + this.d.mesh.pendingJobs();
  }

  /** 持っている列の数の上限（R6）。テスト用 */
  static readonly MAX = MAX_COLUMNS;
  static readonly RING_SIZES = [ringCount(R_DRAW), ringCount(R_LIGHT), ringCount(R_GEN)] as const;
}

type StreamJob =
  | { kind: 'unload'; c: Col; dist: number; col: number; row: number }
  | { kind: 'light'; c: Col; dist: number; col: number; row: number }
  | { kind: 'gen'; cx: number; cz: number; dist: number; col: number; row: number };
