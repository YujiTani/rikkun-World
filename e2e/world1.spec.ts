import { expect, test, type Page } from '@playwright/test';
import { markIsThere, openList, openMenu, placeMarkAndSave, settleWorld, startInfo, startNewWorld, startState, tid, waitStarted } from './helpers/start';

/**
 * WORLD-1（docs/design/WORLD-1.md §7）の 通し: AC16・AC17。
 * 動きの 細かい 決まり（AC1〜AC15・AC20・AC21）は ユニット、見た目（AC18）は e2e/ui-gate.spec.ts。
 * テストの 窓口: `__rikkun.save.thumbNow(): Promise<boolean>`（サムネイルを 今すぐ 撮って 書く）。
 * IndexedDB（rikkun-world 版 1・meta ストア）の `thumb:<saveId>` は JPEG の Blob。
 */
test.describe.configure({ timeout: 360_000 });

const noSpace = (s: string) => s.replace(/\s+/g, '');
const DATE = /\d{1,2}\/\d{1,2}\((?:にち|げつ|か|すい|もく|きん|ど)\)\d{1,2}:\d{2}/;

const textOf = async (page: Page, id: string) => noSpace((await tid(page, id).textContent()) ?? '');

/** 保存を 書いたあと、サムネイルを 撮る */
async function takeThumb(page: Page): Promise<void> {
  expect(await page.evaluate(() => (window as any).__rikkun.save.thumbNow()), 'サムネイルが 撮れた').toBe(true);
}

/** meta ストアの キー・chunks の saveId を ぜんぶ 返す */
const idbKeys = (page: Page): Promise<{ meta: string[]; chunks: string[] }> =>
  page.evaluate(async () => {
    const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ng(r.error))));
    const db = await done(indexedDB.open('rikkun-world', 1));
    const tx = db.transaction(['chunks', 'meta'], 'readonly');
    const [meta, chunks] = await Promise.all([done(tx.objectStore('meta').getAllKeys()), done(tx.objectStore('chunks').getAllKeys())]);
    db.close();
    return { meta: meta.map(String), chunks: [...new Set(chunks.map((k) => String((k as unknown[])[0])))] };
  });

/** thumb:<saveId> の 中身（形・大きさ・明るさの はば） */
const readThumb = (page: Page, saveId: string) =>
  page.evaluate(async (saveId) => {
    const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ng(r.error))));
    const db = await done(indexedDB.open('rikkun-world', 1));
    const blob = (await done(db.transaction('meta', 'readonly').objectStore('meta').get(`thumb:${saveId}`))) as Blob | undefined;
    db.close();
    if (!(blob instanceof Blob)) return null;
    const bmp = await createImageBitmap(blob);
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
      min = Math.min(min, l);
      max = Math.max(max, l);
    }
    return { type: blob.type, w: bmp.width, h: bmp.height, range: max - min };
  }, saveId);

test('AC16: 同じ シード 42 で 世界を 2 つ 作り、一覧から 前の 世界を えらぶ', async ({ page }) => {
  // A: 名前つき・シード 42・ブロック 1 つ
  await openMenu(page, '?menu=1');
  await startNewWorld(page, { name: 'しろ', digits: '42' });
  const a = await startInfo(page);
  expect(a).toMatchObject({ from: 'menu', seed: 42, name: 'しろ' });
  expect(a.saveId).toMatch(/^vox-w-/);
  const markA = await placeMarkAndSave(page, 1);
  await takeThumb(page);

  // B: 同じ 42。A の ブロックは ない
  await openMenu(page, '?menu=1');
  await startNewWorld(page, { name: 'もり', digits: '42' });
  const b = await startInfo(page);
  expect(b.saveId).toMatch(/^vox-w-/);
  expect(b.saveId).not.toBe(a.saveId);
  const atA = await page.evaluate(async (p) => {
    const h = (window as any).__rikkun;
    await h.world.settle({ full: false });
    return h.world.getBlock(p.x, p.y, p.z);
  }, markA);
  expect(atA, 'B に A の ブロックは ない').toBe('air');
  const markB = await placeMarkAndSave(page, 3);
  await takeThumb(page);

  // 読み直す → せかい 2つ、一覧は B・A の順
  await openMenu(page, '?menu=1');
  expect((await startState(page)).continue).toEqual({ count: 2 });
  expect(await textOf(page, 'start-continue')).toContain('せかい2つ');
  await openList(page);
  const worlds = (await startState(page)).worlds;
  expect(worlds.map((w) => [w.saveId, w.seed, w.name, w.thumb])).toEqual([
    [b.saveId, 42, 'もり', true],
    [a.saveId, 42, 'しろ', true],
  ]);
  const row = tid(page, `start-world-${a.saveId}`);
  const text = await textOf(page, `start-world-${a.saveId}`);
  expect(text).toContain('しろ');
  expect(text).toContain('42');
  expect(text).toMatch(DATE);
  // サムネイル: 320×180 の JPEG・1 色だけでは ない。行にも 出る
  const thumb = await readThumb(page, a.saveId);
  expect(thumb).toMatchObject({ type: 'image/jpeg', w: 320, h: 180 });
  expect(thumb!.range, '明るさの はば（1 色だけの 絵では ない）').toBeGreaterThan(20);
  await expect
    .poll(() => row.evaluate((el) => [...el.querySelectorAll('img')].some((i) => i.naturalWidth === 320 && i.naturalHeight === 180)), { message: '行の サムネイル（img）' })
    .toBe(true);

  // A を えらぶ
  await row.click();
  await waitStarted(page);
  await settleWorld(page);
  expect(await startInfo(page)).toMatchObject({ saveId: a.saveId, seed: 42, name: 'しろ' });
  expect(await markIsThere(page, markA), 'A の ブロック').toBe(true);
  expect(await page.evaluate((p) => (window as any).__rikkun.world.getBlock(p.x, p.y, p.z), markB), 'B の ブロックは ない').toBe('air');
});

test('AC17: 情報の ない 前からの 世界が 一覧に 出て、遊べて、2 回の 確認で 消せる', async ({ page }) => {
  // ほかの 世界（消えない ことを 見る）
  await openMenu(page, '?menu=1');
  await startNewWorld(page, { name: 'もり' });
  const other = (await startInfo(page)).saveId;
  const markOther = await placeMarkAndSave(page, 3);

  // /?seed=7 で 作って 保存 → 情報だけ 消す
  const OLD = 'vox-seed-7';
  await page.goto('/?seed=7');
  await page.waitForFunction(() => (window as any).__rikkun?.ready === true);
  await settleWorld(page);
  const markOld = await placeMarkAndSave(page, 1);
  await openMenu(page, '?menu=1'); // 世界が 動いて いない 画面で 消す
  expect((await idbKeys(page)).meta, '保存と いっしょに 情報が 書かれる').toContain(`world:${OLD}`);
  await page.evaluate(async (id) => {
    const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ng(r.error))));
    const db = await done(indexedDB.open('rikkun-world', 1));
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').delete(`world:${id}`);
    tx.objectStore('meta').delete(`thumb:${id}`);
    await new Promise<void>((ok, ng) => ((tx.oncomplete = () => ok()), (tx.onerror = () => ng(tx.error))));
    db.close();
  }, OLD);

  await openMenu(page, '?menu=1');
  await openList(page);
  let old = (await startState(page)).worlds.find((w) => w.saveId === OLD);
  expect(old).toMatchObject({ seed: 7, name: 'せかい 7', lastPlayedAt: null, playSec: null });
  let text = await textOf(page, `start-world-${OLD}`);
  expect(text).toContain('せかい7');
  expect(text).toContain('－');

  // 開いて 保存 → 日時が 入り、置いた物は 残る
  await tid(page, `start-world-${OLD}`).click();
  await waitStarted(page);
  await settleWorld(page);
  expect((await startInfo(page)).saveId).toBe(OLD);
  expect(await markIsThere(page, markOld)).toBe(true);
  const markMore = await placeMarkAndSave(page, 2);

  await openMenu(page, '?menu=1');
  await openList(page);
  old = (await startState(page)).worlds.find((w) => w.saveId === OLD);
  expect(typeof old?.lastPlayedAt, '日時が 入る').toBe('number');
  text = await textOf(page, `start-world-${OLD}`);
  expect(text).toMatch(DATE);
  await tid(page, `start-world-${OLD}`).click();
  await waitStarted(page);
  await settleWorld(page);
  expect(await markIsThere(page, markOld), '前に 置いた物').toBe(true);
  expect(await markIsThere(page, markMore)).toBe(true);

  // 大人の ボタン → けす → 2 回の 確認
  await openMenu(page, '?menu=1');
  await openList(page);
  await tid(page, 'start-adult').click();
  await tid(page, `start-delete-${OLD}`).click();
  await expect(tid(page, 'start-confirm')).toBeVisible();
  expect((await startState(page)).confirm).toBe(1);
  await tid(page, 'start-confirm-yes').click();
  expect((await startState(page)).confirm, '1 回では 消えない').toBe(2);
  expect((await idbKeys(page)).chunks).toContain(OLD);
  await tid(page, 'start-confirm-yes').click();
  await expect(tid(page, `start-world-${OLD}`)).toHaveCount(0);
  await expect.poll(async () => (await startState(page)).worlds.map((w) => w.saveId)).toEqual([other]);
  expect(await startState(page)).toMatchObject({ screen: 'list', adult: true, confirm: 0 });
  const keys = await idbKeys(page);
  expect(keys.meta.filter((k) => k.endsWith(OLD))).toEqual([]);
  expect(keys.chunks).not.toContain(OLD);

  // ほかの 世界は 開ける（大人の モードを もどしてから）
  await tid(page, 'start-adult').click();
  await tid(page, `start-world-${other}`).click();
  await waitStarted(page);
  await settleWorld(page);
  expect((await startInfo(page)).saveId).toBe(other);
  expect(await markIsThere(page, markOther)).toBe(true);
});
