/** GAMEPAD-1: デッドゾーン・感度・保存キー（単位つき） */
export const GAMEPAD_CONFIG = {
  /** スティック遊び（0〜1）。安いパッド向けに広め */
  deadZone: 0.24,
  /** 右スティック → look の倍率（マウス感度と別。1 ステップぶん） */
  lookSensitivity: 8,
  /** みる はやさの 下限・上限（デッドゾーンとは別） */
  lookMin: 0.4,
  lookMax: 30,
  /** − 長押しで dropStack にする秒（ステップ換算は呼び出し側） */
  dropStackHoldMs: 400,
  /** localStorage キー */
  bindsKey: 'rikkun.gamepad.binds.v1',
  calibKey: 'rikkun.gamepad.calib.v1',
  settingsKey: 'rikkun.gamepad.settings.v1',
  /** KIDCTRL-1: 2P の みる はやさだけの 保存先 */
  lookKey2: 'rikkun.gamepad.look.p2.v1',
} as const;

export type GamepadSettings = {
  deadZone: number;
  lookSensitivity: number;
};

