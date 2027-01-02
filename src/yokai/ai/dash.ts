import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { YokaiKind } from '../../contracts';
import type { Ent } from './entity';

/**
 * ダッシュの わざ（circle.strike.kind = 'dash'。かぜきり）の 段取り。NOPPERA-1 §4.4。数は 登録表（content/yokai/<kind>.ts）。
 * 合図 → ダッシュ →（間 → ダッシュ）… → 全部 よけられたら ころがる・隙 ／ 当てたら そのダッシュを 走りきって 止まる。
 * 動きは circle.ts、当たりは contact.ts、すりぬけは mover.ts、形は YokaiManager が ここを 読む。
 */
export function dashOf(kind: YokaiKind) {
  const s = YOKAI_DEFS[kind].circle?.strike;
  if (s?.kind !== 'dash') return null;
  return s;
}
type Strike = NonNullable<ReturnType<typeof dashOf>>;

export type DashPart = 'cue' | 'dash' | 'gap' | 'roll' | 'recover' | 'stop';

/** 形と テストの 窓口に 見せる 今の 区間 */
export interface DashInfo {
  part: DashPart;
  /** その 区間の 何ステップ目か（1〜） */
  step: number;
  /** 何回目の ダッシュか（1〜。合図は 1） */
  dash: number;
  total: number;
  /** この 攻撃の おわりの ステップ（attackSteps） */
  end: number;
}

/** 区間を 受けとる 形（model）。毎ステップ update の 前に 渡す */
export interface DashPosed {
  setDash(info: DashInfo | null): void;
}

export interface DashState extends DashInfo {
  /** 当てた（のこりの 連続は やめる） */
  hit: boolean;
  /** 今の ダッシュ: プレイヤーを 追いこした（もう 曲がらない）・体が 重なった（もう 当たりを 見ない） */
  passed: boolean;
  struck: boolean;
}

const cueSteps = (kind: YokaiKind): number => Math.round(YOKAI_DEFS[kind].motion.hitSeconds * 60);

/** k 回 ダッシュして おわる ときの 攻撃の 長さ（ステップ） */
function endOf(kind: YokaiKind, s: Strike, k: number, hit: boolean): number {
  return cueSteps(kind) + k * s.dashSteps + (k - 1) * s.gapSteps + (hit ? s.hitStopSteps : s.rollSteps + s.recoverSteps);
}

/** 朝に 帰る 時刻の 計算に 使う いちばん 長い 攻撃（ステップ） */
export function longestAttackSteps(kind: YokaiKind): number | null {
  const s = dashOf(kind);
  if (s) return endOf(kind, s, s.countMax, false);
  const { strikes } = YOKAI_DEFS[kind];
  return strikes ? Math.max(...Object.values(strikes).map((x) => x.totalSteps)) : null;
}

/** ダッシュの 回数の くじ（rng は 出現の 乱数と 別の 列） */
export function dashCount(rng: () => number, s: Strike): number {
  return 1 + Math.min(s.countMax - 1, Math.floor(rng() * s.countMax));
}

/** 攻撃の はじめ（合図の 1 ステップ目） */
export function newDash(kind: YokaiKind, s: Strike, total: number): DashState {
  return { part: 'cue', step: 1, dash: 1, total, end: endOf(kind, s, total, false), hit: false, passed: false, struck: false };
}

/** 当てた: 今の ダッシュで おわり */
export function markDashHit(kind: YokaiKind, d: DashState | null): void {
  const s = dashOf(kind);
  if (!s || !d || d.hit) return;
  d.hit = true;
  d.end = endOf(kind, s, d.dash, true);
}

/** 1 ステップ すすめる。keep = false（たおれた・遠すぎる）なら 次の ダッシュは 出さない */
export function advanceDash(kind: YokaiKind, s: Strike, d: DashState, keep: boolean): void {
  d.step++;
  switch (d.part) {
    case 'cue':
      if (d.step > cueSteps(kind)) startDash(d);
      break;
    case 'dash':
      if (d.step <= s.dashSteps) break;
      if (d.hit) enter(d, 'stop');
      else if (keep && d.dash < d.total) enter(d, 'gap');
      else {
        enter(d, 'roll');
        d.end = endOf(kind, s, d.dash, false);
      }
      break;
    case 'gap':
      if (d.step <= s.gapSteps) break;
      d.dash++;
      startDash(d);
      break;
    case 'roll':
      if (d.step > s.rollSteps) enter(d, 'recover');
      break;
    case 'recover':
    case 'stop':
      break;
    default: {
      const unreachable: never = d.part;
      throw new Error(`dash: 知らない 区間 ${String(unreachable)}`);
    }
  }
}

function enter(d: DashState, part: DashPart): void {
  d.part = part;
  d.step = 1;
}
function startDash(d: DashState): void {
  enter(d, 'dash');
  d.passed = false;
  d.struck = false;
}

export function dashInfoOf(e: Ent): DashInfo | null {
  const d = e.state === 'attack' ? e.dash : null;
  return d && { part: d.part, step: d.step, dash: d.dash, total: d.total, end: d.end };
}

/** この ステップで かまえに 入った（間の とびのきが おわった） */
export function isShine(e: Ent): boolean {
  const d = e.state === 'attack' ? e.dash : null;
  return d !== null && d.part === 'gap' && d.step === (dashOf(e.kind)?.hopSteps ?? 0) + 1;
}

/** ダッシュか ころがる 途中（プレイヤーを すりぬける = 押し出さない） */
export function isSliding(e: Ent): boolean {
  if (e.state !== 'attack' || e.stag || !e.dash) return false;
  return e.dash.part === 'dash' || e.dash.part === 'roll';
}
