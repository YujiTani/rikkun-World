import { expect, test, type Page } from '@playwright/test';
import { installArena } from './helpers/arena';
import { installFakePads, setFakePad } from './helpers/duoUi';

/**
 * MOMEN-1 PR 3（docs/design/MOMEN-1.md §6）の E2E: 通し（AC45）と 2 人乗り（AC87・88・92・93）だけ。
 * 数の 確かめは ユニット（src/yokai/ai/momenRide*.test.ts。#311）。窓口は docs/tickets/MOMEN-1-contract.md「PR 3」。
 */
// 地形（この あたりは 高さ 149 くらい）より 6 マス 以上 下の 床は「地下」になり、友だちは 入口で 待って 固定しない ので 地表の 高さに 敷く
const FLOOR = 150;
const FEET = FLOOR + 1;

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
    h.settings.set('momenRideMinSteps', 100);
  });
}

/** 床を 敷いて 友だちを 3 ブロック 前に 出し、見て 固定させる */
async function friendAhead(page: Page): Promise<number> {
  await installArena(page);
  return (await page.evaluate((feet) => {
    const h = (window as any).__rikkun;
    h.yokai.clear();
    h.player.set({ position: { x: 16.5, y: feet, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 } });
    (window as any).__arena.floor(0, 0, 64, 32, { y: feet - 1, block: 'dirt' });
    h.player.set({ position: { x: 16.5, y: feet, z: 16.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
    h.time.set(1000);
    h.step(30); // 止まって いる ことに してから 出す
    h.yokai.restoreMomen({ p1: { x: 19.5, y: feet + 1.5, z: 16.5 }, p2: null });
    h.step(1);
    const id = h.yokai.momenFriend(1);
    for (let i = 0; i < 300 && !h.yokai.momen(id).pinned; i++) h.step(1);
    return id;
  }, FEET)) as number;
}

/** 肩の 点から 友だちの まん中を 見る */
const lookAtFriend = (page: Page, id: number) =>
  page.evaluate((id) => {
    const h = (window as any).__rikkun;
    const e = h.yokai.list().find((v: any) => v.id === id).position;
    for (let i = 0; i < 6; i++) {
      h.step(1);
      const s = h.camera.get().shoulder;
      const dx = e.x - s.x;
      const dz = e.z - s.z;
      h.player.set({ yaw: (Math.atan2(dx, -dz) * 180) / Math.PI, pitch: (Math.atan2(e.y + 0.5 - s.y, Math.hypot(dx, dz)) * 180) / Math.PI });
    }
  }, id);

const click = (page: Page, action: string) =>
  page.evaluate((a) => {
    const h = (window as any).__rikkun;
    h.input.press(a);
    h.step(1);
    h.input.release(a);
    h.step(1);
  }, action);

const hold = (page: Page, actions: string[], steps: number) =>
  page.evaluate(
    ({ actions, steps }) => {
      const h = (window as any).__rikkun;
      for (const a of actions) h.input.press(a);
      h.step(steps);
      for (const a of actions) h.input.release(a);
    },
    { actions, steps },
  );

const state = (page: Page) =>
  page.evaluate(() => {
    const h = (window as any).__rikkun;
    return { ride: h.yokai.ride(1), player: h.player.get().position, gauge: h.yokai.momenGauge(1) };
  });

/** 下を ねらって たたき つづけ、変わった ブロックの 数を 返す */
const digDown = (page: Page) =>
  page.evaluate((floor) => {
    const h = (window as any).__rikkun;
    const p = h.player.get().position;
    const cells: [number, number, number][] = [];
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) cells.push([Math.floor(p.x) + x, floor, Math.floor(p.z) + z]);
    const read = () => cells.map((c) => h.world.getBlock(...c));
    const before = read();
    h.player.set({ pitch: -55 });
    // ほるのは「ためて → はなして 押しなおす」ので、何回か 押しなおす
    for (let i = 0; i < 4; i++) {
      h.input.press('primary');
      h.step(90);
      h.input.release('primary');
      h.step(2);
    }
    h.player.set({ pitch: 0 });
    return read().filter((b: string, i: number) => b !== before[i]).length;
  }, FLOOR);

const camDistance = (page: Page) => page.evaluate(() => (window as any).__rikkun.camera.get().distanceToPivot as number);

/** 見えて いる 2 つの 四角が 重ならない */
async function apart(page: Page, a: string, b: string) {
  const [x, y] = await Promise.all([page.locator(a).boundingBox(), page.locator(b).boundingBox()]);
  expect(x, a).not.toBeNull();
  expect(y, b).not.toBeNull();
  const hit = x!.x < y!.x + y!.width && y!.x < x!.x + x!.width && x!.y < y!.y + y!.height && y!.y < x!.y + x!.height;
  expect(hit, `${a} と ${b} が 重なる`).toBe(false);
}
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
  { width: 1680, height: 1050 },
];

test('AC45: 右クリックで 乗る → 前・上 → 止まる → 読みなおし → 時間切れ → 地面に 降りて そばに 友だち', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?seed=7');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);
  let id = await friendAhead(page);
  const crosshair = page.locator('#crosshair');
  await expect(crosshair).toBeVisible();
  const footCam = await camDistance(page);
  await lookAtFriend(page, id);
  await click(page, 'secondary');
  await page.evaluate(() => (window as any).__rikkun.step(90));
  expect((await state(page)).ride).toMatchObject({ seat: 'front', stage: 'fly' });
  await expect(crosshair).toBeHidden();
  await expect(page.locator('[data-testid="momen-fly-hint"]')).toBeVisible();
  await expect(page.locator('[data-testid="momen-gauge"]')).toBeVisible();
  await page.screenshot({ path: 'test-shots/momen3-ride.png' });

  // 乗っている 間は ほれない（AC35）
  expect(await digDown(page), '乗っている 間は ブロックが 変わらない').toBe(0);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.evaluate(() => (window as any).__rikkun.step(2));
    await apart(page, '[data-testid="momen-gauge"]', '#hotbar');
    await apart(page, '[data-testid="momen-gauge"]', '#hearts');
    await page.screenshot({ path: `test-shots/momen3-1p-${size.width}.png` });
  }
  await page.setViewportSize(SIZES[0]!);

  const before = (await state(page)).player;
  await hold(page, ['moveForward', 'jump'], 90);
  const up = (await state(page)).player;
  expect(up.y).toBeGreaterThan(before.y + 3);
  expect(Math.hypot(up.x - before.x, up.z - before.z)).toBeGreaterThan(4);
  await page.evaluate(() => (window as any).__rikkun.step(60));
  const a = (await state(page)).player;
  await page.evaluate(() => (window as any).__rikkun.step(60));
  const b = (await state(page)).player;
  expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeLessThan(0.05);
  await page.screenshot({ path: 'test-shots/momen3-sky.png' });
  // 空では 壁が ないので カメラは 7（AC44 の つなぎ込み）
  expect(Math.abs((await camDistance(page)) - 7)).toBeLessThan(0.3);

  // 飛んでいる 間の セーブ → 地面から 始まる（AC42）
  await page.evaluate(() => (window as any).__rikkun.save.now());
  await page.reload();
  await ready(page);
  await page.evaluate(() => (window as any).__rikkun.step(60));
  const loaded = await state(page);
  expect(loaded.ride).toBeNull();
  expect(Math.abs(loaded.player.y - FEET)).toBeLessThan(0.2);

  // もう一度 乗って 時間切れ
  id = await friendAhead(page);
  await lookAtFriend(page, id);
  await click(page, 'secondary');
  await page.evaluate(() => (window as any).__rikkun.step(90));
  await hold(page, ['jump'], 90);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.inventory.clear();
    h.inventory.setSlot(0, { item: 'dirt', count: 5 });
    h.inventory.select(0);
  });
  await click(page, 'drop');
  await click(page, 'primary');
  expect(await page.evaluate(() => (window as any).__rikkun.inventory.count('dirt')), '乗っている 間は すてられない').toBe(5);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.yokai.setMomenGauge(1, 30);
    for (let i = 0; i < 900 && h.yokai.ride(1); i++) h.step(1);
    h.step(60);
  });
  const end = await state(page);
  expect(end.ride).toBeNull();
  expect(Math.abs(end.player.y - FEET)).toBeLessThan(0.2);
  await expect(crosshair).toBeVisible();
  await expect(page.locator('[data-testid="momen-gauge"]')).toBeHidden();
  const near = await page.evaluate(() => {
    const h = (window as any).__rikkun;
    const p = h.player.get().position;
    const f = h.yokai.list().find((v: any) => v.id === h.yokai.momenFriend(1)).position;
    return Math.hypot(f.x - p.x, f.z - p.z);
  });
  expect(near).toBeLessThan(6);
  expect(Math.abs((await camDistance(page)) - footCam)).toBeLessThan(0.3);
  await page.screenshot({ path: 'test-shots/momen3-landed.png' });
  // 対照: 降りれば 同じ 操作で ほれる
  expect(await digDown(page)).toBeGreaterThan(0);
});

test('AC86〜88・93: 2P は うしろに 乗って 見まわせる。降りるのは 前の 人だけ', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?nosave=1&duo=dev');
  await ready(page);
  await installFakePads(page, 2);
  const id = await friendAhead(page);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.duo.join();
    h.step(10);
  });
  const marks = [page.locator('[data-testid="duo-crosshair-p1"]'), page.locator('[data-testid="duo-crosshair-p2"]')];
  for (const m of marks) await expect(m).toBeVisible();
  await lookAtFriend(page, id);
  await click(page, 'secondary');
  await page.evaluate(() => (window as any).__rikkun.step(90));
  expect((await state(page)).ride).toMatchObject({ seat: 'front' });

  // 2P を 友だちの そばへ 置いて ねらわせ、L2
  await page.evaluate(
    ({ id, feet }) => {
      const h = (window as any).__rikkun;
      const e = h.yokai.list().find((v: any) => v.id === id).position;
      h.duo.place(2, { x: e.x - 2.5, y: feet, z: e.z });
      h.step(2);
      for (let i = 0; i < 4; i++) {
        // aimAt は ますの まん中を ねらう
        h.duo.aimAt(2, { x: e.x - 0.5, y: e.y, z: e.z - 0.5 });
        h.step(1);
      }
    },
    { id, feet: FEET },
  );
  const l2 = async () => {
    await setFakePad(page, 1, { buttons: [6] });
    await page.evaluate(() => (window as any).__rikkun.step(2));
    await setFakePad(page, 1, { buttons: [] });
    await page.evaluate(() => (window as any).__rikkun.step(60));
  };
  const both = () =>
    page.evaluate(() => {
      const h = (window as any).__rikkun;
      return { one: h.yokai.ride(1), two: h.yokai.ride(2) };
    });
  await l2();
  expect((await both()).two).toMatchObject({ seat: 'back', owner: 1 });
  await expect(page.locator('[data-testid="momen-gauge-p2"]')).toBeVisible();
  for (const m of marks) await expect(m).toBeHidden();

  // 右スティックで 2P だけ 見まわす → 布の 向きは 変わらない
  const heading = (await both()).one.yawDeg;
  const yaw0 = await page.evaluate(() => (window as any).__rikkun.duo.viewports()[1].yawDeg);
  await setFakePad(page, 1, { axes: [0, 0, 1, 0] });
  await page.evaluate(() => (window as any).__rikkun.step(30));
  await setFakePad(page, 1, { axes: [0, 0, 0, 0] });
  const yaw1 = await page.evaluate(() => (window as any).__rikkun.duo.viewports()[1].yawDeg);
  expect(Math.abs(((yaw1 - yaw0 + 540) % 360) - 180)).toBeGreaterThan(20);
  expect((await both()).one.yawDeg).toBeCloseTo(heading, 1);
  expect((await both()).two.yawDeg).toBeCloseTo(heading, 1);

  await hold(page, ['jump'], 90);
  await l2();
  expect((await both()).two, '2P だけは 降りられない').toMatchObject({ seat: 'back' });
  await page.screenshot({ path: 'test-shots/momen3-2p.png' });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.evaluate(() => (window as any).__rikkun.step(2));
    await apart(page, '[data-testid="momen-gauge"]', '#hotbar');
    await apart(page, '[data-testid="momen-gauge-p2"]', '#hotbar-p2');
    await apart(page, '[data-testid="momen-gauge"]', '[data-testid="duo-hearts-p1"]');
    await apart(page, '[data-testid="momen-gauge-p2"]', '[data-testid="duo-hearts-p2"]');
    await page.screenshot({ path: `test-shots/momen3-2p-${size.width}.png` });
  }

  await click(page, 'secondary');
  await page.evaluate(() => (window as any).__rikkun.step(600));
  expect(await both()).toEqual({ one: null, two: null });
  const y = await page.evaluate(() => {
    const h = (window as any).__rikkun;
    return [h.player.get().position.y, h.duo.pos(2).y];
  });
  for (const v of y) expect(Math.abs(v - FEET)).toBeLessThan(0.2);
  for (const m of marks) await expect(m).toBeVisible();
});
