/**
 * WORLD-1 AC18（docs/design/WORLD-1.md §3.1）の UI 検査の 場面と 追加の 検査。
 *
 * 一覧の 世界は、本物の 世界を 1 つ 作って IndexedDB の 中で 写して ふやす（1・3・50 こ）。
 *
 * テストの 窓口の 約束（仕様 §4.9「名前は開発が決める」を ここで 決める。開発は これに 合わせる）:
 *   __rikkun.save.fail(on: boolean): void                      on の 間、保存の 書きこみが 失敗する
 *   __rikkun.save.freeSpace(bytes: number | null): Promise<void>  空き容量の 答えを 差しかえて、すぐ 調べなおす（null = もどす）
 *   __rikkun.save.thumbNow(): Promise<boolean>                  サムネイルを 今すぐ 撮って 書く
 */
import { expect, type Page } from '@playwright/test';
import { openList, openMenu, placeMarkAndSave, settleWorld, startState, tid } from './start';
import { checkContrast, snapshotUi } from './uiRules';

interface Issue {
  kind: string;
  target: string;
  detail: string;
}

/** いちばん 長い なまえ（10 字） */
export const LONG_NAME = 'りっくんの はらっぱ';
/** 仕様で 48×44 で よい ボタン（かな・数字・⌫・カナ・ちいさく・あける） */
export const KANA_BUTTON = /^start-(kana-|key-)/;

/** はじめから の パネルの 高さ（§3.1） */
export const newScreenPanelH = (viewportH: number): number => (viewportH >= 860 ? 828 : 658);

/** 一覧の パネル（§3.1。3 行ぶん）。はば で きまる */
const listPanel = (vw: number) => (vw >= 1440 ? { w: 1380, h: 668, row: 124 } : vw >= 1280 ? { w: 1232, h: 614, row: 106 } : { w: 976, h: 556, row: 88 });

/** 一覧に n こ の 世界を 用意して、1 枚目（?menu=1）を 出す */
export async function seedWorlds(page: Page, n: number): Promise<string[]> {
  await page.goto('/?seed=7');
  await page.waitForFunction(() => (window as any).__rikkun?.ready === true);
  await settleWorld(page);
  await placeMarkAndSave(page);
  await openMenu(page, '?menu=1'); // ここは 世界が 動いて いないので、書きかえても 上書きされない
  const ids = await page.evaluate(
    async ({ n, name }) => {
      const src = 'vox-seed-7';
      const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ng(r.error))));
      const db = await done(indexedDB.open('rikkun-world', 1));
      const range = (id: string) => IDBKeyRange.bound([id, -Infinity, -Infinity], [id, Infinity, Infinity]);
      const rd = db.transaction(['chunks', 'meta'], 'readonly');
      const [keys, chunks, meta, info] = await Promise.all([
        done(rd.objectStore('chunks').getAllKeys(range(src))),
        done(rd.objectStore('chunks').getAll(range(src))),
        done(rd.objectStore('meta').get(src)),
        done(rd.objectStore('meta').get(`world:${src}`)),
      ]);
      if (!info) throw new Error(`保存と いっしょに 世界の 情報 world:${src} が 書かれていない`);
      const canvas = new OffscreenCanvas(320, 180);
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#4fc3f7';
      g.fillRect(0, 0, 320, 180);
      g.fillStyle = '#3a7d32';
      g.fillRect(0, 110, 320, 70);
      const thumb = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
      const wr = db.transaction(['chunks', 'meta'], 'readwrite');
      const cs = wr.objectStore('chunks');
      const ms = wr.objectStore('meta');
      const at = new Date(new Date().getFullYear(), 11, 26, 21, 45).getTime();
      const ids: string[] = [];
      for (let i = 0; i < n; i++) {
        const id = `vox-w-ui${i}`;
        const seed = 999999999 - i;
        ids.push(id);
        keys.forEach((k, j) => {
          const [, cx, cz] = k as unknown as [string, number, number];
          cs.put(chunks[j], [id, cx, cz]);
        });
        ms.put({ ...meta, seed }, id);
        ms.put({ ...info, v: 1, saveId: id, seed, name, createdAt: at, lastPlayedAt: at - i * 60_000, playSec: 123 * 86400 + 23 * 3600 + 45 * 60, dama: 1999998 }, `world:${id}`);
        if (i !== 1) ms.put(thumb, `thumb:${id}`); // 2 番目は 絵が ない（代わりの 絵）
      }
      cs.delete(range(src));
      for (const k of [src, `world:${src}`, `thumb:${src}`]) ms.delete(k);
      await new Promise<void>((ok, ng) => ((wr.oncomplete = () => ok()), (wr.onerror = () => ng(wr.error))));
      db.close();
      return ids;
    },
    { n, name: LONG_NAME },
  );
  await openMenu(page, '?menu=1');
  return ids;
}

/** 画面に 出ている 字は ひらがな・カタカナ・数字・記号だけ。字と 地の 比は 4.5 : 1 以上（大きい 太字も） */
async function textIssues(page: Page, root: string): Promise<Issue[]> {
  const out: Issue[] = [];
  const bad = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    return (el?.innerText ?? '').match(/(?![\p{Script=Hiragana}\p{Script=Katakana}ー])\p{L}/gu)?.join('') ?? '';
  }, root);
  if (bad) out.push({ kind: 'text', target: root, detail: `ひらがな・カタカナ・数字・記号 いがいの 字: ${bad.slice(0, 40)}` });
  const snap = await snapshotUi(page, { root });
  // 太さ 400 と して 調べる = どの 大きさでも 4.5 が いる
  for (const m of new Set(checkContrast({ ...snap, els: snap.els.map((e) => ({ ...e, fontWeight: 400 })) }))) {
    const at = m.indexOf(': 比');
    out.push({ kind: 'contrast45', target: m.slice(0, at), detail: m.slice(at + 2) });
  }
  return out;
}

/** パネルの 大きさ（±4）と 左右・上下 まん中 */
async function panelIssues(page: Page, root: string, w: number, h: number): Promise<Issue[]> {
  const vp = page.viewportSize()!;
  const b = await page.locator(root).boundingBox();
  if (!b) return [{ kind: 'panel', target: root, detail: 'パネルが ない' }];
  const out: Issue[] = [];
  const add = (target: string, detail: string) => out.push({ kind: 'panel', target: `${root} ${target}`, detail });
  if (Math.abs(b.width - w) > 4) add('はば', `${b.width.toFixed(0)}（${w} の はず）`);
  if (Math.abs(b.height - h) > 4) add('高さ', `${b.height.toFixed(0)}（${h} の はず）`);
  if (Math.abs(b.x - (vp.width - b.width) / 2) > 4) add('左右', `left ${b.x.toFixed(0)}`);
  if (Math.abs(b.y - (vp.height - b.height) / 2) > 4) add('上下', `top ${b.y.toFixed(0)}`);
  return out;
}

/** root の 中の 押せる物の 高さ。low に 合う data-testid は 48×44、ほかは min 以上 */
async function buttonIssues(page: Page, root: string, min: number): Promise<Issue[]> {
  const small = await page.evaluate(
    ({ root, min, low }) =>
      [...document.querySelectorAll<HTMLElement>(`${root} button, ${root} [role="button"], ${root} [data-testid^="start-world-"]`)]
        .map((e) => ({ id: e.getAttribute('data-testid') ?? e.textContent?.slice(0, 12) ?? '', r: e.getBoundingClientRect() }))
        .filter(({ id, r }) => r.width > 0 && (new RegExp(low).test(id) ? r.width < 47.5 || r.height < 43.5 : r.height < min - 0.5))
        .map(({ id, r }) => ({ id, size: `${r.width.toFixed(0)}×${r.height.toFixed(0)}` })),
    { root, min, low: KANA_BUTTON.source },
  );
  return small.map((s) => ({ kind: 'height', target: s.id.replace(/\d+/g, ''), detail: s.size }));
}

export async function newScreenIssues(page: Page): Promise<Issue[]> {
  const root = '[data-testid="start-new-screen"]';
  return [...(await panelIssues(page, root, 648, newScreenPanelH(page.viewportSize()!.height))), ...(await buttonIssues(page, root, 56)), ...(await textIssues(page, root))];
}

const LIST_ROOT = '[data-testid="start-list-screen"]';
const CONFIRM_ROOT = '[data-testid="start-confirm"]';
const NOTICE_ROOT = '[data-testid="save-notice"]';

/** 一覧の 検査。rows = 世界の 数（3 より 少ないと その分 パネルが 低い） */
async function listIssues(page: Page, rows: number): Promise<Issue[]> {
  const p = listPanel(page.viewportSize()!.width);
  const out = [
    ...(await panelIssues(page, LIST_ROOT, p.w, p.h - (3 - Math.min(rows, 3)) * (p.row + 12))),
    ...(await buttonIssues(page, LIST_ROOT, 56)),
    ...(await textIssues(page, LIST_ROOT)),
  ];
  const wide = await page.evaluate((root) => {
    const b = document.querySelector(root)!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(`${root} [data-testid^="start-world-"]`)].filter((e) => {
      const r = e.getBoundingClientRect();
      return e.scrollWidth > e.clientWidth + 1 || r.left < b.left - 0.5 || r.right > b.right + 0.5;
    }).length;
  }, LIST_ROOT);
  if (wide) out.push({ kind: 'spill', target: '行が 列・パネルから はみ出す', detail: `${wide} 行` });
  return out;
}

async function confirmIssues(page: Page): Promise<Issue[]> {
  const out = [...(await buttonIssues(page, CONFIRM_ROOT, 72)), ...(await textIssues(page, CONFIRM_ROOT))];
  const b = await page.locator(CONFIRM_ROOT).boundingBox();
  if (!b || Math.abs(b.width - 560) > 4) out.push({ kind: 'panel', target: '確認の はば', detail: `${b?.width.toFixed(0)}（560 の はず）` });
  return out;
}

/** お知らせ: 上から 24・左右 まん中・はば 画面 − 48 まで・字 24（1024 では 20）・2 行まで・ボタン 48 以上 */
async function noticeIssues(page: Page): Promise<Issue[]> {
  const vp = page.viewportSize()!;
  const m = await page.evaluate((root) => {
    const el = document.querySelector(root) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const btn = el.querySelector('[data-testid="save-notice-export"]')?.getBoundingClientRect();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const sizes: number[] = [];
    let lines = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement!;
      if (!(n.textContent ?? '').includes('ほぞん')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      lines = Math.max(lines, new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size);
      sizes.push(parseFloat(getComputedStyle(p).fontSize));
    }
    return { x: r.x, y: r.y, w: r.width, btnH: btn?.height ?? 0, sizes, lines };
  }, NOTICE_ROOT);
  if (!m) return [{ kind: 'notice', target: 'お知らせが ない', detail: NOTICE_ROOT }];
  const out = await textIssues(page, NOTICE_ROOT);
  const add = (target: string, detail: string) => out.push({ kind: 'notice', target, detail });
  const font = vp.width >= 1280 ? 24 : 20;
  if (Math.abs(m.y - 24) > 4) add('上から 24', `top ${m.y.toFixed(0)}`);
  if (Math.abs(m.x - (vp.width - m.w) / 2) > 4) add('左右 まん中', `left ${m.x.toFixed(0)}`);
  if (m.w > vp.width - 48 + 0.5) add('はば', `${m.w.toFixed(0)}`);
  if (m.btnH < 47.5) add('ボタンの 高さ', `${m.btnH.toFixed(0)}`);
  if (!m.sizes.length || m.sizes.some((s) => Math.abs(s - font) > 0.6)) add('字の 大きさ', `${m.sizes.join(',')}（${font} の はず）`);
  if (m.lines > 2) add('行の 数', `${m.lines}`);
  return out;
}

async function openSeededList(page: Page, n: number): Promise<string[]> {
  const ids = await seedWorlds(page, n);
  await openList(page);
  expect((await startState(page)).worlds.length, '一覧に 出る 世界の 数').toBe(n);
  return ids;
}

async function openConfirm(page: Page, step: 1 | 2): Promise<void> {
  const ids = await openSeededList(page, 3);
  await tid(page, 'start-adult').click();
  await tid(page, `start-delete-${ids[0]}`).click();
  if (step === 2) await tid(page, 'start-confirm-yes').click();
  expect((await startState(page)).confirm).toBe(step);
}

/** 遊んでいる 画面（locked）か 案内画面に お知らせを 出す */
async function openNotice(page: Page, kind: 'fail' | 'space', locked: boolean): Promise<void> {
  await page.goto('/?seed=7');
  await page.waitForFunction(() => (window as any).__rikkun?.ready === true);
  await page.evaluate(
    async ({ kind, locked }) => {
      const h = (window as any).__rikkun;
      h.pause();
      h.achievements.mute(true);
      if (locked) h.lock.simulate(true);
      h.step(2);
      if (kind === 'fail') {
        h.save.fail(true);
        const sp = h.world.spawn();
        h.world.setBlock(Math.floor(sp.x) + 1, Math.floor(sp.y) + 6, Math.floor(sp.z) + 1, 'log');
        h.step(2);
        await h.save.now();
      } else {
        await h.save.freeSpace(10 * 1024 * 1024);
      }
      h.step(2);
    },
    { kind, locked },
  );
  await expect(page.locator(NOTICE_ROOT)).toBeVisible();
}

const listScreen = (id: string, n: number) => ({
  id,
  slow: true,
  layoutOnly: true, // 字の 大きさは §3.1（30・22・18 など）。色の 比と 字の 種類は extra で 見る
  roots: [LIST_ROOT],
  open: async (page: Page) => void (await openSeededList(page, n)),
  extra: (page: Page) => listIssues(page, n),
});

const noticeScreen = (id: string, kind: 'fail' | 'space', locked: boolean) => ({
  id,
  slow: true,
  layoutOnly: true,
  roots: [NOTICE_ROOT],
  open: (page: Page) => openNotice(page, kind, locked),
  extra: noticeIssues,
});

export const WORLD_SCREENS = [
  listScreen('start-list-1', 1),
  listScreen('start-list-3', 3),
  listScreen('start-list-50', 50),
  {
    ...listScreen('start-list-adult', 3),
    open: async (page: Page) => {
      await openSeededList(page, 3);
      await tid(page, 'start-adult').click();
      expect((await startState(page)).adult).toBe(true);
    },
  },
  ...([1, 2] as const).map((step) => ({
    id: `start-confirm-${step}`,
    slow: true,
    layoutOnly: true,
    roots: [CONFIRM_ROOT],
    open: (page: Page) => openConfirm(page, step),
    extra: confirmIssues,
  })),
  noticeScreen('save-notice-play-fail', 'fail', true),
  noticeScreen('save-notice-guide-fail', 'fail', false),
  noticeScreen('save-notice-play-space', 'space', true),
  noticeScreen('save-notice-guide-space', 'space', false),
];
