// SaveManager が まわりと 話す 型（SaveManager.ts が そのまま 再輸出する）
import type { BlockId, ChunkColumn, Inventory, PlayerState, ScreenSettings, SpawnPoint, Vec3 } from '../contracts';
import type { LegacyOrbs } from '../dama/dama';
import type { StrengthLevel } from '../yokai/stats';
import type { PersistBackend } from './backend';
import type { RestoredSave } from './restore';
import type { SaveBlockOverride } from './saveOverride';
import type { WorldInfo } from './worldTypes';

/** localStorage と同じ形（テストでは偽物を渡す） */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** 保存と読みこみに必要な世界の窓口（ChunkedVoxelWorld がそのまま合う） */
export interface SaveWorld {
  readonly size: { readonly y: number };
  loadedBounds(): { x0: number; z0: number; x1: number; z1: number };
  isLoaded(x: number, z: number): boolean;
  /** ブロックの番号（BLOCK_TYPES の順）。範囲外は -1 */
  getIndex(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: BlockId): boolean;
  isSolid(x: number, y: number, z: number): boolean;
}

/** 保存に使う世界の窓口: さわった列（VOX-F）と、変えたマスの記録 */
export interface SaveTracking {
  saveDirtyCount(): number;
  takeSaveDirty(): ChunkColumn[];
  requeueSaveDirty(cols: readonly { cx: number; cz: number }[]): void;
  markAllSaveDirty(): void;
  changeLogEnd(): number;
  changeLogStart(): number;
  changeLogCount(): number;
  changeLogCells(): readonly number[];
  dropChangeLogTo(end: number): void;
  changeLogOverflowed(): boolean;
}

/** プレイヤーの位置と向きの出し入れ（PlayerController と CameraRig をつなぐ） */
export interface SavePlayer {
  get(): PlayerState;
  set(v: { position: Vec3; velocity: Vec3; yawDeg: number; pitchDeg: number }): void;
}

/** おとしもの ぶくろの出し入れ（M3 §2.10）。ticksLeft 以外が変わったときだけ「変わった」と数える */
export interface SaveBags {
  serialize(): Array<{ ticksLeft: number } & Record<string, unknown>>;
  deserialize(data: unknown): void;
}

/** M4: かまど・そうびの出し入れ */
export interface SaveExtra {
  serialize(): unknown;
  deserialize(data: unknown): void;
  /** LIVE-3: 保存 の 材料 を 集める 前 に 呼ぶ（いただきます の 演出 中 の 子 を その場 で おわらせて、にく を 持ち物 へ 入れる） */
  prepare?(): void;
}

/** M7: 農業 */
export type SaveFarm = SaveExtra;

/** 1 日の時刻の出し入れ（TimeOfDayImpl が合う） */
export interface SaveClock {
  dayTick(): number;
  day(): number;
  set(dayTick: number): void;
  setDay(day: number): void;
}

export interface SaveDeps {
  world: SaveWorld & SaveTracking;
  seed: number;
  /** セーブの名前（IndexedDB のキー。既定のシードは 'vox-main'） */
  saveId?: string;
  /** IndexedDB（かメモリ版）。null = 保存しない */
  db: PersistBackend | null;
  /** localStorage（pagehide の保険・古い保存の読み出し）。null = ?nosave=1 で 保存しない */
  store: KeyValueStore | null;
  /** 起動のとき restoreStoredWorld が返したもの（なければ 新しい世界） */
  restored?: RestoredSave;
  inventory: Inventory;
  player: SavePlayer;
  spawn: () => SpawnPoint;
  /** 今までに更新した回数 */
  tick: () => number;
  settings: Pick<ScreenSettings, 'saveIntervalTicks'>;
  /** M3: おとしもの ぶくろ。なければ保存しない */
  bags?: SaveBags;
  /** M4: かまど の じゅんばん・焼いている途中・待っている焼けたもの */
  furnaces?: SaveExtra;
  /** M4: 着ている防具 */
  armor?: SaveExtra;
  /** M4 追加: 経験値とレベル */
  level?: SaveExtra;
  /** M6: 実績の記録・取ったもの・見せていない列 */
  achievements?: SaveExtra;
  /** M6: たんすの中身（ブロックの復元のあとに戻す） */
  storage?: SaveExtra;
  /** LIVE-1: にわとり（`v: 2` = `{ x, y, z, yaw, follow }`。`v: 1` も 読む。§4.4） */
  animals?: SaveExtra;
  /** WEAPON-7: 手に 入れた ことの ある レジェンダリー（`legendGot`）。前の 保存に ない ときは 空 */
  legend?: SaveExtra;
  /** NINJA-1: 手に 入れた ことの ある 忍者装備（忍者帳 `{ got }`）。前の 保存に ない ときは 空（読んだ とき 持って いる 忍者装備は 帳に 入れる） */
  ninja?: SaveExtra;
  /** SAMURAI-1: 手に 入れた ことの ある 侍装備（侍帳 `{ got }`）。前の 保存に ない ときは 空（読んだ とき 持って いる 侍装備は 帳に 入れる） */
  samurai?: SaveExtra;
  /** #293: 保存にだけ 別の ブロックで 書く マス（がしゃどくろの 間欠泉が 作った つちを 元の ブロックで 書く。遊んでいる 世界は かえない。saveOverride.ts） */
  saveOverrides?: () => readonly SaveBlockOverride[];
  /** #293: がしゃどくろを たおした 回数（{ v: 2, kills }。ボス本体は 保存しない。前の 版の 宝箱の 一覧は 読みこんでも むし）。前の 保存に ない ときは null */
  gasha?: SaveExtra;
  /** TOWN-1 1A: ようかいダマの 記録（`{ v: 1, given, legacy }`。ない 保存は 前の セーブ あつかい で あずかりを 計算する） */
  dama?: SaveExtra & { absorb?(orbs: LegacyOrbs): void };
  /** TOWN-1 1.4: 街の まだ もどって いない マスの 記録（`{ v: 1, cells, byPlayer, placed }`。ない 保存は 記録 なし ＝ 0 こ） */
  townRepairs?: SaveExtra;
  /** MOMEN-1: 一反木綿の 友だち */
  momen?: SaveExtra;
  /** TOWN-1 1B-2: アスレチックの 太鼓（`{ v: 1, cleared: [1P, 2P] }`。ない 保存は 2 人とも まだ） */
  townDrum?: SaveExtra;
  /** TOWN-1 1C: よろずやの 箱と まきものの 回数（`{ v: 1, opens: [1P, 2P] }`。くじの たね。ない 保存は 2 人とも 0 回） */
  shop?: SaveExtra;
  /** TOWN-1 1E: かいとりの やたいで きょう もらった ようかいダマの 数と その 日（`{ v: 1, p: [1P, 2P] }`。ない 保存は 2 人とも 0） */
  townStall?: SaveExtra;
  /** HOUSE-1A: 建築士さんの 記録（`{ v: 2, first, toolsGiven, … }`。1E: `kura` は 前の セーブの まだ かえして いない 物が ある ときだけ）。前の 保存に ない ときは 初期の まま */
  house?: SaveExtra;
  /** M7: 作物・農業の乱数・「置きものを置いた」印。無い保存は 読んだあと 置きものを置く */
  farm?: SaveFarm;
  /** COOP-1 §6: 2P の 持ち物とレベル（`meta.p2` = `{ inventory, level }`。serialize が null なら 書かない。場所・向きは 入れない）。前の保存に ない ときは deserialize(null) */
  p2?: SaveExtra;
  /** 時刻と何日目。なければ保存しない */
  clock?: SaveClock;
  /** START-1: この 世界の つよさ（meta の `strength` に 書く。なければ 書かない = 古い 保存と 同じ） */
  strength?: StrengthLevel;
  /** VOX-D: 列は stream が読みこむ。保険から戻したときの最初の保存は、保険を当てたあとに main が now() で始める（load では書かない） */
  streaming?: boolean;
  /** WORLD-1: 本体と いっしょに 書く 世界の 情報（なければ 書かない） */
  worldInfo?: () => WorldInfo;
  /** VOX-D: 列を書けたとき（キーの一覧に足す） */
  onWritten?: (cols: readonly { cx: number; cz: number }[]) => void;
  /** VOX-D: 保存にある列の数（キーの一覧） */
  storedChunks?: () => number;
}

export interface SaveInfo {
  /** セーブの名前（IndexedDB のキー。VOX-B から 'vox-main' / 'vox-seed-N'。前の世界の 'main' とは別） */
  saveId: string;
  enabled: boolean;
  lastSavedTick: number | null;
  /** 直近の保存で メインスレッドを使った時間（縮める前まで）。書き終わりは doneMs */
  lastMs: number;
  /** 直近の保存で 書いた列の数 */
  dirtyChunks: number;
  /** 直近の保存で 書いたバイト数（縮めた列 + meta の文字数） */
  bytes: number;
  /** 保存を始めてから 書き終わるまで */
  doneMs: number;
  /** 書き終わった回数 / 失敗した回数 */
  writes: number;
  failures: number;
  /** 保存にある列の数（キーの一覧。VOX-D） */
  storedChunks: number;
  /** 前の保存から さわった列（まだ書いていない） */
  pendingChunks: number;
  /** 古い localStorage の保存を 移した（VOX-B から いつも false。移すしくみは無い） */
  migrated: boolean;
  /** 保存を読んだとき: 保存した列の数・こわれて生成に戻した列の数 */
  loadedColumns: number;
  corruptColumns: number;
}
