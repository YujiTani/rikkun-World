/**
 * だれが 今 コントローラーで 遊んで いるか の 窓口（1 か所）。つなぎ込み（game/wire/gamepad.ts）が 中身を 入れる。
 * 答えは その 人の 割り当て（パッドの 表示を 出す）か null（キーボード・マウスの 表示を 出す）。
 * 割り当てを かえると 別の 物に なるので、`===` で くらべて 変わった ときだけ 描きなおせる（毎フレーム 新しい 物を 作らない）。
 */
import type { BindMap } from '../input/gamepad/binds';
import type { LastInput } from '../input/gamepad/reader';

type PadSource = (who: 1 | 2) => Readonly<BindMap> | null;

let source: PadSource = () => null;

/**
 * 1P は コントローラーを さいごに さわった ときだけ（ヘルプ帯と 同じ 見分け）、2P は コントローラー。
 * 2P が キーボードの 持ち主の あいだ（#507）は 2P が キーボードの 表示、1P は コントローラー。
 */
export function padSourceOf(
  reader1: { getLastInput(): LastInput; peekBinds(): Readonly<BindMap> },
  reader2: { peekBinds(): Readonly<BindMap> },
  keyboardOwner: () => 1 | 2 = () => 1,
): PadSource {
  return (who) => {
    const kb = keyboardOwner();
    if (who === 2) return kb === 2 ? null : reader2.peekBinds();
    return kb === 2 || reader1.getLastInput() === 'gamepad' ? reader1.peekBinds() : null;
  };
}

/** 今 キーボードの 持ち主が 2P か（#507） */
let keyboard2: () => boolean = () => false;

export function setPadSource(fn: PadSource, keyboardOwner: () => 1 | 2 = () => 1): void {
  source = fn;
  keyboard2 = () => keyboardOwner() === 2;
}

export function keyboardOwnedBy2(): boolean {
  return keyboard2();
}

export function padBindsFor(who: 1 | 2): Readonly<BindMap> | null {
  return source(who);
}
