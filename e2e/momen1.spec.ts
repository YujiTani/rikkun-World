import { expect, test, type Page } from '@playwright/test';
import { aimAtYokaiInWater } from './helpers/aim';
import { installArena } from './helpers/arena';

/**
 * MOMEN-1（docs/design/MOMEN-1.md §6）PR1 の E2E: AC16 の 通しだけ。
 * 数・動き・くじ・落とし物の 確かめは ユニット（src/yokai/ai/momen*.test.ts・src/content/yokai/ittan_momen.test.ts。#311）。
 * 窓口（新しい物は `yokai.soar(id)` だけ。docs/tickets/MOMEN-1-contract.md）。
 */

const FLOOR = 8;
/** 夜の 時刻（ステップ） */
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
    // 床の 高さに 置く。高い 所に 置くと 床を 敷く 間に 落ちて、落下ダメージで やられる（妖怪は やられた 人を 追わない）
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
      h.step(5);
      h.yokai.events();
    },
    { y: FLOOR, night: NIGHT },
  );
}

/** 子を まわる → 合図と影 → 突進 → 隙 まで 進めて、phase が upTo に なったら 止める。影が 出たら 横へ 歩く */
const advance = (page: Page, id: number, upTo: 'circle' | 'shadow' | 'recover') =>
  page.evaluate(
    ({ id, upTo }) => {
      const h = (window as any).__rikkun;
      const phases: string[] = [];
      let shadow = false;
      for (let i = 0; i < 1500; i++) {
        h.step(1);
        const s = h.yokai.soar(id);
        if (!s) break;
        if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
        if (s.shadow) shadow = true;
        if (upTo === 'circle' && s.phase === 'circle') break;
        if (upTo === 'shadow' && s.shadow && s.step >= 40) break;
        if (upTo === 'recover' && s.phase === 'recover') break;
        // 影が 出たら よこ（z の ほう）へ 歩く（子は プレイヤーの 東から 来る）
        if (upTo === 'recover' && s.shadow) {
          const p = h.player.get().position;
          h.player.set({ position: { x: p.x, y: p.y, z: p.z + 4 / 60 }, velocity: { x: 0, y: 0, z: 0 } });
        }
      }
      return { phases, shadow };
    },
    { id, upTo },
  );

/** 立って いる 所（足場の 上）から 子の 方へ 向く（体は 動かさない。空中に 置くと パンチの 前に 落ちる） */
const aimFromStep = (page: Page, id: number) =>
  page.evaluate((id) => {
    const h = (window as any).__rikkun;
    const p = h.player.get().position;
    for (let pitch = 0; pitch <= 60; pitch += 2) {
      h.player.set({ position: p, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch });
      h.step(1);
      const rad = (pitch * Math.PI) / 180;
      if (h.yokai.raycast(h.camera.get().eye, { x: Math.cos(rad), y: Math.sin(rad), z: 0 }, 4.5)?.id === id) return true;
    }
    return false;
  }, id);

test.describe('MOMEN-1 いったんもめん（ひる）', () => {
  test.setTimeout(120_000);
  test('昼: ひくい 所に いて おそわない。たたいても 体力は へらず はなれる', async ({ page }) => {
    await open(page);
    const id = (await page.evaluate((y) => {
      const h = (window as any).__rikkun;
      h.time.set(1000);
      // プレイヤーの 足もとだけ 1 段 高くする。地面からの パンチは 足 ＋3.3 までで、ゆれ（高さ 3.5）の 子に 空振りする
      (window as any).__arena.floor(22, 22, 25, 27, { y: y + 1 });
      h.player.set({ position: { x: 24.5, y: y + 2, z: 24.5 }, velocity: { x: 0, y: 0, z: 0 } });
      return h.yokai.spawn('ittan_momen', 26.5, y + 1 + 3, 24.5, { ai: true, yawDeg: 270 });
    }, FLOOR)) as number;

    expect(await page.evaluate(() => (window as any).__rikkun.time.get().phase)).toBe('day');

    const watched = await page.evaluate(({ id, ground }) => {
      const h = (window as any).__rikkun;
      const attacks: string[] = [];
      for (let i = 0; i < 900; i++) {
        h.step(1);
        const phase = h.yokai.soar(id)?.phase;
        if (phase === 'windup' || phase === 'dive') attacks.push(phase);
      }
      const e = h.yokai.list().find((y: any) => y.id === id);
      return { attacks: attacks.length, playerHp: h.combat.get().hp, height: e?.position.y - ground };
    }, { id, ground: FLOOR + 1 });
    expect(watched.attacks, '攻撃を 始めない').toBe(0);
    expect(watched.playerHp).toBe(20);
    expect(Math.abs(watched.height - 3), '高さ 3').toBeLessThanOrEqual(0.5);
    await page.screenshot({ path: 'test-shots/momen1-day.png' });

    expect(await aimFromStep(page, id), 'ねらいの 線が 当たる').toBe(true);
    const hit = await page.evaluate((id) => {
      const h = (window as any).__rikkun;
      const info = () => h.yokai.list().find((y: any) => y.id === id);
      const before = { hp: info().hp, position: { ...info().position } };
      h.input.press('primary');
      h.step(1);
      h.input.release('primary');
      h.step(240);
      const after = info();
      const moved = after && Math.hypot(after.position.x - before.position.x, after.position.z - before.position.z);
      return { beforeHp: before.hp, hp: after?.hp, moved };
    }, id);
    expect(hit.hp, '体力は へらない').toBe(hit.beforeHp);
    expect(hit.moved, '5 ブロック はなれる').toBeGreaterThan(3.5);
  });
});

test.describe('MOMEN-1 いったんもめん（よる）', () => {
  test.setTimeout(120_000);
  test('AC16: 通し まわる → 合図と影 → 突進 → 隙。隙で たおすと メダルが 取れる', async ({ page }) => {
    await open(page);
    const id = (await page.evaluate((y) => {
      const h = (window as any).__rikkun;
      return h.yokai.spawn('ittan_momen', 34.5, y + 1 + 8, 24.5, { ai: true, yawDeg: 270 });
    }, FLOOR)) as number;

    const circle = await advance(page, id, 'circle');
    expect(circle.phases, 'まわる').toContain('circle');
    await page.screenshot({ path: 'test-shots/momen1-circle.png' });

    const windup = await advance(page, id, 'shadow');
    expect(windup.phases).toContain('windup');
    expect(windup.shadow, '地面の 影が 出る').toBe(true);
    await page.screenshot({ path: 'test-shots/momen1-windup.png' });

    const dive = await advance(page, id, 'recover');
    expect(dive.phases).toEqual(expect.arrayContaining(['dive', 'overshoot', 'recover']));
    await page.screenshot({ path: 'test-shots/momen1-recover.png' });
    const before = await page.evaluate((id) => {
      const h = (window as any).__rikkun;
      h.yokai.setHp(id, 0.5); // 1 回で たおれる
      h.yokai.events();
      return {
        hp: h.combat.get().hp,
        unlocked: h.achievements.list().find((a: any) => a.id === 'defeat.ittan_momen.1')?.unlocked,
      };
    }, id);
    expect(before.hp, '歩いて よけた').toBe(20);
    expect(before.unlocked, 'たおす 前は 未解除').toBe(false);

    // すでの パンチは 30 ステップ目に 当たる（35 ステップ 進める）。隙の 子は ふらふら ゆれる ので、外れたら 1 回だけ ねらいなおす
    let after = { phase: '', defeats: 0 };
    for (let t = 0; t < 2 && after.defeats === 0; t++) {
      expect(await aimAtYokaiInWater(page, id), 'ねらいの 線が 当たる').toBe(true);
      after = await page.evaluate((id) => {
        const h = (window as any).__rikkun;
        h.input.press('primary');
        let phase = '';
        let defeats = 0;
        for (let i = 0; i < 35 && defeats === 0; i++) {
          phase = h.yokai.soar(id)?.phase ?? '';
          h.step(1);
          if (i === 0) h.input.release('primary');
          defeats = h.yokai.events().filter((e: any) => e.type === 'defeat' && e.kind === 'ittan_momen').length;
        }
        return { phase, defeats };
      }, id);
    }
    const unlocked = await page.evaluate(() => {
      const h = (window as any).__rikkun;
      h.step(60);
      h.achievements.flush();
      return h.achievements.list().find((a: any) => a.id === 'defeat.ittan_momen.1')?.unlocked;
    });
    expect(after.phase, '隙の あいだに たたく').toBe('recover');
    expect(after.defeats).toBe(1);
    expect(unlocked, 'たおした 後は メダルが 解除').toBe(true);
  });
});
