// main.ts の 流れ 1: 起動・音・世界・保存の 読みこみ・描画と 時刻。作る順は そのまま（上から 順に 呼ぶ）。
import { terrainFor } from '../../world/gen/terrain';
import { waterV2SpringsIn } from '../../world/gen/waterV2Hook';
import { preloadLegendSounds } from '../../fx/legendSounds';
import { preloadGetaSounds } from '../../fx/getaSounds';
import { playCraft } from '../../fx/craftSounds';
import { WORLD_HEIGHT, SEA_Y } from '../../contracts';
import { Lighting, Sky } from '../../sky';
import { setChestWorldReader } from '../../world/render/looks/chestLooks';
import { TimeOfDayImpl } from '../../time';
import { FX_SETTINGS } from '../../fx/config';
import { createBrowserTitleSound } from '../../fx/titleSound';
import { yakataChordOf } from '../../fx/bgm/hook';
import { createYakataScene } from '../../fx/bgm/yakataScene';
import { yakataSoundTable } from '../../fx/yakataSoundTable';
import { SoundFx } from '../../fx/sound';
import { createAudioSettings } from '../../fx/audioConfig';
import { AudioMixer } from '../../fx/audioMixer';
import { BgmPlayer } from '../../fx/bgm/BgmPlayer';
import { BgmSceneTracker } from '../../fx/bgm/scene';
import { createAudioPersistence } from '../../ui/soundSettingsModel';
import { parseSaveOptions, compressionAvailable, openIdb, requestPersist, shouldReset } from '../../save';
import { canReadWorld, openWorld, seedOfStored } from '../../save/openWorld';
import { saveIdFor } from '../../save/saveId';
import { createWorldShelf, newSaveId } from '../../save/worlds';
import { MemoryBackend, type PersistBackend } from '../../save/backend';
import { setRing } from '../../world/stream/ring';
import { createWorldInfo } from '../../world/gen/worldInfo';
import { bindFarmShafts } from '../../world/gen/farmPlacement';
import { setShaftsOn, shaftWorldFor, type ShaftWorld } from '../../world/gen/mineShafts';
import { Game } from '../../game/Game';
import { wireCaveView } from './caveView';
import { buildScenery } from '../../game/scenery';
import { ArrayVoxelWorld } from '../../world/VoxelWorld';
import { GEN_CONFIG } from '../../world/gen/config';
import { installMicroCountries } from '../../world/gen/microCountry';
import { WorldRenderer } from '../../world/render/WorldRenderer';
import { viewFarOf } from '../../world/render/config';
import { decideFrameClock } from '../../world/frameClock';
import { setKataTable } from '../../world/render/looks';
import { decideKata } from '../../world/render/looks/kata';
import { createStartBoot } from '../../start/startBoot';
import { SAVE_BOOT_TIMEOUT_MS, saveLastSeed } from '../../start/lastWorld';
import { decideWeightedStart } from '../../start/weightPref';
import { decideStrength, strengthToSave } from '../../yokai/strengthPref';
import { playWeapon } from '../../fx/weaponSounds';
import { bootTown, wireTownSmoke } from './town';
import { createShared } from './shared';
import { wireScreenLock } from './screenLock';
import { createWaterSystem } from '../../world/water/waterSystem';

export async function wireBoot() {
  const shared = createShared();

  const container = document.getElementById('game')!;
  const hud = document.getElementById('hud')!;

  /** URL の ?seed=数 で世界を変えられる（なければふだんのシード） */
  function readSeed(): number {
    const raw = new URLSearchParams(location.search).get('seed');
    const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
    return Number.isInteger(n) ? n : GEN_CONFIG.defaultSeed;
  }

  const game = new Game(container);

  // SOUND-1: 音（ミキサー → BGM → 効果音の順に作る。AudioContext は ミキサーだけが作る）
  const audioSettings = createAudioSettings();
  const audioPersist = createAudioPersistence(window.localStorage, audioSettings, FX_SETTINGS); // ?nosave=1 でも音の設定は保存する
  audioPersist.load();
  const mixer = new AudioMixer(audioSettings);
  const bgm = new BgmPlayer(mixer);
  const bgmScene = new BgmSceneTracker(audioSettings);
  const yakataScene = createYakataScene(yakataSoundTable()); // MINE-1F: やかたの 音の 場面〔毎ステップ wireMine が すすめる〕
  const fxSound = new SoundFx({ output: () => mixer.output(), chord: () => yakataChordOf(yakataScene.state()) ?? bgm.chord(), onBig: () => mixer.duck() });
  // 二つ名の出現音（音ファイル）。効果音と同じミキサーの sfx バスに流す。プレイヤーの 最初の 操作のあとで 読みこむ（それまで AudioContext を 作らない）
  const titleSound = createBrowserTitleSound(
    () => FX_SETTINGS.fxVolume,
    () => mixer.output()?.ctx ?? null,
    () => mixer.output()?.destination ?? null,
  );
  {
    const warm = (): void => {
      window.removeEventListener('pointerdown', warm, true);
      window.removeEventListener('keydown', warm, true);
      mixer.unlock(); // 先に AudioContext を作ってから読む（下の unlock と同じ。何度呼んでもよい）
      void titleSound.preload();
      void preloadLegendSounds(fxSound);
      void preloadGetaSounds(fxSound); // 明珍下駄の 足音（最初の 操作の あとに 1 回）
    };
    window.addEventListener('pointerdown', warm, true);
    window.addEventListener('keydown', warm, true);
  }
  // START-1: 世界を 作る 前に スタートメニュー（URL に 指定が あるときは 出さない。仕様 §4.1）
  const saveOptions = parseSaveOptions(location.search);
  let store: Storage | null = null;
  try {
    store = saveOptions.nosave ? null : window.localStorage;
  } catch {
    store = null;
  }
  // IndexedDB が 開かない・返事がないときも ゲームは始める（3 秒でやめて 保存なしで遊ぶ）
  const sleepNull = () => new Promise<null>((ok) => setTimeout(() => ok(null), SAVE_BOOT_TIMEOUT_MS));
  const idbOpening = store && compressionAvailable() ? Promise.race([openIdb(), sleepNull()]) : Promise.resolve(null);
  const screenLock = wireScreenLock(); // LOCK-1
  const startBoot = createStartBoot();
  window.__rikkun = { start: startBoot.hook } as unknown as NonNullable<typeof window.__rikkun>; // メニューの あいだは 窓口 start だけ
  const nSections = Math.ceil(WORLD_HEIGHT / 16);
  let startPlan = await startBoot.run({
    search: location.search,
    store,
    shelf: idbOpening.then((db) => (db && store ? createWorldShelf({ db, store, nSections }) : null)),
    newSaveId: () => idbOpening.then((db) => newSaveId(db ?? new MemoryBackend(), Math.random)),
    envStartMenu: import.meta.env.VITE_START_MENU as string | undefined,
    sound: (name) => (name === 'dry' ? playWeapon(fxSound, 'dry') : playCraft(fxSound, name)), // tab・sparkle = 作る音、dry = ゆみの ぽよん
    readSeed,
  });
  let idb: PersistBackend | null = await idbOpening;
  // WORLD-1 §5: えらんだ 世界が 読めなければ 一覧へ もどる。前からの 世界の シードは 本体の meta が 正しい（一覧で 分からない 世界も ある）
  let storedSeed: number | null = null;
  while (startPlan.world?.kind === 'continue') {
    const { saveId } = startPlan.world;
    if (await canReadWorld(idb, saveId, true, SAVE_BOOT_TIMEOUT_MS)) storedSeed = await seedOfStored(idb, saveId, SAVE_BOOT_TIMEOUT_MS);
    if (storedSeed !== null) {
      saveLastSeed(store, storedSeed);
      break;
    }
    startPlan = await startBoot.failed(saveId);
  }
  const pick = startPlan.world;

  // 世界: 入れ物（空）→ 列は ChunkStream が プレイヤーのまわりから 近い順に 読みこむ・捨てる（VOX-D）
  const world = new ArrayVoxelWorld({ x: 0, z: 0 });
  world.edgeClosedBelow = SEA_Y - 8; // 読みこんでいない列の横は、海ゆかより下は ふさがっているとみなす（地下の「見えない」印）
  const seed = storedSeed ?? startPlan.seed;
  installMicroCountries(world, seed);
  // WATER-1: 水の 流れ(setBlock の フックを つなぐ。毎ステップ step.ts が update、列の 読みこみ・手放しは StreamHost が知らせる)
  // MAGMA-SPAWN: 自然の 滝の ある 生成の 列だけ わきどころを さがす
  const springsIn = (cx: number, cz: number): boolean => terrainFor(seed).liquid.pondsIn(cx * 16, cz * 16, cx * 16 + 15, cz * 16 + 15).some((p) => p.fall !== null) || waterV2SpringsIn(seed, cx, cz, shafts); // ?water=v2: 山の 滝・川の わきどころ
  const water = createWaterSystem({ world, tick: () => game.tick, seed, springsIn });
  let shafts: ShaftWorld | undefined; // 保存を 読んだ あとで 作る〔island は それを あとから 聞く〕
  const island = createWorldInfo(seed, world, () => shafts);
  // 保存（VOX-F）: IndexedDB から さわった列を 世界に入れる。描画の前に（光が 最初から 正しくなるように）
  // 前の世界（'main'・'seed-N'）とは別の名前。前の世界は読まず、消さない（VOX-B）
  const saveId = pick?.saveId ?? saveIdFor(seed);
  if (idb) requestPersist();
  // 起動で読むのは meta と 列のキーの一覧だけ（列の中身は いるときに 1 列ずつ。VOX-D D1）
  const opened = await openWorld({
    db: idb,
    store,
    seed,
    saveId,
    // 公開したゲームの ?reset=1 は 何もしない（#169）。メニューで えらんだ 世界にも 効かせない
    reset: !pick && shouldReset(saveOptions.reset, import.meta.env.DEV),
    mustExist: pick?.kind === 'continue',
    timeoutMs: SAVE_BOOT_TIMEOUT_MS,
  });
  idb = opened.db;
  const { restored } = opened;
  const newWorldName = pick?.kind === 'new' ? pick.name : '';
  // MINE-1C: 1 つの 世界に ShaftWorld は 1 つだけ。openStoredKeys が 計画ずみの ものを 引く〔古い 列の 一覧と はじまりの 坑道の 場所つき〕。生成・先読み・実績・surface・置きものが みんな これを 見る
  if (new URLSearchParams(location.search).get('mine') === '0') setShaftsOn(false); // くらべ用: 坑道を 作らない（性能ループ。§4.9。保存も しない）
  shafts = shaftWorldFor(seed, restored.oldCols, restored.shaftStart);
  if (restored.shaftStart === undefined) restored.shaftStart = shafts.startEntrance(); // meta に 書いて 次から 同じ（なければ null ＝ さがした）
  bindFarmShafts(shafts);
  bootTown(seed, restored, location.search, shafts); // TOWN-1 1B-1: 最初の 列を 作る 前に 街を きめる
  return {
    shafts, shared, hud, game, audioSettings, audioPersist, mixer, bgm, bgmScene, yakataScene, fxSound, titleSound, saveOptions,
    store, startBoot, startPlan, world, water, seed, island, saveId, idb, restored, screenLock,
    priorInfo: opened.prior, newWorldName,
  };
}

type WiredBoot = Awaited<ReturnType<typeof wireBoot>>;

export function wireRender(deps: WiredBoot) {
  const { shared, startPlan, store, restored, world, island, game } = deps;
  // 小ブロックの半径（?microR=0|16|24|28。F3 を出して F4 でも切りかえる。VOX-E）。
  // E2E のサーバー（VITE_MICRO_DEFAULT=off）は 0 = 小ブロックなし。最初の列の段から効くよう 作るときに渡す（#180）
  // 1 コマの仕事を 時間で決めるか 数で決めるか（E2E のサーバー VITE_FRAME_CLOCK=count は数。#179）
  // 輪の大きさ（?ring=full|small。E2E のサーバーは VITE_RING_DEFAULT=small。#203）。WorldRenderer を作る前に 1 回だけ決める
  // ブロックの型（?kata=off|4|8|16 と &kataUnder=K。#202）。メッシュを作る前に決める
  setKataTable(decideKata(location.search));
  // START-1 §4.4: おもさ（かるい・ふつう・きれい）→ 小ブロックの半径・輪・かげ。URL ＞ E2E の 環境変数 ＞ おもさ ＞ 今の きまり
  const weighted = decideWeightedStart({
    search: location.search,
    weight: startPlan.weight,
    env: {
      shadow: import.meta.env.VITE_SHADOW_DEFAULT as string | undefined,
      micro: import.meta.env.VITE_MICRO_DEFAULT as string | undefined,
      ring: import.meta.env.VITE_RING_DEFAULT as string | undefined,
    },
    shadowStore: store,
  });
  setRing(weighted.ring);
  // START-1 §4.3: つよさ（URL ＞ 保存 ＞ メニューで えらんだ 物 ＞ ふつう）。保存に 書く 値は 保存の 値（URL では 書きかえない）
  const strengthLevel = decideStrength(location.search, restored.meta, startPlan.strength);
  const strengthToWrite = strengthToSave(location.search, restored.meta, startPlan.strength);
  const frameClock = decideFrameClock(location.search, import.meta.env.VITE_FRAME_CLOCK as string | undefined);
  const renderer = new WorldRenderer(world, weighted.microR, frameClock);
  if (new URLSearchParams(location.search).get('meshSlice') === 'off') renderer.config.meshSlice = false; // 小ブロックを 分けずに 1 回で作る（見くらべ・perf 用）
  setChestWorldReader((x, y, z) => world.getBlock(x, y, z)); // 宝箱の 向き〔区を 作る ときに 読む。最初の 区より 前に 入れる〕
  renderer.enableStreaming();
  renderer.setViewer(island.spawn().x, island.spawn().z);
  renderer.attach(game.scene);
  wireCaveView(game, renderer); // #405: 地上から 見えない 地下は 描かない
  wireTownSmoke(game); // TOWN-1 1B-2: かじやの けむり
  const lighting = new Lighting();
  const sceneBefore = new Set(game.scene.children);
  buildScenery(game.scene);
  for (const child of game.scene.children) if (!sceneBefore.has(child)) lighting.registerTree(child, 'block');
  for (const m of renderer.materials()) lighting.register(m, 'block');
  const time = new TimeOfDayImpl();
  const timeSettings = time.settings;
  const sky = new Sky({ scene: game.scene, time, timeSettings, lighting, light: renderer.light, focus: () => shared.controller.state.position, viewFar: () => viewFarOf(renderer.config) });
  renderer.config.skyDiscs = [sky.sun, sky.moon]; // 重なる 所は 遠くても 描く（PERF-DUO-1 D）
  game.onBeforeRender(() => sky.applyFog()); // せっていを 開いた まま 変えても すぐ 効く（PERF-DUO-1 D）
  return {
    weighted, strengthLevel, strengthToWrite, frameClock, renderer, lighting, time, timeSettings, sky,
  };
}

export type WiredRender = WiredBoot & ReturnType<typeof wireRender>;
