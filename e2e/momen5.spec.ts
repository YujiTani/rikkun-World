import { expect, test, type Page } from '@playwright/test';
import { installArena } from './helpers/arena';

/**
 * MOMEN-1 PR5（docs/design/MOMEN-1.md §4.12）の E2E: AC66 の 通しだけ（＋むてき・カメラ・着地の あとの 入力）。
 * 数と 条件は ユニット（src/yokai/ai/momenGrab.test.ts。#311）。窓口は docs/tickets/MOMEN-1-contract.md「PR 5」。
 */
const FLOOR = 8;
const NIGHT = 60000;

async function open(page: Page) {
  await page.goto('/?nosave=1');
  await page.waitForFunction(() => window.__rikkun?.ready === true);
  await page.evaluate((y) => {
    const h = (window as any).__rikkun;
    h.achievements.mute(true);
    h.pause();
    h.lock.simulate(true);
    h.input.releaseAll();
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('yokaiWander', false);
    h.yokai.clear();
    h.player.set({ position: { x: 24.5, y: y + 1, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
  }, FLOOR);
  await installArena(page);
  await page.evaluate(
    ({ y, night }) => {
      const h = (window as any).__rikkun;
      (window as any).__arena.floor(4, 4, 44, 44, { y });
      h.player.set({ position: { x: 24.5, y: y + 1, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
      h.inventory.clear();
      h.armor.set(null, null, null, null);
      h.time.set(night);
      h.combat.setHp(20);
      h.step(30);
    },
    { y: FLOOR, night: NIGHT },
  );
}

test.describe('MOMEN-1 まきつき落とし', () => {
  test.setTimeout(120_000);
  test('AC66: 通し つかまって 足が 地面から はなれ、れんだの 絵 → スペース 4 回 → ほどけて 立ち、絵が 消える', async ({ page }) => {
    await open(page);
    const start = await page.evaluate((y) => {
      const h = (window as any).__rikkun;
      const normal = h.camera.get().distanceToPivot as number;
      const id = h.yokai.spawn('ittan_momen', 32.5, y + 1 + 8, 24.5, { ai: true, yawDeg: 270 });
      h.step(1);
      const started = h.yokai.attackNow(id, 'grab') !== null;
      let flash = false;
      for (let i = 0; i < 10; i++) {
        h.step(1);
        flash ||= h.yokai.soar(id)?.blueFlash === true;
      }
      return { id, started, flash, normal };
    }, FLOOR);
    expect(start.started, 'まきつきを 始められる').toBe(true);
    expect(start.flash, '青い フラッシュ').toBe(true);
    await page.screenshot({ path: 'test-shots/momen5-flash.png' });

    const mash = page.getByTestId('momen-mash');
    await expect(mash).toBeHidden();
    const held = await page.evaluate(() => {
      const h = (window as any).__rikkun;
      for (let i = 0; i < 300 && !h.yokai.grab(); i++) h.step(1);
      h.step(60);
      return { grab: h.yokai.grab(), y: h.player.get().position.y, inv: h.combat.get().invincibleTicks, camera: h.camera.get().distanceToPivot };
    });
    expect(held.grab, 'つかまった').not.toBeNull();
    expect(held.y, '足が 地面から はなれる').toBeGreaterThan(FLOOR + 1 + 1);
    expect(held.inv, 'ほかの 攻撃は 当たらない').toBeGreaterThan(0);
    expect(Math.abs(held.camera - 6), 'カメラは 6').toBeLessThanOrEqual(0.1);
    await expect(mash).toBeVisible();
    await expect(mash.getByTestId('momen-mash-dot')).toHaveCount(4);
    await page.screenshot({ path: 'test-shots/momen5-held.png' });

    const freed = await page.evaluate(() => {
      const h = (window as any).__rikkun;
      // ジャンプと たたくを まぜて 4 回。たたきは 出ない
      let punched = false;
      for (const a of ['jump', 'primary', 'jump', 'primary']) {
        h.input.press(a);
        h.step(1);
        punched ||= h.combat.get().punching === true;
        h.input.release(a);
        h.step(7);
      }
      const released = h.yokai.grab()?.releaseHeight ?? null;
      for (let i = 0; i < 200 && h.yokai.grab(); i++) h.step(1);
      const landed = h.player.get().position.y as number;
      // 着地の あと 30 ステップは ジャンプが 出ない
      h.input.press('jump');
      let top = landed;
      for (let i = 0; i < 25; i++) {
        h.step(1);
        top = Math.max(top, h.player.get().position.y);
      }
      h.input.release('jump');
      h.step(10);
      // 対照: 30 ステップの あとは 跳べる
      h.input.press('jump');
      let after = landed;
      for (let i = 0; i < 20; i++) {
        h.step(1);
        after = Math.max(after, h.player.get().position.y);
      }
      h.input.release('jump');
      h.step(60);
      return { punched, after, released, grab: h.yokai.grab(), landed, top, hp: h.combat.get().hp, camera: h.camera.get().distanceToPivot };
    });
    expect(freed.released, '4 回で ほどける').not.toBeNull();
    expect(freed.grab).toBeNull();
    expect(freed.landed).toBeCloseTo(FLOOR + 1, 1);
    expect(freed.top - freed.landed, '着地の あとは ジャンプが 出ない').toBeLessThan(0.05);
    expect(freed.punched, 'つかまって いる 間は たたけない').toBe(false);
    expect(freed.after - freed.landed, '30 ステップの あとは 跳べる').toBeGreaterThan(0.5);
    expect(freed.hp).toBeGreaterThanOrEqual(19);
    expect(Math.abs(freed.camera - start.normal), 'カメラが もどる').toBeLessThanOrEqual(0.1);
    await expect(mash).toBeHidden();
    await page.screenshot({ path: 'test-shots/momen5-freed.png' });
  });
});
