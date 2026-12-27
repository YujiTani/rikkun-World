import { YOKAI_DEFS } from '../../content/yokai/registry';
import type { YokaiKind } from '../../contracts';
import type { Ent } from './entity';

/**
 * ダッシュの わざ（circle.strike.kind = 'dash'。かぜきり）の コマ。NOPPERA-1 §4.4。数は 登録表（content/yokai/<kind>.ts）。
 * ダッシュで 進むのは circle.ts、当たりは contact.ts、ダッシュ中の 押し出し なしは mover.ts が ここを 読む。
 */
export function dashOf(kind: YokaiKind) {
  const s = YOKAI_DEFS[kind].circle?.strike;
  if (s?.kind !== 'dash') return null;
  return s;
}

/** 攻撃の ステップ（attackSteps）で 見た 区切り: from〜dashEnd = ダッシュ、〜rollEnd = ころがる */
export function dashSpan(kind: YokaiKind, s: { dashSteps: number; rollSteps: number }): { from: number; dashEnd: number; rollEnd: number } {
  const from = Math.round(YOKAI_DEFS[kind].motion.hitSeconds * 60);
  const dashEnd = from + s.dashSteps - 1;
  return { from, dashEnd, rollEnd: dashEnd + s.rollSteps };
}

/** ダッシュか ころがる 途中（プレイヤーを すりぬける = 押し出さない） */
export function isSliding(e: Ent): boolean {
  if (e.state !== 'attack' || e.stag) return false;
  const s = dashOf(e.kind);
  if (!s) return false;
  const { from, rollEnd } = dashSpan(e.kind, s);
  return e.attackSteps >= from && e.attackSteps <= rollEnd;
}
