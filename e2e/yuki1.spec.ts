import { expect, test, type Page } from '@playwright/test';
import { installAimHelpers } from './helpers/aim';
import { KATANA_SET, holdItems, openBladeWorld, stage, toStance, waitReady } from './helpers/blade';
import { RAIJIN } from './helpers/legend';

/**
 * YUKI-1（docs/design/YUKI-1.md §6）PR1 の E2E: 氷の 壁が ゲーム（歩き・ブロック置き・刀などの 当たり・弓）に
 * つながって いること（AC7〜AC9 の つなぎ）。数・動き・くじは ユニット（src/yokai/ai/iceWall.test.ts ほか。#311）。
 * 窓口: `yokai.attackNow(id, move)`・`yokai.iceWalls()`・`yokai.hitIceWall(id, by)`（docs/tickets/YUKI-1-contract.md）。
 */

/** 5.5 なら 壁の まん中（出した 所から 1.5）が マスの まん中に 来る（きわに しない） */
const DIST = 5.5;

/** ゆきじじい（動かない）を プレイヤーの −x 側に 出して、+x（プレイヤーの 方）へ 壁を 1 まい 出させる */
async function newWall(page: Page, id: number) {
  return page.evaluate((id) => {
    const h = window.__rikkun as any;
    h.yokai.attackNow(id, 'wall');
    h.step(102); // 出る 30 ＋ 隙の 終わりまで
    const list = h.yokai.iceWalls() as any[];
    return list[0] as { id: number; hitsLeft: number; box: { min: any; max: any }; cells: { x: number; y: number; z: number }[] };
  }, id);
}

/** 肩の 線が 妖怪の まん中を 通るように (x, z) に 立って −x を 向く（弓と ねらう もの 用） */
async function face(page: Page, x: number, y: number, z: number) {
  await page.evaluate(
    ({ x, y, z }) => {
      const h = window.__rikkun as any;
      (window as any).__aim.standForS(x, z, 270, 0, y);
      h.input.releaseAll();
      h.step(2);
    },
    { x, y, z },
  );
}

test.describe('YUKI-1 ゆきじじいの 氷の 壁', () => {
  test.describe.configure({ timeout: 180_000 });

  test('通れない・置けない・すで 3 回と つるはし 1 回で われる・矢は 止まり 黒龍の 矢は とどく・刀は 1 回・ためわざは 1 回で われる・道具の へり方', async ({ page }) => {
    await openBladeWorld(page);
    await stage(page);
    await installAimHelpers(page);
    const base = await page.evaluate(
      ({ dist }) => {
        const h = window.__rikkun as any;
        const p = h.player.get().position;
        h.player.set({ position: p, yaw: 270 });
        const at = { x: p.x - dist, y: p.y, z: p.z };
        const id = h.yokai.spawn('yuki_jijii', at.x, at.y, at.z, { ai: false, yawDeg: 90 }) as number;
        h.step(5);
        return { id, at, y: p.y as number };
      },
      { dist: DIST },
    );
    const { at, y } = base;
    let id = base.id;
    const hpOf = () => page.evaluate((id) => (window.__rikkun as any).yokai.list().find((e: any) => e.id === id).hp as number, id);
    const walls = () => page.evaluate(() => (window.__rikkun as any).yokai.iceWalls() as { id: number; hitsLeft: number }[]);
    const full = await hpOf();

    const swing = () =>
      page.evaluate(() => {
        const h = window.__rikkun as any;
        h.input.press('primary');
        h.step(1);
        h.input.release('primary');
        h.step(35); // すでの パンチは 30 ステップ目に 当たる
      });
    /** 壁の 面の すぐ 手まえ（体の 中心が 0.6）で、ゆきじじいと 同じ 線に 立って −x を 向く（刀も とどく 近さ） */
    const near = () =>
      page.evaluate(
        ({ x, y, z }) => {
          const h = window.__rikkun as any;
          h.input.releaseAll();
          h.player.set({ position: { x, y, z }, velocity: { x: 0, y: 0, z: 0 }, yaw: 270, pitch: 0 });
          h.step(2);
        },
        { x: front + 0.6, y, z: at.z },
      );
    /** 対照: 壁が ない ときは、同じ 立ち位置の 1 振りで 体力が へる。たたくと 下がる ので、出し直して もとの 所に もどす */
    const control = async (label: string) => {
      expect(await walls(), `${label} の 対照は 壁なし`).toHaveLength(0);
      await near();
      await page.evaluate(() => (window.__rikkun as any).step(11));
      await swing();
      expect(await hpOf(), `対照: 壁が なければ ${label}は とどく`).toBeLessThan(full);
      id = await page.evaluate((at) => {
        const h = window.__rikkun as any;
        h.yokai.clear();
        const n = h.yokai.spawn('yuki_jijii', at.x, at.y, at.z, { ai: false, yawDeg: 90 }) as number;
        h.step(5);
        return n;
      }, at);
      expect(await hpOf()).toBe(full);
    };

    // 通れない
    let wall = await newWall(page, id);
    expect(wall, '壁が 出る').toBeDefined();
    const front = wall.box.max.x as number; // ゆきじじいは 動かさないので、次の 壁も 同じ 所に 出る
    const walked = await page.evaluate(() => {
      const h = window.__rikkun as any;
      h.input.press('moveForward'); // yaw 270 = −x
      h.step(75); // 壁まで 約 3 ブロック
      h.input.release('moveForward');
      h.step(5);
      return h.player.get().position.x as number;
    });
    // 通れない 所は 壁の マス（`iceWallAt`）か 見た目の 板（`box`）。どちらで 止めても よい
    const cellEdge = Math.max(...wall.cells.map((c) => c.x)) + 1;
    expect(walked, '壁の 手まえで 止まる').toBeGreaterThan(front + 0.25);
    expect(walked, '壁まで 歩いた').toBeLessThan(cellEdge + 0.35);

    // ブロックを 置けない（壁が 消えた あとは 同じ 操作で 置ける）
    const cell = wall.cells.find((c) => c.y === y && c.z === Math.floor(at.z))!;
    await holdItems(page, [{ item: 'dirt', count: 5 }]);
    const place = async () => {
      await page.evaluate(
        ({ cell, front, z }) => {
          const h = window.__rikkun as any;
          h.player.set({ position: { x: front + 2, y: cell.y, z }, velocity: { x: 0, y: 0, z: 0 } });
          h.step(1);
          (window as any).__aim.solve(cell.x, cell.y - 1, cell.z, 1);
          h.step(2);
          h.input.press('secondary');
          h.step(1);
          h.input.release('secondary');
          h.step(20);
        },
        { cell, front, z: at.z },
      );
      return page.evaluate(
        (c) => ({ block: (window.__rikkun as any).world.getBlock(c.x, c.y, c.z) as string, dirt: (window.__rikkun as any).inventory.count('dirt') as number }),
        cell,
      );
    };
    expect(await place(), '壁の マスには 置けない').toEqual({ block: 'air', dirt: 5 });

    // すで 3 回で われる。うしろの ゆきじじいは へらない
    await page.evaluate(() => (window.__rikkun as any).inventory.clear());
    await near();
    for (const left of [2, 1, 0]) {
      await swing();
      expect((await walls())[0]?.hitsLeft ?? 0, 'すでの 1 回').toBe(left);
    }
    expect(await walls()).toHaveLength(0);
    expect(await hpOf()).toBe(full);
    await holdItems(page, [{ item: 'dirt', count: 5 }]); // すでで たたく 前に 持ち物を 空に したので、持ち直す
    expect(await place(), '対照: 壁が なくなれば 置ける').toEqual({ block: 'dirt', dirt: 4 });
    await page.evaluate((c) => (window.__rikkun as any).world.setBlock(c.x, c.y, c.z, 'air'), cell);

    // AC45: 道具の へり方は、妖怪を 1 回 たたいた ときと 同じ（設定 `toolWear` の hit）。空振りは 0
    const wear = await page.evaluate(() => (window.__rikkun as any).settings.get('toolWear') as { pickaxe: { hit: number }; blade: { hit: number } });
    const left = () => page.evaluate(() => (window.__rikkun as any).inventory.durability(0).left as number);
    const missSwing = async () => {
      const before = await left();
      await page.evaluate(() => {
        const h = window.__rikkun as any;
        const p = h.player.get().position;
        h.player.set({ position: { x: p.x + 8, y: p.y, z: p.z }, yaw: 90 }); // 妖怪に とどかない 所まで はなれて、反対を 向く
        h.step(11);
      });
      await swing();
      expect(await left(), '空振りは へらない').toBe(before);
    };

    await page.evaluate(() => (window.__rikkun as any).inventory.clear());
    await control('すで');

    // つるはしは 1 回
    const next = async () => {
      await page.evaluate(() => (window.__rikkun as any).step(800)); // 前の わざと 壁が 終わる
      await page.evaluate(() => (window.__rikkun as any).inventory.clear());
      // プレイヤーを どけて から 壁を 出す（重なる 列は 出ない ため）
      await page.evaluate(({ x, y, z }) => (window.__rikkun as any).player.set({ position: { x, y, z }, velocity: { x: 0, y: 0, z: 0 } }), {
        x: at.x + DIST,
        y,
        z: at.z,
      });
      wall = await newWall(page, id);
      expect(wall).toBeDefined();
    };
    await next();
    await holdItems(page, [{ item: 'iron_pickaxe' }]);
    await near();
    await page.evaluate(() => (window.__rikkun as any).step(11));
    const pickBefore = await left();
    await swing();
    expect(await walls(), 'つるはし 1 回').toHaveLength(0);
    expect(await hpOf()).toBe(full);
    expect(pickBefore - (await left()), 'つるはし: 壁を わった 1 回').toBe(wear.pickaxe.hit);
    await missSwing();

    // ふつうの 矢は 壁で 止まる
    const shoot = (hold: number) =>
      page.evaluate((hold) => {
        const h = window.__rikkun as any;
        h.step(11);
        h.input.press('primary');
        h.step(hold);
        h.input.release('primary');
        h.step(40);
      }, hold);
    await next();
    await holdItems(page, [{ item: 'yumi' }, { item: 'ya', count: 5 }]);
    await face(page, front + 3, y, at.z);
    await shoot(45);
    expect((await walls())[0]?.hitsLeft, '矢は 1 回と 数える').toBe(2);
    expect(await hpOf(), 'うしろに とどかない').toBe(full);

    // 黒龍の 矢は とどく
    await holdItems(page, [{ item: 'kokuryu' }, { item: 'ya', count: 5 }]);
    // 黒龍の 矢は まっすぐ 飛ぶので、水平だと 高さ 2 の 壁の 上を こえる。下を 向いて 壁を つらぬかせる
    await page.evaluate(() => {
      const h = window.__rikkun as any;
      h.player.set({ position: h.player.get().position, yaw: 270, pitch: -15 });
    });
    await shoot(70);
    expect(await hpOf(), '黒龍の 矢は とどく').toBeLessThan(full);
    expect((await walls())[0]?.hitsLeft).toBe(1);

    // 刀の 1 振りは 1 回。うしろの ゆきじじいは へらない
    await holdItems(page, [{ item: 'katana' }]);
    await waitReady(page, KATANA_SET); // 絵の 読みこみは 壁を 出す 前に（壁は 時間で とける）
    await toStance(page, 'chudan');
    await missSwing();
    await page.evaluate(() => (window.__rikkun as any).step(800)); // 前の 壁が とける
    id = await page.evaluate((at) => {
      const h = window.__rikkun as any;
      h.yokai.clear(); // 矢で へった ので 出し直す
      return h.yokai.spawn('yuki_jijii', at.x, at.y, at.z, { ai: false, yawDeg: 90 }) as number;
    }, at);
    const wearBefore = await left();
    await control('刀');
    expect(wearBefore - (await left()), '刀: 妖怪に 1 回（壁と くらべる 数）').toBe(wear.blade.hit);
    await next();
    await holdItems(page, [{ item: 'katana' }]);
    await near();
    await page.evaluate(() => (window.__rikkun as any).step(11));
    const katanaBefore = await left();
    await swing();
    expect((await walls())[0]?.hitsLeft, '刀の 1 回').toBe(2);
    expect(await hpOf(), '刀は うしろに とどかない').toBe(full);
    expect(katanaBefore - (await left()), '刀: 壁に 1 回').toBe(wear.blade.hit);

    // ためわざ（雷神剣）は 1 回で われる。壁の すぐ 手まえの 床を ねらって ためて はなす。
    // 床に 手が とどく 近さだと 左クリックは「ほる」に なって ためが 始まらないので、とどかない 所から ねらう
    await page.evaluate((id) => (window.__rikkun as any).yokai.setHp(id, 999), id); // ためわざは うしろにも 当たる
    await holdItems(page, [{ item: RAIJIN }]);
    await waitReady(page, KATANA_SET); // 絵の 読みこみ前は ためが 始まらない
    await face(page, front + 7, y, at.z);
    await page.evaluate(
      ({ x, y, z }) => {
        (window as any).__aim.solve(Math.floor(x), y - 1, Math.floor(z), 1);
        (window.__rikkun as any).step(2);
      },
      { x: front + 0.5, y, z: at.z },
    );
    expect((await walls())[0]?.hitsLeft, 'ためる 前は 壁が のこって いる').toBe(2);
    const fired = await page.evaluate(() => {
      const h = window.__rikkun as any;
      h.input.press('primary');
      let ready = false;
      for (let i = 0; i < 150 && !ready; i++) {
        h.step(1);
        ready = !!h.legend.state().charge?.ready;
      }
      h.input.release('primary');
      h.step(60);
      return ready;
    });
    expect(fired, '雷神剣が たまる').toBe(true);
    expect(await walls(), 'ためわざ 1 回').toHaveLength(0);
  });
});
