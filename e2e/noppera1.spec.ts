import { expect, test, type Page } from '@playwright/test';
import { aimAtYokaiInWater } from './helpers/aim';
import { installArena } from './helpers/arena';

/**
 * NOPPERA-1（docs/design/NOPPERA-1.md §6）の E2E: AC29（PR1）と AC30（PR2）の 通し 2 本だけ。
 * 数・動き・くじ・落とし物の 確かめは ユニット（src/yokai/ai/noppera*.test.ts・src/content/yokai/noppera.test.ts。#311）。
 * 窓口（新しい物は `yokai.circle(id)` だけ。docs/tickets/NOPPERA-1-contract.md）。
 */

const FLOOR = 8;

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
    // 床の 高さに 置く。高い 所に 置くと 床を 敷く 間に 落ちて、落下ダメージで やられる（妖怪は やられた 人を 追わない）
    h.player.set({ position: { x: 24.5, y: y + 1, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
  }, FLOOR);
  await installArena(page);
  await page.evaluate((y) => {
    const h = (window as any).__rikkun;
    (window as any).__arena.floor(4, 4, 44, 44, { y });
    h.player.set({ position: { x: 24.5, y: y + 1, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
    h.inventory.clear();
    h.armor.set(null, null, null, null);
    h.time.set(0);
    h.combat.setHp(20);
    h.step(5);
    h.yokai.events();
  }, FLOOR);
}

test.describe('NOPPERA-1 つるつるこぞう', () => {
  test.setTimeout(120_000);
  test('AC29: 通し まわる → 合図 → 攻撃 → 隙。隙の あいだに たたいて たおすと わらじが 出て メダルが 取れる', async ({ page }) => {
    await open(page);
    const r = await page.evaluate((y) => {
      const h = (window as any).__rikkun;
      const id = h.yokai.spawn('noppera_tsurutsuru', 34.5, y + 1, 24.5, { ai: true, yawDeg: 270 }) as number;
      const info = () => h.yokai.list().find((e: any) => e.id === id);
      const phases: string[] = [];
      // 攻撃が 当たりを 見た あと（隙）まで 進める
      for (let i = 0; i < 1200; i++) {
        h.step(1);
        const phase = h.yokai.circle(id)?.phase;
        if (info().state !== 'attack' && phase && phases[phases.length - 1] !== phase) phases.push(phase);
        if (info().state === 'attack' && info().attackTick >= 60) break;
      }
      const events = h.yokai.events();
      h.yokai.setHp(id, 0.5); // 1 回で たおれる
      return {
        id,
        phases,
        state: info().state,
        attackHit: events.filter((e: any) => e.type === 'attackHit').length,
        unlocked: h.achievements.list().find((a: any) => a.id === 'defeat.noppera_tsurutsuru.1')?.unlocked,
      };
    }, FLOOR);
    expect(r.phases, 'まわる を 通る').toContain('circle');
    expect(r.state, '隙の 中（攻撃の つづき）').toBe('attack');
    expect(r.attackHit).toBe(1);

    expect(await aimAtYokaiInWater(page, r.id), 'ねらいの 線が 当たる').toBe(true);
    const after = await page.evaluate(() => {
      const h = (window as any).__rikkun;
      h.input.press('primary');
      h.step(1);
      h.input.release('primary');
      h.step(35); // すでの パンチは 30 ステップ目に 当たる
      const onGround = h.drops.list().filter((d: any) => d.item === 'waraji').length;
      const events = h.yokai.events();
      h.step(60);
      h.achievements.flush();
      return {
        defeats: events.filter((e: any) => e.type === 'defeat').length,
        drop: events.filter((e: any) => e.type === 'drop' && e.item === 'waraji').length,
        onGround,
        unlocked: h.achievements.list().find((a: any) => a.id === 'defeat.noppera_tsurutsuru.1')?.unlocked,
      };
    });
    expect(after.defeats).toBe(1);
    expect(after.drop, 'わらじの ドロップ').toBe(1);
    expect(after.onGround, 'わらじが 地面に 出る').toBe(1);
    expect(r.unlocked, 'たおす 前は 未解除').toBe(false);
    expect(after.unlocked, 'たおした 後は メダルが 解除').toBe(true);
  });
});

test.describe('NOPPERA-1 はやてわらじ', () => {
  test.setTimeout(120_000);
  test('AC30: 通し はいて 前へ 歩くと、60 ステップで 進む 距離が ふつうの 1.1 倍 以上に なり、速さの アイコンが 出る', async ({ page }) => {
    await open(page);
    const walk = (legs: string | null) =>
      page.evaluate(
        ({ y, legs }) => {
          const h = (window as any).__rikkun;
          h.input.releaseAll();
          h.armor.set(null, null, null, legs);
          h.player.set({ position: { x: 24.5, y: y + 1, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
          h.step(20);
          const a = { ...h.player.get().position };
          h.input.press('moveForward');
          h.step(60);
          const b = h.player.get().position;
          h.input.release('moveForward');
          return Math.hypot(b.x - a.x, b.z - a.z);
        },
        { y: FLOOR, legs },
      );
    const plain = await walk(null);
    await expect(page.locator('[data-buff="speed"]')).toHaveCount(0);
    const fast = await walk('hayate_waraji');
    expect(plain, 'ふつうに 歩けて いる').toBeGreaterThan(3);
    expect(fast / plain).toBeGreaterThanOrEqual(1.1);
    await expect(page.locator('[data-buff="speed"]')).toHaveCount(1);
  });
});
