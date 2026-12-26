/** LOCK-1「がめんを こてい」の 数と キー（1 か所の 表。docs/tickets/LOCK-1.md） */
export const SCREEN_LOCK_CONFIG = {
  /** Esc を 押しつづけて こていを とく 時間（ミリ秒） */
  holdReleaseMs: 3000,
  /** 押しつづけて とく キー（KeyboardEvent.code） */
  releaseCode: 'Escape',
  /** ON/OFF の ショートカットの キー（KeyboardEvent.code。Ctrl と Shift を いっしょに 押す） */
  toggleCode: 'KeyF',
  /** ON/OFF を おぼえる localStorage の キー（'1' = ON / '0' = OFF） */
  storageKey: 'rikkun.screenLock',
} as const;
