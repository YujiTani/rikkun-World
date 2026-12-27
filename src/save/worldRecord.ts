// WORLD-1 §4.1・§4.3・§4.4: 世界の 情報（`meta` ストアの `world:<saveId>`）の 読みかた・仮の 名前・遊んだ 時間。
import { GEN_CONFIG } from '../world/gen/config';
import type { StrengthLevel } from '../yokai/stats';
import { SAVE_ID } from './backend';
import type { WorldInfo } from './worldTypes';

/** 遊んだ 時間の 1 秒 = この 数の 世界の 更新（ステップ） */
const TICKS_PER_SEC = 60;

const NAME_DEFAULT = 'はじめの せかい';
const NAME_UNKNOWN = 'なまえの ない せかい';
const SEED_ID = /^vox-seed-(-?\d+)$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const strengthOf = (v: unknown): StrengthLevel | null => (v === 'easy' || v === 'normal' || v === 'hard' ? v : null);

/** 保存されて いた 情報（こわれた 項目は null。情報が ないのと 同じ あつかいの ときは null） */
export interface PriorInfo {
  seed: number | null;
  name: string;
  createdAt: number | null;
  lastPlayedAt: number | null;
  playSec: number | null;
  dama: number | null;
  strength: StrengthLevel | null;
}

export function parseWorldInfo(raw: unknown): PriorInfo | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  return {
    seed: Number.isInteger(raw.seed) ? (raw.seed as number) : null,
    name: typeof raw.name === 'string' ? raw.name : '',
    createdAt: num(raw.createdAt),
    lastPlayedAt: num(raw.lastPlayedAt),
    playSec: num(raw.playSec),
    dama: num(raw.dama),
    strength: strengthOf(raw.strength),
  };
}

/** saveId だけから 分かる シード（`vox-w-…` は 分からない） */
export function seedOfSaveId(saveId: string): number | null {
  if (saveId === SAVE_ID) return GEN_CONFIG.defaultSeed;
  const m = SEED_ID.exec(saveId);
  return m ? Number(m[1]) : null;
}

/** 名前の ない 世界に 出す 仮の 名前（§4.3。`name` は 空の まま） */
export function provisionalName(saveId: string): string {
  if (saveId === SAVE_ID) return NAME_DEFAULT;
  const m = SEED_ID.exec(saveId);
  return m ? `せかい ${m[1]}` : NAME_UNKNOWN;
}

/** 本体の meta に ある さいふの ようかいダマ（1P と 2P の 合計）。さいふの 記録が なければ null */
export function damaOfMeta(meta: unknown): number | null {
  const dama = isObj(meta) ? meta.dama : null;
  const wallet = isObj(dama) ? dama.wallet : null;
  if (!isObj(wallet)) return null;
  const n1 = num(wallet.n1);
  const n2 = num(wallet.n2);
  return n1 === null && n2 === null ? null : (n1 ?? 0) + (n2 ?? 0);
}

export interface WorldRecorderDeps {
  saveId: string;
  seed: number;
  strength: StrengthLevel;
  /** 開いた ときに 保存に あった `world:<saveId>` の 中身（なければ undefined / null） */
  prior: unknown;
  /** 開いた とき 本体が もう 保存に あった（情報が なければ 作った 日は 分からない） */
  existed: boolean;
  /** 「はじめから」の 新しい 世界の 名前（ほかは 空） */
  newName: string;
  /** 今の 時刻（UTC の ミリ秒） */
  now: () => number;
  /** ようかいダマ（1P と 2P の 合計）。分からなければ null */
  dama: () => number | null;
}

/** 遊んで いる 世界の 情報。保存の たびに `info()` を 本体と いっしょに 書く */
export class WorldRecorder {
  private ticks = 0;
  private readonly createdAt: number | null;
  private readonly baseSec: number;
  private readonly storedName: string;

  constructor(private readonly d: WorldRecorderDeps) {
    const prior = parseWorldInfo(d.prior);
    this.createdAt = prior ? prior.createdAt : d.existed ? null : d.now();
    this.baseSec = prior?.playSec ?? 0;
    this.storedName = prior ? prior.name : d.newName;
  }

  /** 世界の 更新 1 回ぶん */
  step(): void {
    this.ticks++;
  }

  /** 画面や ファイル名に 出す 名前 */
  name(): string {
    return this.storedName || provisionalName(this.d.saveId);
  }

  info(): WorldInfo {
    return {
      v: 1,
      saveId: this.d.saveId,
      seed: this.d.seed,
      name: this.storedName,
      createdAt: this.createdAt,
      lastPlayedAt: this.d.now(),
      playSec: this.baseSec + Math.floor(this.ticks / TICKS_PER_SEC),
      dama: this.d.dama(),
      strength: this.d.strength,
    };
  }
}
