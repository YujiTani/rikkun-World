import type { Page } from '@playwright/test';

/** KIDCTRL-1（#507）の E2E の 準備。`query` の ページを 開いて 止める */
export async function openGame(page: Page, query = '?nosave=1'): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/' + query);
  await page.waitForFunction(() => (window as any).__rikkun?.ready === true);
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.pause();
    h.achievements.mute(true);
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('animalAutoSpawn', false);
    h.yokai.clear();
    h.lock.simulate(true);
    h.step(2);
  });
}

/** あそんで いる とちゅうの スタートメニューから せっていを 開く */
export async function openSettings(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    h.lock.simulate(true);
    h.step(2);
    h.input.press('openStartMenu');
    h.step(2);
    h.input.release('openStartMenu');
    h.step(2);
  });
  await page.getByTestId('settings-open').click();
}

/** せっていを とじて 遊びに もどる */
export async function closeSettings(page: Page): Promise<void> {
  await page.getByTestId('settings-close').click();
  await page.evaluate(() => {
    const h = (window as any).__rikkun;
    // スタートメニューは ロックが「いま 掛かった」ときに しまわれる。いちど はずして から 掛ける
    h.lock.simulate(false);
    h.lock.simulate(true);
    h.step(2);
  });
}

export async function setRange(page: Page, testId: string, value: string): Promise<void> {
  await page.getByTestId(testId).evaluate((el, v) => {
    (el as HTMLInputElement).value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export const controls = (page: Page, who: 1 | 2) => page.evaluate((who) => (window as any).__rikkun.controls.get(who), who);
export const setControls = (page: Page, who: 1 | 2, partial: Record<string, unknown>) =>
  page.evaluate(({ who, partial }) => (window as any).__rikkun.controls.set(who, partial), { who, partial });
export const step = (page: Page, n: number) => page.evaluate((n) => (window as any).__rikkun.step(n), n);
