import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { installAimHelpers, standOnGround } from './helpers/aim';
import { installArena } from './helpers/arena';
import { toStance } from './helpers/blade';
import { aimGroundAhead, chargeUntilReady, legendWorld, releaseAndStep } from './helpers/legend';
import { expectThunderHook } from './helpers/thunder';
import { waitSpritesReady } from './helpers/char';
import { findLand, openBooting } from './helpers/stream';
import { wide } from './helpers/fine';
import { checkLayout } from './helpers/layoutRules';
import { checkColors, checkComponents, checkContrast, checkFontSizes, snapshotUi } from './helpers/uiRules';
import { findUnrubiedKanji } from '../src/ui/text';
import { openLive3 } from './helpers/live3';
import { makeSavedWorld, openMenu as openStartMenu, pressDigits, startState, tid as startTid, toNewScreen, typeName } from './helpers/start';
import { KANA_BUTTON, LONG_NAME, WORLD_SCREENS, newScreenIssues, newScreenPanelH } from './helpers/worldUi';
import { TID as HOUSE_TID, houseUiIssues, openMenuScreen } from './helpers/house';
import { EDITOR_GATE, editorGateIssues, editorUiIssues, openEditorScreen } from './helpers/houseEditor';
import { RECIPE_GATE, openRecipeScreen, recipeGateIssues } from './helpers/houseRecipe';
import { craftHouseIssues, openCraftHouse, openDuoCraftHouse } from './helpers/houseCraft';
import { NAME_BAND_ROOTS, RENAME_LIST_ROOTS, RENAME_NAME_ROOTS, openRenameScreen } from './helpers/houseBuilt';
import { duoInvIssues, duoInvStationIssues, openDuoInv } from './helpers/duoInv';
import { duoParryEdgeIssues, openDuoParryEdge } from './helpers/duoParry';
import { duoGashaHpIssues, openDuoGashaHp } from './helpers/duoGasha';
import { duoFlashIssues, openDuoFlash } from './helpers/duoFlash';
import { duoAnimalHudIssues, duoCoopIssues, openDuoAnimalHud, openDuoCoop } from './helpers/duoCoop';
import { duoAimHudIssues, openDuoAimHud } from './helpers/duoAim';
import { duoHalvesIssues, openDuoHalfAll, openDuoHalfDown } from './helpers/duoHalves';
import { duoHouseBubbleIssues, duoWaitP1Issues, openDuoHouseBubble, openDuoWaitP1 } from './helpers/duoModal';
import { duoFarmIssues, openDuoFarm } from './helpers/duoFarm';
import { duoArrowPanelIssues, duoBandIssues, duoHudIssues, duoPadLostIssues, duoUsePadIssues, duoViewIssues, openDuoArrowPanel, openDuoBand, openDuoHud, openDuoUsePad, openDuoPadLost, openDuoSplit } from './helpers/duoUi';
import { PICK_ROOTS, SITE_NEED_ROOTS, SKY_CONFIRM_ROOTS, SKY_ROOTS, openSiteScreen, siteNeedIssues } from './helpers/houseSite';
import { duoGadgetNoteIssues, duoSleepAskIssues, openDuoGadgetNote, openDuoSleepAsk } from './helpers/duoGadget';

/**
 * UI 検査ゲート（`npm run check:ui`）。
 *
 * ぜんぶの画面を 3 つの大きさで開き、DOM で しらべる:
 * - くずれ（e2e/helpers/layoutRules.ts）: はみ出し・重なり・字の切れ・ボタンの字の折り返し・押せる大きさ
 * - きまり（e2e/helpers/uiRules.ts）: 色・字の大きさ・コントラスト・部品の形（1280×800 だけ。きまりの数は この大きさで決めてある）
 * - 見つけた くずれが `e2e/ui-gate/known.json`（今わかっている くずれ の表）に なければ 落ちる。
 * - 表にあって もう出なくなった物は、表から消すように 書き出す（落とさない）。
 * - 画面ごとのスクショと結果の表を `ui-gate-report/` に書く（ui-reviewer と PR 用）。
 *
 * 画面を足したら SCREENS に 1 行足す。くずれを直したら known.json から消す。
 */

const SIZES = [
  { w: 1280, h: 800 },
  { w: 1440, h: 900 },
  { w: 1024, h: 700 },
] as const;

const OUT = 'ui-gate-report';
const KNOWN_FILE = 'e2e/ui-gate/known.json';

interface Screen {
  /** 画面の名前（ファイル名にもなる） */
  id: string;
  /** しらべる範囲（CSS セレクタ） */
  roots: string[];
  /** true なら 画面を 出すまでに 時間が かかる（家を 何けんも 建てる など）。テストの 時間切れを 240 秒に する */
  slow?: boolean;
  /** true なら くずれ（はみ出し・重なり）だけ しらべる（色・字の きまりは ほかの画面で見ている） */
  layoutOnly?: boolean;
  /** この data-testid の ボタンは 部品の きまりの 高さ（56px）を 見ない。仕様で 低くてよい物だけ。高さは extra で 見る */
  lowButtons?: RegExp;
  /** true なら 大きさを かえるときに ステップを 進めない（見た目を 落雷の F に 止めて 3 つの 大きさで 撮る。ART-PIPE-1 AC7） */
  freeze?: boolean;
  /** ゲームを開いたあと、この画面を出す */
  open(page: Page): Promise<void>;
  /** 大きさごとに 呼ぶ、画面だけの 追加の 検査（HOUSE-1A AC35 の 字 24px・押せる物 48px など）。見つけた くずれを 返す */
  extra?(page: Page): Promise<Issue[]>;
}

/** いちばん多いとき用: もちものを ほぼ いっぱいにする */
const fillInventory = () => {
  const h = window.__rikkun! as any;
  h.inventory.clear();
  const items: [string, number][] = [
    ['dirt', 64], ['stone', 64], ['log', 64], ['planks', 64], ['coal_ore', 12], ['iron_ore', 9], ['iron_ingot', 6], ['paper', 4],
    ['string', 5], ['cloth', 3], ['clay', 8], ['oil', 2], ['crystal', 2], ['furnace', 1], ['tansu', 2], ['wood_pickaxe', 1],
    ['katana', 1], ['yumi', 1], ['ya', 64], ['torch', 10], ['yokai_orb', 1], ['kabuto', 1], ['yoroi', 1], ['kote', 1],
    ['suneate', 1], ['lantern', 3], ['kite', 1], ['futon', 1], ['omamori', 1], ['waraji', 1], ['haniwa', 1],
    ['seed_onion', 9], ['seed_tomato', 9], ['seed_pumpkin', 9], ['seed_eggplant', 9], ['onion', 9], ['tomato', 9],
    ['pumpkin', 9], ['eggplant', 9], ['kuwa', 1], ['watering_can', 1], ['long_watering_can', 1],
  ];
  for (const [item, n] of items) {
    try {
      h.inventory.add(item, n);
    } catch {
      // ない アイテムは とばす
    }
  }
  h.step(2);
};

const toggleInventory = () => {
  const h = window.__rikkun! as any;
  h.input.press('toggleInventory');
  h.input.release('toggleInventory');
  h.step(3);
};

async function boot(page: Page, locked: boolean, query = '?nosave=1'): Promise<void> {
  await page.goto('/' + query);
  await page.waitForFunction(() => window.__rikkun?.ready === true);
  await page.evaluate((locked) => {
    const h = window.__rikkun! as any;
    h.pause();
    h.achievements.mute(true);
    if (locked) h.lock.simulate(true);
    h.step(2);
  }, locked);
}

// BOOK-1: 案内画面 ＋ 本の 4 画面（① もくじ・② そだてる〔12 こ〕・③ 一番長い説明・③ 画面の絵が要る項目）。docs/design/BOOK-1.md AC16
const guideHome: Screen = {
  id: 'guide',
  roots: ['.play-overlay'],
  open: async (page) => {
    await boot(page, false);
    await page.evaluate(() => (window.__rikkun! as any).step(2));
  },
};

const bookPage = (id: string, target: string): Screen => ({
  id,
  roots: ['.play-overlay', '[data-book]'],
  open: async (page) => {
    await boot(page, false);
    await page.evaluate((target) => {
      const h = window.__rikkun! as any;
      h.lock.book(target);
      let n = 0;
      while (h.lock.get().bookAnim !== 'none' && n++ < 1200) h.step(1);
      h.step(2);
    }, target);
  },
});

/** 風神剣を ホットバーの 1 つ目に 持たせ、アイコンが 出きる（12 ステップ）まで 進める */
async function openFujinHud(page: Page): Promise<void> {
  await boot(page, true);
  await page.evaluate(fillInventory);
  await page.evaluate(() => {
    const h = window.__rikkun! as any;
    h.inventory.setSlot(0, { item: 'fujin_ken', count: 1 });
    h.inventory.select(0);
    h.step(20);
  });
}

const SCREENS: Screen[] = [
  guideHome,
  bookPage('book-toc', 'toc'),
  bookPage('book-chapter-grow', 'grow'),
  bookPage('book-item-seeds', 'grow-seeds'),
  bookPage('book-item-bag', 'dig-bag'),
  {
    id: 'hud',
    roots: ['#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
    },
  },
  {
    // WEAPON-8 AC17: 風神剣を 持った HUD（速さの アイコンの 板が 体力の かたまりの 上・左はし）
    id: 'hud-fujin',
    roots: ['#hud'],
    layoutOnly: true, // 重なり・はみ出しだけ（色・字の 既知の くずれ #57 は 'hud' で 見ている。板の 色は 下の 報告）
    open: openFujinHud,
  },
  {
    id: 'inventory',
    roots: ['#inventory-screen', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(toggleInventory);
    },
  },
  {
    id: 'craft-detail',
    roots: ['#inventory-screen', '#tooltip', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        const t = h.craft.ui().tiles ?? [];
        h.craft.hover((t.find((x: any) => x.craftable) ?? t[0])?.id ?? null);
        h.step(3);
      });
    },
  },
  {
    // HOUSE-2C AC20（仕様 3.4 版 §3.5）: レシピを ぜんぶ おぼえ・材料を ぜんぶ 1 こ 以上（カードが ぜんぶ 出る）で 案の ある カード（えんとつ）を えらんだ 形。
    // 一覧は 7 段の 高さで 中だけ スクロール・画面ぜんたいは ちぢまない・案の ボタン 3 つは 1 行で せつめいの 中（検査は e2e/helpers/houseCraft.ts の craftHouseIssues）
    id: 'craft-house',
    roots: ['#inventory-screen', '#tooltip', '#hud'],
    open: openCraftHouse,
    extra: (page) => craftHouseIssues(page, false),
  },
  {
    // RARITY-7 AC16: 7 段目（★7・いちばん長いことば・いちばん長い名前）の物を、ホットバー・つくる画面・ツールチップに出す
    id: 'rarity-7',
    roots: ['#inventory-screen', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        const all: Record<string, string> = {};
        for (const it of ['katana', 'crystal_katana', 'wood_pickaxe', 'dirt', 'stone', 'log', 'yumi', 'ya', 'kabuto', 'yoroi']) all[it] = 'legendary';
        h.settings.set('itemRarity', all);
        h.inventory.add('crystal_katana', 1);
        h.step(2);
      });
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.craft.hover('katana');
        h.step(3);
      });
    },
  },
  {
    // RARITY-7 AC16: 7 段目の ツールチップ（本物のマウスで合わせる。ほかの画面の上に出るのは ふつう）
    id: 'rarity-7-tooltip',
    roots: ['#tooltip'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        const all: Record<string, string> = {};
        for (const it of ['katana', 'crystal_katana', 'wood_pickaxe', 'dirt', 'stone', 'log', 'yumi', 'ya', 'kabuto', 'yoroi']) all[it] = 'legendary';
        h.settings.set('itemRarity', all);
        h.inventory.add('crystal_katana', 1);
        h.step(2);
      });
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.craft.hover('katana');
        h.step(3);
      });
      // 本物のマウスで合わせる（ツールチップが マウスの近くに出る）
      await page.locator('#inventory-screen .slot[data-item="katana"]').first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  },
  {
    // RARITY-7 AC16: 7 段目の おいわいの横断幕（名前 ＋ ★7）
    id: 'rarity-7-banner',
    roots: ['.cel-banner-wrap'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.settings.set('itemRarity', { wood_pickaxe: 'legendary' });
        h.inventory.clear();
        h.inventory.add('log', 6);
        h.step(2);
      });
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.craft.tileClick('wood_pickaxe');
        h.craft.tileClick('wood_pickaxe');
        h.step(40);
      });
    },
  },
  {
    id: 'achievements',
    roots: ['#inventory-screen', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.achievements.tab('achievements');
        h.step(3);
      });
    },
  },
  {
    id: 'tansu',
    roots: ['#inventory-screen', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        const p = h.player.get().position;
        const x = Math.floor(p.x) + 2;
        const y = Math.floor(p.y);
        const z = Math.floor(p.z);
        h.world.setBlock(x, y, z, 'tansu');
        for (let i = 0; i < 27; i++) h.storage.set(x, y, z, i, { item: i % 2 ? 'long_watering_can' : 'seed_eggplant', count: i % 2 ? 1 : 64 });
        h.storage.open(x, y, z);
        h.step(3);
      });
    },
  },
  {
    id: 'log',
    roots: ['#inventory-screen', '#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(fillInventory);
      await page.evaluate(toggleInventory);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.log.open();
        h.step(3);
      });
    },
  },
  {
    id: 'congrats',
    roots: ['.cel-toast'], // WEAPON-7 O8: 実績の おしらせは 上の 帯（クラス名は 仮。開発が 決めたら ここだけ 直す）
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.achievements.record('level', 5);
        h.step(2);
        h.achievements.flush();
        h.step(70);
      });
    },
  },
  {
    id: 'death',
    roots: ['#death-screen'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.combat.damage(20);
        h.step(90);
      });
    },
  },
];

/**
 * BAL-G（#115）AC19: 二つ名の妖怪（たいしょう・ヌシ × 色の段階 1〜3）・登場のおしらせ・おのの絵と手に持つ形。
 * 窓口は e2e/bal-g.spec.ts の注と同じ（まだ無いので、実装までは赤）。段階は M 1 / 1.5 / 2.25 で決まる。
 */
const NICK_M = { 1: 1, 2: 1.5, 3: 2.25 } as const;
const openNick = (title: 'taisho' | 'nushi', stage: 1 | 2 | 3, announce: boolean): Screen['open'] => async (page) => {
  await boot(page, true);
  await page.evaluate(
    ({ title, m, announce }) => {
      const h = window.__rikkun! as any;
      const p = h.player.get().position;
      const x = Math.floor(p.x);
      const y = Math.floor(p.y);
      const z = Math.floor(p.z);
      h.world.fill(x, y - 1, z - 5, x + 9, y - 1, z + 5, 'stone');
      h.world.fill(x, y, z - 5, x + 9, y + 10, z + 5, 'air');
      h.settings.set('yokaiAutoSpawn', false);
      h.yokai.clear();
      h.player.set({ position: { x: x + 0.5, y, z: z + 0.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
      h.time.set(20000);
      h.yokai.spawn('karakasa', x + 5.5, y, z + 3.6, { ai: false, yawDeg: 300, title, m });
      h.step(announce ? 20 : 8);
    },
    { title, m: NICK_M[stage], announce },
  );
};
const BAL_SCREENS: Screen[] = [
  ...(['taisho', 'nushi'] as const).flatMap((t) => [
    { id: `nick-announce-${t}`, roots: ['#title-announce', '#hud'], open: openNick(t, 1, true) },
    ...([1, 2, 3] as const).map((st) => ({ id: `nick-${t}-stage${st}`, roots: ['#hud'], open: openNick(t, st, false) })),
  ]),
  {
    id: 'axes',
    roots: ['#hud'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.inventory.clear();
        for (const a of ['wood_axe', 'stone_axe', 'iron_axe', 'wood_pickaxe', 'kuwa']) h.inventory.add(a, 1);
        h.inventory.select?.(0);
        h.step(5);
      });
    },
  },
];
SCREENS.push(...BAL_SCREENS);

/** MOMEN-1 AC74: 昼の 一反木綿の ハート 3 つ・たこの ふきだし・右クリックの ヒント（1 人・2 人プレイ） */
async function openMomenHint(page: Page, duo: boolean): Promise<void> {
  await boot(page, true, duo ? '?nosave=1&duo=dev' : '?nosave=1');
  await standOnGround(page, 100.5, 100.5, { yaw: 90 });
  await page.evaluate((duo) => {
    const h = (window as any).__rikkun;
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('yokaiWander', false);
    h.yokai.clear();
    h.time.set(1000);
    const p = h.player.get().position;
    h.world.fill(Math.floor(p.x) - 8, Math.floor(p.y), Math.floor(p.z) - 8, Math.floor(p.x) + 12, Math.floor(p.y) + 30, Math.floor(p.z) + 8, 'air');
    h.inventory.clear();
    h.inventory.setSlot(0, { item: 'kite', count: 1 });
    h.inventory.select(0);
    if (duo) {
      h.duo.join();
      h.step(10);
      h.duo.give(2, 'kite', 1, 0);
    }
    h.step(5);
    h.yokai.spawn('ittan_momen', p.x + 6, p.y + 3, p.z, { ai: true, yawDeg: 270 });
    h.step(2);
    // すこし あげて おろす（ハートと ふきだしが いっしょに 出る）
    const press = () => {
      h.input.press('secondary');
      h.step(1);
      h.input.release('secondary');
    };
    press();
    h.step(100);
    press();
    h.step(240);
  }, duo);
  await expect(page.locator('[data-testid="momen-marks-p1"] [data-testid="momen-bubble"]')).toBeVisible();
  await expect(page.locator('[data-testid="momen-hearts"]')).toBeVisible();
}
SCREENS.push(
  { id: 'momen-hint', roots: ['[data-testid="momen-marks-p1"]', '#action-hint', '#hotbar'], layoutOnly: true, open: (page) => openMomenHint(page, false) },
  { id: 'momen-hint-duo', roots: ['[data-testid="momen-marks-p1"]', '[data-testid="momen-marks-p2"]', '#hotbar', '#hotbar-p2'], layoutOnly: true, open: (page) => openMomenHint(page, true) },
);


/**
 * YUKI-1 AC42: 雪の 2 人の 長い 名前が ならぶ・おそいの アイコンで バフの 板が いっぱい・こおった 霜（1 人・2 人プレイ）。
 * 手で 出した ゆきおんなの わざを 本当に 当てて 状態を 作る
 */
async function yukiStage(page: Page): Promise<void> {
  await boot(page, true);
  await page.evaluate(() => {
    const h = window.__rikkun! as any;
    const p = h.player.get().position;
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    h.world.fill(x - 2, y - 1, z - 5, x + 9, y - 1, z + 5, 'stone');
    h.world.fill(x - 2, y, z - 5, x + 9, y + 10, z + 5, 'air');
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('animalAutoSpawn', false);
    h.yokai.clear();
    h.player.set({ position: { x: x + 0.5, y, z: z + 0.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
    h.time.set(20000);
  });
}
const yukiAttack = (move: 'breath' | 'freeze') => async (page: Page): Promise<void> => {
  await yukiStage(page);
  const ok = await page.evaluate((move) => {
    const h = window.__rikkun! as any;
    h.inventory.clear();
    h.inventory.setSlot(0, { item: 'tenshi_yumi', count: 1 }); // 足の わらじと 合わせて 板が いちばん 多い
    h.inventory.select(0);
    h.armor.set(null, null, null, 'waraji');
    const p = h.player.get().position;
    const id = h.yokai.spawn('yuki_onna', p.x + 2.5, p.y, p.z, { ai: false, yawDeg: 270 });
    h.step(20);
    h.yokai.attackNow(id, move);
    const done = () => (move === 'breath' ? h.combat.state().chill.slow > 0 : h.combat.state().chill.frozen > 0);
    for (let i = 0; i < 120 && !done(); i++) h.step(1);
    h.step(move === 'breath' ? 20 : 4);
    return done();
  }, move);
  expect(ok, move === 'breath' ? 'おそくなった' : 'こおった').toBe(true);
};
SCREENS.push(
  // layoutOnly: 重なり・はみ出しだけ（色・字の きまりは 今の HUD の 場面で 見て いる）
  {
    id: 'yuki-nameplate',
    roots: ['#hud'],
    layoutOnly: true,
    open: async (page) => {
      await yukiStage(page);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        const p = h.player.get().position;
        h.yokai.spawn('yuki_onna', p.x + 5, p.y, p.z + 1.2, { ai: false, yawDeg: 270, title: 'taisho', m: 1 });
        h.yokai.spawn('yuki_jijii', p.x + 5, p.y, p.z - 1.2, { ai: false, yawDeg: 270, title: 'oyabun', m: 1 });
        h.step(20);
      });
    },
  },
  { id: 'yuki-slow', roots: ['#hud'], layoutOnly: true, freeze: true, open: yukiAttack('breath') },
  { id: 'yuki-frost', roots: ['#hud'], layoutOnly: true, freeze: true, open: yukiAttack('freeze') },
);
// 2 人プレイ: 2 人とも こおった とき。霜は それぞれの 半分の 中だけ
SCREENS.push({
  id: 'duo-yuki-frost',
  roots: ['#hud'],
  layoutOnly: true,
  freeze: true,
  open: async (page) => {
    await openDuoHalfAll(page);
    const frozen = await page.evaluate(() => {
      const h = window.__rikkun! as any;
      h.yokai.clear();
      for (const who of [1, 2] as const) {
        const p = h.duo.pos(who);
        h.world.fill(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z), Math.floor(p.x) + 3, Math.floor(p.y) - 1, Math.floor(p.z), 'stone');
        h.world.fill(Math.floor(p.x) + 1, Math.floor(p.y), Math.floor(p.z), Math.floor(p.x) + 3, Math.floor(p.y) + 3, Math.floor(p.z), 'air');
        const id = h.yokai.spawn('yuki_onna', p.x + 1.8, p.y, p.z, { ai: false, yawDeg: 270 });
        h.yokai.attackNow(id, 'freeze');
      }
      for (let i = 0; i < 100; i++) h.step(1);
      return [1, 2].map((who) => !(document.querySelector(`[data-testid="duo-frost-edge-p${who}"]`) as HTMLElement | null)?.hidden);
    });
    expect(frozen, '2 人とも こおった').toEqual([true, true]);
  },
  extra: (page) =>
    page.evaluate(() => {
      const mid = Math.floor(innerWidth / 2);
      return ([1, 2] as const).flatMap((who) => {
        const el = document.querySelector(`[data-testid="duo-frost-edge-p${who}"]`) as HTMLElement;
        const b = el.getBoundingClientRect();
        const ok = who === 1 ? Math.abs(b.left) <= 2 && Math.abs(b.right - mid) <= 2 : Math.abs(b.left - mid) <= 2 && Math.abs(b.right - innerWidth) <= 2;
        return ok ? [] : [{ kind: 'half', target: `duo-frost-edge-p${who}`, detail: `その 半分の 矩形に ぴったり では ない（${b.left.toFixed(0)}〜${b.right.toFixed(0)}）` }];
      });
    }),
});

/**
 * LIVE-4 AC19: マッチョ が ねらった 妖怪 の 頭の 上 の 力こぶ の しるし（体力バー・二つ名の 名札 の 上）と、マッチョ の 「！」。
 * 妖怪 に こうげき させて りっくん が たたかれた ステップ に ねらわせる（`machoTarget`）。
 */
const openMachoMark = (title: 'taisho' | null): Screen['open'] => async (page) => {
  await boot(page, true);
  await page.evaluate((title) => {
    const h = window.__rikkun! as any;
    const p = h.player.get().position;
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    h.world.fill(x, y - 1, z - 5, x + 9, y - 1, z + 5, 'stone');
    h.world.fill(x, y, z - 5, x + 9, y + 10, z + 5, 'air');
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('animalAutoSpawn', false);
    h.yokai.clear();
    h.animals.clear();
    h.player.set({ position: { x: x + 0.5, y, z: z + 0.5 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
    h.time.set(20000);
    h.animals.spawn(x + 0.5, y, z - 2.5, { friend: true, follow: 18000, stage: 'adult', breed: 'macho' });
    h.step(35);
    const o = title ? { ai: false, yawDeg: 270, title, m: 1.5 } : { ai: false, yawDeg: 270 };
    const yid = h.yokai.spawn('karakasa', x + 3.5, y, z + 0.5, o);
    h.yokai.setHp(yid, 999);
    const hp0 = h.combat.get().hp;
    h.yokai.attackNow(yid);
    for (let i = 0; i < 200 && h.combat.get().hp >= hp0; i++) h.step(1);
    h.step(4);
  }, title);
};
SCREENS.push(
  { id: 'macho-mark', roots: ['#hud'], open: openMachoMark(null) },
  { id: 'macho-mark-taisho', roots: ['#hud'], open: openMachoMark('taisho') },
);

/**
 * CHAR-2 AC26: 刀のわざ・弓を引く 場面の画面が HUD と重ならない（はみ出し・重なり）。
 * 絵の読みこみ（本当の時間）を待ってから、1 ステップずつ進めて場面を作る。
 */
const CHAR2_KATANA = ['katana_thrust', 'katana_kesa', 'katana_kiriage', 'katana_walk_chudan', 'katana_walk_jodan', 'katana_walk_gedan'];
const CHAR2_BOW = ['bow_shot', 'bow_hold_walk', 'bow_walk', 'bow_rapid'];
async function char2Setup(page: Page, held: string, names: string[]): Promise<void> {
  await boot(page, true);
  await page.evaluate(() => {
    const h = window.__rikkun! as any;
    h.settings.set('yokaiAutoSpawn', false);
    h.yokai.clear();
    h.time.set(0);
  });
  await standOnGround(page, 20.5, 20.5, { yaw: 0, pitch: 0 });
  await page.evaluate((held) => {
    const h = window.__rikkun! as any;
    h.inventory.clear();
    h.inventory.setSlot(0, { item: held, count: 1 });
    if (held === 'yumi') h.inventory.setSlot(1, { item: 'ya', count: 5 });
    h.inventory.select(0);
    h.step(1);
  }, held);
  await waitSpritesReady(page, names);
}
const CHAR2_SCREENS: Screen[] = [
  {
    id: 'char2-katana-tech',
    roots: ['#hud'],
    layoutOnly: true,
    open: async (page) => {
      await char2Setup(page, 'katana', CHAR2_KATANA);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.step(20);
        h.input.press('primary');
        h.step(30);
      });
    },
  },
  {
    id: 'char2-bow-draw',
    roots: ['#hud'],
    layoutOnly: true,
    open: async (page) => {
      await char2Setup(page, 'yumi', CHAR2_BOW);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.step(20);
        h.input.press('primary');
        h.step(45);
      });
    },
  },
];
SCREENS.push(...CHAR2_SCREENS);

/**
 * VOX-D 基準 26: じゅんびちゅう（起動の大きいボタンの中・遠くへもどるカード）。進みを止めて（?streamWork=0 / setStreamWork(0)）撮る。
 * 窓口（world.stream / teleport / setStreamWork、player.respawn）と 画面（.prep-card ほか）は 実装まで無いので、実装までは赤。
 */
const VOXD_SCREENS: Screen[] = [
  {
    id: 'prep-boot',
    roots: ['.play-overlay'],
    layoutOnly: true,
    open: async (page) => {
      await openBooting(page, '?nosave=1&streamWork=0');
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.world.setStreamWork(1);
        // 半分ほどそろった所（ブロックが 2〜3 こ できた）で 止める
        for (let i = 0; i < 3000 && h.world.stream().progress < 0.5; i++) h.step(1);
        h.world.setStreamWork(0);
        h.step(2);
      });
    },
  },
  {
    id: 'prep-card',
    roots: ['.prep-card'],
    layoutOnly: true,
    open: async (page) => {
      await boot(page, false);
      const P = await findLand(page);
      await page.evaluate((P) => (window.__rikkun! as any).world.teleport(P.x, P.z), P);
      await page.evaluate(() => (window.__rikkun! as any).world.settle());
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.world.setStreamWork(1);
        h.player.respawn();
        h.step(40); // 30 コマを こえて カードが出る
        h.world.setStreamWork(0);
        h.step(2);
      });
    },
  },
];
SCREENS.push(...VOXD_SCREENS);

/** LIVE-3: 小屋の メニュー 3 ページ（ページ 2 は いちばん多い 6 まい） */
const coopMenuScreen = (id: string, page: 1 | 2 | 3): Screen => ({
  id,
  roots: ['[data-testid="coop-menu"]'],
  open: async (pg) => {
    await openLive3(pg);
    await pg.evaluate((n) => {
      const h = (window as any).__rikkun;
      const L = (window as any).__L;
      const { c, f, ids } = L.farm(6, { macho: [1, 4] });
      L.rc(c, f);
      if (n >= 2) L.press('meat');
      if (n === 3) L.press('card', ids[1]);
      h.step(3);
    }, page);
  },
});
SCREENS.push(coopMenuScreen('coop-menu-1', 1), coopMenuScreen('coop-menu-2', 2), coopMenuScreen('coop-menu-3', 3));

/**
 * COOP-1 作業 1（#395）AC12・AC13: 2 人のときの HUD（左右の ホットバー・ハート・距離メーター）。3 つの 大きさで 重ならない・はみ出さない・
 * 左右の 半分の 90% に おさまる。メーターの 長さ・色（白 1 色。1.8）は `extra`（e2e/helpers/duoUi.ts）。
 * 作業 3e（#422。1.8）: 2P が 参加した まま（近い）の 画面も いつも 左右に 分かれる。矢印は まだ 出ていない（2 マス）。
 */
SCREENS.push({
  id: 'duo-hud',
  roots: ['#hud', '[data-testid="duo-hotbar-p1"]', '[data-testid="duo-hotbar-p2"]', '[data-testid="duo-levelbar-p1"]', '[data-testid="duo-levelbar-p2"]', '[data-testid="duo-meter"]', '[data-testid="duo-split-line"]'],
  open: openDuoHud,
  extra: async (page: Page) => [...(await duoHudIssues(page)), ...(await duoViewIssues(page, 'none'))],
});

/**
 * COOP-1 作業 2（#399）AC33・AC33b・作業 3e（#422。1.8）AC87: 左右分割（両方の 半分に 矢印）・パッドが ぬけた 画面（分割の 1 枚）・2P の パネルが ひらいた 画面（矢印は パネルの 上に 出ない）。
 * 3 つの 大きさで メーター・ホットバー・ハート・矢印・「つないでね」・2P の「？」が 重ならない。色は 案 B。
 * 部品の 名前(data-testid)は e2e/helpers/duoUi.ts の 先頭。ルーペの 画面（duo-loupe）・1 画面の パッドぬけ（duo-pad-lost-one）は 1.8 で なくなった。
 */
const DUO_HUD_ROOTS = ['#hud', '[data-testid="duo-hotbar-p1"]', '[data-testid="duo-hotbar-p2"]', '[data-testid="duo-meter"]'];
SCREENS.push(
  {
    id: 'duo-split',
    roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-arrow-p1"]', '[data-testid="duo-arrow-p2"]'],
    open: openDuoSplit,
    extra: (page: Page) => duoViewIssues(page, 'both'),
  },
  {
    id: 'duo-pad-lost',
    roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-pad-lost"]', '[data-testid="duo-p2-question"]'],
    open: openDuoPadLost,
    extra: (page: Page) => duoPadLostIssues(page),
  },
  {
    id: 'duo-arrow-panel',
    roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-inv-p2"]', '[data-testid="duo-arrow-p1"]'],
    open: openDuoArrowPanel,
    extra: (page: Page) => duoArrowPanelIssues(page),
  },
);

/**
 * COOP-1 4d-3（1.13 §3.6 (c)・AC112）: 2 人とも がしゃどくろに 近い とき（100 マス いない）の 体力ゲージ。3 つの 大きさで ゲージが その人の 半分の 中に おさまり、
 * 距離メーター（上 12%）・時計・矢印・ハート・ホットバー・レベル表示に かからず、左右の ゲージが 重ならない。検査は e2e/helpers/duoGasha.ts の duoGashaHpIssues。
 * ゲージの 見た目は 試作の スクショで オーナー OK（がしゃどくろの 試作の ゲージが 出る 画面）。
 */
SCREENS.push({
  id: 'duo-gasha-hp',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="gasha-hp-p1"]', '[data-testid="gasha-hp-p2"]', '#clock', '[data-testid="duo-clock-p2"]'],
  layoutOnly: true,
  open: openDuoGashaHp,
  extra: (page: Page) => duoGashaHpIssues(page),
});

/**
 * COOP-1 4a（AC81・AC87）: 2 人とも 2 人用の もちもの・クラフト画面を 開いた 画面（もちもの／つくる）。3 つの 大きさ（1024×700・1280×800・1440×900）で、
 * いちばん 多い とき（見本の もちもの `duo.sample`・メーターが 出ている）でも その人の 半分の 中（§9.8）に 入り、はみ出さない・重ならない・ちぢめない。
 * 検査は e2e/helpers/duoInv.ts の duoInvIssues。やく・たんす は 4c で 足した（下の 'duo-inv-furnace'・'duo-inv-tansu'）。
 *
 * COOP-1 4c（AC80・AC81）: 2 人とも かまど（やく）／たんすを 開いた 画面。3 つの 大きさで、1P・2P の 半分の 中に 入り、はみ出さない・重ならない・ちぢめない。
 * たんす: 帯の ボタン 3 つは 1 行・高さ 56 以上、9 列 × 3 段が まるごと 見えて スクロールは `.tansu-grid` だけ（54 マス いっぱいの いちばん 多い とき）、
 * 名前・絵・金具の 帯は 出ない。やく: かまどの 絵は 出ない、◀▶ は 1024 で 47.5 以上・1280/1440 で 55.5 以上。3 つ目の タブは 開いている 1 つだけ。
 * 検査は e2e/helpers/duoInv.ts の duoInvStationIssues。
 */
const DUO_INV_ROOTS = [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-inv-p1"]', '[data-testid="duo-inv-p2"]'];
SCREENS.push(
  {
    id: 'duo-inv-items',
    roots: DUO_INV_ROOTS,
    open: (page: Page) => openDuoInv(page, 'items'),
    extra: (page: Page) => duoInvIssues(page, 'items'),
  },
  {
    id: 'duo-inv-craft',
    roots: DUO_INV_ROOTS,
    open: (page: Page) => openDuoInv(page, 'craft'),
    extra: (page: Page) => duoInvIssues(page, 'craft'),
  },
  {
    // HOUSE-2C AC20: 2 人用の「つくる」。レシピを ぜんぶ おぼえ・材料を ぜんぶ 1 こ 以上（カードが ぜんぶ 出る）で 案の ある カード（えんとつ）を えらんだ 形
    id: 'duo-inv-craft-house',
    roots: DUO_INV_ROOTS,
    open: openDuoCraftHouse,
    extra: async (page: Page) => [...(await duoInvIssues(page, 'craft')), ...(await craftHouseIssues(page, true))],
  },
  {
    id: 'duo-inv-furnace',
    roots: DUO_INV_ROOTS,
    open: (page: Page) => openDuoInv(page, 'furnace'),
    extra: (page: Page) => duoInvStationIssues(page, 'furnace'),
  },
  {
    id: 'duo-inv-tansu',
    roots: DUO_INV_ROOTS,
    open: (page: Page) => openDuoInv(page, 'tansu'),
    extra: (page: Page) => duoInvStationIssues(page, 'tansu'),
  },
);

/**
 * COOP-1 5c（1.15 §3.7 (d)・AC138）: 2 人とも 小屋を ねらって とりごやの メニューを 開いた 画面（1P = 右クリック、2P = ZL）。
 * 3 つの 大きさで、2P の メニュー（duo-coop-menu-p2）は 2P の 半分の 下がわ、1P の メニュー（coop-menu）は 1P の 半分の 下がわに おさまり、
 * ホットバー・ハート・レベル表示・距離メーター・矢印に かからない。検査は e2e/helpers/duoCoop.ts の duoCoopIssues。見た目は 試作の スクショで オーナー OK（AC159）。
 */
SCREENS.push({
  id: 'duo-coop',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-coop-menu-p2"]', '[data-testid="coop-menu"]'],
  freeze: true,
  open: openDuoCoop,
  extra: (page: Page) => duoCoopIssues(page),
});

/**
 * COOP-1 5c（1.15 §3.7 (d)・AC156）: 2 人とも 合図の チップが 出て、2P は なつきの パネルと だっこの わも 出ている 画面。
 * 3 つの 大きさで それぞれ その 人の 半分の 中に おさまり、ホットバー・ハート・メーター・矢印・畑の チップに かからない。検査は duoAnimalHudIssues。
 */
SCREENS.push({
  id: 'duo-animal-hud',
  slow: true,
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-animal-hint-p2"]', '[data-testid="duo-natsuki-p2"]', '[data-testid="duo-carry-ring-p2"]', '#animal-hint'],
  freeze: true,
  open: openDuoAnimalHud,
  extra: (page: Page) => duoAnimalHudIssues(page),
});

/**
 * COOP-1 5d（1.15 §3.7 (e)・AC161・AC164）: 2P が 本／建築士さんの メニューを 開いて いる 画面。1P の 半分の まん中に「ちょっと まってね」（duo-wait-p1）。
 * 3 つの 大きさで 1P の 半分の 中・本と メニューの 上で 読める・duo-wait は 出ない。検査は e2e/helpers/duoModal.ts の duoWaitP1Issues。
 * 2P が 話した ふきだし（メニューの 前）は 2P の 半分の 中（AC164。'duo-house-bubble-p2'）。どちらも ステップを 進めずに 撮る（freeze）。
 */
for (const what of ['book', 'house'] as const) {
  SCREENS.push({
    id: `duo-wait-p1-${what}`,
    roots: ['[data-testid="duo-wait-p1"]', '[data-testid="house-menu"]', '[data-book]', '#hud'],
    freeze: true,
    slow: true,
    open: (page: Page) => openDuoWaitP1(page, what),
    extra: (page: Page) => duoWaitP1Issues(page),
  });
}
SCREENS.push({
  id: 'duo-house-bubble-p2',
  roots: ['[data-testid="house-bubble"]', '#hud'],
  freeze: true,
  slow: true,
  open: openDuoHouseBubble,
  extra: (page: Page) => duoHouseBubbleIssues(page),
});

/**
 * COOP-1 5a（1.14 §3.7 (b)・AC125・AC126）: 2 人とも 畑の 作物を ねらい、合図の チップが 両方に 出ている 画面（1P = バケツの 合図、2P = じょうろの 合図）。
 * 3 つの 大きさで 2P の チップ（duo-farm-hint-p2）と しるし（duo-farm-aim-p2）が 2P の 半分の 中、1P の チップ（#farm-hint）と しるし（#farm-aim）が 1P の 半分の 中に おさまり、
 * ホットバー・ハート・レベル表示・たいきゅうの お知らせ・距離メーター・矢印に かからない。検査は e2e/helpers/duoFarm.ts の duoFarmIssues。
 * 見た目（チップ・しるしの 置き場）は 試作の スクショで オーナー OK（AC127）。チップは 120 ステップで 消える ので ステップを 進めずに 撮る（freeze）。
 */
SCREENS.push({
  id: 'duo-farm',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-farm-hint-p2"]', '[data-testid="duo-farm-aim-p2"]', '#farm-hint', '#farm-aim'],
  freeze: true,
  open: openDuoFarm,
  extra: (page: Page) => duoFarmIssues(page),
});

/**
 * COOP-1 4d-2（AC106）: 2 人の とき わざを 出した 人の 半分だけ うすく 光る（`duo-flash-p1`／`-p2`）。1P が 雷を 落とした 画面と、2P が 落とした 画面。
 * 3 つの 大きさで、光は その人の 半分の 中だけ・半分の 9 割 以上を おおう・うすい・じゃましない・もう 1 人の 半分には 出ない・画面は 左右の まま。
 * 検査は e2e/helpers/duoFlash.ts の duoFlashIssues。光の 強さ・色の 見た目は オーナー確認（試作の スクショ）。
 */
for (const who of [1, 2] as const) {
  SCREENS.push({
    id: `duo-flash-p${who}`,
    roots: DUO_HUD_ROOTS,
    freeze: true,
    slow: true,
    open: (page: Page) => openDuoFlash(page, who),
    extra: (page: Page) => duoFlashIssues(page, who),
  });
}

/**
 * 2 人あそびで 1P の 実績の おしらせ・テロップ・メダルの 印が 2P の ハート・ホットバー・距離メーターに かからない（yuzu 2026-11-06）。
 * 3 つの 大きさで 1P の 左半分の 中。検査は e2e/helpers/duoUi.ts の duoBandIssues。
 */
SCREENS.push(
  {
    id: 'duo-band-toast',
    roots: ['.cel-toast', '#hud-notice', ...DUO_HUD_ROOTS],
    open: (page: Page) => openDuoBand(page, 'toast'),
    extra: (page: Page) => duoBandIssues(page, '.cel-toast'),
  },
  {
    id: 'duo-band-telop',
    roots: ['.cel-telop', '#hud-notice', ...DUO_HUD_ROOTS],
    open: (page: Page) => openDuoBand(page, 'telop'),
    extra: (page: Page) => duoBandIssues(page, '.cel-telop'),
  },
);

/**
 * COOP-1 4d-1（1.13 §3.6 (a)・AC100）: 2P が パリィに 成功した 直後の 画面。2P の 半分（右）だけに 青い ふち（`duo-parry-edge-p2`）が 出る。
 * 3 つの 大きさで ふちが 2P の 半分の 中に おさまり ふちどり、1P の ふち（`duo-parry-edge-p1`）は 出ず、HUD と 重ならない（ふちは 押せる 物を ふさがない）。
 * 見た目（色・太さ）は アートが きめる ので、ここでは 置き場と 大きさだけ。ステップを 進めずに 3 つの 大きさで 撮る（freeze）。検査は e2e/helpers/duoParry.ts の duoParryEdgeIssues。
 */
SCREENS.push({
  id: 'duo-parry-edge',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-parry-edge-p2"]'],
  freeze: true,
  open: openDuoParryEdge,
  extra: (page: Page) => duoParryEdgeIssues(page),
});

/**
 * COOP-1 5e（1.15 §3.7 (f)・AC170）: ひるに 2P が ふとんを 使った 直後の 画面。「よる に ねようね」が 2P の 半分（`duo-gadget-note-p2`）に 出る。
 * 3 つの 大きさで 2P の 半分の 中に おさまり、ホットバー・ハート・レベル表示・たいきゅうの お知らせ・距離メーター・矢印に かからない。1P の 文（#sleep-notice）と ねむりの 暗さは 出ない。
 * 絵は 今の 小物の 文の まま（試作の スクショは いらない）。文は noticeSeconds で 消える ので ステップを 進めずに 撮る（freeze）。検査は e2e/helpers/duoGadget.ts の duoGadgetNoteIssues。
 */
SCREENS.push({
  id: 'duo-gadget-note',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-gadget-note-p2"]', '#sleep-notice'],
  freeze: true,
  open: openDuoGadgetNote,
  extra: (page: Page) => duoGadgetNoteIssues(page),
});

/**
 * COOP-1 5e（1.16 §3.7 (f)・AC173・AC182）: 2 人で よるに 1P が ふとんで まち、ねて いない 2P の 半分に「おともだちが いっしょに ねたがっているよ」（`duo-sleep-ask-p2`）が 出る 画面。
 * 3 つの 大きさで 札が 2P の 半分の 中・半分の はばの 80% まで・ハート／ホットバー／矢印／メーター／ちょっと まってね／畑や にわとりの チップに かからない。1P の 半分には 札が 出ない。
 * 札と 待ち中の うすい 暗さの 見た目は オーナーが 試作の スクショで OK（AC182）。ここは 置き場と 大きさだけ。ステップを 進めずに 撮る（freeze）。検査は e2e/helpers/duoGadget.ts の duoSleepAskIssues。
 */
SCREENS.push({
  id: 'duo-sleep-ask',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-sleep-ask-p2"]'],
  freeze: true,
  open: openDuoSleepAsk,
  extra: (page: Page) => duoSleepAskIssues(page),
});

/**
 * COOP-1 5f-1（1.16 §3.7 (g) ①・§9.13・AC175・AC176・AC177）: 2 人で 1P が 土を 持って ブロックを ねらい、2P が 刀を 持って ブロックを ねらう いちばん 多い とき
 * （各半分の ＋マーク・アクションヒント〔2P は パッドの 絵 ZR／ZL〕・2P の 構えの しるし）。3 つの 大きさで、どれも その人の 半分の 中（まん中の 線に またがらない）・
 * ＋マークは 半分の まん中・ヒントは ＋の 下・ホットバー／ハート／レベル／距離メーターに かからない・パッドの 絵は 24px 以上。検査は e2e/helpers/duoAim.ts の duoAimHudIssues。
 * 見た目の OK は オーナー確認（試作の スクショ。AC180）。
 */
SCREENS.push({
  id: 'duo-aim-hud',
  roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-crosshair-p1"]', '[data-testid="duo-crosshair-p2"]', '[data-testid="duo-action-hint-p1"]', '[data-testid="duo-action-hint-p2"]', '[data-testid="duo-aim-stance-p2"]'],
  open: openDuoAimHud,
  extra: (page: Page) => duoAimHudIssues(page),
});

/**
 * COOP-1 5f-2（1.16 §3.7 (g)・§9.13・AC177・AC178）: 2 人の とき 出る 物は ぜんぶ その人の 半分の 中。
 * 'duo-half-all' = 2 人とも 風神剣（バフの 札）・材料（つくれる マーク）・ヒント・えらんだ 名前・二つ名の 妖怪（名札・世界の おしらせ）・ふちが ぜんぶ 出た いちばん 多い とき。
 * 'duo-half-down' = 1P が 倒れて 復活した 直後（白い 画面は 1P の 半分だけ・「スタートに もどったよ」）。2P は 遊びつづける。
 * 3 つの 大きさで、どれも その人の 半分の 中（まん中の 線に またがらない）・ホットバー／ハート／レベル／メーター／矢印／＋／ヒントに かからない・時計は 各半分の 外がわの 上すみ（1P = 左上・2P = 右上。1.17）で 同じ 時刻・距離メーターに かからない。
 * 検査は e2e/helpers/duoHalves.ts の duoHalvesIssues。ステップを 進めずに 3 つの 大きさで 撮る（freeze。ふちと 白い 画面の 濃さが かわらない ように）。
 * 見た目の OK は オーナー確認（AC181。試作の スクショは 作らない〔オーナー: マージ後に 自分で 遊んで 見る〕）。
 */
SCREENS.push(
  {
    id: 'duo-half-all',
    roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-clock-p1"]', '[data-testid="duo-clock-p2"]', '[data-testid="duo-title-announce-p1"]', '[data-testid="duo-title-announce-p2"]', '[data-testid="duo-hud-notice-p1"]', '[data-testid="duo-hud-notice-p2"]', '[data-testid="duo-buff-plate-p1"]', '[data-testid="duo-buff-plate-p2"]', '[data-testid="duo-notice-name-p1"]', '[data-testid="duo-notice-name-p2"]'],
    freeze: true,
    open: openDuoHalfAll,
    extra: (page: Page) => duoHalvesIssues(page, 'all'),
  },
  {
    id: 'duo-half-down',
    roots: [...DUO_HUD_ROOTS, '[data-testid="duo-split-line"]', '[data-testid="duo-clock-p1"]', '[data-testid="duo-clock-p2"]', '[data-testid="duo-home-notice-p1"]'],
    freeze: true,
    open: openDuoHalfDown,
    extra: (page: Page) => duoHalvesIssues(page, 'down'),
  },
);

/**
 * COOP-1 作業 2.5（#401）AC62: せっていの「つかう コントローラー」タブ(`?duo=dev`)。2 本・待ち / 4 本(おりかえし) / 0 本。
 * 3 つの 大きさで スクロールなし・字 20px・すきま・角・押せる 高さ 56・下の 1 行が ずれない。検査は e2e/helpers/duoUi.ts の duoUsePadIssues。
 */
const USE_PAD_ROOTS = ['[data-testid="ctrl-panel-use"]'];
SCREENS.push(
  {
    id: 'duo-use-pad-2-wait',
    roots: USE_PAD_ROOTS,
    open: (page: Page) => openDuoUsePad(page, { pads: 2, pending: true }),
    extra: (page: Page) => duoUsePadIssues(page, { pads: 2, pending: true }),
  },
  {
    id: 'duo-use-pad-nopad1-1',
    roots: USE_PAD_ROOTS,
    open: (page: Page) => openDuoUsePad(page, { pads: 1, choice: { p1: null, p2: 0 } }),
    extra: (page: Page) => duoUsePadIssues(page, { pads: 1, choice: { p1: null, p2: 0 } }),
  },
  {
    id: 'duo-use-pad-nopad1-2',
    roots: USE_PAD_ROOTS,
    open: (page: Page) => openDuoUsePad(page, { pads: 2, pending: true, choice: { p1: null, p2: 1 } }),
    extra: (page: Page) => duoUsePadIssues(page, { pads: 2, pending: true, choice: { p1: null, p2: 1 } }),
  },
  {
    id: 'duo-use-pad-4',
    roots: USE_PAD_ROOTS,
    open: (page: Page) => openDuoUsePad(page, { pads: 4 }),
    extra: (page: Page) => duoUsePadIssues(page, { pads: 4 }),
  },
  {
    id: 'duo-use-pad-0',
    roots: USE_PAD_ROOTS,
    open: (page: Page) => openDuoUsePad(page, { pads: 0 }),
    extra: (page: Page) => duoUsePadIssues(page, { pads: 0 }),
  },
);

/**
 * CHAR-4 AC18: 刀の軌跡が 出ている 場面で HUD の はみ出し・重なりが 0。
 * 大けさぎり F31（ぼくとう・かたな・きらきらの かたな）・切り上げ F21（きらきらの かたな）・突き F5（かたな）。
 * スクショ（ui-gate-report/char4-*-<大きさ>.png）は ui-reviewer が 見る。
 */
const char4Scene = (id: string, item: string, stance: 'chudan' | 'jodan' | 'gedan', frame: number): Screen => ({
  id,
  roots: ['#hud'],
  layoutOnly: true,
  open: async (page) => {
    await char2Setup(page, item, CHAR2_KATANA);
    await page.evaluate(() => (window.__rikkun! as any).step(30));
    await toStance(page, stance);
    const shown = await page.evaluate((frame) => {
      const h = window.__rikkun! as any;
      h.input.press('primary');
      h.step(1);
      h.input.release('primary');
      h.step(frame - 1);
      return { f: h.blade.state().frame as number, visible: h.blade.trail().visible as boolean };
    }, frame);
    expect(shown, `${id}: 軌跡が 出ている 場面に なっていない`).toEqual({ f: frame, visible: true });
  },
});
SCREENS.push(
  char4Scene('char4-kesa-bokuto-F31', 'bokuto', 'jodan', 31),
  char4Scene('char4-kesa-katana-F31', 'katana', 'jodan', 31),
  char4Scene('char4-kesa-crystal-F31', 'crystal_katana', 'jodan', 31),
  char4Scene('char4-kiriage-crystal-F21', 'crystal_katana', 'gedan', 21),
  char4Scene('char4-thrust-katana-F5', 'katana', 'chudan', 5),
);

/**
 * ART-PIPE-1 AC7: 雷 B の ささる 所（平地 / 板を よこぎる 高さ 3 の 石の かべ）の F9・F12 を 3 つの 大きさで 撮る（ui-reviewer が 切れ目の 線を 見る）。
 *   今の 雷は この ブランチに ない ので、同じ 場面を main で 撮って ならべる（スクショは ui-gate-report/artpipe1-*.png）。
 *   かべは S から よこへ 1 ブロック の ところに、板を よこぎる 向き（カメラの 奥ゆき）で 立てる。窓口 `__rikkun.thunder` が ないと 赤。
 * ART-PIPE-1 AC18: 雷神剣の アイコン（ホットバー・もちもの・ツールチップ。いちばん 多い とき = 全部の マスが 雷神剣）。ちがいが 出るのは 雷神剣の 絵の 所だけ。
 */
const thunderScene = (id: string, wall: boolean, F: number): Screen => ({
  id,
  roots: ['#hud'],
  layoutOnly: true,
  freeze: true,
  open: async (page) => {
    const floorY = await legendWorld(page);
    await expectThunderHook(page);
    await aimGroundAhead(page, floorY, 8);
    const ready = await chargeUntilReady(page, 60);
    const S = ready[ready.length - 1]!.aim!.S!;
    if (wall) {
      await page.evaluate(
        ({ S, fy }) => {
          const h = window.__rikkun as any;
          const x = Math.floor(S.x) + 1;
          h.world.fill(x, fy + 1, Math.floor(S.z) - 3, x, fy + 3, Math.floor(S.z) + 3, 'stone');
        },
        { S, fy: floorY },
      );
    }
    await releaseAndStep(page, F - 1);
    const shown = await page.evaluate(() => (window.__rikkun as any).thunder.info());
    expect({ F: shown.F, bolt: shown.bolt.visible }, `${id}: 雷が F${F} で 出ている 場面に なっていない`).toEqual({ F, bolt: true });
  },
});
SCREENS.push(
  thunderScene('artpipe1-flat-F9', false, 9),
  thunderScene('artpipe1-flat-F12', false, 12),
  thunderScene('artpipe1-wall-F9', true, 9),
  thunderScene('artpipe1-wall-F12', true, 12),
);

const allRaijin = () => {
  const h = window.__rikkun! as any;
  h.inventory.clear();
  for (let i = 0; i < 45; i++) {
    try {
      h.inventory.setSlot(i, { item: 'raijin_ken', count: 1 });
    } catch {
      break;
    }
  }
  h.inventory.select(0);
  h.step(2);
};
SCREENS.push(
  {
    id: 'artpipe1-icon-hud',
    roots: ['#hud'],
    layoutOnly: true, // 色・字の きまりは 'hud'・'inventory' の 画面で 見ている。ここは 絵の はみ出し・重なり
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(allRaijin);
    },
  },
  {
    id: 'artpipe1-icon-inventory',
    roots: ['#inventory-screen', '#hud'],
    layoutOnly: true, // 色・字の きまりは 'hud'・'inventory' の 画面で 見ている。ここは 絵の はみ出し・重なり
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(allRaijin);
      await page.evaluate(toggleInventory);
    },
  },
  {
    id: 'artpipe1-icon-tooltip',
    roots: ['#tooltip'],
    layoutOnly: true, // 色・字の きまりは 'hud'・'inventory' の 画面で 見ている。ここは 絵の はみ出し・重なり
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(allRaijin);
      await page.evaluate(toggleInventory);
      await page.locator('#inventory-screen .slot[data-item="raijin_ken"]').first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  },
);

/**
 * NINJA-1（#299）AC22・AC25: 忍者装備 4 つの 説明の 表（ツールチップの「とくべつな ちから」の 行・説明パネル）と、テロップ（いちばん 長い 名前 `忍びの 手甲`）。
 * 窓口: `ui.telop(item, source)`（テストの 準備用。上の 帯の 列に 入れる。source = 'gasha' | 'chest' | 'nushi'）。実装の 前は この窓口が 無くて 落ちる（赤）。
 */
const NINJA_IDS = ['ninja_zukin', 'ninja_shozoku', 'ninja_tekko', 'ninja_tabi'];
const ninjaBag = () => {
  const h = window.__rikkun! as any;
  h.inventory.clear();
  ['ninja_zukin', 'ninja_shozoku', 'ninja_tekko', 'ninja_tabi'].forEach((id, i) => h.inventory.setSlot(i, { item: id, count: 1 }));
  h.inventory.select(0);
  h.step(2);
};
for (const id of NINJA_IDS) {
  SCREENS.push({
    id: `ninja1-tooltip-${id}`,
    roots: ['#tooltip'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(ninjaBag);
      await page.evaluate(toggleInventory);
      await page.locator(`#inventory-screen .slot[data-item="${id}"]`).first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  });
}
SCREENS.push(
  {
    id: 'ninja1-detail-tekko',
    roots: ['#tooltip'], // ツールチップは もちもの画面の 上に 浮く 作りなので、画面の 文字との 重なりは 見ない
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(ninjaBag);
      await page.evaluate(toggleInventory);
      // 説明パネルは レシピの ある 物しか 出せない。作れない 忍者装備は もちものの スロットに マウスを 乗せて ツールチップで 見る
      await page.locator('#inventory-screen .slot[data-item="ninja_tekko"]').first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  },
  {
    id: 'ninja1-telop-tekko',
    roots: ['[data-band="telop"]'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.ui.telop('ninja_tekko', 'gasha');
        for (let i = 0; i < 90 && h.ui.topBand().kind !== 'telop'; i++) h.step(1);
        h.step(40); // 出きるまで
      });
    },
  },
);

/**
 * SAMURAI-1（#300）AC22: 侍装備 4 つの 説明の 表（ツールチップの「とくべつな ちから」の 行・説明パネル）と、テロップ（ヌシの 文・宝箱の 文）。
 * 窓口は NINJA-1 で できた `ui.telop(item, source)` と おなじ（source = 'nushi' | 'chest'）。実装の 前は 侍装備が 無くて 落ちる（赤）。
 * いちばん 長い 説明は 下駄（「おちた とき の いたさ を へらす。はしる と カランコロン と 心地よい おと が する」）。
 */
const SAMURAI_IDS = ['samurai_jingasa', 'samurai_haori', 'samurai_tekko', 'samurai_geta'];
const samuraiBag = () => {
  const h = window.__rikkun! as any;
  h.inventory.clear();
  ['samurai_jingasa', 'samurai_haori', 'samurai_tekko', 'samurai_geta'].forEach((id, i) => h.inventory.setSlot(i, { item: id, count: 1 }));
  h.inventory.select(0);
  h.step(2);
};
for (const id of SAMURAI_IDS) {
  SCREENS.push({
    id: `samurai1-tooltip-${id}`,
    roots: ['#tooltip'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(samuraiBag);
      await page.evaluate(toggleInventory);
      await page.locator(`#inventory-screen .slot[data-item="${id}"]`).first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  });
}
SCREENS.push(
  {
    id: 'samurai1-detail-geta',
    roots: ['#tooltip'], // ツールチップは もちもの画面の 上に 浮く 作りなので、画面の 文字との 重なりは 見ない
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(samuraiBag);
      await page.evaluate(toggleInventory);
      await page.locator('#inventory-screen .slot[data-item="samurai_geta"]').first().hover();
      await page.evaluate(() => (window.__rikkun as any).step(3));
    },
  },
  {
    id: 'samurai1-telop-nushi-haori',
    roots: ['[data-band="telop"]'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.ui.telop('samurai_haori', 'nushi');
        for (let i = 0; i < 90 && h.ui.topBand().kind !== 'telop'; i++) h.step(1);
        h.step(40); // 出きるまで
      });
    },
  },
  {
    id: 'samurai1-telop-chest-jingasa',
    roots: ['[data-band="telop"]'],
    open: async (page) => {
      await boot(page, true);
      await page.evaluate(() => {
        const h = window.__rikkun! as any;
        h.ui.telop('samurai_jingasa', 'chest');
        for (let i = 0; i < 90 && h.ui.topBand().kind !== 'telop'; i++) h.step(1);
        h.step(40);
      });
    },
  },
);

/**
 * START-1 AC12（docs/design/START-1.md §6.1）: スタートメニュー 1 枚目（保存あり・なし）と 2 枚目（シード 9 けた）。
 * 世界が まだ ないので `__rikkun.step` は ない（上の 描きなおしは step?.() で とばす）。
 * 保存の ある 場面は まず メニューの 通しで 保存の ある 世界（seed 1234・やさしい）を 作ってから 読み直す。
 * WORLD-1 AC18: 2 枚目は なまえ（10 字）・カナ・シード。かなと 数字の ボタンは 48×44 で よい（§3.1・§3.3）。
 * 「もう あるよ」の 画面（start-new-existing）は 仕様で なくなった（WORLD-1 §6）。
 */
const START_ROOT1 = '[data-testid="start-menu"]';
const START_ROOT2 = '[data-testid="start-new-screen"]';
const startSaved = async (page: Page): Promise<void> => {
  await makeSavedWorld(page, { digits: '1234', strength: 'easy' });
  await openStartMenu(page, '?menu=1');
};
const startNewScreen = (id: string, fill: (page: Page) => Promise<void>): Screen => ({
  id,
  roots: [START_ROOT2],
  lowButtons: KANA_BUTTON,
  open: async (page) => {
    await openStartMenu(page, '?menu=1');
    await toNewScreen(page);
    await fill(page);
  },
  extra: newScreenIssues,
});
SCREENS.push(
  { id: 'start-menu-save', roots: [START_ROOT1], open: startSaved },
  { id: 'start-menu-nosave', roots: [START_ROOT1], open: (page) => openStartMenu(page, '?menu=1') },
  startNewScreen('start-new-nine', async (page) => {
    await pressDigits(page, '999999999');
  }),
  startNewScreen('start-new-name', async (page) => {
    await typeName(page, LONG_NAME);
    expect((await startState(page)).nameText).toBe(LONG_NAME);
  }),
  startNewScreen('start-new-kana', async (page) => {
    await startTid(page, 'start-name').click();
    await startTid(page, 'start-kana-toggle').click();
    await typeName(page, LONG_NAME);
    expect((await startState(page)).kana).toBe('kata');
  }),
  ...WORLD_SCREENS,
);


/**
 * GOLD-1 AC20（docs/design/GOLD-1.md §6）: なかよし パネルの いちばん 多い とき
 * （なかまの 大人 natsuki 75・むしの まち中 9,000・なでるの まち 0 → ハート 7 こ・きんいろ・まち時計 2 つ）。
 * DOM は `#natsuki-panel`（仮の 名前。開発が ちがう id に したら ここも 直す）。ねらう 子は `animals.natsukiView(id)` で 確かめる。
 */
const NATSUKI_PANEL = '#natsuki-panel';
async function openNatsukiPanel(page: Page): Promise<void> {
  await boot(page, true);
  await installAimHelpers(page);
  await installArena(page);
  const view = await page.evaluate(() => {
    const h = window.__rikkun! as any;
    const aim = (window as any).__aim;
    h.settings.set('animalAutoSpawn', false);
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('yokaiWander', false);
    h.yokai.clear();
    h.animals.clear();
    (window as any).__arena.floor(0, 0, 24, 24);
    h.inventory.clear();
    h.time.set(12000);
    aim.standForS(2.5, 6.5, 90, -20, 9);
    h.step(5);
    let follow = 18000;
    try {
      follow = h.settings.get('animalFollowTicks');
    } catch {
      // 設定が 無ければ 既定
    }
    const id = h.animals.spawn(4.5, 9, 6.5, { friend: true, follow, stage: 'adult', natsuki: 75, natsukiBugWait: 9000, natsukiPetWait: 0 });
    h.step(35);
    const c = h.animals.list().find((a: any) => a.id === id);
    aim.solve(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z), 0.5);
    h.step(2);
    return { target: h.animals.target() === id, view: h.animals.natsukiView(id) };
  });
  expect(view.target, 'なかまを ねらえている').toBe(true);
  expect(view.view, 'パネルの 状態（AC20 のいちばん 多い とき）').toMatchObject({ shown: true, hearts: 7, gold: true });
}
SCREENS.push({
  id: 'natsuki-panel',
  roots: [NATSUKI_PANEL, '#animal-hint', '#hud'],
  open: openNatsukiPanel,
});

/**
 * HOUSE-1A AC35（docs/design/HOUSE-1.md §3.2・§6.2。#338）: 建築士さんの メニュー（page 'top'・ボタン 5 つ ぜんぶ 出る とき。ふきだしも いっしょに 見る）。
 * 1E: くらを なくした ので、くらの 画面（'house-kura'）の 検査は ない。
 * 3 つの 大きさで はみ出さない・重ならない・色・字・部品の きまりは 上の 検査。字 24px 以上・押せる物 48px 以上は `extra`（e2e/helpers/house.ts）。
 * コントラストは 既存の きまり どおり: 大きい太字は 3:1 まで（既存のきまり）。4.5:1 は オーナーが目で見る。
 * ふきだしは house-menu の 外に あっても よい（票「つなぎ目の 約束」）ので、検査の 外わくに ふきだしも 入れる。
 * 窓口 `__rikkun.house` と 画面の 名前（data-testid）の 約束は e2e/helpers/house.ts の 先頭。実装の 前は 窓口が 無くて 赤。
 */
const HOUSE_MENU_ROOTS = [HOUSE_TID.menu, HOUSE_TID.bubble].map((id) => `[data-testid="${id}"]`);
SCREENS.push({ id: 'house-menu', roots: HOUSE_MENU_ROOTS, open: openMenuScreen, extra: (page) => houseUiIssues(page, HOUSE_MENU_ROOTS) });

/**
 * HOUSE-1B AC35（docs/design/HOUSE-1.md §3.2・§6.2。#339 PR-1）: エディター ① そと（9×9・窓 上限）・② なか（9×9・窓 上限・家具 いっぱい・えらんだ 家具の そばの ボタン）・
 * ③ なまえ（いちばん 長い 名前 8 字＋「ひみつきち」）、確かめの まど 2 つ、ひつような もの（9 行）、いちばん 長い ふきだし（① と ③）、持ち物の せっけいずの 名前（19 字）。
 * 3 つの 大きさで はみ出さない・重ならない・色・字・部品の きまりは 上の 検査。字 24px 以上・ボタン 高さ 56px 以上・方眼の マス 48px 以上は `extra`（e2e/helpers/houseEditor.ts）。
 * 'house-sekkeizu-name' だけは 今の 共有の ツールチップの まま（#339 の 票）。`extra` は 名前（`.tip-name`）が 見える・切れない・ほかの アイテムと 同じ 大きさ、だけを 見る（星・説明・「たいきゅう」は 見ない）。
 * 見本は 動きを へらす 設定で 止める（open で emulateMedia）。方眼の マス・置いた 家具は 押せる物に 数えない div、ふきだしも ボタンに しない（AC35）。
 * 'house-editor-beside' は 5×5 と 9×9 の 4 すみと まん中の 家具で そばの ボタンが 方眼から はみ出さない かを 見る（AC57）。
 * HOUSE-1E AC35c（#374。docs/design/HOUSE-1.md §3.2・§6.2）: 'house-editor-red' ＝ ② なか・9×9 の 4 すみに はみ出した 赤い 家具〔ながい テーブル 1×3・こたつ〕と 重なった 赤い 家具を、
 * ひとつずつ えらぶと そばの ボタンが 方眼の はこ〔かべの 帯 こみ〕から はみ出さず、上の 帯・下の 帯・右の 列に かからない〔はみ出した 所は 描かない〕。
 * 'house-bubble-red-soto'・'house-bubble-red-naka' ＝ 「あかい かぐを なおしてね」が ① から〔できた！〕も ② から〔つぎへ〕も 1 だん。
 * 'house-need'〔エディター がわ〕と 'house-site-need'〔けんちく がわ。下の 1C PR-2 の 並び〕＝ 列の 見出しが「ひつよう」「ある」「たりない」で「くら」が 出ない・材料の 名前に ふりがな〔くらの 画面の 検査が なく なった ぶん〕。
 * 窓口 `__rikkun.house` と 画面の 名前（data-testid）の 約束は e2e/helpers/house.ts の 先頭。実装の 前は 窓口が 無くて 赤。
 */
SCREENS.push(
  ...EDITOR_GATE.map((g) => ({
    id: g.id,
    roots: g.roots,
    open: (page: Page) => openEditorScreen(page, g.kind),
    extra: (page: Page) => editorGateIssues(page, g),
  })),
);

/**
 * HOUSE-2A AC9（#364。docs/design/HOUSE-2.md 3.2 版 §3.2・§6.2）: レシピを ぜんぶ おぼえた 世界の いちばん 多い 形。
 * 'house-editor-soto-recipes' ＝ ① パネル（ばしょの ボタン 5〔絵 ＋ 字・高さ 72／80・はば・あきは 表〕。ポップアップは とじて いる。名前の ヘルプ〔ばしょは 2 行〕は 画面の 外へ 出ない）、
 * 'house-editor-popup-recipes' ＝ ① ポップアップ（やね。いちばん 多い 一覧・1 行 5 こ まで・行の 見出し／印／名前の 行 なし・「なし」が いちばん 左・パネルと 同じ x・はば、見本と 重ならない、スクロール なし。
 *   名前の ヘルプは いちばん 長い 名前と いちばん 右・上の ボタンで 画面の 外へ 出ない）、
 * 'house-editor-popup-deco-recipes' ＝ ① ポップアップ（かざり。名前が いちばん 長い）、
 * 'house-editor-naka-recipes' ＝ ② 家具（上 ⌈n÷2⌉・下 のこり）・あかり、'house-editor-namae-recipes' ＝ ③ 後ろの 文字（2 列 × 4 だん）、
 * 'house-need-recipes' ＝ ひつような もの（材料の 表の ぜんぶ。3 つの 大きさ ぜんぶで スクロール）。数は 画面の 表から 数える（#311。決め打ちしない）。
 * 3 つの 大きさで はみ出さない・重ならない・ボタン 56px 以上・字 24px 以上は 上の 検査と `editorUiIssues`、数・ならび・大きさ・字が 1 行・ヘルプは `recipeGateIssues`（e2e/helpers/houseRecipe.ts）。
 * 窓口と 画面の 名前（data-testid）の 約束は e2e/helpers/house.ts の「2A の 約束」。実装の 前は 窓口が 無くて 赤。
 */
SCREENS.push(
  ...RECIPE_GATE.map((g) => ({
    id: g.id,
    roots: g.roots,
    open: (page: Page) => openRecipeScreen(page, g.kind),
    extra: async (page: Page) => [...(await editorUiIssues(page, g.roots)), ...(await recipeGateIssues(page, g.kind))],
  })),
);

/**
 * HOUSE-1C PR-1 AC35b（docs/design/HOUSE-1.md §2.6・§3.3・§6.2。#340）: なまえを かえる の 一覧（いちばん 長い 名前の 家が たくさん）・名前の 画面（いちばん 長い 名前）・
 * 戸から 入った ところの 家の 名前の 帯（いちばん 長い 名前で 切れない）。3 つの 大きさで はみ出さない・重ならない・色・字・部品の きまりは 上の 検査。
 * 字 24px 以上は `extra`。ボタンは 高さ 56px 以上・はば 48px 以上（1B の ③ なまえと 同じ きまり。`editorUiIssues`）、帯は 押せる 物が ないので 字だけ（`houseUiIssues`）。
 * 家は テスト用の フック `house.buildNow` で 建てる。窓口と 画面の 名前（data-testid）の 約束は e2e/helpers/house.ts の 先頭。実装の 前は フックが 無くて 赤。
 */
SCREENS.push(
  { id: 'house-rename-list', slow: true, roots: RENAME_LIST_ROOTS, open: (page) => openRenameScreen(page, 'list'), extra: (page) => editorUiIssues(page, RENAME_LIST_ROOTS) },
  { id: 'house-rename-name', slow: true, roots: RENAME_NAME_ROOTS, open: (page) => openRenameScreen(page, 'name'), extra: (page) => editorUiIssues(page, RENAME_NAME_ROOTS) },
  { id: 'house-name-band', slow: true, roots: NAME_BAND_ROOTS, open: (page) => openRenameScreen(page, 'band'), extra: (page) => houseUiIssues(page, NAME_BAND_ROOTS) },
);

/**
 * HOUSE-1C PR-2 AC35b（docs/design/HOUSE-1.md §2.8・§2.9・§6.2。#340）: 「けんちくを はじめる」の 一覧（設計図 7 枚・いちばん 長い 名前・材料が 足りない 物が まざる）・
 * 上空の 視点（上から 見た 画面と 案内の ふきだし）・確かめの まど（「ここに たてる？」）。3 つの 大きさで はみ出さない・重ならない・色・字・部品の きまりは 上の 検査。
 * 字 24px 以上・ボタン 高さ 56px 以上・はば 48px 以上は `extra`（1B の ③ なまえと 同じ きまり。`editorUiIssues`）。
 * 見た目の 細部（案 B の 足場の 色など）は 見ない。窓口と 画面の 名前（data-testid）の 約束は e2e/helpers/house.ts の 先頭（1C PR-2 の 約束）。実装の 前は 窓口が 無くて 赤。
 */
SCREENS.push(
  { id: 'house-pick', slow: true, roots: PICK_ROOTS, open: (page) => openSiteScreen(page, 'pick'), extra: (page) => editorUiIssues(page, PICK_ROOTS) },
  { id: 'house-sky', slow: true, roots: SKY_ROOTS, open: (page) => openSiteScreen(page, 'sky'), extra: (page) => editorUiIssues(page, SKY_ROOTS) },
  { id: 'house-sky-confirm', slow: true, roots: SKY_CONFIRM_ROOTS, open: (page) => openSiteScreen(page, 'confirm'), extra: (page) => editorUiIssues(page, SKY_CONFIRM_ROOTS) },
  // 1E AC35c: 材料が たりない カードを 押して 開く ひつような もの（けんちく がわ）。エディター がわは 上の 'house-need'
  { id: 'house-site-need', slow: true, roots: SITE_NEED_ROOTS, open: (page) => openSiteScreen(page, 'need'), extra: siteNeedIssues },
);

interface Issue {
  kind: string;
  /** 数字を ふくまない 目印（known.json と くらべる） */
  target: string;
  detail: string;
}

const key = (screen: string, i: Issue): string => `${screen} | ${i.kind} | ${i.target}`;

/** uiRules の「目印: 説明」の文を Issue にする */
function fromRule(kind: string, msg: string): Issue {
  const at = msg.includes('」: ') ? msg.indexOf('」: ') + 1 : msg.indexOf(': ');
  return { kind, target: msg.slice(0, at), detail: msg.slice(at + 2) };
}

/** くずれは どの大きさでも、きまり（色・字・部品）は 1280×800（きまりの数を決めた大きさ）だけで しらべる */
async function inspect(page: Page, roots: string[], withRules: boolean, lowButtons?: RegExp): Promise<Issue[]> {
  const out: Issue[] = await checkLayout(page, roots);
  if (!withRules) return out;
  for (const root of roots) {
    if (!(await page.locator(root).count())) continue;
    const snap = await snapshotUi(page, { root });
    for (const m of checkColors(snap)) out.push(fromRule('color', m));
    for (const m of checkFontSizes(snap)) out.push(fromRule('font', m));
    for (const m of checkContrast(snap)) out.push(fromRule('contrast', m));
    const parts = lowButtons ? { ...snap, els: snap.els.map((e) => (lowButtons.test(e.testid) ? { ...e, pressable: false } : e)) } : snap;
    for (const m of checkComponents(parts)) out.push(fromRule('parts', m));
  }
  return out;
}

interface Known {
  /** key がそのまま書いてある物 → issue */
  exact: Record<string, string>;
  /** `*` をふくむ物（字の幅で 相手が かわる 重なりなど）→ issue */
  patterns: { re: RegExp; issue: string }[];
}

/** known.json（{ "issue の説明": [key か `*` つきの形, ...] }）を読む */
function loadKnown(): Known {
  const raw = JSON.parse(readFileSync(KNOWN_FILE, 'utf8')) as Record<string, string | string[]>;
  const known: Known = { exact: {}, patterns: [] };
  for (const [issue, keys] of Object.entries(raw)) {
    if (!Array.isArray(keys)) continue;
    for (const k of keys) {
      if (!k.includes('*')) known.exact[k] = issue;
      else known.patterns.push({ re: new RegExp(`^${k.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`), issue });
    }
  }
  return known;
}

function issueOf(known: Known, k: string): string | null {
  return known.exact[k] ?? known.patterns.find((p) => p.re.test(k))?.issue ?? null;
}

test.describe('UI 検査ゲート', () => {
  test.describe.configure({ mode: 'parallel' });

  for (const screen of SCREENS) {
    test(screen.id, async ({ page }) => {
      if (screen.id.startsWith('start-') || screen.slow) test.setTimeout(240_000); // START-1: 保存の ある 世界を まず 作る 場面がある
      const known = loadKnown();
      mkdirSync(OUT, { recursive: true });
      await page.setViewportSize({ width: SIZES[0].w, height: SIZES[0].h });
      await screen.open(page);
      const found = new Map<string, string[]>(); // key → くわしい説明（大きさつき）
      let rootsSeen = 0;
      for (const s of SIZES) {
        await page.setViewportSize({ width: s.w, height: s.h });
        await page.evaluate((freeze) => {
          (window.__rikkun as any).step?.(freeze ? 0 : 2); // step(0) は 進めずに 描きなおす（START-1: スタートメニューは 世界が まだ なく step が ない）
          return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }, !!screen.freeze);
        rootsSeen += await page.evaluate((sels) => sels.filter((q) => document.querySelector(q)).length, screen.roots);
        const issues = [...(await inspect(page, screen.roots, s === SIZES[0] && !screen.layoutOnly, screen.lowButtons)), ...((await screen.extra?.(page)) ?? [])];
        for (const issue of issues) {
          const k = key(screen.id, issue);
          found.set(k, [...new Set([...(found.get(k) ?? []), `${s.w}×${s.h}: ${issue.detail}`])]);
        }
        await page.screenshot({ path: `${OUT}/${screen.id}-${s.w}x${s.h}.png` });
      }
      expect(rootsSeen, `${screen.roots.join(', ')} が見つからない`).toBeGreaterThan(0);

      const fresh = [...found.keys()].filter((k) => !issueOf(known, k));
      const fixed = Object.keys(known.exact).filter((k) => k.startsWith(`${screen.id} | `) && !found.has(k));
      const lines = [...found].map(([k, d]) => {
        const issue = issueOf(known, k);
        return `${issue ? `  (既知 ${issue.split(' ')[0]})` : '★ 新規'} ${k}\n      ${d.join('\n      ')}`;
      });
      writeFileSync(`${OUT}/${screen.id}.txt`, lines.join('\n') + (fixed.length ? `\n\nもう出ない（known.json から消す）:\n${fixed.join('\n')}` : '') + '\n');
      if (fixed.length) console.log(`[${screen.id}] もう出ない くずれ（e2e/ui-gate/known.json から消す）:\n  ${fixed.join('\n  ')}`);
      expect(
        fresh.map((k) => `${k}\n      ${found.get(k)!.join('\n      ')}`),
        `新しい くずれ。直すか、直せない理由があれば issue にして ${KNOWN_FILE} に足す`,
      ).toEqual([]);
    });
  }
});

/** GOLD-1 AC20: なかよし パネルの はばは 画面の 60% 以下・左右 16px 以上 あき・ホットバーと 重ならない（3 つの 大きさ） */
test('GOLD-1 AC20: なかよし パネルの はば・すきま・ホットバーと 重ならない（3 つの 大きさ）', async ({ page }) => {
  await page.setViewportSize({ width: SIZES[0].w, height: SIZES[0].h });
  await openNatsukiPanel(page);
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.w, height: s.h });
    await page.evaluate(() => {
      (window.__rikkun as any).step(2);
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const m = await page.evaluate((sel) => {
      const rect = (q: string) => {
        const e = document.querySelector(q) as HTMLElement | null;
        if (!e || e.hidden) return null;
        const b = e.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
      };
      return { panel: rect(sel), hot: rect('#hotbar') ?? rect('.hotbar'), hint: rect('#animal-hint'), vw: innerWidth, vh: innerHeight };
    }, NATSUKI_PANEL);
    const tag = `${s.w}x${s.h}`;
    expect(m.panel, `${tag} パネルが 出ている`).not.toBeNull();
    const p = m.panel!;
    expect(p.w, `${tag} はば 60% 以下（実際 ${p.w.toFixed(0)} / ${m.vw}）`).toBeLessThanOrEqual(m.vw * 0.6 + 0.5);
    expect(p.l, `${tag} 左 16px 以上`).toBeGreaterThanOrEqual(16);
    expect(m.vw - p.r, `${tag} 右 16px 以上`).toBeGreaterThanOrEqual(16);
    expect(p.t >= 0 && p.b <= m.vh, `${tag} 画面の 中`).toBe(true);
    if (m.hot) expect(p.b <= m.hot.t || p.t >= m.hot.b || p.r <= m.hot.l || p.l >= m.hot.r, `${tag} ホットバーと 重ならない`).toBe(true);
    if (m.hint) expect(p.t, `${tag} 照準の 下の 案内の すぐ 下`).toBeGreaterThanOrEqual(m.hint.b - 1);
    await page.screenshot({ path: `${OUT}/natsuki-panel-width-${tag}.png` });
  }
});

/** WEAPON-8 AC17: 風神剣を 持つと 速さの アイコンの 板が ハートの かたまりの すぐ上・左はし・字なし。3 つの 大きさで */
test('WEAPON-8 AC17: 速さアイコンの 板の 位置・大きさ（3 つの 大きさ）', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: SIZES[0].w, height: SIZES[0].h });
  await openFujinHud(page);
  const want = { '1280x800': { gap: 8, size: 43 }, '1440x900': { gap: 9, size: 48 }, '1024x700': { gap: 6.8, size: 36.8 } } as const;
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.w, height: s.h });
    await page.evaluate(() => {
      (window.__rikkun as any).step(2);
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const m = await page.evaluate(() => {
      const r = (q: string) => {
        const e = document.querySelector(q) as HTMLElement | null;
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, text: e.textContent ?? '' };
      };
      const cl = document.querySelector('#hud-self')!.getBoundingClientRect(); // ハートと レベルの かたまり
      const top = cl.top;
      const left = cl.left;
      const hot = document.querySelector('#hotbar, .hotbar') as HTMLElement | null;
      return { plate: r('#buff-plate'), icons: document.querySelectorAll('[data-buff="speed"]').length, top, left, hot: hot ? hot.getBoundingClientRect().left : null, vw: innerWidth, vh: innerHeight };
    });
    const w = want[`${s.w}x${s.h}` as keyof typeof want];
    expect(m.plate, `${s.w}x${s.h} 板が ある`).not.toBeNull();
    const pl = m.plate!;
    expect(m.icons, '速さの 絵は 1 つ').toBe(1);
    expect(pl.text.trim(), '板の 中に 字が ない').toBe('');
    expect(Math.abs(m.top - pl.b - w.gap), `${s.w}x${s.h} すき間 ${w.gap}±1（実際 ${(m.top - pl.b).toFixed(1)}）`).toBeLessThanOrEqual(1);
    expect(Math.abs(pl.l - m.left), `${s.w}x${s.h} 左はし そろい ±1（実際 ${(pl.l - m.left).toFixed(1)}）`).toBeLessThanOrEqual(1);
    expect(Math.abs(pl.w - w.size), `${s.w}x${s.h} はば ${w.size}±4（実際 ${pl.w.toFixed(1)}）`).toBeLessThanOrEqual(4);
    expect(Math.abs(pl.h - w.size), `${s.w}x${s.h} 高さ ${w.size}±4（実際 ${pl.h.toFixed(1)}）`).toBeLessThanOrEqual(4);
    expect(pl.l >= 0 && pl.t >= 0 && pl.r <= m.vw && pl.b <= m.vh, '画面から はみ出さない').toBe(true);
    await page.screenshot({ path: `${OUT}/ac17-hud-fujin-${s.w}x${s.h}.png` });
  }
});

/**
 * CHAR-2 AC34: 切りつめる前と後で 画面が 同じ。
 * 切りつめた絵（ふだん）と もとの格子の絵（?charsheets=orig。開発サーバーだけ）で、同じ場面の画面を撮って ドット単位でくらべる。
 */
test('CHAR-2 AC34: 切りつめる前と後で 画面が ドット単位で 同じ', async ({ browser }) => {
  // 新しい地形（高さ 352）は 1 ステップが重く、CI（GPU なし）では もとの格子の絵の 読みこみに 時間が かかるため 広げる
  test.setTimeout(480_000);
  type Scene = { id: string; held: 'none' | 'katana' | 'yumi'; yaw: number; pitch: number; stance?: number; draw?: boolean };
  const scenes: Scene[] = [
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((yaw) => ({ id: `dir-yaw${yaw}`, held: 'none' as const, yaw, pitch: -10 })),
    { id: 'down', held: 'none', yaw: 0, pitch: -75 },
    { id: 'up', held: 'none', yaw: 0, pitch: 75 },
    ...[0, 1, 2].map((stance) => ({ id: `kamae-${stance}`, held: 'katana' as const, yaw: 45, pitch: -10, stance })),
    { id: 'bow-full-draw', held: 'yumi', yaw: 90, pitch: -10, draw: true },
  ];
  // 読みこみ（page.goto）は 重い。持ち物ごと（なし・刀・弓）に 1 回だけ読んで、場面を 続けて撮る。
  // 2 回（切りつめ・もとの格子）とも 同じ順・同じ手順なので 決定的。かまえは 前の場面からの 差だけ 押す
  const groups = (['none', 'katana', 'yumi'] as const).map((held) => scenes.filter((sc) => sc.held === held));
  const shoot = async (query: string): Promise<Record<string, Buffer>> => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const out: Record<string, Buffer> = {};
    try {
      for (const group of groups) {
        const first = group[0]!;
        await page.goto(`/?nosave=1${query}`);
        await page.waitForFunction(() => window.__rikkun?.ready === true);
        const names = first.held === 'katana' ? CHAR2_KATANA : first.held === 'yumi' ? CHAR2_BOW : ['idle', 'walk', 'run', 'jump'];
        await page.evaluate(() => {
          const h = window.__rikkun! as any;
          h.pause();
          h.achievements.mute(true);
          h.lock.simulate(true);
          h.input.releaseAll();
          h.settings.set('yokaiAutoSpawn', false);
          h.settings.set('yokaiWander', false);
          h.yokai.clear();
          h.time.set(0);
          h.inventory.clear();
          h.blade.setStance('chudan');
        });
        let stanceNow = 0;
        for (const sc of group) {
          await standOnGround(page, 20.5, 20.5, { yaw: sc.yaw, pitch: sc.pitch });
          await page.evaluate((sc) => {
            const h = window.__rikkun! as any;
            if (sc.held !== 'none') {
              h.inventory.setSlot(0, { item: sc.held, count: 1 });
              if (sc.held === 'yumi') h.inventory.setSlot(1, { item: 'ya', count: 5 });
              h.inventory.select(0);
            }
            h.step(1);
          }, sc);
          if (sc === first) {
            // 読みこみは本当の時間で進む。描画を止めて待ち、時間の上限は テスト全体にまかせる（待ちの中で step は回さない。始めの step(1) は 上で 済み）
            await page.evaluate(() => (window.__rikkun! as any).suspendRender(true));
            try {
              await page.waitForFunction((ns) => {
                const st = (window.__rikkun! as any).player.doll().sprite.status;
                return ns.every((n: string) => st?.[n] === 'ready');
              }, names, { timeout: 0 });
            } finally {
              await page.evaluate(() => (window.__rikkun! as any).suspendRender(false));
            }
          }
          // 世界の光とメッシュが落ちつくまで進める（作る順番は 機械の速さで変わる。落ちつけば 2 回の撮影は 同じ世界）
          await page.evaluate(() => {
            const h = window.__rikkun! as any;
            for (let n = 0; (h.world.lightPending() > 0 || h.world.meshStats().pending > 0) && n < 3000; n += 5) h.step(5);
            h.step(2);
            // 待ったステップの数は 機械の速さで ちがい、時刻（太陽・影の向き）に のこる。場面ごとに 時刻をそろえる
            h.time.set(0);
            // 待ったステップの数は 機械の速さで ちがう。キャラの コマの数え（立ち 45 ステップに 1 コマ）を ここから数えなおす
            h.player.doll().sprite.restartMotion();
          });
          const presses = (sc.stance ?? 0) - stanceNow;
          stanceNow = sc.stance ?? 0;
          await page.evaluate(([sc, presses]) => {
            const h = window.__rikkun! as any;
            for (let i = 0; i < presses; i++) {
              h.input.press('stanceNext');
              h.step(1);
              h.input.release('stanceNext');
              h.step(10);
            }
            h.step(30);
            if (sc.draw) {
              h.input.press('primary');
              h.step(45);
            }
          }, [sc, presses] as const);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          out[sc.id] = await page.screenshot();
        }
      }
    } finally {
      await ctx.close();
    }
    return out;
  };
  const packed = await shoot('');
  const orig = await shoot('&charsheets=orig');
  mkdirSync(OUT, { recursive: true });
  const diffs: string[] = [];
  for (const sc of scenes) {
    if (!packed[sc.id]!.equals(orig[sc.id]!)) {
      diffs.push(sc.id);
      writeFileSync(`${OUT}/ac34-${sc.id}-packed.png`, packed[sc.id]!);
      writeFileSync(`${OUT}/ac34-${sc.id}-orig.png`, orig[sc.id]!);
    }
  }
  expect(diffs, 'ちがう場面（ui-gate-report/ac34-*.png）').toEqual([]);
});

/**
 * CHAR-4 AC13: 同じ 場面（立って 中段・yaw 45・pitch −10・1280×800）で HUD を 隠して、ぼくとう と かたなの 3D の 画面を くらべる。
 * ちがう ドットが 1 つ 以上 あり、ぜんぶ キャラの板の 四すみを 画面へ うつした 四角の 中（地面・空は 1 ドットも ちがわない）。
 * 板の 四すみは 窓口から 計算する（板の 中心 = 足もと + (0, 0.95k)、一辺 2k、k = 1.8 ÷ modelH。カメラの 向きは yaw・pitch）。
 */
test('CHAR-4 AC13: ぼくとう と かたなの 画面の ちがいは キャラの板の 四角の 中だけ', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  // 小さい輪（E2E の既定）だと 1 回目と 2 回目で 地面の 1 ドットが ちがうことがある。地面も同じに 撮るため ふだんの輪で（#203）
  await boot(page, true, wide('?nosave=1&town=off')); // TOWN-1 1B-1: 街の 水・あかりが 動いて 2 回の 画面が ずれないよう 街を 作らない 世界で
  await page.addStyleTag({ content: '#hud{display:none !important}' });
  await page.evaluate(() => {
    const h = window.__rikkun! as any;
    h.settings.set('yokaiAutoSpawn', false);
    h.settings.set('yokaiWander', false);
    h.yokai.clear();
    h.time.set(0);
    h.inventory.clear();
  });
  await standOnGround(page, 20.5, 20.5, { yaw: 45, pitch: -10 });
  await page.evaluate(() => {
    const h = window.__rikkun! as any;
    h.inventory.setSlot(0, { item: 'bokuto', count: 1 });
    h.inventory.setSlot(1, { item: 'katana', count: 1 });
    h.inventory.select(0);
    h.step(1);
  });
  await waitSpritesReady(page, CHAR2_KATANA);

  const shoot = async (slot: number): Promise<Buffer> => {
    await page.evaluate(async (slot) => {
      const h = window.__rikkun! as any;
      h.inventory.select(slot);
      h.step(1);
      await h.world.settle({ full: true }); // 輪の読みこみ（生成）も おわってから撮る。光とメッシュの pending だけだと 生成中の列が あとから 出る（#203）
      for (let n = 0; (h.world.lightPending() > 0 || h.world.meshStats().pending > 0) && n < 3000; n += 5) h.step(5);
      h.step(2);
      h.time.set(0);
      h.player.doll().sprite.restartMotion();
      h.step(30);
    }, slot);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return page.screenshot();
  };
  const a = await shoot(0);
  const b = await shoot(1);
  const b2 = await shoot(1);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/ac13-bokuto.png`, a);
  writeFileSync(`${OUT}/ac13-katana.png`, b);
  expect(b.equals(b2), '同じ かたなを 2 回 撮ると 同じ（場面が 決定的）').toBe(true);

  // 板の 四すみを 画面へ うつす
  const quad = await page.evaluate(async () => {
    const h = window.__rikkun! as any;
    const p = h.player.get();
    const cam = h.camera.get();
    const fovDeg = h.camera.fov() as number;
    const modelH = (await (await fetch('./models/char/girl/atlas.json')).json()).modelH as number;
    const k = 1.8 / modelH;
    const sprite = h.player.doll().sprite;
    const yaw = (p.yaw * Math.PI) / 180;
    const pitch = (p.pitch * Math.PI) / 180;
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const r = [Math.cos(yaw), 0, Math.sin(yaw)];
    const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const u = cross(r, f);
    const cpos = [cam.position.x, cam.position.y, cam.position.z];
    const center = [p.position.x, p.position.y + 0.95 * k, p.position.z];
    // 板の 向き（src/char/sprite.ts と 同じ）
    let bx: number[];
    let by: number[];
    const dx = cpos[0]! - p.position.x;
    const dz = cpos[2]! - p.position.z;
    if (sprite.tier === 0) {
      const ang = Math.atan2(dx, dz);
      bx = [Math.cos(ang), 0, -Math.sin(ang)];
      by = [0, 1, 0];
    } else {
      let z = [dx, cpos[1]! - center[1]!, dz];
      const zl = Math.hypot(z[0]!, z[1]!, z[2]!);
      z = z.map((v) => v / zl);
      let x = [r[0]!, r[1]!, r[2]!];
      const d = dot(x, z);
      x = x.map((v, i) => v - d * z[i]!);
      const xl = Math.hypot(x[0]!, x[1]!, x[2]!);
      bx = x.map((v) => v / xl);
      by = cross(z, bx);
    }
    const half = k; // 一辺 2k
    const W = 1280;
    const H = 800;
    const th = Math.tan((fovDeg * Math.PI) / 360);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const P = center.map((c, i) => c + half * sx! * bx[i]! + half * sy! * by[i]!);
      const v = P.map((c, i) => c - cpos[i]!);
      const depth = dot(v, f);
      const nx = dot(v, r) / depth / (th * (W / H));
      const ny = dot(v, u) / depth / th;
      return { x: ((nx + 1) / 2) * W, y: ((1 - ny) / 2) * H };
    });
    return { corners, tier: sprite.tier as number };
  });

  // ちがう ドットを 数える（ページの 中で PNG を 読む）
  const toB64 = (buf: Buffer) => buf.toString('base64');
  const diff = await page.evaluate(async ({ a, b }) => {
    const load = async (s: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${s}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    };
    const A = await load(a);
    const B = await load(b);
    const pts: [number, number][] = [];
    for (let i = 0; i < A.data.length; i += 4) {
      if (A.data[i] !== B.data[i] || A.data[i + 1] !== B.data[i + 1] || A.data[i + 2] !== B.data[i + 2]) {
        const px = i / 4;
        pts.push([px % A.width, Math.floor(px / A.width)]);
      }
    }
    return { w: A.width, h: A.height, pts };
  }, { a: toB64(a), b: toB64(b) });

  expect(diff.w).toBe(1280);
  expect(diff.pts.length, 'ぼくとう と かたなで ちがう ドットが 1 つ 以上').toBeGreaterThan(0);
  // 点が 四角形（凸）の 中に あるか。1 ドットぶんの よゆうを みる
  const q = quad.corners;
  const inside = (x: number, y: number): boolean => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const p1 = q[i]!;
      const p2 = q[(i + 1) % 4]!;
      const cr = (p2.x - p1.x) * (y - p1.y) - (p2.y - p1.y) * (x - p1.x);
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const d = cr / len;
      if (Math.abs(d) <= 1) continue;
      const sg = Math.sign(d);
      if (sign === 0) sign = sg;
      else if (sg !== sign) return false;
    }
    return true;
  };
  const outside = diff.pts.filter(([x, y]) => !inside(x! + 0.5, y! + 0.5));
  const xs = diff.pts.map((p) => p[0]!);
  const ys = diff.pts.map((p) => p[1]!);
  console.log(`[AC13] tier ${quad.tier}, ちがうドット ${diff.pts.length}, 範囲 x ${Math.min(...xs)}〜${Math.max(...xs)} y ${Math.min(...ys)}〜${Math.max(...ys)}, 板の四すみ ${q.map((c) => `(${c.x.toFixed(0)},${c.y.toFixed(0)})`).join(' ')}, 四角の外 ${outside.length}`);
  expect(outside.slice(0, 5), '板の 四角の 外で ちがうドット').toEqual([]);
});

test('道具が わるい例を 見つける', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent(`<!doctype html><html><body style="margin:0;font:16px sans-serif">
    <div id="t">
      <div id="off" style="position:absolute;left:700px;top:10px;width:300px;height:40px">はみだす</div>
      <button id="spill" style="position:absolute;left:10px;top:80px;width:60px;height:48px;white-space:nowrap">ながい ながい なまえ</button>
      <div style="position:absolute;left:10px;top:160px;width:80px;height:30px;overflow:hidden"><span id="clip" style="white-space:nowrap">きれる きれる きれる</span></div>
      <div id="a" style="position:absolute;left:10px;top:220px">かさなる</div>
      <div id="b" style="position:absolute;left:20px;top:224px">かさなる</div>
      <button id="small" style="position:absolute;left:10px;top:280px;width:30px;height:20px">x</button>
      <button id="wrap" style="position:absolute;left:10px;top:330px;width:70px;height:60px">あそぼう！</button>
      <div style="position:absolute;left:300px;top:100px;height:100px;width:120px;overflow-y:auto"><div style="height:300px">スクロールの 中は よい</div><div>した</div></div>
    </div></body></html>`);
  const kinds = (await checkLayout(page, ['#t'])).map((i) => `${i.kind} ${i.target}`);
  const has = (re: RegExp) => expect(kinds.some((k) => re.test(k)), `${re} が ない: ${kinds.join(' / ')}`).toBe(true);
  has(/^offscreen div#off/);
  has(/^spill button#spill/);
  has(/^clipped span#clip/);
  has(/^overlap div#a.* と div#b/);
  has(/^small button#small/);
  has(/^wrap button#wrap/);
  expect(kinds.filter((k) => k.includes('した') || k.includes('スクロール')), 'スクロールで見られる物は 出さない').toEqual([]);
});

/**
 * START-1 AC12: パネルの はば 648 ±4・上下 まん中 ±4・はみ出さない・押せる物は 高さ 64 以上・字は ひらがな・カタカナ・数字だけ・
 * えらんだ物と ほかの物の 地の 色が ちがう（3 つの 大きさ）。パネル = data-testid の 要素そのもの（仕様 §3.3）。
 * 高さは §3.3 の 536（1 枚目）に ±8（絵文字の 行の 高さで ゆれる 分）。
 * WORLD-1 §3.1 で 2 枚目が 変わった: 高さは 画面の 高さ 860 以上で 828・未満で 658（±4）。2 枚目の 押せる物は 56 以上、かな・数字の ボタンは 44 以上。
 */
test('START-1 AC12: スタートメニューの 位置・大きさ・字・えらんだ物の 色（3 つの 大きさ）', async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: SIZES[0].w, height: SIZES[0].h });
  await makeSavedWorld(page, { digits: '1234', strength: 'easy' });
  await openStartMenu(page, '?menu=1');

  const SYMBOLS = /[\p{Extended_Pictographic}\uFE0F\u200D▶◀⌫✦✨★]/gu;
  const OK_TEXT = /^[ぁ-ゟ゠-ヿー0-9、。！？・,.\s]*$/;
  const groups = ['start-char-', 'start-weight-', 'start-strength-'];

  const measure = (panelId: string, wantH: (viewportH: number) => number, tol: number, minH: number) => async (size: { w: number; h: number }) => {
    await page.setViewportSize({ width: size.w, height: size.h });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(
      ({ panelId, groups, minH, low }) => {
        const panel = document.querySelector(`[data-testid="${panelId}"]`) as HTMLElement;
        const b = panel.getBoundingClientRect();
        const small = [...panel.querySelectorAll<HTMLElement>('button')]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => ({ id: e.getAttribute('data-testid') ?? e.textContent ?? '', h: e.getBoundingClientRect().height }))
          .filter((e) => e.h < (new RegExp(low).test(e.id) ? 44 : minH) - 0.5);
        const outside = [...panel.querySelectorAll<HTMLElement>('button, [data-testid]')]
          .map((e) => ({ id: e.getAttribute('data-testid') ?? '', r: e.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5))
          .map((e) => e.id);
        const sig = (e: Element) => {
          const c = getComputedStyle(e);
          return [c.backgroundColor, c.backgroundImage, c.borderTopColor].join('|');
        };
        const diffs: string[] = [];
        for (const g of groups) {
          const els = [...panel.querySelectorAll<HTMLElement>(`[data-testid^="${g}"]`)].filter((e) => e.getAttribute('aria-pressed') !== null);
          const on = els.filter((e) => e.getAttribute('aria-pressed') === 'true');
          const off = els.filter((e) => e.getAttribute('aria-pressed') === 'false');
          if (els.length && on.length !== 1) diffs.push(`${g}: aria-pressed=true が ${on.length} こ`);
          for (const o of off) if (on[0] && sig(o) === sig(on[0])) diffs.push(`${g}: ${o.getAttribute('data-testid')} の 地の 色が えらんだ物と 同じ`);
        }
        return { left: b.left, top: b.top, w: b.width, h: b.height, vw: innerWidth, vh: innerHeight, small, outside, diffs, text: panel.textContent ?? '', html: panel.innerHTML, scrollW: panel.scrollWidth, clientW: panel.clientWidth };
      },
      { panelId, groups, minH, low: KANA_BUTTON.source },
    );
    const where = `${panelId} ${size.w}×${size.h}`;
    expect(Math.abs(m.w - 648), `${where}: パネルの はば ${m.w}`).toBeLessThanOrEqual(4);
    expect(Math.abs(m.left - (m.vw - m.w) / 2), `${where}: 左右 まん中 (left ${m.left})`).toBeLessThanOrEqual(4);
    expect(Math.abs(m.top - (m.vh - m.h) / 2), `${where}: 上下 まん中 (top ${m.top}, h ${m.h})`).toBeLessThanOrEqual(4);
    expect(Math.abs(m.h - wantH(size.h)), `${where}: 高さ ${m.h}（${wantH(size.h)} のはず）`).toBeLessThanOrEqual(tol);
    expect(m.small, `${where}: 高さが たりない ボタン`).toEqual([]);
    expect(m.outside, `${where}: 画面から はみ出す`).toEqual([]);
    expect(m.diffs, `${where}: えらんだ物の 色`).toEqual([]);
    expect(findUnrubiedKanji(m.html), `${where}: 漢字`).toEqual([]);
    expect(m.text.replace(SYMBOLS, '').replace(/\s+/g, ' '), `${where}: ひらがな・カタカナ・数字 いがいの 字`).toMatch(OK_TEXT);
  };

  const first = measure('start-menu', () => 536, 8, 64);
  for (const s of SIZES) await first(s);

  await page.setViewportSize({ width: SIZES[0].w, height: SIZES[0].h });
  await toNewScreen(page);
  await pressDigits(page, '1234');
  const second = measure('start-new-screen', newScreenPanelH, 4, 56);
  for (const s of SIZES) await second(s);

  // シード 9 けた: まどに 入りきり、パネルも かわらない
  for (let i = 0; i < 4; i++) await startTid(page, 'start-key-back').click();
  await pressDigits(page, '999999999');
  for (const s of SIZES) {
    await second(s);
    const fits = await startTid(page, 'start-seed').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits, `${s.w}×${s.h}: シード 9 けたが まどに 入る`).toBe(true);
  }
});
