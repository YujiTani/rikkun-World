/**
 * KIDCTRL-1（#507）段 C: キーボード・マウスを 1P か 2P の どちらか 一方に つなぐ。
 * キー・ボタンは `KeyboardRouter`（`bindKeyboardAndMouse` に ActionState の かわりに わたす）、マウスの 動きは `ownedLook`。
 */
import type { LookSource } from '../contracts';
import type { Action, ActionState } from './actions';

export class KeyboardRouter {
  /** 押して いる Action → 押した 先（はなすのは 押した 方。持ち主が 途中で かわっても 押しっぱなしを のこさない） */
  private readonly down = new Map<Action, ActionState[]>();

  constructor(
    private readonly p1: ActionState,
    private readonly p2: ActionState,
    private readonly owner: () => 1 | 2,
  ) {}

  press(action: Action): void {
    const to = this.owner() === 2 ? this.p2 : this.p1;
    const list = this.down.get(action);
    if (list) list.push(to);
    else this.down.set(action, [to]);
    to.press(action);
  }

  release(action: Action): void {
    this.down.get(action)?.shift()?.release(action);
  }

  /** キーで 押した 物だけ はなす（パッドで 押して いる 物は のこる） */
  releaseAll(): void {
    for (const [action, list] of this.down) {
      for (const to of list) to.release(action);
      list.length = 0;
    }
  }
}

/** `mouse` を `who` の 物と して 読む 口。持ち主で ない あいだは 0 を 返し、たまった 分は 使わない */
export function ownedLook(mouse: LookSource & { push?(dx: number, dy: number): void }, owner: () => 1 | 2, who: 1 | 2): LookSource & { push(dx: number, dy: number): void } {
  const none = { dx: 0, dy: 0 };
  return {
    push: (dx, dy) => mouse.push?.(dx, dy),
    consume: () => {
      if (owner() === who) return mouse.consume();
      none.dx = 0;
      none.dy = 0;
      return none;
    },
  };
}
