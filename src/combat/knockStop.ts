/**
 * ふっとばし・怯みの あいだの 決まり（NOPPERA-1 §4.10）の 共通の 純関数。1P（game/step.ts）と 2P（game/wire/duoPlay.ts）の つなぎが 同じ 物を 使う。
 */

/** 歩く・走る・ジャンプの 入力を 止めるか。1P は 怯みでも 止まる。2P は ふっとばし だけ（今の 怯みで 2P が 歩ける のは 変えない） */
export function noMoveInputFor(who: 1 | 2, combat: { flinchTicks(): number; knockedDown(): boolean; frozen?(): boolean }): boolean {
  if (combat.frozen?.()) return true; // YUKI-1: こおって いる 間は 1P も 2P も 歩けない
  return who === 1 ? combat.flinchTicks() > 0 : combat.knockedDown();
}

/** 足が おそい（YUKI-1）の 歩く 倍率。持たない 物は 1 */
export function chillMulOf(combat: { moveMul?(): number }): number {
  return combat.moveMul?.() ?? 1;
}

/** ふっとばない（ダメージと 今の 怯みだけ）: 乗り物・ロープ・体が ういて いる・ガシャドクロに 運ばれて いる */
export function noKnockdownOf(v: { riding: boolean; onRope: boolean; hoverY: number | null; carried: boolean }): boolean {
  return v.riding || v.onRope || v.hoverY !== null || v.carried;
}

export interface KnockdownWatchDeps {
  knocked(): boolean;
  /** だっこ中の 子を そっと おろす */
  dropCarried(): void;
  /** たこを おろす */
  lowerKite(): void;
}

/** ふっとんだ ステップに 1 回だけ、手の ふさがる ことを やめる */
export function createKnockdownWatch(d: KnockdownWatchDeps): { step(): void } {
  let was = false;
  return {
    step() {
      const now = d.knocked();
      if (now && !was) {
        d.dropCarried();
        d.lowerKite();
      }
      was = now;
    },
  };
}
