import { takeLegacyOrbs } from '../dama/legacyOrbs';
import type { TownRecord } from '../town/townPlan';
import type { ChunkColumn, Vec3 } from '../contracts';
import { BOKEN_GEN, HEYA_GEN, KODO_GEN, OLDEST_READABLE_GEN, SAVE_GEN } from './gens';
import { packColumn, SAVE_ID, type StoredChunk, type StoredMeta } from './backend';
import { BLOCK_TYPES } from '../world/blocks/blockTypes';
import { encodeSectionsV } from './chunkCodec';
import { columnForSave, pendingCellsForSave } from './saveOverride';
import { colKey } from '../world/stream/ring';
import { bodyInWall } from '../world/wall';
import { packOldCols } from './oldCols';
import { NO_SAVE, PENDING_MAX_CELLS, pendingKey, removePendingOf, type RestoredSave } from './restore';
import { snapshotSave, type SaveSnapshot, type UnsavedColumn } from './snapshot';
import type { SaveDeps, SaveInfo, SaveWorld } from './saveDeps';

export type * from './saveDeps';

export const SAVE_VERSION = 1;
/**
 * 地形の作り方の版（数は gens.ts の 1 か所）。世界生成（src/world/gen）で地形が変わったら上げる。保存した列は そのまま読み、保存していない所だけ新しい生成。
 * 3 = VOX-B（無限の地形・高さ 352。前の世界（2）は読まない）、4 = MINE-1A（地下の 3 つの層と 鉱石の かたまり。docs/design/MINE-1.md §4.8）、
 * 5 = MINE-1C（坑道。古い 列には 坑道を かかない〔meta.oldCols〕）
 */
export { SAVE_GEN, OLDEST_READABLE_GEN, KODO_GEN, HEYA_GEN, BOKEN_GEN };

/** その 版の 保存の 列を 読めるか（OLDEST_READABLE_GEN から 今の 版 SAVE_GEN まで。今の 版より 新しい 保存は 読まない） */
export function isReadableGen(gen: number): boolean {
  return Number.isInteger(gen) && gen >= OLDEST_READABLE_GEN && gen <= SAVE_GEN;
}

/** 体の箱（M1-02 §4.1）。置き直しの重なり判定用 */
const BODY = { halfWidth: 0.3, height: 1.8 } as const;
const EPS = 1e-4;

/** 古い保存の平らな番号に使う大きさ（原点から x・z の端まで） */
export function saveDims(world: SaveWorld): { x: number; y: number; z: number } {
  const b = world.loadedBounds();
  return { x: b.x1, y: world.size.y, z: b.z1 };
}

/** 体の箱が、ブロックと重なる・世界の横や下の外に出るなら false（上にはみ出すのは OK） */
export function isBodyPlaceable(world: SaveWorld, p: Vec3): boolean {
  if (![p.x, p.y, p.z].every(Number.isFinite)) return false;
  const x0 = Math.floor(p.x - BODY.halfWidth + EPS);
  const x1 = Math.floor(p.x + BODY.halfWidth - EPS);
  const z0 = Math.floor(p.z - BODY.halfWidth + EPS);
  const z1 = Math.floor(p.z + BODY.halfWidth - EPS);
  const y0 = Math.floor(p.y + EPS);
  const y1 = Math.floor(p.y + BODY.height - EPS);
  if (y0 < 0 || !world.isLoaded(x0, z0) || !world.isLoaded(x1, z1)) return false;
  if (!bodyInWall(p.x, p.z, BODY.halfWidth)) return false;
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) if (world.isSolid(x, y, z)) return false;
  return true;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * 自動セーブ（VOX-plan §7）。さわった列は 丸ごと縮めて IndexedDB に、持ち物・プレイヤーなどは meta に書く。
 * 子どもには何も見せない。失敗しても遊びは続ける。
 */
export class SaveManager {
  private lastKey: string | null = null;
  private lastCheckTick = 0;
  private lastTimeKey = '';
  private infoState: SaveInfo;
  private readonly saveId: string;
  /** 書く順番（前の保存が終わってから 次を書く） */
  private chain: Promise<void> = Promise.resolve();
  private inFlight = 0;
  /** `metaGen()` の もと */
  private writtenGen: number | null = null;
  private suspended = false;
  /** 次の保存で 変わっていなくても書く（保険や古い保存から戻したとき） */
  private forceNext = false;
  /** 直近の保存が失敗した（そのあいだ 大きな変更の早め保存は しない。ふつうの間隔で やりなおす） */
  private lastFailed = false;
  private readonly restored: RestoredSave;
  /** テスト用: true の 間 保存の 書きこみが 失敗する */
  private failOn = false;
  /** いま書いている列（colKey）。stream は この列を 捨てない */
  private readonly writingKeys = new Set<number>();

  constructor(private readonly d: SaveDeps) {
    this.saveId = d.saveId ?? SAVE_ID;
    this.restored = d.restored ?? NO_SAVE;
    const mg = this.restored.meta?.gen;
    this.writtenGen = typeof mg === 'number' && Number.isInteger(mg) ? mg : null;
    this.infoState = {
      saveId: this.saveId,
      enabled: d.store !== null && d.db !== null && !(d.restored?.readOnly ?? false),
      lastSavedTick: null,
      lastMs: 0,
      dirtyChunks: 0,
      bytes: 0,
      doneMs: 0,
      writes: 0,
      failures: 0,
      storedChunks: 0,
      pendingChunks: 0,
      migrated: false,
      loadedColumns: this.restored.columns,
      corruptColumns: this.restored.corrupt,
    };
  }

  info(): SaveInfo {
    return { ...this.infoState, pendingChunks: this.d.world.saveDirtyCount(), storedChunks: this.d.storedChunks?.() ?? 0 };
  }

  /** WORLD-1 §2.5: 保存できて いない（直近の 保存が 失敗した・保存が 止まった）。?nosave=1 は false */
  broken(): boolean {
    return this.d.store !== null && (this.d.db === null || this.restored.readOnly === true || this.lastFailed);
  }

  setFail(on: boolean): void {
    this.failOn = on;
  }

  /** 画面に ある 今の 世界（まだ 書けて いない 変更も）。ファイルへの 書き出し用（WORLD-1 §4.8） */
  async snapshot(unsaved: readonly UnsavedColumn[] = []): Promise<SaveSnapshot> {
    const db = this.d.db;
    if (!db) throw new Error('ほぞんする ばしょが ありません');
    while (this.inFlight > 0) await this.chain;
    // ここから 同じ コマで: 保存の 読みは この後の 自動保存より 先に ならべ、まだ 書けて いない 列は 今 読む
    const read = this.chain.then(() => db.readAll(this.saveId));
    this.chain = read.then(
      () => {},
      () => {},
    );
    const now = snapshotSave({ stored: read.then((s) => s.chunks), meta: this.currentMeta(true), world: this.d.world, overrides: this.d.saveOverrides?.() ?? [], unsaved });
    const [stored, built] = await Promise.all([read, now]);
    // 新しい 版の 保存などを 読まずに いる ときは、保存の 中身を そのまま 出す
    if (this.restored.readOnly && this.restored.meta === null && stored.meta !== null) return { meta: stored.meta, chunks: stored.chunks };
    return built;
  }

  /** 時刻と tick まで 入れた 今の meta */
  private currentMeta(settle: boolean): StoredMeta {
    const meta = this.makeMeta(settle).meta;
    const c = this.d.clock;
    return { ...meta, ...(c ? { time: { day: c.day(), dayTick: c.dayTick() } } : {}), tick: this.d.tick() };
  }

  /** true のあいだは 保存しない（VOX-D: 新しい世界で 置きものを書くまで） */
  holdWrites = false;
  /** 保険から戻した起動で、保険のマスを 列に当てるまで（ready まで）書かない・保険も上書きしない */
  private pendingHold = false;

  /** 保険のマスを当て終わった（ready）。ここから書ける */
  releasePendingHold(): void {
    this.pendingHold = false;
  }

  private get on(): boolean {
    return this.d.store !== null && this.d.db !== null && !this.suspended && !this.restored.readOnly && !this.holdWrites && !this.pendingHold;
  }

  /** 起動のとき: 保存があれば 持ち物・プレイヤーなどを戻す（列は restoreStoredWorld が 世界に入れ済み）。戻したら true */
  load(): boolean {
    this.lastCheckTick = this.d.tick();
    const data = this.restored.meta;
    if (!this.on || data === null) return false;
    try {
      this.restoreAll(data);
      this.lastKey = this.makeMeta().key;
      this.lastTimeKey = this.timeKey();
      if (this.restored.fromPending) {
        this.forceNext = true;
        if (!this.d.streaming) void this.write(true);
        else this.pendingHold = true;
      }
      return true;
    } catch {
      return false; // こわれた保存は使わない（次の保存で上書き）
    }
  }

  private restoreAll(stored: StoredMeta): void {
    // TOWN-1 1.6〔1F〕§4.6: 古い セーブの もちもの・たんす・地面に ある ようかいダマは 取りのぞいて さいふへ（もとの 保存は かえない）
    const { data, orbs } = takeLegacyOrbs(stored);
    try {
      this.d.inventory.deserialize(data.inventory);
    } catch {
      this.d.inventory.clear();
    }
    try {
      this.restorePlayer(data.player);
    } catch {
      const sp = this.d.spawn();
      this.d.player.set({ position: { x: sp.x, y: sp.y, z: sp.z }, velocity: { x: 0, y: 0, z: 0 }, yawDeg: sp.yawDeg, pitchDeg: sp.pitchDeg });
    }
    try {
      this.d.bags?.deserialize(data.bags);
    } catch {
      this.d.bags?.deserialize([]);
    }
    // M4: 古い保存（かまど・そうびが無い）もそのまま開ける
    try {
      this.d.furnaces?.deserialize(data.furnaces);
    } catch {
      this.d.furnaces?.deserialize([]);
    }
    try {
      this.d.armor?.deserialize(data.armor);
    } catch {
      this.d.armor?.deserialize(null);
    }
    try {
      this.d.level?.deserialize(data.level);
    } catch {
      this.d.level?.deserialize(null);
    }
    try {
      this.d.storage?.deserialize(data.storage);
    } catch {
      this.d.storage?.deserialize(null);
    }
    try {
      this.d.achievements?.deserialize(data.achievements);
    } catch {
      this.d.achievements?.deserialize(null);
    }
    try {
      this.d.farm?.deserialize(data.farm);
    } catch {
      // 新しい保存（farm のキーがある）でこわれたときは 置いた印を 残す。前の保存（キーなし）は null
      this.d.farm?.deserialize(data.farm === undefined || data.farm === null ? null : {});
    }
    this.restoreTime(data.time);
    try {
      this.d.legend?.deserialize(data.legend);
    } catch {
      this.d.legend?.deserialize(null);
    }
    try {
      this.d.ninja?.deserialize(data.ninja);
    } catch {
      this.d.ninja?.deserialize(null);
    }
    try {
      this.d.samurai?.deserialize(data.samurai);
    } catch {
      this.d.samurai?.deserialize(null);
    }
    try {
      this.d.dama?.deserialize(data.dama ?? null);
    } catch {
      this.d.dama?.deserialize(null);
    }
    this.d.dama?.absorb?.(orbs); // さいふの 記録が ない セーブは ここで 1 回 だけ うつる。ある セーブでも のこりが あれば 回収
    try {
      this.d.townRepairs?.deserialize(data.townRepairs ?? null);
    } catch {
      this.d.townRepairs?.deserialize(null);
    }
    try {
      this.d.townDrum?.deserialize(data.townDrum ?? null);
    } catch {
      this.d.townDrum?.deserialize(null);
    }
    try {
      this.d.shop?.deserialize(data.shop ?? null);
    } catch {
      this.d.shop?.deserialize(null);
    }
    try {
      this.d.townStall?.deserialize(data.townStall ?? null);
    } catch {
      this.d.townStall?.deserialize(null);
    }
    try {
      this.d.momen?.deserialize(data.momen ?? null);
    } catch {
      this.d.momen?.deserialize(null);
    }
    try {
      this.d.gasha?.deserialize(data.gasha ?? null);
    } catch {
      this.d.gasha?.deserialize(null);
    }
    try {
      this.d.animals?.deserialize(data.animals);
    } catch {
      this.d.animals?.deserialize(null);
    }
    try {
      this.d.house?.deserialize(data.house);
    } catch {
      this.d.house?.deserialize(null);
    }
    // COOP-1 §6: 2P の 持ち物・レベル。窓口が ない ときは 読んだ 値を そのまま 次の 保存へ ひきつぐ
    if (this.d.p2) {
      try {
        this.d.p2.deserialize(data.p2);
      } catch {
        this.d.p2.deserialize(null);
      }
    } else this.carriedP2 = data.p2 ?? null;
  }

  /** COOP-1: p2 の 窓口を 渡さない 呼び出し（ふだんの 起動は 渡す。テスト・別の 呼び手用）で、読んだ 保存の p2 を そのまま 書きもどす */
  private carriedP2: unknown = null;

  /** すぐ保存する。書き終わると解決する（失敗しても 解決する） */
  now(): Promise<void> {
    return this.write(true);
  }

  /** 前の保存から何か変わっていれば保存する（ロックが外れたとき・画面を閉じたとき・ページを閉じるとき） */
  saveIfChanged(): void {
    void this.write(false, false, false);
  }

  /** 毎ステップ呼ぶ。`currentTick` はこのステップが終わったあとの tick */
  update(currentTick: number): void {
    if (!this.on) return;
    const w = this.d.world;
    // 保険に入りきらないほど 変えたら、閉じる前に ふつうの保存をしておく
    const bigLog = w.changeLogCount() > PENDING_MAX_CELLS && this.inFlight === 0 && !this.lastFailed;
    if (currentTick - this.lastCheckTick < this.d.settings.saveIntervalTicks && !bigLog) return;
    this.lastCheckTick = currentTick;
    void this.write(false, false, false);
  }

  /** 今のセーブを消す（遊んでいる世界はそのまま。そのあとの保存で 今の世界を丸ごと書きなおす） */
  clear(): Promise<void> {
    const { store, db } = this.d;
    if (!store || !db) return Promise.resolve();
    try {
      removePendingOf(store, this.saveId);
    } catch {
      /* 何もしない */
    }
    this.lastKey = null;
    this.infoState.lastSavedTick = null;
    this.infoState.bytes = 0;
    this.infoState.dirtyChunks = 0;
    this.d.world.markAllSaveDirty();
    const p = this.chain.then(() => db.clear(this.saveId)).catch(() => {});
    this.chain = p;
    return p;
  }

  /** 保存をとめる（ファイルから読みこんで、ページを読みなおす前に呼ぶ） */
  suspend(): void {
    this.suspended = true;
  }

  resume(): void {
    this.suspended = false;
  }

  /** 保存を書いている途中か（stream が「捨てる前の保存」を始めてよいかを見る） */
  saving(): boolean {
    return this.inFlight > 0;
  }

  /** この列を いま書いている最中か */
  writing(cx: number, cz: number): boolean {
    return this.writingKeys.has(colKey(cx, cz));
  }

  /** 保存を使うか（?nosave=1・IndexedDB なし・読むだけ では false） */
  isOn(): boolean {
    return this.on;
  }

  /** 捨てる前の保存を すぐ始める（600 ステップを待たない。書いている最中なら 終わってから 次の 1 回） */
  flushNow(): void {
    void this.write(false, false, false);
  }

  /** 書いている最中のものが 全部終わるまで待つ */
  idle(): Promise<void> {
    return this.chain;
  }

  /** ページを閉じる・かくれるときに保存する。戻り値で解除 */
  bindPageEvents(win: Window, doc: Document): () => void {
    // LIVE-3: いただきます は ページ を 本当に 閉じる（pagehide）ときだけ おわらせる。タブ の きりかえ は 演出 を とめない
    const onHide = (settle: boolean) => {
      void this.write(false, true, settle);
      this.writePending(settle);
    };
    const onPageHide = () => onHide(true);
    const onVisibility = () => {
      if (doc.hidden) onHide(false);
    };
    win.addEventListener('pagehide', onPageHide);
    doc.addEventListener('visibilitychange', onVisibility);
    return () => {
      win.removeEventListener('pagehide', onPageHide);
      doc.removeEventListener('visibilitychange', onVisibility);
    };
  }

  /**
   * pagehide の保険: まだ IndexedDB に書けていない変更（変えたマスの一覧 + meta）を、同期で localStorage に小さく置く。
   * 次の起動で当てて IndexedDB に書き、消す。入りきらないほど多いときは 置かない（ふつうの保存にたよる）。
   */
  private writePending(settle = true): void {
    const { store, world } = this.d;
    if (!this.on || !store) return;
    try {
      const n = world.changeLogCount();
      if (n === 0 && this.inFlight === 0) return;
      if (n > PENDING_MAX_CELLS || world.changeLogOverflowed()) return;
      const meta = this.currentMeta(settle);
      store.setItem(pendingKey(this.saveId), JSON.stringify({ saveId: this.saveId, ids: BLOCK_TYPES.map((t) => t.id), cells: pendingCellsForSave(world.changeLogCells(), this.d.saveOverrides?.() ?? []), meta }));
    } catch {
      /* 容量いっぱいなど: あきらめる */
    }
  }

  private timeKey(): string {
    const c = this.d.clock;
    return c ? `${c.day()}:${c.dayTick()}` : '';
  }

  /** 古い保存（time なし）や こわれた値は 昼の始まり */
  private restoreTime(raw: unknown): void {
    const c = this.d.clock;
    if (!c) return;
    const t = raw as { day?: unknown; dayTick?: unknown} | null | undefined;
    const day = Number(t?.day);
    const tick = Number(t?.dayTick);
    if (t && Number.isInteger(day) && day >= 0 && Number.isFinite(tick) && tick >= 0) {
      c.setDay(day);
      c.set(tick);
    } else {
      c.setDay(0);
      c.set(0);
    }
  }

  private restorePlayer(raw: unknown): void {
    const p = raw as Partial<Record<'x' | 'y' | 'z' | 'yaw' | 'pitch', unknown>>;
    const pos = { x: Number(p?.x), y: Number(p?.y), z: Number(p?.z) };
    const yaw = Number(p?.yaw);
    const pitch = Number(p?.pitch);
    const zero = { x: 0, y: 0, z: 0 };
    // 列が読みこまれていれば 重なりを見る。まだなら（VOX-D: stream が その位置を中心に 輪を作る）壁の中なら そのまま受けとる
    const loaded = [pos.x, pos.z].every(Number.isFinite) && this.d.world.isLoaded(pos.x, pos.z);
    const ok = p && Number.isFinite(pos.y) && (loaded ? isBodyPlaceable(this.d.world, pos) : [pos.x, pos.z].every(Number.isFinite) && bodyInWall(pos.x, pos.z, BODY.halfWidth) && pos.y >= 0);
    if (ok && Number.isFinite(yaw) && Number.isFinite(pitch)) {
      this.d.player.set({ position: pos, velocity: zero, yawDeg: yaw, pitchDeg: pitch });
    } else {
      const s = this.d.spawn();
      this.d.player.set({ position: { x: s.x, y: s.y, z: s.z }, velocity: zero, yawDeg: s.yawDeg, pitchDeg: s.pitchDeg });
    }
    // CHAR-1 第 5 版: 三人称だけ。古い保存の third は見ない
  }

  /**
   * meta（今の JSON の blocks 以外。time・tick なし）と、変わったか比べる文字。
   * 比べる文字には のこりステップを入れない（毎ステップ変わるため）。JSON.stringify は 1 回だけ。
   */
  /** `settle` = 保存 の 前 に 動き の とちゅう の もの を おわらせる（LIVE-3: いただきます）。時間 おきの 保存 や 比べる だけ の とき は false */
  private makeMeta(settle = false): { meta: StoredMeta; key: string } {
    if (settle) this.d.animals?.prepare?.();
    const st = this.d.player.get();
    const bagsFull = this.d.bags?.serialize() ?? [];
    const bagsKey = bagsFull.map((b) => ({ ...b, ticksLeft: 0 }));
    // 作物の ticks・じょうろ の のこり・ごきげん の のこり も 毎ステップ変わるので 比べるときは 0 にする
    const farmFull = this.d.farm?.serialize() ?? null;
    const farmKey = (() => {
      const f = farmFull as { crops?: unknown; watered?: unknown; happy?: unknown } | null;
      if (!f || !Array.isArray(f.crops)) return farmFull;
      const zeroLast = (a: unknown, n: number) => (Array.isArray(a) ? a.map((v, k) => (k % n === n - 1 ? 0 : v)) : a);
      return { ...f, crops: zeroLast(f.crops, 5), watered: zeroLast(f.watered, 4), happy: zeroLast(f.happy, 4) };
    })();
    const sp = this.d.spawn();
    // COOP-1: 2P が 一度も 参加して いない 世界は p2 の キーを 書かない（古い セーブと 同じ 形）
    const p2Value = this.d.p2 ? this.d.p2.serialize() : this.carriedP2;
    const p2Part = p2Value === null || p2Value === undefined ? {} : { p2: p2Value };
    const make = (bags: unknown, farm: unknown): StoredMeta => ({
      v: SAVE_VERSION,
      gen: SAVE_GEN,
      seed: this.d.seed,
      spawn: { x: sp.x, y: sp.y, z: sp.z },
      inventory: this.d.inventory.serialize(),
      player: {
        x: round(st.position.x),
        y: round(st.position.y),
        z: round(st.position.z),
        yaw: round(st.yawDeg),
        pitch: round(st.pitchDeg),
      },
      bags,
      furnaces: this.d.furnaces?.serialize() ?? [],
      armor: this.d.armor?.serialize() ?? null,
      level: this.d.level?.serialize() ?? null,
      storage: this.d.storage?.serialize() ?? null,
      achievements: this.d.achievements?.serialize() ?? null,
      animals: this.d.animals?.serialize() ?? null,
      legend: this.d.legend?.serialize() ?? null,
      ninja: this.d.ninja?.serialize() ?? null,
      samurai: this.d.samurai?.serialize() ?? null,
      gasha: this.d.gasha?.serialize() ?? null,
      dama: this.d.dama?.serialize() ?? null,
      townRepairs: this.d.townRepairs?.serialize() ?? null,
      townDrum: this.d.townDrum?.serialize() ?? null,
      shop: this.d.shop?.serialize() ?? null,
      townStall: this.d.townStall?.serialize() ?? null,
      momen: this.d.momen?.serialize() ?? null,
      house: this.d.house?.serialize() ?? null,
      farm,
      ...p2Part,
      ...(this.d.strength ? { strength: this.d.strength } : {}),
    });
    // inventory などは 2 回 serialize しない: 比べる側の meta から 取りだす
    const keyObj = make(bagsKey, farmKey);
    const key = JSON.stringify(keyObj);
    // 古い 列の 一覧・はじまりの 坑道の 場所は 開いた とき 決まって かわらない ので、くらべる 文字〔key〕には 入れない（§4.8）
    const meta: StoredMeta = { ...keyObj, bags: bagsFull, farm: farmFull, ...this.shaftMeta() };
    return { meta, key };
  }

  /** meta に 書く 古い 列の 一覧・はじまりの 坑道の 場所（MINE-1C §4.8）。開いた とき 決まり、増やさず 減らさない。ない／空の ときは 書かない */
  private shaftMeta(): { oldCols?: { cols16: number[] }; shaftStart?: { x: number; z: number } | null; town?: TownRecord | null } {
    const o0 = this.restored.oldCols;
    const o = o0 ? { kodo: o0.kodo, heya: o0.heya, boken: o0.boken, yakata: o0.yakata ?? new Set<number>() } : undefined;
    const st = this.restored.shaftStart;
    return {
      ...(o && (o.kodo.size > 0 || o.heya.size > 0 || o.boken.size > 0 || o.yakata.size > 0) ? { oldCols: { cols16: packOldCols(o) } } : {}),
      ...(this.restored.town === undefined ? {} : { town: this.restored.town }),
      ...(st === undefined ? {} : { shaftStart: st === null ? null : { x: st.x, z: st.z } }), // null ＝ さがしたが 置けなかった
    };
  }

  /** 開いて いる 世界の meta の 版（開いた ときは 保存の 版、保存した あとは 書いた 版。meta が なければ null） */
  metaGen(): number | null {
    return this.writtenGen;
  }

  /** 保存を始める。同期の部分（比べる・さわった列を縮める前のバイト列にする）はここ。書き終わると解決する */
  private write(force: boolean, flushTime = false, settle = true): Promise<void> {
    const db = this.d.db;
    if (!this.on || !db) return Promise.resolve();
    const t0 = performance.now();
    const w = this.d.world;
    this.lastCheckTick = this.d.tick(); // 「前の保存から 600 ステップ」の数え始め
    let taken: ChunkColumn[] = [];
    try {
      const { meta, key } = this.makeMeta(settle);
      const timeKey = this.timeKey();
      const dirty = w.saveDirtyCount();
      if (!force && !this.forceNext && dirty === 0 && key === this.lastKey && !(flushTime && timeKey !== this.lastTimeKey)) return Promise.resolve();
      this.forceNext = false;
      const tick = this.d.tick();
      const c = this.d.clock;
      if (c) meta.time = { day: c.day(), dayTick: c.dayTick() };
      meta.tick = tick;
      taken = w.takeSaveDirty();
      const takenKeys = taken.map((col) => colKey(col.cx, col.cz));
      for (const k of takenKeys) this.writingKeys.add(k);
      const ov = this.d.saveOverrides?.() ?? [];
      const raws = taken.map((col) => ({ cx: col.cx, cz: col.cz, h: col.sections.length, ...encodeSectionsV(columnForSave(col, ov).sections) }));
      const logEnd = w.changeLogEnd();
      this.lastKey = key;
      this.lastTimeKey = timeKey;
      this.infoState.lastSavedTick = tick;
      this.infoState.dirtyChunks = taken.length;
      this.infoState.lastMs = performance.now() - t0;
      this.inFlight++;
      const run = async () => {
        try {
          const recs: StoredChunk[] = await Promise.all(raws.map((r) => packColumn(r.cx, r.cz, r.raw, SAVE_GEN, r.h, r.v)));
          if (this.failOn) throw new Error('test: write failed');
          await db.write(this.saveId, recs, meta, this.d.worldInfo?.());
          this.writtenGen = SAVE_GEN;
          w.dropChangeLogTo(logEnd);
          let bytes = key.length;
          for (const r of recs) bytes += r.data.length;
          this.infoState.bytes = bytes;
          this.infoState.writes++;
          this.lastFailed = false;
          this.d.onWritten?.(taken);
          this.infoState.doneMs = performance.now() - t0;
          try {
            if (this.d.store) removePendingOf(this.d.store, this.saveId);
          } catch {
            /* 何もしない */
          }
        } catch {
          // 容量いっぱい・トランザクション失敗: 何も書けていない。列を「さわった」に戻して 次の保存で やりなおす
          w.requeueSaveDirty(taken);
          this.lastKey = null;
          this.infoState.failures++;
          this.lastFailed = true;
          this.infoState.doneMs = performance.now() - t0;
        } finally {
          this.inFlight--;
          for (const k of takenKeys) this.writingKeys.delete(k);
        }
      };
      const p = this.chain.then(run);
      this.chain = p;
      return p;
    } catch {
      // 縮める前に失敗: 列を戻して 遊び続ける。子どもには何も出さない
      for (const col of taken) this.writingKeys.delete(colKey(col.cx, col.cz));
      w.requeueSaveDirty(taken);
      this.lastKey = null;
      this.infoState.failures++;
      this.lastFailed = true;
      this.infoState.lastMs = performance.now() - t0;
      return Promise.resolve();
    }
  }
}

/** 住所の ?reset=1 / ?nosave=1 */
export function parseSaveOptions(search: string): { reset: boolean; nosave: boolean } {
  const q = new URLSearchParams(search);
  const on = (name: string) => {
    const v = q.get(name);
    return v !== null && v !== '0' && v !== 'false';
  };
  return { reset: on('reset'), nosave: on('nosave') || q.get('mine') === '0' }; // ?mine=0〔坑道 なしの くらべ用〕は 保存しない（坑道 なしの 列を 保存しない ため）
}

/**
 * ?reset=1 で 本当に消すか。消すのは 開発サーバー（テスト）だけ。
 * 公開したゲームでは 何もしない（いたずらのリンクで りっくんの世界が 消えないように。#169）。
 */
export function shouldReset(reset: boolean, isDev: boolean): boolean {
  return reset && isDev;
}

/** 住所から reset を消した新しい住所（再読みこみでまた消えないように） */
export function stripResetParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('reset');
  return url.pathname + url.search + url.hash;
}
