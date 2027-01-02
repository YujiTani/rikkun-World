import { expect, test, type Page } from '@playwright/test';
import { installArena } from './helpers/arena';
import { installFakePads, setFakePad } from './helpers/duoUi';

/**
 * MOMEN-1 PR2（docs/design/MOMEN-1.md §6）の E2E: AC26 の 通しだけ。
 * 進み・段・2 人・ついてくるの 確かめは ユニット（src/yokai/ai/momenFriend.test.ts ほか。#311）。
 * 窓口は docs/tickets/MOMEN-1-contract.md「PR 2」。保存するので `?nosave=1` は つけない。
 */
const FLOOR = 8;
const TOTAL = 180; // 短くした 進みの 合計（設定 momenFriendSteps）

async function ready(page: Page) {
  await page.waitForFunction(() => window.__rikkun?.ready === true);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.achievements.mute(true);
    h.pause();
    h.lock.simulate(true);
    h.input.releaseAll();
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('yokaiWander', false);
  });
}

test('AC26: 昼の 子の 近くで たこ → ハート 3 つ → 友だち。読みなおしても 友だち', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?seed=7');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);
  await installArena(page);
  const id = (await page.evaluate(
    ({ y, total }) => {
      const h = (window as any).__rikkun;
      h.yokai.clear();
      h.player.set({ position: { x: 16.5, y: y + 1, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 } });
      (window as any).__arena.floor(0, 0, 32, 32, { y });
      h.player.set({ position: { x: 16.5, y: y + 1, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
      h.time.set(1000);
      h.settings.set('momenFriendSteps', total);
      h.inventory.clear();
      h.inventory.setSlot(0, { item: 'kite', count: 1 });
      h.inventory.select(0);
      h.step(5);
      return h.yokai.spawn('ittan_momen', 22.5, y + 1 + 3, 16.5, { ai: true, yawDeg: 270 });
    },
    { y: FLOOR, total: TOTAL },
  )) as number;

  // 本番の 手がかり（AC72）: たこを 手に 持つ → 頭の 上に ふきだし
  await page.evaluate(() => (window as any).__rikkun.step(2));
  await expect(page.locator('[data-testid="momen-marks-p1"] [data-testid="momen-bubble"]')).toBeVisible();
  await page.screenshot({ path: 'test-shots/momen2-hint.png' });

  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.input.press('secondary');
    h.step(1);
    h.input.release('secondary');
  });
  expect(await page.evaluate(() => (window as any).__rikkun.kite.get().up)).toBe(true);

  const hearts = page.locator('[data-testid="momen-hearts"]');
  const lit = page.locator('[data-testid="momen-heart"][data-on="1"]');
  /** 進みが at に なるまで 進める */
  const until = (at: number) =>
    page.evaluate(
      ({ id, at }) => {
        const h = (window as any).__rikkun;
        for (let i = 0; i < 400 && h.yokai.momen(id).progress < at; i++) h.step(1);
        return h.yokai.momen(id);
      },
      { id, at },
    );

  for (const n of [1, 2]) {
    const s = await until((TOTAL / 3) * n);
    expect(s.hearts).toBe(n);
    await expect(hearts).toBeVisible();
    await expect(page.locator('[data-testid="momen-heart"]')).toHaveCount(3);
    await expect(lit).toHaveCount(n);
    await page.screenshot({ path: `test-shots/momen2-heart${n}.png` });
  }
  const done = await until(TOTAL);
  expect(done).toMatchObject({ hearts: 3, friendOf: 1 });
  await page.evaluate(() => (window as any).__rikkun.step(300));
  await page.screenshot({ path: 'test-shots/momen2-friend.png' });
  expect(await page.evaluate(() => (window as any).__rikkun.yokai.momenFriend(1))).toBe(id);

  // 実績への つなぎ（AC51）
  expect(await page.evaluate(() => (window as any).__rikkun.achievements.list().find((a: any) => a.id === 'momen.friend.1')?.unlocked)).toBe(true);

  await page.evaluate(() => (window as any).__rikkun.save.now());
  await page.reload();
  await ready(page);
  const after = await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.step(60);
    const id = h.yokai.momenFriend(1);
    return { id, bond: id === null ? null : h.yokai.momen(id) };
  });
  expect(after.id, '読みなおしても 友だち').not.toBeNull();
  expect(after.bond.friendOf).toBe(1);
  await page.screenshot({ path: 'test-shots/momen2-reload.png' });
});

test('AC24・AC72: 2P が たこを あげると 2P の 進み → 2P の 友だち（本物の つなぎ）', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?nosave=1&duo=dev');
  await ready(page);
  await installFakePads(page, 2);
  await installArena(page);
  const id = (await page.evaluate(
    ({ y, total }) => {
      const h = (window as any).__rikkun;
      h.yokai.clear();
      h.player.set({ position: { x: 16.5, y: y + 1, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 } });
      (window as any).__arena.floor(0, 0, 32, 32, { y });
      h.player.set({ position: { x: 16.5, y: y + 1, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
      h.time.set(1000);
      h.settings.set('momenFriendSteps', total);
      h.duo.join();
      h.step(10);
      h.duo.give(2, 'kite', 1, 0);
      h.step(5);
      return h.yokai.spawn('ittan_momen', 22.5, y + 1 + 3, 16.5, { ai: true, yawDeg: 270 });
    },
    { y: FLOOR, total: TOTAL },
  )) as number;
  await setFakePad(page, 1, { buttons: [6] });
  await page.evaluate(() => (window as any).__rikkun.step(2));
  await setFakePad(page, 1, { buttons: [] });
  await page.evaluate(() => (window as any).__rikkun.step(30));
  expect(await page.evaluate(() => (window as any).__rikkun.duo.kite(2)?.up)).toBe(true);
  expect(await page.evaluate((id) => (window as any).__rikkun.yokai.momen(id).progress, id)).toBeGreaterThan(0);
  await expect(page.locator('[data-testid="momen-hearts-p2"]')).toBeVisible();
  await page.screenshot({ path: 'test-shots/momen2-2p.png' });
  await page.evaluate(() => (window as any).__rikkun.step(200));
  expect(await page.evaluate((id) => (window as any).__rikkun.yokai.momen(id).friendOf, id)).toBe(2);
});
