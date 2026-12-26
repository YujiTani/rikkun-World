import { GAMEPAD_CONFIG, type GamepadSettings } from './config';

function clampDead(v: number): number {
  if (!Number.isFinite(v)) return GAMEPAD_CONFIG.deadZone;
  return Math.min(0.5, Math.max(0.05, v));
}

/** みる はやさ。デッドゾーンとは別の範囲 */
export function clampLook(v: number): number {
  if (!Number.isFinite(v)) return GAMEPAD_CONFIG.lookSensitivity;
  const stepped = Math.round(v * 10) / 10;
  return Math.min(GAMEPAD_CONFIG.lookMax, Math.max(GAMEPAD_CONFIG.lookMin, stepped));
}

/** KIDCTRL-1: `lookKey` を わたすと みる はやさは その キー（人ごと。なければ 既定）。デッドゾーンは 共通の キーから 読む */
export function loadGamepadSettings(storage: Storage | null, lookKey?: string): GamepadSettings {
  const shared = readSettings(storage, GAMEPAD_CONFIG.settingsKey);
  if (!lookKey) return shared;
  return { deadZone: shared.deadZone, lookSensitivity: readSettings(storage, lookKey).lookSensitivity };
}

function readSettings(storage: Storage | null, key: string): GamepadSettings {
  const base: GamepadSettings = {
    deadZone: GAMEPAD_CONFIG.deadZone,
    lookSensitivity: GAMEPAD_CONFIG.lookSensitivity,
  };
  if (!storage) return base;
  try {
    const raw = storage.getItem(key);
    if (!raw) return base;
    const o = JSON.parse(raw) as Partial<GamepadSettings>;
    return {
      deadZone: clampDead(typeof o.deadZone === 'number' ? o.deadZone : base.deadZone),
      lookSensitivity: clampLook(typeof o.lookSensitivity === 'number' ? o.lookSensitivity : base.lookSensitivity),
    };
  } catch {
    return base;
  }
}

/** `lookKey` を わたすと みる はやさだけを その キーへ（共通の キーは かえない） */
export function saveGamepadSettings(storage: Storage | null, s: GamepadSettings, lookKey?: string): void {
  if (!storage) return;
  try {
    const lookSensitivity = clampLook(s.lookSensitivity);
    storage.setItem(
      lookKey ?? GAMEPAD_CONFIG.settingsKey,
      JSON.stringify(lookKey ? { lookSensitivity } : { deadZone: clampDead(s.deadZone), lookSensitivity }),
    );
  } catch {
    /* quota */
  }
}
