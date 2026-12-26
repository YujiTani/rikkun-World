/**
 * KIDCTRL-1（#507。docs/tickets/KIDCTRL-1.md）: 子ども用の 操作の 設定。人ごと（1P・2P）に 持ち、この 機械の localStorage に 保存する（世界の セーブには 入れない）。
 * `get(who)` は いつも 同じ 物を 返し、`set` は その 中身を かえる（体・ほる 係は 参照を 持つだけで すぐ 効く・毎ステップ 物を 作らない）。
 */
import { PLAYER_DEFAULTS } from '../player/config';

export interface KidControls {
  /** いつも はしる（ON のときは run を 押すと 歩く） */
  alwaysRun: boolean;
  /** ひびが いっぱいに なったら 押しなおさずに こわれる */
  digNoRepress: boolean;
  /** かべで じどう ジャンプ */
  autoJump: boolean;
  /** カメラの 左右はんてん */
  invertX: boolean;
  /** カメラの 上下はんてん */
  invertY: boolean;
  /** マウスの はやさ（単位: マウスが 1 ドット 動くと カメラが 回る 度） */
  mouseSpeed: number;
  /** 弓を 引いて いる 間は 目の 高さで ねらう */
  bowFirstPerson: boolean;
  /** 弓を 引いて いる 間、近くの 妖怪を 自分で ねらう */
  bowAutoAim: boolean;
}

export const KID_CONTROLS_DEFAULTS: Readonly<KidControls> = {
  alwaysRun: false,
  digNoRepress: false,
  autoJump: true,
  invertX: false,
  invertY: false,
  mouseSpeed: PLAYER_DEFAULTS.mouseSensitivity,
  bowFirstPerson: false,
  bowAutoAim: false,
};

export const KID_CONTROLS_KEY = 'rikkun.controls.v1';

/** マウスの はやさの はば（単位: 度 / ドット。既定 0.12 の 約 2.5 倍が 上限） */
export const MOUSE_SPEED = { min: 0.02, max: 0.3, step: 0.01 } as const;

/** マウスの 動きに かける 倍率（既定の はやさで 1） */
export function mouseLookScale(c: Pick<KidControls, 'mouseSpeed'>): number {
  return c.mouseSpeed / KID_CONTROLS_DEFAULTS.mouseSpeed;
}

const BOOL_KEYS = ['alwaysRun', 'digNoRepress', 'autoJump', 'invertX', 'invertY', 'bowFirstPerson', 'bowAutoAim'] as const satisfies ReadonlyArray<Exclude<keyof KidControls, 'mouseSpeed'>>;

const speed = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(MOUSE_SPEED.max, Math.max(MOUSE_SPEED.min, v)) : KID_CONTROLS_DEFAULTS.mouseSpeed;

/** 保存の 1 人ぶんを 読む。こわれた 項目は その 項目だけ 既定 */
function sanitize(raw: unknown): KidControls {
  const c: KidControls = { ...KID_CONTROLS_DEFAULTS };
  if (typeof raw !== 'object' || raw === null) return c;
  const o = raw as Record<string, unknown>;
  for (const k of BOOL_KEYS) {
    const v = o[k];
    if (typeof v === 'boolean') c[k] = v;
  }
  c.mouseSpeed = speed(o.mouseSpeed);
  return c;
}

function load(storage: Storage | null): { p1: unknown; p2: unknown } {
  try {
    const v: unknown = JSON.parse(storage?.getItem(KID_CONTROLS_KEY) ?? 'null');
    if (typeof v === 'object' && v !== null) return v as { p1: unknown; p2: unknown };
  } catch {
    // こわれた 保存・使えない storage は 既定
  }
  return { p1: null, p2: null };
}

export class KidControlsStore {
  private readonly p1: KidControls;
  private readonly p2: KidControls;

  constructor(private readonly storage: Storage | null) {
    const saved = load(storage);
    this.p1 = sanitize(saved.p1);
    this.p2 = sanitize(saved.p2);
  }

  get(who: 1 | 2): Readonly<KidControls> {
    return who === 1 ? this.p1 : this.p2;
  }

  set(who: 1 | 2, partial: Partial<KidControls>): void {
    const c = who === 1 ? this.p1 : this.p2;
    Object.assign(c, sanitize({ ...c, ...partial }));
    try {
      this.storage?.setItem(KID_CONTROLS_KEY, JSON.stringify({ p1: this.p1, p2: this.p2 }));
    } catch {
      // 書けなくても 遊びは つづける
    }
  }
}
