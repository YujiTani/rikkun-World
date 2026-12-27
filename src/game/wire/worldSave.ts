// WORLD-1: 遊んで いる 世界の 保存まわり（遊んだ 時間・サムネイル・お知らせ・空き容量・今の 世界の 書き出し）。
import type { ColumnIO } from '../../save/columnIO';
import type { PersistBackend } from '../../save/backend';
import { canShoot, countsAsPlay } from '../../save/playGate';
import type { SaveWorldHook } from '../../save/hook';
import { downloadSave, exportFileName, packSaveFile } from '../../save/portable';
import type { SaveManager } from '../../save/SaveManager';
import { createSpaceWatch } from '../../save/space';
import { createCanvasGrabber, createThumbTaker, ThumbSchedule } from '../../save/thumbs';
import type { WorldRecorder } from '../../save/worldRecord';
import { playWeapon } from '../../fx/weaponSounds';
import type { SoundFx } from '../../fx/sound';
import { createSaveNotice } from '../../ui/saveNotice';
import type { Game } from '../Game';
import { screenOpenOf } from './dama';
import type { Shared } from './shared';

/** 空き容量を 調べる 間（遊びの ステップ = 5 分） */
const SPACE_CHECK_TICKS = 5 * 60 * 60;

export function wireWorldSave(d: {
  shared: Shared;
  game: Game;
  hud: HTMLElement;
  fxSound: SoundFx;
  lock: { overlayVisible(): boolean; onChange(fn: () => void): unknown };
  screen: { mode(): string };
  book: { active(): boolean };
  combat: { dead(): boolean };
  saveId: string;
  seed: number;
  idb: PersistBackend | null;
  nosave: boolean;
  save: SaveManager;
  recorder: WorldRecorder;
  columnIO: ColumnIO;
  worldReady: () => boolean;
}): { saveHook: SaveWorldHook; exportCurrent: () => Promise<void> } {
  const { shared, game, lock, save, recorder, idb } = d;

  /** 画面に ある 今の 世界を ファイルに（保存に 失敗して いる 変更も） */
  const exportCurrent = async (): Promise<void> => {
    try {
      const { meta, chunks } = await save.snapshot(d.columnIO.unsaved());
      downloadSave(await packSaveFile(meta, chunks), exportFileName(recorder.name(), d.seed));
    } catch {
      window.alert('かきだせなかったよ');
    }
  };

  const screenOpen = screenOpenOf(shared, lock);
  const thumbs = createThumbTaker({
    schedule: new ThumbSchedule(),
    ready: () => canShoot({ worldReady: d.worldReady(), mode: d.screen.mode(), panel1: screenOpen(1), panel2: screenOpen(2), bookOpen: d.book.active(), houseFrozen: shared.houseFrozen(), dead: d.combat.dead(), p2Down: shared.p2Down() }),
    on: () => save.isOn(),
    grab: createCanvasGrabber(() => game.renderer.domElement),
    write: async (blob) => (idb ? idb.putThumb(d.saveId, blob, recorder.info()) : false),
  });
  game.onAfterRender(() => thumbs.afterRender());

  // ?nosave=1 は お知らせも 空き容量の 調べも しない
  const space = createSpaceWatch(() => navigator.storage.estimate());
  const notice = d.nosave ? null : createSaveNotice(d.hud, { sound: () => playWeapon(d.fxSound, 'dry'), onExport: idb ? () => void exportCurrent() : null });
  const refresh = (): void => notice?.update(save.broken(), space.low(), lock.overlayVisible());
  if (!d.nosave) void space.check();

  let ticks = 0;
  game.onUpdate(() => {
    // タブを かくした 間は 更新が 来ない
    if (countsAsPlay(d.worldReady(), lock.overlayVisible(), d.book.active())) {
      recorder.step();
      thumbs.step();
      notice?.step();
      if (!d.nosave && ++ticks % SPACE_CHECK_TICKS === 0) void space.check();
    }
    refresh();
  });
  game.onIdle(refresh); // 案内画面で 止まって いる 間も
  lock.onChange(refresh);

  return {
    exportCurrent,
    saveHook: {
      async thumbNow() {
        if (!save.isOn()) return false;
        await save.idle();
        game.renderNow();
        return thumbs.take();
      },
      async freeSpace(bytes) {
        await space.override(bytes);
        refresh();
      },
    },
  };
}
