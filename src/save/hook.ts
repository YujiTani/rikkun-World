import type { SaveManager } from './SaveManager';

/** `save.*`（M2 §6.1、VOX-F）。`?nosave=1` のときは now が何もしない。now は 書き終わると解決する Promise */
/** WORLD-1: 世界の 絵と 空き容量の 窓口（game/wire/worldSave.ts が 作る） */
export interface SaveWorldHook {
  /** サムネイルを 今すぐ 撮って 書く（書けたら true） */
  thumbNow(): Promise<boolean>;
  /** 空き容量の 答えを 差しかえて すぐ 調べる（null = もどす） */
  freeSpace(bytes: number | null): Promise<void>;
}

export function createSaveHook(save: SaveManager, hasChunk: (cx: number, cz: number) => boolean, world: SaveWorldHook) {
  return {
    ...world,
    /** on の 間、保存の 書きこみが 失敗する */
    fail: (on: boolean): void => save.setFail(on),
    now: (): Promise<void> => save.now(),
    info: () => save.info(),
    clear: (): Promise<void> => save.clear(),
    /** VOX-D: その列が 保存のキーの一覧にあるか */
    hasChunk: (cx: number, cz: number): boolean => hasChunk(cx, cz),
  };
}
