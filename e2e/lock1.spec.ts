import { expect, test, type Page } from '@playwright/test';

/**
 * LOCK-1（docs/tickets/LOCK-1.md）: がめんを こてい（画面と タブを 固定する 設定）。AC1〜AC10。
 *
 * AC1〜AC8 は 呼ばれた 回数を 数える ために、読みこみの 前に 全画面・keyboard lock を スタブに さしかえる
 * （window.__lockStub）。document.fullscreenElement も スタブが 持つ。
 * AC9・AC10 は 本物の 全画面と ポインターロックを 使う（スタブでは「ユーザー操作の 権利を 使いきる」が 起きない）。
 * AC4 の 3 秒は page.clock で すすめる（実時間では 待たない）。
 * 状態は window.__rikkun.screenLock.isOn() に 聞く。
 */
test.describe.configure({ timeout: 180_000 });

const KEY = 'rikkun.screenLock';
const SHORTCUT = 'Control+Shift+F';

interface StubLog {
  /** requestFullscreen が 呼ばれた 回数 */
  request: number;
  /** そのうち document.documentElement に 呼んだ 回数 */
  requestOnRoot: number;
  exit: number;
  kbLock: number;
  kbUnlock: number;
}

/** 全画面と keyboard lock を スタブに する。broken: 全画面は 失敗・navigator.keyboard は ない */
async function stubBrowser(page: Page, broken = false): Promise<void> {
  await page.addInitScript((broken) => {
    const log = { request: 0, requestOnRoot: 0, exit: 0, kbLock: 0, kbUnlock: 0 };
    let full: Element | null = null;
    const change = () => document.dispatchEvent(new Event('fullscreenchange', { bubbles: true }));
    Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get: () => full });
    Element.prototype.requestFullscreen = function (this: Element) {
      log.request++;
      if (this === document.documentElement) log.requestOnRoot++;
      if (broken) return Promise.reject(new TypeError('stub: fullscreen denied'));
      full = this;
      change();
      return Promise.resolve();
    };
    Document.prototype.exitFullscreen = function () {
      log.exit++;
      if (broken) return Promise.reject(new TypeError('stub: not in fullscreen'));
      full = null;
      change();
      return Promise.resolve();
    };
    const keyboard = {
      lock: () => {
        log.kbLock++;
        return Promise.resolve();
      },
      unlock: () => {
        log.kbUnlock++;
      },
    };
    Object.defineProperty(Navigator.prototype, 'keyboard', { configurable: true, get: () => (broken ? undefined : keyboard) });
    Object.assign(window, {
      __lockStub: log,
      /** ブラウザの 側で 全画面が とけた（Chrome の Esc 2 秒長押しなど） */
      __dropFullscreen: () => {
        full = null;
        change();
      },
    });
  }, broken);
}

async function waitReady(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__rikkun?.ready === true, null, { timeout: 90_000 });
}

async function boot(page: Page): Promise<void> {
  // ON の ときの 読み直しは beforeunload の 確認が 出る ことが あるので、「はい」で すすむ
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await waitReady(page);
}

const stub = (page: Page): Promise<StubLog> => page.evaluate(() => ({ ...(window as any).__lockStub }));
const isOn = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__rikkun.screenLock.isOn());
const saved = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
/** とじる 前の 確認が 出るか */
const asksBeforeUnload = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
const toggle = (page: Page) => page.getByTestId('screen-lock-toggle');
const hint = (page: Page) => page.getByTestId('screen-lock-hint');
/** 何も ない 所（左上の すみ）を クリックする */
const clickCorner = (page: Page) => page.mouse.click(10, 10);

/** clickCorner の クリックで あそびが 始まると 案内画面ごと 設定の ボタンが かくれるので、設定を 開く 前に 案内画面に もどす */
async function backToGuide(page: Page): Promise<void> {
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await page.evaluate(() => (window as any).__rikkun.lock.simulate(false));
}

async function openScreenTab(page: Page): Promise<void> {
  await page.getByTestId('settings-open').click();
  await page.getByTestId('tab-screen').click();
  await expect(page.getByTestId('panel-screen')).toBeVisible();
}

async function turnOn(page: Page): Promise<void> {
  await page.keyboard.press(SHORTCUT);
  expect(await isOn(page)).toBe(true);
}

test.describe('LOCK-1 せっていの 行と ショートカット', () => {
  test('AC1: 「がめん」タブの いちばん上に 行が あり、押すと ON/OFF が かわる', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    await openScreenTab(page);

    const panel = page.getByTestId('panel-screen');
    await expect(panel).toContainText('がめんを こてい');
    await expect(panel.getByTestId('screen-lock-toggle')).toBeVisible();
    // いちばん上: おもさの ボタンより 上
    const row = (await toggle(page).boundingBox())!;
    const weight = (await page.getByTestId('gfx-weight-light').boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(weight.y);

    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await isOn(page)).toBe(false);
    // 説明（data-help）
    await toggle(page).hover();
    await expect(page.getByTestId('settings-help')).toContainText('ぜんがめん');
    await expect(page.getByTestId('settings-help')).toContainText('Esc を 3びょう');

    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await isOn(page)).toBe(true);
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await isOn(page)).toBe(false);
  });

  test('AC2: Ctrl+Shift+F で ON/OFF。設定を 開いて いなくても 効き、行の 表示も 同じに なる', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    expect(await isOn(page)).toBe(false);

    // 設定を 開いて いない
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(true);
    await openScreenTab(page);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

    // 開いた まま
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(false);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(true);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(false);

    // Ctrl か Shift が たりないと 何も しない
    await page.keyboard.press('Control+F');
    await page.keyboard.press('Shift+F');
    await page.keyboard.press('F');
    expect(await isOn(page)).toBe(false);

    // 文字入力欄では 効かない
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'lock1-input';
      input.style.cssText = 'position:fixed;top:0;left:0;z-index:99999';
      document.body.append(input);
      input.focus();
    });
    await expect(page.locator('#lock1-input')).toBeFocused();
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(false);
  });
});

test.describe('LOCK-1 全画面', () => {
  test('AC3: ON で 全画面と keyboard lock、OFF で 全画面を ぬけて unlock。OFF の あいだは 何も しない', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    // OFF の あいだ
    await clickCorner(page);
    expect(await stub(page)).toMatchObject({ request: 0, exit: 0, kbLock: 0 });

    // 行を 押して ON
    await backToGuide(page);
    await openScreenTab(page);
    await toggle(page).click();
    let s = await stub(page);
    expect(s.requestOnRoot).toBeGreaterThan(0);
    expect(s.requestOnRoot).toBe(s.request);
    await expect.poll(async () => (await stub(page)).kbLock).toBeGreaterThan(0);
    // 行を 押して OFF
    await toggle(page).click();
    s = await stub(page);
    expect(s.exit).toBeGreaterThan(0);
    expect(s.kbUnlock).toBeGreaterThan(0);

    // ショートカットでも 同じ
    const before = await stub(page);
    await page.keyboard.press(SHORTCUT);
    expect((await stub(page)).request).toBeGreaterThan(before.request);
    await page.keyboard.press(SHORTCUT);
    expect((await stub(page)).exit).toBeGreaterThan(before.exit);
    const off = await stub(page);
    await clickCorner(page);
    expect((await stub(page)).request).toBe(off.request);
  });

  test('AC3: 全画面が 失敗し keyboard lock が ない ブラウザでも エラーを 出さずに ON/OFF できる', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await stubBrowser(page, true);
    await boot(page);
    await turnOn(page);
    expect((await stub(page)).request).toBeGreaterThan(0);
    await clickCorner(page);
    await page.keyboard.press(SHORTCUT);
    expect(await isOn(page)).toBe(false);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
    expect(errors).toEqual([]);
  });

  test('AC8: ブラウザの 側で 全画面が とけても ON の まま。次の クリックで もう一度 全画面に する', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    await turnOn(page);
    await expect.poll(async () => (await stub(page)).kbLock).toBeGreaterThan(0);

    await page.evaluate(() => (window as any).__dropFullscreen());
    expect(await isOn(page)).toBe(true);
    expect(await saved(page)).toBe('1');
    expect(await asksBeforeUnload(page)).toBe(true);

    const before = await stub(page);
    await clickCorner(page);
    // 入りなおしは クリックの 処理の あと
    await expect.poll(async () => (await stub(page)).requestOnRoot).toBeGreaterThan(before.requestOnRoot);
    await expect.poll(async () => (await stub(page)).kbLock).toBeGreaterThan(before.kbLock);
    expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
    expect(await isOn(page)).toBe(true);
  });
});

test.describe('LOCK-1 Esc', () => {
  /** 時計を 止めて 起動し、ON に する */
  async function bootOnFrozen(page: Page): Promise<void> {
    await page.clock.install();
    await stubBrowser(page);
    await boot(page);
    await page.evaluate(() => (window as any).__rikkun.pause());
    await turnOn(page);
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 60_000);
  }

  /** 時計を ms すすめる（さいごの 50ms は 1 コマずつ。コマで 数える 作りでも 届くように） */
  async function advance(page: Page, ms: number): Promise<void> {
    await page.clock.fastForward(ms - 50);
    await page.clock.runFor(50);
  }

  test('AC4: 2.9 秒で はなすと ON の まま。2 回に 分けても 足さない。案内は 押して いる あいだだけ', async ({ page }) => {
    await bootOnFrozen(page);
    await expect(hint(page)).toBeHidden();

    await page.keyboard.down('Escape');
    await advance(page, 500);
    await expect(hint(page)).toBeVisible();
    await expect(hint(page)).toContainText('Esc を おしつづけると こていが とけるよ');
    await advance(page, 2400); // ここまで 2.9 秒
    expect(await isOn(page)).toBe(true);
    await page.keyboard.up('Escape');
    await expect(hint(page)).toBeHidden();
    await advance(page, 2000); // はなした あとに 時間が たっても とけない
    expect(await isOn(page)).toBe(true);

    await page.keyboard.down('Escape');
    await advance(page, 2000);
    await page.keyboard.up('Escape');
    expect(await isOn(page)).toBe(true);
    expect((await stub(page)).exit).toBe(0);
    expect(await saved(page)).toBe('1');
  });

  test('AC4: 3 秒 押しつづけると OFF（キーの くりかえしで のばしなおさない）', async ({ page }) => {
    await bootOnFrozen(page);
    await page.keyboard.down('Escape');
    await advance(page, 1500);
    await page.keyboard.down('Escape'); // e.repeat = true
    await advance(page, 1400); // 2.9 秒
    expect(await isOn(page)).toBe(true);
    await page.keyboard.down('Escape'); // e.repeat = true
    await advance(page, 150); // 3.05 秒。まだ 押して いる
    expect(await isOn(page)).toBe(false);
    await expect(hint(page)).toBeHidden();
    await page.keyboard.up('Escape');

    const s = await stub(page);
    expect(s.exit).toBeGreaterThan(0);
    expect(s.kbUnlock).toBeGreaterThan(0);
    expect(await saved(page)).toBe('0');
    expect(await asksBeforeUnload(page)).toBe(false);

    // OFF の あいだは Esc を 押しつづけても 案内は 出ない
    await page.keyboard.down('Escape');
    await advance(page, 500);
    await expect(hint(page)).toBeHidden();
    await page.keyboard.up('Escape');
    expect(await isOn(page)).toBe(false);
  });

  test('AC5: ON の とき 短い Esc は 開いている メニューを とじる だけ。ON の まま', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    await turnOn(page);
    await openScreenTab(page);
    await expect(page.getByTestId('settings-panel')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-panel')).toBeHidden();
    await expect(hint(page)).toBeHidden();
    expect(await isOn(page)).toBe(true);
    expect((await stub(page)).exit).toBe(0);
    expect(await asksBeforeUnload(page)).toBe(true);
  });
});

test.describe('LOCK-1 とじる 確認と 保存', () => {
  test('AC6: beforeunload の 確認は ON の あいだだけ', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    expect(await asksBeforeUnload(page)).toBe(false);
    await turnOn(page);
    expect(await asksBeforeUnload(page)).toBe(true);
    await page.keyboard.press(SHORTCUT);
    expect(await asksBeforeUnload(page)).toBe(false);
    await page.keyboard.press(SHORTCUT);
    expect(await asksBeforeUnload(page)).toBe(true);
  });

  test('AC7: ON/OFF は 再読みこみの あとも のこる。ON なら 最初の クリックで 全画面', async ({ page }) => {
    await stubBrowser(page);
    await boot(page);
    await turnOn(page);
    expect(await saved(page)).toBe('1');

    await page.reload();
    await waitReady(page);
    expect(await isOn(page)).toBe(true);
    expect(await asksBeforeUnload(page)).toBe(true);
    const before = await stub(page);
    await clickCorner(page);
    await expect.poll(async () => (await stub(page)).requestOnRoot).toBeGreaterThan(before.requestOnRoot);
    await expect.poll(async () => (await stub(page)).kbLock).toBeGreaterThan(0);
    await backToGuide(page);
    await openScreenTab(page);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

    await toggle(page).click();
    expect(await saved(page)).toBe('0');
    await page.reload();
    await waitReady(page);
    expect(await isOn(page)).toBe(false);
    expect(await asksBeforeUnload(page)).toBe(false);
    await clickCorner(page);
    expect((await stub(page)).request).toBe(0);
    await backToGuide(page);
    await openScreenTab(page);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('LOCK-1 本物の 全画面（スタブ なし）', () => {
  const overlay = (page: Page) => page.locator('.play-overlay');
  const playButton = (page: Page) => page.locator('.play-overlay .po-button');
  const badge = (page: Page) => page.getByTestId('screen-lock-badge');
  const isFull = (page: Page): Promise<boolean> =>
    page.evaluate(() => document.fullscreenElement === document.documentElement);
  const isPointerLocked = (page: Page): Promise<boolean> => page.evaluate(() => document.pointerLockElement !== null);

  /** ショートカットで ON に して 全画面に なるまで 待つ */
  async function turnOnFull(page: Page): Promise<void> {
    await turnOn(page);
    await expect.poll(() => isFull(page)).toBe(true);
  }

  /** ブラウザの 側で 全画面が とけた */
  async function dropFullscreen(page: Page): Promise<void> {
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => isFull(page)).toBe(false);
  }

  async function reload(page: Page): Promise<void> {
    await page.reload();
    await waitReady(page);
    expect(await isOn(page)).toBe(true);
    expect(await isFull(page)).toBe(false);
  }

  /** 「あそぼう」を 1 回だけ 押して、あそびが 始まる（fullscreen: 全画面にも なる） */
  async function playOnce(page: Page, fullscreen = true): Promise<void> {
    await expect(overlay(page)).toBeVisible();
    // ボタンは 脈うって いて locator.click は「止まる」のを 待ちつづける ので、まん中を 本物の マウスで 押す
    const box = (await playButton(page).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 80 });
    await expect.poll(() => isPointerLocked(page)).toBe(true);
    await expect(overlay(page)).toBeHidden();
    if (fullscreen) await expect.poll(() => isFull(page)).toBe(true);
    // 全画面に 入った あとも マウスの 固定は のこる
    await page.waitForTimeout(500);
    expect(await isPointerLocked(page)).toBe(true);
    await expect(overlay(page)).toBeHidden();
  }

  test('AC10: 設定の 行で ON に して 閉じた あと、「あそぼう」1 回で 始まる', async ({ page }) => {
    await boot(page);
    await openScreenTab(page);
    await toggle(page).click();
    await expect.poll(() => isFull(page)).toBe(true);
    await page.getByTestId('settings-close').click();
    await playOnce(page);
  });

  test('AC10: あそびながら ショートカットで ON → Esc で メニュー →「あそぼう」1 回で 始まる', async ({ page }) => {
    await boot(page);
    await playOnce(page, false);
    await turnOnFull(page);
    await page.keyboard.press('Escape');
    // ヘッドレスは Esc で マウスの 固定が はずれない ことが ある
    await page.evaluate(() => document.exitPointerLock());
    await expect(overlay(page)).toBeVisible();
    await playOnce(page);
  });

  test('AC10: 読みこみ直しの あと、「あそぼう」1 回で 始まって 全画面に なる', async ({ page }) => {
    await boot(page);
    await turnOnFull(page);
    await reload(page);
    await playOnce(page);
  });

  test('AC10: ブラウザの 側で 全画面が とけた あと、「あそぼう」1 回で 始まって 全画面に もどる', async ({ page }) => {
    await boot(page);
    await turnOnFull(page);
    await dropFullscreen(page);
    await playOnce(page);
  });

  test('AC10: 全画面が ことわられる ブラウザでも「あそぼう」1 回で 始まる', async ({ page }) => {
    // 本物を 呼んで ユーザー操作の 権利を 使わせて から、失敗を 返す（入った 全画面は すぐ ぬける）
    await page.addInitScript(() => {
      const real = Element.prototype.requestFullscreen;
      Element.prototype.requestFullscreen = function (this: Element) {
        (window as any).__denied = ((window as any).__denied ?? 0) + 1;
        void real.call(this).then(() => document.exitFullscreen()).catch(() => {});
        return Promise.reject(new TypeError('denied'));
      };
    });
    await boot(page);
    await turnOn(page);
    await expect.poll(() => isFull(page)).toBe(false);
    await reload(page);
    await playOnce(page, false);
    expect(await page.evaluate(() => (window as any).__denied)).toBeGreaterThan(0);
  });

  test('AC9: 固定中の アイコンは OFF で 隠れ、全画面は locked、とけると waiting、クリックで locked', async ({ page }) => {
    await boot(page);
    await expect(badge(page)).toBeHidden();
    await turnOnFull(page);
    await playOnce(page);
    await expect(badge(page)).toBeVisible();
    await expect(badge(page)).toHaveAttribute('data-state', 'locked');
    await expect(badge(page).getByText('クリックで ぜんがめん')).toBeHidden();

    await dropFullscreen(page);
    await expect(badge(page)).toBeVisible();
    await expect(badge(page)).toHaveAttribute('data-state', 'waiting');
    await expect(badge(page)).toContainText('クリックで ぜんがめん');

    await page.mouse.click(640, 400);
    await expect.poll(() => isFull(page)).toBe(true);
    await expect(badge(page)).toHaveAttribute('data-state', 'locked');

    await page.keyboard.press(SHORTCUT);
    await expect(badge(page)).toBeHidden();
  });
});
