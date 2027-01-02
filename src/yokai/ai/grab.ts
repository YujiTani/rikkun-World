/**
 * まきつき落とし（MOMEN-1 §4.12）の 決まり（純粋な 関数）: つぎの 攻撃の くじ・いたみ。数は soarTuning.ts。
 */
import { GRAB_DAMAGE, GRAB_TUNING } from './soarTuning';

export type SoarMove = 'dive' | 'grab';

/** 1 回目（prev = null）と まきつきの 次は 突進。突進の 次は r（0〜1）が chance 未満なら まきつき */
export function nextMove(prev: SoarMove | null, r: number): SoarMove {
  return prev === 'dive' && r < GRAB_TUNING.chance ? 'grab' : 'dive';
}

/** はなれた 高さの いたみ。体力は 1 より 下に しない。noFallHurt（落ちても いたくない 物）は 0 */
export function grabDamage(height: number, hp: number, noFallHurt: boolean): number {
  if (noFallHurt) return 0;
  // 足した ぶんの 小数の 誤差で さかいを とりこぼさない
  const row = GRAB_DAMAGE.find((r) => height >= r.from - 1e-6);
  return Math.max(0, Math.min(row?.damage ?? 0, hp - 1));
}
