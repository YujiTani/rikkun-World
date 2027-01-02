/** LOCK-1「がめんを こてい」の 数と キー（1 か所の 表。docs/tickets/LOCK-1.md） */
export const SCREEN_LOCK_CONFIG = {
  /** Esc を 押しつづけて こていを とく 時間（ミリ秒） */
  holdReleaseMs: 3000,
  /** Esc の あと この 時間の うちに クリックしたら、おくれて とける 全画面を 見はる（ミリ秒） */
  lateExitEscMs: 1500,
  /** その クリックから 見はる 長さ（ミリ秒）。この 間に とけたら 入りなおす */
  lateExitWatchMs: 1000,
  /** 押しつづけて とく キー（KeyboardEvent.code） */
  releaseCode: 'Escape',
  /** ON/OFF の ショートカットの キー（KeyboardEvent.code。Ctrl と Shift を いっしょに 押す） */
  toggleCode: 'KeyF',
  /** ON/OFF を おぼえる localStorage の キー（'1' = ON / '0' = OFF） */
  storageKey: 'rikkun.screenLock',
} as const;
