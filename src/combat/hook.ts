import type { YokaiKind } from '../contracts';
import type { PlayerCombatImpl } from './PlayerCombat';

/** `window.__rikkun.combat`（M3 §6.1）の中身を返す */
export function createCombatHook(combat: PlayerCombatImpl) {
  return {
    get: () => combat.hookState(),
    /** YUKI-1: 足が おそい・こおる の のこりと、体の まわりの 氷を 見せて いるか（1P） */
    state: () => ({ ...combat.hookState(), chill: combat.chill(), iceShown: combat.frozen() }),
    /** NOPPERA-1: ふっとばしの 区間（none・fly・fall・down・getup）と のこり ステップ */
    knock: () => combat.knockState(),
    setHp: (n: number) => combat.setHp(n),
    /** 妖怪の攻撃として受ける（防具を通る。M4 §6.1）。by を省くと からかさ */
    damage: (n: number, by: YokaiKind = 'karakasa') => {
      combat.debugDamage(n, by);
    },
    /** 前に呼んでから起きた出来事（呼ぶと空になる。画面側の列とは別） */
    events: () => combat.takeHookEvents(),
    bags: () => combat.bags(),
  };
}
