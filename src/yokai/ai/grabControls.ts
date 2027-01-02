/**
 * まきつき落としの つなぎ込みの 純粋な 部品（1P・2P で 1 つずつ）: れんだの 数えかた・止める ボタン・カメラの ひき。
 */
import { GRAB_DETAIL as D } from './soarTuning';
import type { GrabStage } from './grabber';

export interface GrabControlIn {
  /** この 人が つかまって いれば その stage */
  stage: GrabStage | null;
  /** Action の「押して いる」（キーも パッドも 同じ） */
  jump: boolean;
  primary: boolean;
  secondary: boolean;
  /** もちものなどの 画面 */
  screenOpen: boolean;
}

export interface GrabControlOut {
  /** true の ステップに grabPress(who) */
  press: boolean;
  /** ゲームに わたす 値 */
  jump: boolean;
  primary: boolean;
  secondary: boolean;
  /** カメラの 距離に 足す 0〜2 */
  cameraExtra: number;
}

const BUTTONS = ['jump', 'primary', 'secondary'] as const;

export const newGrabControlOut = (): GrabControlOut => ({ press: false, jump: false, primary: false, secondary: false, cameraExtra: 0 });

export function createGrabControl(): { step(i: GrabControlIn, out?: GrabControlOut): GrabControlOut } {
  const prev = { jump: false, primary: false };
  /** 止めて いた 間から おしっぱなしの ボタン（はなすまで 効かない） */
  const latched = { jump: false, primary: false, secondary: false };
  let after = 0;
  let camera = 0; // 0〜cameraSteps
  return {
    /** out = 書きこむ 入れ物（本番は 毎ステップ 同じ 物を わたす） */
    step(i, out = newGrabControlOut()) {
      const held = i.stage !== null;
      const mashing = i.stage === 'wrap' || i.stage === 'lift' || i.stage === 'top';
      out.press = mashing && !i.screenOpen && ((i.jump && !prev.jump) || (i.primary && !prev.primary));
      prev.jump = i.jump;
      prev.primary = i.primary;
      const blocked = held || after > 0;
      if (held) after = D.inputLockSteps;
      else if (after > 0) after--;
      for (const b of BUTTONS) {
        if (blocked) latched[b] = i[b];
        else if (!i[b]) latched[b] = false;
        out[b] = !blocked && i[b] && !latched[b];
      }
      camera = Math.max(0, Math.min(D.cameraSteps, camera + (held ? 1 : -1)));
      out.cameraExtra = (D.cameraExtra * camera) / D.cameraSteps;
      return out;
    },
  };
}
