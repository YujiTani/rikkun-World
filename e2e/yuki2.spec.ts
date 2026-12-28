import { expect, test } from '@playwright/test';
import { openBladeWorld, stage } from './helpers/blade';

/**
 * YUKI-1 PR2 の E2E（AC41 の 通し）: ゆきおんなの 息で 足が おそくなり、輪で こおると 氷が 見えて 歩けず、そのあと 歩ける。
 * ゲームの つなぎ（game/step.ts の 歩く 倍率・入力止め）を 見る。数は ユニット（src/combat/chill.test.ts ほか）。
 */
test('YUKI-1 AC41: 息で おそい・輪で こおる（氷が 見える・60 ステップ 歩けない・そのあと 歩ける）', async ({ page }) => {
  test.setTimeout(180_000);
  await openBladeWorld(page);
  await stage(page);
  const r = await page.evaluate(() => {
    const h = window.__rikkun as any;
    const start = h.player.get().position;
    const home = () => {
      h.input.releaseAll();
      h.player.set({ position: start, velocity: { x: 0, y: 0, z: 0 }, yaw: 270, pitch: 0 }); // 270 = −x
      h.step(2);
    };
    const walk = (n: number) => {
      const x = h.player.get().position.x;
      h.input.press('moveForward');
      h.step(n);
      h.input.release('moveForward');
      return x - h.player.get().position.x;
    };
    home();
    const normal = walk(60);
    h.step(20);
    home();
    // 雪女は プレイヤーの うしろ（+x）3 ブロック。前（−x）へ 歩いても 下が あいて いる
    const id = h.yokai.spawn('yuki_onna', start.x + 3, start.y, start.z, { ai: false, yawDeg: 270 }) as number;
    h.step(5);
    h.yokai.attackNow(id, 'breath');
    for (let i = 0; i < 120 && h.combat.state().chill.slow === 0; i++) h.step(1);
    const slowed = h.combat.state().chill.slow as number;
    h.step(5);
    const slow = walk(60);
    h.step(260); // 前の わざと おそいが 終わる
    home();
    h.combat.setHp(20);
    h.yokai.clear();
    const id2 = h.yokai.spawn('yuki_onna', start.x + 2, start.y, start.z, { ai: false, yawDeg: 270 }) as number;
    h.step(5);
    h.yokai.attackNow(id2, 'freeze');
    for (let i = 0; i < 120 && h.combat.state().chill.frozen === 0; i++) h.step(1);
    const ice = h.combat.state().iceShown as boolean;
    const held = walk(55);
    h.step(20);
    const after = walk(30);
    return { normal, slow, slowed, ice, held, after, iceAfter: h.combat.state().iceShown as boolean };
  });
  expect(r.slowed, '息が 当たって おそくなった').toBeGreaterThan(0);
  expect(r.slow / r.normal).toBeGreaterThan(0.5);
  expect(r.slow / r.normal).toBeLessThan(0.72);
  expect(r.ice, '氷が 見える').toBe(true);
  expect(Math.abs(r.held), 'こおって いる 間は 歩けない').toBeLessThan(0.05);
  expect(r.after, 'とけたら 歩ける').toBeGreaterThan(1);
  expect(r.iceAfter).toBe(false);
});
