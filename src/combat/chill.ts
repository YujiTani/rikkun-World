/**
 * 足が おそい・こおる（YUKI-1 §4.6。1P・2P 同じ部品・人ごと）: ここは のこりの 数えだけ。
 * ダメージ・むてき・押されないは PlayerCombat、入力の 止めは knockStop.ts。数は combat/config.ts。
 */
import type { ChillEffect } from '../contracts';
import type { CombatConfig } from './config';

export interface ChillState {
  /** おそいの のこり・こおるの のこり・もう こおらない のこり（ステップ） */
  slow: number;
  frozen: number;
  noFreeze: number;
}

export class Chill {
  private readonly now: ChillState = { slow: 0, frozen: 0, noFreeze: 0 };

  constructor(private readonly config: CombatConfig) {}

  /** 体力が へった ときだけ 呼ぶ。こおったら true */
  apply(effect: ChillEffect): boolean {
    const s = this.now;
    if (effect === 'slow') {
      s.slow = this.config.slowTicks; // 足し算しない。入れ直すだけ
      return false;
    }
    if (s.noFreeze > 0 || s.frozen > 0) return false;
    s.slow = 0;
    s.frozen = this.config.freezeTicks;
    return true;
  }

  /** 1 ステップ。とけた ステップから「もう こおらない」を 数える */
  tick(): void {
    const s = this.now;
    if (s.slow > 0) s.slow--;
    if (s.noFreeze > 0) s.noFreeze--;
    if (s.frozen > 0 && --s.frozen === 0) s.noFreeze = this.config.noRefreezeTicks;
  }

  clear(): void {
    this.now.slow = 0;
    this.now.frozen = 0;
    this.now.noFreeze = 0;
  }

  frozen(): boolean {
    return this.now.frozen > 0;
  }

  /** 歩き・走りの 倍率 */
  moveMul(): number {
    return this.now.slow > 0 ? this.config.slowMoveMul : 1;
  }

  state(): ChillState {
    return { ...this.now };
  }
}
