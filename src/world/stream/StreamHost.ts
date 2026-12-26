import type { BlockId, ChunkColumn } from '../../contracts';
import type { FrameClock } from '../frameClock';
import type { PendingColumn } from '../../save/streamRestore';
import { applyPendingColumn } from '../../save/streamRestore';
import type { WorldGenInfo } from '../gen/populate';
import { regionRect } from '../gen/region';
import type { WorldRenderer } from '../render/WorldRenderer';
import type { ChunkedVoxelWorld } from '../VoxelWorld';
import { ChunkStream, type StreamInfo, type StreamIO } from './ChunkStream';
import { ringSpecFor } from './layout';
import { colKey, getRing, type RingSpec } from './ring';
import type { WaterSystem } from '../water/waterSystem';

/** プレイヤーを どこへ どう立たせるか */
export interface StandPoint {
  x: number;
  /** null = そろったとき 地面の上（groundHeight + 1） */
  y: number | null;
  z: number;
  yawDeg?: number;
  pitchDeg?: number;
}

/** 立たせる場所（y が 決まったもの） */
export interface PlacedPoint {
  x: number;
  y: number;
  z: number;
  yawDeg?: number;
  pitchDeg?: number;
}

export interface StreamHostDeps {
  world: ChunkedVoxelWorld;
  renderer: WorldRenderer;
  io: StreamIO;
  info: WorldGenInfo;
  seed: number;
  /** 新しい世界のとき true: 置きもの（ふるい畑・やせいの やさい）を R が生成ずみになったとき 1 回だけ書く（K5） */
  newWorld: boolean;
  applyPlacement: () => void;
  /** 保険（pagehide）のマス。列を読みこんだとき当てる（K6） */
  pending?: Map<number, PendingColumn>;
  /** 立たせる（プレイヤーを動かす。main が つなぐ） */
  placePlayer: (p: PlacedPoint) => void;
  /** 列を読みこんだコマに 1 回（農業の数えなおし） */
  onColumnsLoaded?: () => void;
  /** TOWN-1 1.4: 列を 世界に 入れた とき（街の こわれた マスの もどし。光・メッシュの 前） */
  onColumnLoaded?: (cx: number, cz: number) => void;
  onReady?: (kind: 'boot' | 'wait') => void;
  /** WATER-1: 列を 読みこんだ・手放した ことを 水の 係に 知らせる */
  water?: Pick<WaterSystem, 'onColumnLoaded' | 'onColumnUnloaded'>;
  now?: () => number;
  /** #179: E2E のサーバーは count（1 コマの仕事を数で決める） */
  clock?: FrameClock;
}

/**
 * ストリーミングの つなぎ（ChunkStream と 世界・光・メッシュ・保存・置きもの・プレイヤーの位置）。VOX-D §8。
 * 起動・テレポート・遠くへもどる は「中心を変えて 輪を作りなおし、そろったら 立たせる」の 1 つの道すじ。
 */
export class StreamHost {
  readonly stream: ChunkStream;
  private stand: StandPoint | null = null;
  private placed: boolean;
  private rescanNeeded = false;
  private firstReady = false;
  private readonly holdCols = new Set<number>();
  private readonly regionCols: { cx: number; cz: number }[] = [];
  /** 起動で 決めた 輪（1 人の ときの 大きさ。2 つの ときは 小さい 輪に かえる）。COOP-1 */
  private readonly baseRing: RingSpec = getRing();
  /** 2P の いる 列（輪を 2 つにする とき）。null = 輪は 1 つ */
  private hasSecond = false;
  private secondCx = 0;
  private secondCz = 0;
  private twoRings = false;

  constructor(private readonly d: StreamHostDeps) {
    this.placed = !d.newWorld;
    // R（G1）と そのまわり 1 列は、置きものを書くまで 光・メッシュを待つ（S4・K5）
    const R = regionRect(d.seed);
    for (let cz = R.z0 >> 4; cz <= (R.z1 - 1) >> 4; cz++) for (let cx = R.x0 >> 4; cx <= (R.x1 - 1) >> 4; cx++) this.regionCols.push({ cx, cz });
    for (let cz = (R.z0 >> 4) - 1; cz <= ((R.z1 - 1) >> 4) + 1; cz++) for (let cx = (R.x0 >> 4) - 1; cx <= ((R.x1 - 1) >> 4) + 1; cx++) this.holdCols.add(colKey(cx, cz));
    const pending = d.pending;
    this.stream = new ChunkStream({
      world: {
        loadColumn: (c: ChunkColumn) => d.world.loadColumn(c),
        unloadColumn: (cx, cz) => {
          d.renderer.noteUnloaded(cx, cz);
          const ok = d.world.unloadColumn(cx, cz);
          if (ok) d.water?.onColumnUnloaded(cx, cz);
          return ok;
        },
        column: (cx, cz) => d.world.column(cx, cz),
        isSaveDirty: (cx, cz) => d.world.isSaveDirty(cx, cz),
        requeueSaveDirty: (l) => d.world.requeueSaveDirty(l),
      },
      light: d.renderer.streamLight(),
      mesh: d.renderer.streamMesh(),
      io: d.io,
      now: d.now,
      clock: d.clock,
      holdLight: (cx, cz) => !this.placed && this.holdCols.has(colKey(cx, cz)),
      onLoaded: (cx, cz, how) => {
        this.rescanNeeded = true;
        const k = colKey(cx, cz);
        const p = pending?.get(k);
        if (p !== undefined) {
          applyPendingColumn(d.world, p);
          pending!.delete(k);
        }
        d.water?.onColumnLoaded(cx, cz, how);
        d.onColumnLoaded?.(cx, cz);
      },
      required: pending ? () => [...pending.values()].map((p) => ({ cx: p.cx, cz: p.cz })) : undefined,
      onReady: (kind) => this.onReady(kind),
    });
  }

  private onReady(kind: 'boot' | 'wait'): void {
    const s = this.stand;
    this.stand = null;
    if (s !== null) {
      const y = s.y ?? this.d.info.groundHeight(Math.floor(s.x), Math.floor(s.z)) + 1;
      this.d.placePlayer({ ...s, y });
    }
    this.firstReady = true;
    this.d.onReady?.(kind);
  }

  /** 起動のあと 1 回でも そろったか（`__rikkun.ready` の元） */
  get everReady(): boolean {
    return this.firstReady;
  }

  /** 立たせる場所が決まっていて待っているか（その間は 中心を プレイヤーに ついていかせない） */
  get waiting(): boolean {
    return this.stand !== null || !this.stream.ready;
  }

  /** 起動: この中心から 近い順に作る。プレイヤーは すでに その位置にいる */
  boot(cx: number, cz: number): void {
    this.stream.restart(cx, cz, 'boot');
  }

  /** テレポート・遠くへもどる: (x, z) の列を中心に 輪を作りなおし、そろったら立たせる */
  goTo(p: StandPoint, force = false): void {
    const cx = Math.floor(p.x) >> 4;
    const cz = Math.floor(p.z) >> 4;
    if (!force && this.stream.ready && this.stream.isAreaReady(cx, cz)) {
      // もう読みこまれている（近くの もどり）: すぐ立たせる。カードは出ない
      this.stream.setCenter(cx, cz);
      const y = p.y ?? this.d.info.groundHeight(Math.floor(p.x), Math.floor(p.z)) + 1;
      this.d.placePlayer({ ...p, y });
      return;
    }
    this.stand = p;
    this.stream.restart(cx, cz, 'wait');
  }

  /** COOP-1: 2P の いる 列（輪を 2 つにする）。null で 輪は 1 つに もどる。毎ステップ 呼んでよい */
  setSecond(cx: number, cz: number): void {
    this.hasSecond = true;
    this.secondCx = cx;
    this.secondCz = cz;
  }

  /** 輪を 1 つに もどす */
  clearSecond(): void {
    this.hasSecond = false;
  }

  /** 毎コマ（固定ステップ）。px, pz = プレイヤーの位置。stepInFrame = このコマの 何ステップ目か（ChunkStream.update） */
  update(px: number, pz: number, stepInFrame?: number): void {
    if (this.stream.ready && this.stand === null) this.centerNow(Math.floor(px) >> 4, Math.floor(pz) >> 4);
    this.stream.update(stepInFrame);
    if (!this.placed) this.tryPlace();
    if (this.rescanNeeded) {
      this.rescanNeeded = false;
      this.d.onColumnsLoaded?.();
    }
  }

  /** 中心(1P)と 2P の 列から 輪を 決める。変わったときだけ ChunkStream に 伝える */
  private centerNow(cx: number, cz: number): void {
    if (!this.hasSecond) {
      if (this.twoRings) {
        this.twoRings = false;
        this.stream.setLayout([{ cx, cz }], this.baseRing);
      } else this.stream.setCenter(cx, cz);
      return;
    }
    const cur = this.stream.ringCenters();
    if (this.twoRings && cur.length === 2 && cur[0]!.cx === cx && cur[0]!.cz === cz && cur[1]!.cx === this.secondCx && cur[1]!.cz === this.secondCz) return;
    this.twoRings = true;
    this.stream.setLayout([{ cx, cz }, { cx: this.secondCx, cz: this.secondCz }], ringSpecFor(2, this.baseRing));
  }

  /** R の列が ぜんぶ 生成ずみになったら 置きものを 1 回だけ書く（K5） */
  private tryPlace(): void {
    for (const c of this.regionCols) if (!this.stream.isGenerated(c.cx, c.cz)) return;
    this.placed = true;
    this.d.applyPlacement();
  }

  info(): StreamInfo {
    return this.stream.info();
  }

  /** 置きものを 書いたか（新しい世界のとき。そうでなければ 最初から true） */
  get placementDone(): boolean {
    return this.placed;
  }
}

export type { BlockId };
