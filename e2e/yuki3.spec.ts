import { expect, test } from '@playwright/test';
import { openBladeWorld, stage } from './helpers/blade';

/**
 * YUKI-1 PR3 の E2E（AC40 の 通し）: 手で 出した ペアの 2 人が それぞれ 攻撃し、雪じじいを たおすと 雪女が ひるみ、
 * 雪女も たおすと 実績「ゆきの ふたり」が 出る。出方・数は ユニット（src/yokai/ai/yukiSpawn.test.ts ほか）。
 * 窓口: `yokai.spawnPair(jijii, onna, opts)`（docs/tickets/YUKI-1-contract.md「PR3」）。
 */
test('YUKI-1 AC40: ペアが 攻撃して、たおすと ひるみ・実績', async ({ page }) => {
  test.setTimeout(180_000);
  await openBladeWorld(page);
  await stage(page);
  const r = await page.evaluate(() => {
    const h = window.__rikkun as any;
    const p = h.player.get().position;
    h.player.set({ position: p, velocity: { x: 0, y: 0, z: 0 }, yaw: 270, pitch: 0 }); // 270 = −x
    h.step(2);
    const ids = h.yokai.spawnPair({ x: p.x - 6, y: p.y, z: p.z }, { x: p.x - 6, y: p.y, z: p.z + 2.5 }, { aiJijii: false, aiOnna: false }) as { jijii: number; onna: number };
    h.step(5);
    h.yokai.attackNow(ids.jijii, 'snowball');
    h.yokai.attackNow(ids.onna, 'icicle');
    const state = (id: number) => (h.yokai.list() as any[]).find((e) => e.id === id)?.state as string | undefined;
    const both = [state(ids.jijii), state(ids.onna)];
    h.step(260);
    h.combat.setHp(20);
    const unlocked = () => !!(h.achievements.list() as any[]).find((a) => a.id === 'yuki.pair.1')?.unlocked;
    // たおすのは ゲームの 当たりと 同じ 口（体力を 1 に して から なぐる 所は ユニット・ほかの E2E が 見る）
    h.yokai.attackNow(ids.onna, 'breath');
    h.step(5);
    h.yokai.damage(ids.jijii, 9999, p);
    h.step(3);
    const flinched = state(ids.onna) !== 'attack';
    const before = unlocked();
    h.yokai.damage(ids.onna, 9999, p);
    h.step(130);
    return { both, flinched, before, after: unlocked() };
  });
  expect(r.both).toEqual(['attack', 'attack']);
  expect(r.flinched, '雪じじいが たおれると 雪女は 攻撃を やめる').toBe(true);
  expect(r.before).toBe(false);
  expect(r.after).toBe(true);
});
