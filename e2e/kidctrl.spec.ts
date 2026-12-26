import { expect, test, type Page } from '@playwright/test';
import { UI_HELP } from '../src/ui/settings/helpText';
import { standOnGround } from './helpers/aim';
import { installFakePads, setFakePad } from './helpers/duoUi';
import { closeSettings, controls, openGame, openSettings, setControls, setRange, step } from './helpers/kidctrl';

/**
 * KIDCTRL-1（#507。docs/tickets/KIDCTRL-1.md）の E2E。実装の 前に 書いた 赤の テスト。
 * 数だけの 確認（保存の こわれかた・きょり・はんてんの 量・キーボードの えらびの 決まり）は ユニット。名前の 一覧は docs/tickets/KIDCTRL-1-tests.md。
 * ここは 画面と、本物の ゲームに つながって いること だけを 見る。
 */

const ZR = 7;
const FWD = [0, -1, 0, 0];

const player = (page: Page) => page.evaluate(() => (window as any).__rikkun.player.get() as { position: { x: number; y: number; z: number }; yawDeg: number; pitch: number });
const duoPos = (page: Page, who: 1 | 2) => page.evaluate((who) => (window as any).__rikkun.duo.pos(who) as { x: number; y: number; z: number }, who);
const views = (page: Page) => page.evaluate(() => (window as any).__rikkun.duo.viewports() as { who: 1 | 2; yawDeg: number; camera: { x: number; y: number; z: number } }[]);
const eyeHeight = (page: Page) => page.evaluate(() => (window as any).__rikkun.settings.get('eyeHeight') as number);
const turned = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(b.x - a.x, b.z - a.z);

test('AC1・AC2・AC4・AC5・AC6・AC8: 本物の ゲームに 設定が つながって いる', async ({ page }) => {
  await openGame(page);
  const { floorY } = await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 10 });
  const d = await controls(page, 1);
  expect(d).toMatchObject({ alwaysRun: false, digNoRepress: false, autoJump: true, invertX: false, invertY: false, bowFirstPerson: false });

  const back = () => standOnGround(page, 100.5, 100.5, { yaw: 90, half: 10, floorY });
  const walk = async () => {
    await back();
    await step(page, 5);
    const a = (await player(page)).position;
    await page.evaluate(() => (window as any).__rikkun.input.press('moveForward'));
    await step(page, 60);
    await page.evaluate(() => (window as any).__rikkun.input.releaseAll());
    return flat(a, (await player(page)).position);
  };
  const off = await walk();
  await setControls(page, 1, { alwaysRun: true });
  expect(await walk(), 'AC2').toBeGreaterThanOrEqual(off * 1.3);
  await setControls(page, 1, { alwaysRun: false, autoJump: false });

  // AC5: 1 段の かべ
  await back();
  await page.evaluate((y) => (window as any).__rikkun.world.fill(102, y + 1, 97, 102, y + 1, 103, 'stone'), floorY);
  await step(page, 5);
  await page.evaluate(() => (window as any).__rikkun.input.press('moveForward'));
  await step(page, 60);
  await page.evaluate(() => (window as any).__rikkun.input.releaseAll());
  expect((await player(page)).position.y, 'AC5').toBeCloseTo(floorY + 1, 3);

  // AC6・AC8: マウス
  const look = async () => {
    const a = await player(page);
    await page.evaluate(() => {
      (window as any).__rikkun.input.look(100, 40);
      (window as any).__rikkun.step(1);
    });
    const b = await player(page);
    return { yaw: turned(a.yawDeg, b.yawDeg), pitch: b.pitch - a.pitch };
  };
  await back();
  const base = await look();
  await setControls(page, 1, { invertX: true, invertY: true });
  const inv = await look();
  expect(inv.yaw, 'AC6 左右').toBeCloseTo(-base.yaw, 3);
  expect(inv.pitch, 'AC6 上下').toBeCloseTo(-base.pitch, 3);
  await setControls(page, 1, { invertX: false, invertY: false, mouseSpeed: d.mouseSpeed * 2 });
  expect((await look()).yaw, 'AC8').toBeCloseTo(base.yaw * 2, 3);

  // AC4: ひびが MAX で こわれる
  await back();
  await page.evaluate((y) => (window as any).__rikkun.world.fill(98, y, 98, 103, y, 103, 'dirt'), floorY);
  await setControls(page, 1, { digNoRepress: true });
  await page.evaluate(() => (window as any).__rikkun.player.set({ pitch: -60 }));
  await step(page, 10);
  const block = await page.evaluate(() => (window as any).__rikkun.target.get()?.block as { x: number; y: number; z: number });
  expect(block).toBeTruthy();
  await page.evaluate(() => (window as any).__rikkun.input.press('primary'));
  await step(page, 40);
  expect(await page.evaluate((b) => (window as any).__rikkun.world.getBlock(b.x, b.y, b.z), block), 'AC4').toBe('air');
});

/** えらんだ タブの 中の、漢字が ルビの外に ないか */
const bareKanji = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement;
    c.querySelectorAll('ruby').forEach((r) => r.remove());
    return (c.textContent ?? '').match(/[一-鿿々]/g);
  });

/** `start` から 十字だけで 行ける 物の data-testid（本物の 十字の 道を 通す。つまみの 行では 左右は 値なので 押さない） */
const reachable = (page: Page, start: string) =>
  page.evaluate((start) => {
    const h = (window as any).__rikkun;
    const idOf = (el: Element | null) => (el as HTMLElement | null)?.dataset.testid ?? el?.querySelector('[data-testid]')?.getAttribute('data-testid') ?? null;
    const seen = new Set<Element>();
    const queue: HTMLElement[] = [document.querySelector<HTMLElement>(`[data-testid="${start}"]`)!];
    const ids: string[] = [];
    while (queue.length) {
      const el = queue.shift()!;
      if (seen.has(el)) continue;
      seen.add(el);
      const id = idOf(el);
      if (id) ids.push(id);
      const dirs = el.closest('[data-slider-row]') ? ['focusUp', 'focusDown'] : ['focusUp', 'focusDown', 'focusLeft', 'focusRight'];
      for (const d of dirs) {
        // タブは フォーカスで 中身が かわる（今の 決まり）。ほかの タブを 通った あとは もとの タブの 中身に もどして から 見る
        document.querySelector<HTMLElement>(`[data-testid="${start}"]`)!.click();
        el.focus();
        h.step(1);
        h.input.press(d);
        h.step(1);
        h.input.release(d);
        h.step(1);
        const next = document.activeElement as HTMLElement | null;
        if (next && next !== document.body && !seen.has(next)) queue.push(next);
      }
    }
    return ids;
  }, start);

const MOVE_ITEMS = ['kid-alwaysRun', 'kid-digNoRepress', 'kid-autoJump'];
const CAMERA_ITEMS = ['kid-invertX', 'kid-invertY', 'kid-bowFirstPerson', 'kid-bowAutoAim', 'mouse-speed', 'look-speed'];

test('AC7・AC9・AC10・AC11: せっていの うごき・カメラ タブ（1P/2P・十字・ルビ・読みなおし）', async ({ page }) => {
  await openGame(page);
  await openSettings(page);

  for (const [tab, panel, items] of [['tab-move', 'panel-move', MOVE_ITEMS], ['tab-camera', 'panel-camera', CAMERA_ITEMS]] as const) {
    await page.getByTestId(tab).click();
    for (const id of items) await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId('kid-who-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('kid-who-2')).toBeVisible();
    expect(await bareKanji(page, panel), `${panel} の 漢字`).toBeNull();
    expect(await bareKanji(page, 'settings-general'), 'せってい ぜんたい の 漢字').toBeNull();
    const ids = await reachable(page, tab);
    for (const id of [...items, 'kid-who-1', 'kid-who-2']) expect(ids, `十字で ${id} に 行ける`).toContain(id);
    await page.screenshot({ path: `test-shots/KIDCTRL-1/${panel}.png` });
  }

  // 1P の 画面: 既定の 見た目 → 切りかえる
  await page.getByTestId('tab-move').click();
  await expect(page.getByTestId('kid-alwaysRun')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('kid-digNoRepress')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('kid-autoJump')).toHaveAttribute('aria-checked', 'true');
  for (const id of MOVE_ITEMS) await page.getByTestId(id).click();
  await expect(page.getByTestId('kid-alwaysRun')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('tab-camera').click();
  await expect(page.getByTestId('look-speed')).toHaveAttribute('max', '30');
  await setRange(page, 'look-speed', '30');
  const mouseMax = await page.getByTestId('mouse-speed').getAttribute('max');
  await setRange(page, 'mouse-speed', mouseMax!);
  for (const id of ['kid-invertX', 'kid-invertY', 'kid-bowFirstPerson']) await page.getByTestId(id).click();
  const saved1 = await controls(page, 1);
  expect(saved1).toMatchObject({ alwaysRun: true, digNoRepress: true, autoJump: false, invertX: true, invertY: true, bowFirstPerson: true, mouseSpeed: Number(mouseMax) });

  // 2P に 切りかえると 2P の 値（まだ 既定）。かえても 1P は そのまま
  await page.getByTestId('kid-who-2').click();
  await expect(page.getByTestId('kid-invertX')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('look-speed')).not.toHaveValue('30');
  await setRange(page, 'look-speed', '12');
  await page.getByTestId('kid-invertY').click();
  expect(await controls(page, 2)).toMatchObject({ invertX: false, invertY: true, alwaysRun: false });
  expect(await controls(page, 1)).toEqual(saved1);
  const look = (who: 1 | 2) => page.evaluate((who) => (window as any).__rikkun.gamepad.settings(who).lookSensitivity as number, who);
  expect([await look(1), await look(2)]).toEqual([30, 12]);

  // 読みなおし
  await openGame(page);
  expect(await controls(page, 1)).toEqual(saved1);
  expect((await controls(page, 2)).invertY).toBe(true);
  expect([await look(1), await look(2)]).toEqual([30, 12]);
  await openSettings(page);
  await page.getByTestId('tab-camera').click();
  await expect(page.getByTestId('look-speed')).toHaveValue('30');
  await expect(page.getByTestId('mouse-speed')).toHaveValue(mouseMax!);
  await expect(page.getByTestId('kid-invertX')).toHaveAttribute('aria-checked', 'true');

  // こわれた JSON → 既定で 起動
  await page.evaluate(() => localStorage.setItem('rikkun.controls.v1', '{bad'));
  await openGame(page);
  expect(await controls(page, 1)).toMatchObject({ alwaysRun: false, autoJump: true, invertX: false });
});

test('AC9: 2P の 設定は 2P の パッドだけに 効く（右スティックの はんてん・いつも はしる）', async ({ page }) => {
  await openGame(page, '?nosave=1&duo=dev');
  await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 10 });
  await installFakePads(page, 2);
  await page.evaluate(() => {
    (window as any).__rikkun.duo.join();
    (window as any).__rikkun.step(30);
  });
  const turn = async (pad: number) => {
    const a = await views(page);
    await setFakePad(page, pad, { axes: [0, 0, 1, 0] });
    await step(page, 5);
    await setFakePad(page, pad, {});
    await step(page, 2);
    const b = await views(page);
    return turned(a[pad]!.yawDeg, b[pad]!.yawDeg);
  };
  await setControls(page, 2, { invertX: true });
  expect(await turn(0), '1P は そのまま').toBeGreaterThan(0);
  expect(await turn(1), '2P だけ 逆').toBeLessThan(0);

  const walk2 = async () => {
    const a = await duoPos(page, 2);
    await setFakePad(page, 1, { axes: FWD });
    await step(page, 30);
    await setFakePad(page, 1, {});
    await step(page, 10);
    return flat(a, await duoPos(page, 2));
  };
  const off = await walk2();
  await setControls(page, 2, { alwaysRun: true });
  expect(await walk2()).toBeGreaterThanOrEqual(off * 1.2);
});

test('BC2・BC3: 弓を 引いて いる 間だけ 目の 高さ。矢は ＋の 印へ', async ({ page }) => {
  await openGame(page);
  const { floorY } = await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 14 });
  await page.evaluate((y) => {
    const h = (window as any).__rikkun;
    h.world.fill(111, y + 1, 94, 111, y + 6, 106, 'stone'); // まとの かべ
    h.inventory.setSlot(0, { item: 'yumi', count: 1 });
    h.inventory.setSlot(1, { item: 'ya', count: 16 });
    h.inventory.select(0);
  }, floorY);
  await setControls(page, 1, { bowFirstPerson: true });
  await step(page, 30);
  const eh = await eyeHeight(page);
  const cam = () =>
    page.evaluate(() => {
      const h = (window as any).__rikkun;
      return { camera: h.camera.get(), doll: h.player.doll(), aim: h.aim.point() as { x: number; y: number; z: number }, p: h.player.get() };
    });
  const before = await cam();
  expect(before.camera.distanceToEye).toBeGreaterThan(3);

  await page.evaluate(() => (window as any).__rikkun.input.press('primary'));
  await step(page, 60);
  const drawn = await cam();
  const eye = { x: drawn.p.position.x, y: drawn.p.position.y + eh, z: drawn.p.position.z };
  expect(Math.hypot(drawn.camera.position.x - eye.x, drawn.camera.position.y - eye.y, drawn.camera.position.z - eye.z), 'BC2 目の 位置').toBeLessThan(0.05);
  expect(drawn.doll.sprite.visible, 'BC2 キャラは 見えない').toBe(false);
  await page.screenshot({ path: 'test-shots/KIDCTRL-1/bow-first-person.png' });
  // BC3: ねらいの点は 目から まん中の 向きへ 引いた 線の 上
  const rad = Math.PI / 180;
  const dir = { x: Math.sin(drawn.p.yawDeg * rad) * Math.cos(drawn.p.pitch * rad), y: Math.sin(drawn.p.pitch * rad), z: -Math.cos(drawn.p.yawDeg * rad) * Math.cos(drawn.p.pitch * rad) };
  const v = { x: drawn.aim.x - eye.x, y: drawn.aim.y - eye.y, z: drawn.aim.z - eye.z };
  const along = v.x * dir.x + v.y * dir.y + v.z * dir.z;
  expect(Math.hypot(v.x - dir.x * along, v.y - dir.y * along, v.z - dir.z * along), 'BC3 ねらいの点').toBeLessThan(0.1);

  await page.evaluate(() => {
    (window as any).__rikkun.input.release('primary');
    (window as any).__rikkun.step(1);
  });
  const vel = await page.evaluate(() => (window as any).__rikkun.bow.arrows()[0]?.velocity as { x: number; y: number; z: number } | undefined);
  expect(vel, '矢が 出た').toBeTruthy();
  const cos = (vel!.x * dir.x + vel!.y * dir.y + vel!.z * dir.z) / Math.hypot(vel!.x, vel!.y, vel!.z);
  expect(cos, 'BC3 矢は ＋の 向き（6° 以内）').toBeGreaterThan(Math.cos(6 * rad));

  await step(page, 60);
  const after = await cam();
  expect(after.camera.distanceToEye, 'BC2 三人称へ').toBeGreaterThan(3);
  expect(after.doll.sprite.visible).toBe(true);
});

test('EC2・EC5: オートエイム ON で 弓を 引くと 妖怪へ 向きが 合い、はなした 矢が 当たる', async ({ page }) => {
  await openGame(page);
  const { floorY } = await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 14 });
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.inventory.setSlot(0, { item: 'yumi', count: 1 });
    h.inventory.setSlot(1, { item: 'ya', count: 16 });
    h.inventory.select(0);
  });
  await setControls(page, 1, { bowAutoAim: true });
  // 正面から 右へ ずれた 10 マス先の ちょうちん（じっと して いる）
  const id = await page.evaluate((y) => {
    const h = (window as any).__rikkun;
    h.yokai.clear();
    const id = h.yokai.spawn('chochin', 110.5, y + 1, 103.5, { ai: false }) as number;
    h.step(5);
    return id;
  }, floorY);
  const before = (await player(page)).yawDeg;
  await page.evaluate(() => (window as any).__rikkun.input.press('primary'));
  await step(page, 60);
  expect(Math.abs(turned(before, (await player(page)).yawDeg)), 'EC2 向きが 妖怪の 方へ').toBeGreaterThan(8);
  const hp = () => page.evaluate((id) => (window as any).__rikkun.yokai.list().find((q: any) => q.id === id)?.hp as number | undefined, id);
  const full = await hp();
  await page.evaluate(() => (window as any).__rikkun.input.release('primary'));
  await step(page, 60);
  expect((await hp()) ?? 0, 'EC5 矢が 当たる').toBeLessThan(full!);
});

test('BC4: 2P が ON なら 2P の カメラだけ 目の 高さに なる', async ({ page }) => {
  await openGame(page, '?nosave=1&duo=dev');
  await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 10 });
  await installFakePads(page, 2);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.duo.join();
    h.duo.give(2, 'ya', 16, 1);
    h.duo.give(2, 'yumi', 1, 0); // give は その マスを えらぶ ので、弓を あとに
    h.step(30);
  });
  await setControls(page, 2, { bowFirstPerson: true });
  const eh = await eyeHeight(page);
  const gap = async () => {
    const v = await views(page);
    const p = await duoPos(page, 2);
    return {
      two: Math.hypot(v[1]!.camera.x - p.x, v[1]!.camera.y - p.y - eh, v[1]!.camera.z - p.z),
      one: flat(v[0]!.camera, await duoPos(page, 1)),
    };
  };
  expect((await gap()).two).toBeGreaterThan(3);
  await setFakePad(page, 1, { buttons: [ZR] });
  await step(page, 40);
  const drawn = await gap();
  expect(drawn.two, '2P は 目の 位置').toBeLessThan(0.1);
  expect(drawn.one, '1P は 三人称の まま').toBeGreaterThan(2);
  await setFakePad(page, 1, {});
  await step(page, 60);
  expect((await gap()).two).toBeGreaterThan(3);
});

test('CC1・CC2・CC4・CC5: せっていで 2P に キーボード → すぐ 参加・左右分割・キーは 2P だけ', async ({ page }) => {
  await openGame(page);
  await standOnGround(page, 100.5, 100.5, { yaw: 90, half: 10 });
  await installFakePads(page, 1);
  await openSettings(page);
  await page.getByTestId('tab-controls').click();
  await page.getByTestId('ctrl-tab-use').click();
  await expect(page.getByTestId('use-p1-kb')).toContainText('キーボード');
  await expect(page.getByTestId('use-p2-kb')).toContainText('キーボード');
  await expect(page.getByTestId('use-p1-kb')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('use-note')).not.toContainText('いつも 1P');
  const joined = () => page.evaluate(() => (window as any).__rikkun.duo.state().joined as boolean);
  expect(await joined()).toBe(false);

  await page.getByTestId('use-p2-kb').click();
  expect(await joined(), 'CC4 その 時点で 参加').toBe(true);
  await expect(page.getByTestId('use-p2-kb')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('use-p1-kb')).not.toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'test-shots/KIDCTRL-1/use-keyboard.png' });
  expect(await page.evaluate(() => localStorage.getItem('rikkun.duo.keyboard.v1')), 'キーボードの 持ち主は パッドの えらびと 別').toBe('2');
  await closeSettings(page);
  await step(page, 60);
  expect(await page.evaluate(() => (window as any).__rikkun.duo.state().view), 'CC4 左右分割').toBe('split');
  expect(await views(page)).toHaveLength(2);

  // CC2: キーボード・マウスは 2P だけ
  const move = async (by: () => Promise<void>, stop: () => Promise<void>) => {
    const a = [await duoPos(page, 1), await duoPos(page, 2)];
    await by();
    await step(page, 30);
    await stop();
    await step(page, 10);
    return [flat(a[0]!, await duoPos(page, 1)), flat(a[1]!, await duoPos(page, 2))] as const;
  };
  const byKey = await move(() => page.keyboard.down('KeyW'), () => page.keyboard.up('KeyW'));
  expect(byKey[1], 'W で 2P が 動く').toBeGreaterThan(0.5);
  expect(byKey[0], 'W で 1P は 動かない').toBeLessThan(0.3);
  const byPad = await move(() => setFakePad(page, 0, { axes: FWD }), () => setFakePad(page, 0, {}));
  expect(byPad[0], 'パッドで 1P が 動く').toBeGreaterThan(0.5);
  expect(byPad[1]).toBeLessThan(0.3);
  const v0 = await views(page);
  await page.evaluate(() => {
    (window as any).__rikkun.input.look(100, 0);
    (window as any).__rikkun.step(3);
  });
  const v1 = await views(page);
  expect(turned(v0[1]!.yawDeg, v1[1]!.yawDeg), 'マウスで 2P が 向く').toBeGreaterThan(1);
  expect(Math.abs(turned(v0[0]!.yawDeg, v1[0]!.yawDeg))).toBeLessThan(0.01);

  // CC5: ぬけたら キーボードは 1P に もどる
  await page.evaluate(() => {
    (window as any).__rikkun.duo.leave();
    (window as any).__rikkun.step(10);
  });
  expect(await joined()).toBe(false);
  const a = (await player(page)).position;
  await page.keyboard.down('KeyW');
  await step(page, 30);
  await page.keyboard.up('KeyW');
  expect(flat(a, (await player(page)).position), 'ぬけた あとは 1P が キーボード').toBeGreaterThan(0.5);
});

test('CC3: パッドが 0 本なら 2P に キーボードは 当てられないと 知らせる', async ({ page }) => {
  await openGame(page);
  await openSettings(page);
  await page.getByTestId('tab-controls').click();
  await page.getByTestId('ctrl-tab-use').click();
  await page.getByTestId('use-p2-kb').click();
  await step(page, 2);
  await expect(page.getByTestId('settings-help')).toContainText((UI_HELP as Record<string, string>).useNeedPad!);
  expect(await page.evaluate(() => (window as any).__rikkun.duo.state().joined)).toBe(false);
  expect(await page.evaluate(() => (window as any).__rikkun.duo.padChoice())).toBeNull();
});
