// WORLD-1 §4.4・§4.5: 遊んだ 時間に 数える 時と、サムネイルを 撮って よい 画面（DOM なし）。

/** この 更新を 遊んだ 時間に 数えるか（案内画面・本・じゅんびちゅうは 数えない） */
export const countsAsPlay = (worldReady: boolean, guide: boolean, bookOpen: boolean): boolean => worldReady && !guide && !bookOpen;

export interface ShotScreen {
  worldReady: boolean;
  /** 'play' の ほかは もちもの・案内画面 */
  mode: string;
  /** 1P・2P が お店などの 画面を 開いて いる */
  panel1: boolean;
  panel2: boolean;
  bookOpen: boolean;
  /** 建築士さんの 画面 */
  houseFrozen: boolean;
  /** 1P の やられた 画面・2P が たおれて いる */
  dead: boolean;
  p2Down: boolean;
}

/** 遊びの 画面に もどって いるか（開いて いる 間は もどる コマまで 待つ） */
export const canShoot = (s: ShotScreen): boolean => s.worldReady && s.mode === 'play' && !s.panel1 && !s.panel2 && !s.bookOpen && !s.houseFrozen && !s.dead && !s.p2Down;
