// WORLD-1: 世界の一覧の つなぎ目の 約束（型だけ）。保存（src/save/worlds.ts）と 画面（src/start/）が 両方 これを 見る。
import type { StrengthLevel } from '../yokai/stats';

/** `meta` ストアの `world:<saveId>` の 中身（仕様 docs/design/WORLD-1.md §4.1）。日時は UTC の ミリ秒 */
export interface WorldInfo {
  v: 1;
  saveId: string;
  seed: number;
  /** 空 = 名前なし（画面では 仮の 名前） */
  name: string;
  createdAt: number | null;
  lastPlayedAt: number | null;
  /** 秒 */
  playSec: number | null;
  /** ようかいダマ（1P と 2P の 合計） */
  dama: number | null;
  strength: StrengthLevel;
}

/** 一覧の 1 行（出す 順に ならんで くる）。name は 画面に 出す 名前（仮の 名前も 入る）。seed の null = 分からない */
export interface WorldRow {
  saveId: string;
  seed: number | null;
  name: string;
  lastPlayedAt: number | null;
  playSec: number | null;
  dama: number | null;
  strength: StrengthLevel;
}

/** スタートメニューが 使う 世界の 入れ物。保存が 使えない ときは 作らない（null） */
export interface WorldShelf {
  /** 開ける 世界を ならべて 返す（何も 書かない） */
  list(): Promise<WorldRow[]>;
  /** サムネイル（320×180 の JPEG）。なければ・こわれて いれば null */
  thumb(saveId: string): Promise<Blob | null>;
  /** 本体・情報・絵を 1 つの トランザクションで 消し、控えも 消す。できたら true（だめなら 全部 残る） */
  remove(saveId: string): Promise<boolean>;
  /** 保存ずみの 中身を ファイルに 書き出す（ダウンロードまで）。できたら true */
  exportFile(row: WorldRow): Promise<boolean>;
}

/** メニューで きまった 世界。新しい 世界は saveId も きまって いる（newSaveId） */
export interface WorldPick {
  kind: 'continue' | 'new';
  saveId: string;
  seed: number;
  /** 新しい 世界の 名前。「つづきから」は 画面に 出て いた 名前 */
  name: string;
}
