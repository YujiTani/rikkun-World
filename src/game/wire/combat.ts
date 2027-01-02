// main.ts の 流れ 4: 戦い・道具・レジェンダリー・たんす・作る・農業・掘る。
import { noKnockdownOf } from '../../combat/knockStop';
import { withTownTalk } from './townTalkPort';
import { createTenshiWire } from './tenshiWire';
import { tenshiNoFall } from '../../player/tenshiMove';
import { BLOCK_INDEX } from '../../world/blocks/blockTypes';
import { aimPivot } from '../../camera/pivot';
import { PlayerCombatImpl } from '../../combat';
import { bindWho } from '../../duo/credit';
import { baseCamDistance, worldPassActive } from '../../duo/rules';
import type { YokaiWorld } from '../../contracts';
import { ArmorSystemImpl, CraftSystemImpl, FurnaceWorld } from '../../craft';
import { ToolSystemImpl } from '../../tools';
import { createBladeSystem } from '../../tools/blade/BladeSystem';
import { createWeaponDamage } from '../../tools/blade/weaponDamage';
import { createParry } from '../../combat/parry';
import { ParryFx } from '../../fx/parryFx';
import { playLegend, startLegendLoop, startLegendOneShot } from '../../fx/legendSounds';
import { createLegendSystem } from '../../legend/LegendSystem';
import { createWaveSystem } from '../../legend/WaveSystem';
import { createSpiralDebris } from '../../legend/spiralDebris';
import { createChargeLight } from '../../legend/chargeLight';
import { pointOnScreen, FIRST_DEPTH, CHEST_UP, newHandInfo, computeHand } from '../../legend/handPos';
import { WindWaveFx } from '../../fx/windWaveFx';
import { KokuryuInkFx } from '../../fx/kokuryuInkFx';
import { YatagarasuFx } from '../../fx/yatagarasuFx';
import { HammerSlamFx } from '../../fx/hammerSlamFx';
import { playHammer } from '../../fx/hammerSounds';
import { LEGEND4_TUNING } from '../../content/items/legend4Tuning';
import { createHammerSystem, type HammerSystem } from '../../tools/hammer/HammerSystem';
import { SpiralFx } from '../../fx/spiralFx';
import { createWaveView3D } from '../../legend/waveView';
import { ChargeLightFx } from '../../fx/chargeLightFx';
import { NijiFx } from '../../fx/nijiFx';
import { SlashFx } from '../../fx/slashFx';
import { FujinOrbitFx } from '../../fx/fujinOrbitFx';
import { RaijinStormFx } from '../../fx/raijinStormFx';
import { createDomeGrains } from '../../legend/domeGrains';
import { createBuffModel } from '../../ui/buffIconsModel';
import { createLegendFx } from './legendFx';
import { tekkoBladeMulOf } from '../../craft/samuraiPower';
import { GetaStepper } from '../../craft/geta';
import { playGeta } from '../../fx/getaSounds';
import { chargeOf } from '../../legend/defs';
import type { SwingAnim } from '../../contracts';
import { StorageSystem } from '../../storage/StorageSystem';
import { ItemDropper, DropController } from '../../storage/ItemDropper';
import { playStorage } from '../../fx/storageSounds';
import { LevelSystem } from '../../level';
import { createRng } from '../../world/gen/random';
import type { DigM4Deps } from '../../dig/digPorts';
import type { HarapanRoll } from '../../drops/harapan';
import { DigSystemImpl } from '../../dig';
import { createFarmSystem } from '../../farm';
import { setWaterCapacity } from '../../ui/waterGauge';
import { createSprinklers } from '../../farm/sprinkler';
import { Pet } from '../../farm/pet';
import { createWatering } from '../../farm/watering';
import { createBucket } from '../../farm/bucket';
import { setCanCapacitySource } from '../../tools/durability';
import { raycastBlocks, lookDirection } from '../../dig/raycast';
import { pickAimAssist } from '../../camera/aimAssist';
import { wireBowAutoAim } from './bowAim';
import { computeFarmPlacement } from '../../world/gen/farmPlacement';
import { NO_SWINGS } from './shared';
import { wireGadgets } from './gadgets';
import { wireSeat } from './seat';
import { playSleepJingle } from '../../fx/sleepJingle';
import type { WiredDrops } from './inventory';
import { createScrollPort } from './scrollPort';
import { bladeWearPerHit } from '../../content/items/legend4Wear';
import { townInside } from './town';
import { townDigPort } from './townRepair';

const KOGETA = BLOCK_INDEX.kogeta;
const SIDES: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** 家の 守りに 必要な 口（`HouseSystem` が 合う） */
interface HouseLike {
  build: { builder: { locked(x: number, y: number, z: number): boolean }; useLevel(x: number, y: number, z: number): unknown; useTamp(x: number, y: number, z: number): unknown };
}

/**
 * HOUSE-1C PR-2: 建築中の 場所の 守りと みずもり・どうづき（1P・2P で 同じ 物。COOP-1 5b・AC135）。
 * 家は あとから 作る ので 関数で 包む。まだ ない（null）ときは 守らず、何も しない
 */
export function createBuildPort(house: () => HouseLike | null | undefined): NonNullable<DigM4Deps['build']> {
  return {
    locked: (x, y, z) => house()?.build.builder.locked(x, y, z) ?? false,
    level: (x, y, z) => {
      house()?.build.useLevel(x, y, z);
    },
    tamp: (x, y, z) => {
      house()?.build.useTamp(x, y, z);
    },
  };
}

/** GOLD-1 §4.7: はらぱんみみず の くじ。1 つの くじを 1P と 2P が 引く（COOP-1 5b・AC133） */
export function createHarapanPort(roll: Pick<HarapanRoll, 'block'>): NonNullable<DigM4Deps['harapan']> {
  return (id, y) => roll.block(id, y);
}

export function wireWeapons(deps: WiredDrops) {
  const {
    shared, game, inventory, craftConfig, w2, world, controller, digCfg, combatCfg, toolConfig, fxSound,
    seed, screen, rig,
  } = deps;
  // 実績は あとで作る（たいきゅうの へった量を わたす先）
  // 経験値とレベル（妖怪をたおすと入る。レベルアップでハート全回復）
  const level = new LevelSystem({
    tick: () => game.tick,
    requestSave: () => shared.requestSave(),
    onLevelUp: () => shared.combat.healFull(),
  });
  const armor = new ArmorSystemImpl(inventory, craftConfig, { settings: () => w2, tick: () => game.tick });
  const tools = new ToolSystemImpl({
    inventory,
    world,
    player: () => controller.state,
    yokai: () => shared.yokaiManager,
    base: { dig: digCfg, combat: combatCfg },
    config: toolConfig,
    settings: w2,
  });
  const blade = createBladeSystem({
    world,
    yokai: () => shared.yokaiManager!,
    settings: w2,
    // WEAPON-7: レジェンダリーの 強さは 設定 `legendary` の power（ふつうの 刀は 今の 表）
    // 虹は 1 本ごとの 強さ（手に 持っている 1 本）
    // SAMURAI-1 §4.5: 明珍手甲を 着ていれば 刀の 強さ × 1.5（わざの 倍率の 前に かける）
    weaponDamage: createWeaponDamage({ settings: w2, base: toolConfig.weaponDamage, held: () => inventory.held(), armor }),
    onHit: () => {
      inventory.wearHeld(bladeWearPerHit(inventory.held()?.item, w2.toolWear.blade.hit));
    },
    lunge: (dx, dz) => controller.lunge(dx, dz),
    tick: () => game.tick,
  });
  // WEAPON-7: レジェンダリー武器の ため・ためわざ（落雷）。たいきゅうは 1 体 以上に 当たった ときだけ 1
  const legend = createLegendSystem({
    world,
    yokai: () => shared.yokaiManager!,
    settings: w2,
    tick: () => game.tick,
    onWear: () => {
      inventory.wearHeld(1);
    },
    sound: (n) => playLegend(fxSound, n),
    // WEAPON-8 §3.6: ため音は 続く 音。剣ごとの 味（風神 / 雷神）は ためわざの しゅるいで えらぶ
    loop: (name) => (name === 'domePull' ? startLegendLoop(fxSound, name) : startLegendLoop(fxSound, name, chargeOf(w2, inventory.held()?.item ?? null)?.kind === 'spiral' ? 'fujin' : chargeOf(w2, inventory.held()?.item ?? null)?.kind === 'shining' ? null : 'raijin')),
    // WEAPON-8: らせんの かぜは F6 に 体の 点 B（足もと + 1.4）から
    powerMul: (item) => tekkoBladeMulOf(armor, item), // SAMURAI-1: 雷・ドームの 強さ P × 手甲
    launchSpiral: (a) => {
      const p = controller.state.position;
      waveSys.launchSpiral({ item: a.item, dirDeg: a.dirDeg, body: { x: p.x, y: p.y + 1.4, z: p.z } });
    },
    seed,
    // COOP-1 4d-2: シャイニングの 引きの もどり先は ふだんの きょり（2 人 5.0・1 人 4.0）。毎回 読む
    baseDistance: () => baseCamDistance(shared.duoCamDistance),
  });
  const nijiC = { x: 0, y: 0, z: 0 };
  const nijiCenter = (p: { x: number; y: number; z: number }) => {
    nijiC.x = p.x;
    nijiC.y = p.y + 0.9;
    nijiC.z = p.z;
    return nijiC;
  };
  screen.canOpen = () => !legend.locked();
  const waveView3d = createWaveView3D(game.camera);
  // WEAPON-7 PR2: 風神剣の 真空波（ふつうの わざの 当たりの はじめの F に 1 つ。たいきゅうは へらさない）
  const waveSys = createWaveSystem({
    world,
    yokai: () => shared.yokaiManager!,
    settings: w2,
    tick: () => game.tick,
    emit: (e) => legend.emit(e),
    sound: (v) => playLegend(fxSound, 'windWave', v),
    spiralSound: () => startLegendOneShot(fxSound, 'spiralWind'),
    onSpiralHit: () => inventory.wearHeld(1),
    powerMul: (item) => tekkoBladeMulOf(armor, item), // SAMURAI-1: 真空波・らせんの 強さ P × 手甲（出した ステップに 1 回）
    reducedMotion: () => reducedMotionMq?.matches ?? false,
    view: () => waveView3d.view(),
    seed,
  });
  // WEAPON-5: 刀のパリィ（Shift＋クリック）。「動きを へらす」のときは スローにしない
  const reducedMotionMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const parry = createParry(w2, { reducedMotion: () => reducedMotionMq?.matches ?? false });
  // SAMURAI-1 §4.6: 下駄の 1 歩（音は 4 つから 1 つ。ファイルは 最初の 操作の あとに 読みこむ）
  const geta = new GetaStepper(armor, () => playGeta(fxSound));
  const parryFx = new ParryFx({ scene: game.scene, camera: game.camera, basePath: './models/fx/' });
  const sparkAt = { x: 0, y: 0, z: 0 };
  const { thunderFx, rainbowFx } = createLegendFx({ scene: game.scene, camera: game.camera, seed, w2 });
  // ART-PIPE-1: 落雷の 間だけ 世界を 絵に 描く 道（深さを 読む 雷・まわりを 明るく）
  // 虹の 発光（ブルーム）も この 道で: 虹が 出て いない 間は 回さない。落雷の 間は 雷の 道を 優先
  game.setWorldPass({
    // COOP-1 4d-0: 2P が いる あいだは 全面の 光の 道を 通らない（いつも 左右。AC98）
    active: () => worldPassActive({ thunder: thunderFx.active(), rainbow: rainbowFx.active(), joined: shared.duoJoined() }),
    render: (r, sc, cam) => {
      if (thunderFx.active()) thunderFx.render(r, sc, cam);
      else rainbowFx.renderWorld(r, sc, cam);
    },
  });
  thunderFx.warmUp(game.renderer, game.camera); // 読みこみ中に 雷 B の プログラムを 作る
  const windWaveFx = new WindWaveFx({ scene: game.scene, camera: game.camera });
  // LEGEND-4: 黒龍の 墨の すじ（矢の うしろ。1P の 矢。2P の 矢は duoPlay が 別に 持つ）
  const kokuryuInkFx = new KokuryuInkFx(game.scene);
  const yatagarasuFx = new YatagarasuFx(game.scene); // LEGEND-4: 八咫烏（1P。2P は duoPlay が 別に 持つ）
  // LEGEND-4: 天使の弓（つばさ・羽の すじ・空中ジャンプの 音と 羽）。1P の 体・1P の 矢
  const tenshiWire = createTenshiWire(game.scene, controller, fxSound);
  // LEGEND-4: 大地のハンマーの 地面の われ・光（H1。1P の 振り。2P の 振りは duoPlay が 別に 持つ）
  const hammerSlamFx = new HammerSlamFx(game.scene);
  // WEAPON-8: らせんの かぜ（S2）・土と 草の つぶ・手もとの 光・速さバフの アイコン
  const spiralFx = new SpiralFx({ scene: game.scene, camera: game.camera });
  // WEAPON-9: 虹の ドーム・かけら・すいよせの つぶ・斬撃（材質は 読みこみ中に ぜんぶ 作る）
  const nijiFx = new NijiFx(game.scene, game.camera);
  const domeGrains = createDomeGrains();
  nijiFx.warmUp(game.renderer, game.camera, game.scene);
  const slashFx = new SlashFx(game.scene, game.camera);
  slashFx.warmUp(game.renderer, game.camera, game.scene);
  // 白い 斬撃の 上の 層（武器ごとの エフェクト）: 雷神剣 = 段ごとに 強くなる 黄色い 雷・風神剣 = 体の まわりを まわる 風の 帯
  const raijinFx = new RaijinStormFx(game.scene, game.camera, (tech) => w2.bladeTech[tech]);
  const fujinFx = new FujinOrbitFx(game.scene, game.camera);
  raijinFx.warmUp(game.renderer, game.camera, game.scene);
  fujinFx.warmUp(game.renderer, game.camera, game.scene);
  rainbowFx.warmUp(game.renderer, game.camera, game.scene); // ブルームの 作業用の 絵と プログラムも 読みこみ中に
  const spiralDebris = createSpiralDebris({ world, seed });
  const chargeLight = createChargeLight();
  const chargeLightFx = new ChargeLightFx({ scene: game.scene, camera: game.camera });
  /** WEAPON-9 §5.8: ため中の 光が あつまる 体の 中心（むね = 足もと ＋ 約 1.1）。一人称は 画面の まん中より 少し 下 */
  const _chest = { x: 0, y: 0, z: 0 };
  function chargeChest(): { x: number; y: number; z: number } {
    const p = controller.state.position;
    if (handInfo.first) return pointOnScreen(game.camera, 0.5, 0.6, FIRST_DEPTH, _chest);
    _chest.x = p.x;
    _chest.y = p.y + CHEST_UP;
    _chest.z = p.z;
    return _chest;
  }
  const handInfo = newHandInfo();
  /** 今の 剣を 持つ 手の 位置（三人称は 体から、一人称〈カメラが 体に 近く 人形が 見えない〉は 画面の 右下の にぎり） */
  const handNow = (): typeof handInfo => {
    game.camera.updateMatrixWorld();
    return computeHand({ first: rig.getInfo().hideChar, pos: controller.state.position, yawDeg: controller.state.yawDeg, camera: game.camera }, handInfo);
  };
  const buffModel = createBuffModel();
  controller.lungeYokai = () => (shared.yokaiManager ? shared.yokaiManager.list() : []);
  return {
    level, armor, tools, blade, legend, nijiCenter, waveSys, reducedMotionMq, parry, geta, parryFx,
    sparkAt, thunderFx, rainbowFx, windWaveFx, kokuryuInkFx, yatagarasuFx, tenshiWire, hammerSlamFx, spiralFx, nijiFx, domeGrains, slashFx, raijinFx, fujinFx,
    spiralDebris, chargeLight, chargeLightFx, chargeChest, handInfo, handNow, buffModel,
  };
}

type WiredWeapons = WiredDrops & ReturnType<typeof wireWeapons>;

export function wireFighters(deps: WiredWeapons) {
  const {
    shared, combatCfg, tools, armor, world, controller, inventory, startPoint, legend, screen, drops, m6,
    game, fxSound, craftConfig, craft2Settings, lock, timeSettings, m7, renderer, seed, island, digCfg,
    harapanRoll, animals, live, blade, parry, w2, rig, hud, time,
  } = deps;
  // ITEM-FX-1: ふとんで ねる・たこ・わらじ
  const gadgets = wireGadgets({
    hud,
    scene: game.scene,
    time,
    tick: () => game.tick,
    summonMomen: (position, yawDeg) => shared.yokaiManager?.spawnFromKite(position, yawDeg) ?? false,
    held: () => inventory.held()?.item ?? null,
    controller,
    armor,
    lock,
    onSleepStart: () => playSleepJingle(fxSound),
    actions: game.input,
    combat: () => combat,
    paused: () => screen.inventoryOpen(),
    ready: () => shared.sleepReady(), // COOP-1 5e: 「2 人」に 数えられる 人の 数（wireDuoPlay が 差しかえる。1 人の とき 1）
    beforeSleep: () => shared.p2SleepWake(),
    noteFor2: (text) => shared.duoGadgetNote(2, text),
  });
  shared.kiteOf[1] = () => gadgets.kite.position(); // MOMEN-1
  // COOP-1 3a: 1P の 妖怪の 世界は 「1P の こうげき」と 名前を つけた 物（けいけんちは 当てた 人に）。妖怪の 係は あとで 作るので 初めて 使う とき 包む
  let yokai1: YokaiWorld | null = null;
  const yokaiOf1 = (): YokaiWorld => (yokai1 ??= bindWho(shared.yokaiManager!, 1));
  /** LEGEND-4: 大地のハンマー（dig を 作った あとで 入れる。急降下の 間は 落下ダメージを 見ない） */
  let hammer: HammerSystem | null = null;
  const combat = new PlayerCombatImpl({
    config: combatCfg,
    tool: tools,
    armor,
    noKnockdown: () => noKnockdownOf({ riding: false, onRope: controller.onRope(), hoverY: controller.motion.hoverY, carried: shared.gashaCarried(1) }), // riding = 一反木綿に 乗る 機能が 入るまで false
    holdStill: () => shared.shop.openBy(1), // TOWN-1 1C: よろずやを 開いて いる 間は 押されない（その場に 止まる）
    onPickup: (item, count) => craft.notifyPickup(item, count),
    world,
    player: {
      get: () => controller.state,
      set: (v) => controller.set(v),
    },
    inventory,
    yokai: yokaiOf1,
    spawn: startPoint,
    // WEAPON-9: シャイニング中は 受ける ダメージ 1/3・落下ダメージなし
    takenMul: () => legend.takenMul(),
    // ROPE-1 版 3: ロープに つかまって いる 間は 落ちた 高さを ためない（ゆっくり おりて 着地しても・とちゅうで はなしても、はなした 所から 数える）
    noFall: () => townInside(controller.state.position) || legend.noFall() || shared.protoNoFall || controller.onRope() || tenshiNoFall(inventory.held()?.item ?? null) || (hammer?.noFall() ?? false), // 天使の弓: 持って いる 間 着地ダメージ なし
    // 妖怪のねらい（CHAR-1 第 5.2 版 §4.5）: 届く距離は P から。S からの線で当たらないときは やさしい ねらい補助
    reachOrigin: (out) => aimPivot(world, controller.state.position, out),
    assist: (eye, dir, reach) => aimAssistPick(eye, dir, reach),
    closeInventory: () => {
      if (screen.inventoryOpen()) screen.toggle();
    },
    requestSave: () => shared.requestSave(),
    drops,
    // WATERFALL-1 版 2: こげた ブロック（足もとの 下・足もと と こしの 北東南西）に ふれて いるか。getIndex だけ（getBlock を ふやさない）
    scorched: () => {
      const p = controller.state.position;
      const x = Math.floor(p.x);
      const y = Math.floor(p.y + 1e-3);
      const z = Math.floor(p.z);
      if (world.getIndex(x, y - 1, z) === KOGETA) return true;
      for (let dy = 0; dy < 2; dy++) {
        for (const [dx, dz] of SIDES) {
          // 体の はば（はし から 0.4 以内）で その 向きの かべに ふれて いる とき だけ
          const near = dx > 0 ? x + 1 - p.x : dx < 0 ? p.x - x : dz > 0 ? z + 1 - p.z : p.z - z;
          if (near < 0.4 && world.getIndex(x + dx, y + dy, z + dz) === KOGETA) return true;
        }
      }
      return false;
    },
  });
  shared.combat = combat;
  // たんす（M6 §2.9）と すてる（§2.8）
  const storage = new StorageSystem({
    world,
    inventory,
    player: () => controller.state.position,
    scatter: (p, stacks) => {
      drops.scatter(p, stacks);
    },
    inventoryOpen: () => screen.inventoryOpen(),
    openScreen: () => {
      screen.toggle();
      shared.toItemsTab(); // たんす は もちもの タブで開く（できごと・じっせき の画面が のこっていても）
    },
    closeScreen: () => screen.toggle(),
    live: m6,
    tick: () => game.tick,
    requestSave: () => shared.requestSave(),
    firstFill: (x, y, z) => shared.campFill(x, y, z), // MINE-1E: キャンプの たんす
    onSound: (name) => playStorage(fxSound, name),
    // たんす の いっぱい は 実績（いっぱいにした）に数えない（もちものだけ）
    onFull: (which) => {
      // たんす が いっぱい: 画面の合図は今のまま。履歴には「たんす が いっぱい！」を 1 件（もちもの の文は 入れない）
      if (which === 'tansu') {
        shared.log.signal('tansuFull');
        shared.skipSignalLog = true;
        shared.showSignalRaw('full');
        shared.skipSignalLog = false;
      } else shared.showSignalRaw('full');
    },
  });
  // つくる・やく（CRAFT-2: たんす の素材も数える。たんす を先に作る）
  // かまどの 中身は 世界に 1 つ（COOP-1 4c）。1P・2P の つくる が 同じ 物に 入れる。すすめるのは step.ts の `furnaceWorld.update()` だけ（毎ステップ 1 回）。
  // やけた 物は 入れた 人の もちものへ（2P が いなければ 1P へ）。入った とき 受け取る 人の つくる に「ひろった」を 知らせる
  const furnaceWorld = new FurnaceWorld({
    world,
    inventoryOf: (who) => (who === 2 ? shared.p2.inventory : inventory),
    joined: () => shared.duoJoined(),
    // 「ひろった」の 出来事の tick は かまどの 時計（bakeDone と そろう。craft.update の あとで 走っても ずれない）
    onDelivered: (who, item, count, tick) => (who === 1 ? craft.notifyPickup(item, count, tick) : shared.p2Delivered(item, count, tick)),
    config: craftConfig,
    requestSave: () => shared.requestSave(),
  });
  const craft = new CraftSystemImpl({ world, inventory, drops, requestSave: () => shared.requestSave(), config: craftConfig, tansu: storage, player: () => controller.state.position, tansuRange: () => craft2Settings.craftTansuRange, furnaces: furnaceWorld, who: 1, houseLearned: () => shared.house?.learnedRecipes() ?? [] });
  const dropper = new ItemDropper({
    inventory,
    storage,
    armor,
    throwItem: (st) => drops.throwItem(st, controller.state.yawDeg, controller.settings.eyeHeight),
    tick: () => game.tick,
    onThrown: () => {
      playStorage(fxSound, 'throw');
      const sw = { anim: 'throw' as SwingAnim, tick: game.tick };
      shared.swingBuf = shared.swingBuf === NO_SWINGS ? [sw] : shared.swingBuf.concat(sw);
    },
  });
  const dropController = new DropController({
    blocked: () => legend.locked(),
    actions: game.input,
    dropper,
    playEnabled: () => lock.playInputEnabled() && !screen.inventoryOpen(),
    inventoryOpen: () => screen.inventoryOpen(),
    hover: () => shared.dragOut?.hoverTarget() ?? null,
    padFocus: () => shared.dragOut?.padTarget(),
  });
  // 農業（M7）。作物の段階を描画へ、出来事は 毎ステップ 1 回だけ drain して配る
  // ふるい たんす の場所（置いたとき・保存を読んだあとに 1 回だけ決める）
  const dayLengthNow = () => timeSettings.dayTicks + timeSettings.duskTicks + timeSettings.nightTicks + timeSettings.dawnTicks;
  // M7-2: スプリンクラーの はんい（B）・ごきげん（C）
  setWaterCapacity(() => m7.farmCanCapacity);
  setCanCapacitySource(() => m7.farmCanCapacity);
  const sprinklers = createSprinklers({ radius: () => m7.farmSprinklerRadius });
  const pet = new Pet({ settings: m7, dayLength: dayLengthNow });
  const farm = createFarmSystem({
    sprinkler: sprinklers,
    pet,
    world,
    light: renderer.light,
    seed,
    dayLength: dayLengthNow,
    settings: m7,
    tick: () => game.tick,
    fillTansu: (pos, items) => {
      shared.oldTansu = { x: pos.x, y: pos.y, z: pos.z };
      items.forEach((st, i) => storage.set(pos.x, pos.y, pos.z, i, st));
    },
    placement: computeFarmPlacement,
    regions: () => island.regions(),
  });
  renderer.setCropStageSource({ stageAt: (x, y, z) => farm.crop(x, y, z)?.stage ?? null });
  // ブロックを 置く・こわす → スプリンクラーの 追いかけ（農業の 出来事 sprinklerPlaced / Broken もここから）
  {
    const setBlock = world.setBlock.bind(world);
    world.setBlock = (x, y, z, id) => {
      const before = world.getBlock(x, y, z);
      const ok = setBlock(x, y, z, id);
      if (ok && before !== 'outside' && before !== id) farm.onBlockChanged(x, y, z, before, id);
      return ok;
    };
    const fill = world.fill.bind(world);
    world.fill = (x0, y0, z0, x1, y1, z1, id) => {
      const had = sprinklers.peek().length > 0;
      const n = fill(x0, y0, z0, x1, y1, z1, id);
      if (n > 0 && (had || (id as string) === 'sprinkler')) sprinklers.rescan(world);
      return n;
    };
  }
  // HOUSE-1D: 家具の はたらき（いす・おふろ・ほんだな）
  const furniture = wireSeat({ game, world, controller, combat, rig, book: deps.book, lock, pointerLock: deps.pointerLock, owner: shared.modalOwner });
  // COOP-1 5b: 守り・くじは 1P と 2P で 同じ 物（2P の ほる係には shared 経由で わたす。duoPlay.ts は このファイルを import しない）
  const buildPort = (shared.buildPort = createBuildPort(() => shared.house));
  const harapanPort = (shared.harapanPort = createHarapanPort(harapanRoll));
  // #293 試作: 体の 上に ブロックを 置く 口（?proto=gashaBig の ときだけ 後から 入る）
  const dig = new DigSystemImpl(
    world,
    () => controller.state,
    game.input,
    lock,
    inventory,
    () => controller.settings.eyeHeight,
    digCfg,
    createRng(20240601),
    combat,
    {
      town: townDigPort(1),
      yakata: { locked: (x, y, z) => shared.yakataLocked(x, y, z) }, // MINE-1F §4.3: やかたの ブロックは かつ まで こわせない
      bodyBlocks: {
        aim: (o, d, reach) => shared.gashaBodyBlocks?.aim(o, d, reach) ?? null,
        canPlace: (cell, block) => shared.gashaBodyBlocks?.canPlace(cell, block) ?? false,
        place: (cell, block) => shared.gashaBodyBlocks?.place(cell, block) ?? false,
        remove: (cell) => shared.gashaBodyBlocks?.remove(cell) ?? null,
        accepts: (block) => shared.gashaBodyBlocks?.accepts(block) ?? false,
        solid: (x, y, z) => shared.gashaBodyBlocks?.solid(x, y, z) ?? false,
        surfaceBelow: (x, y, z) => shared.gashaBodyBlocks?.surfaceBelow(x, y, z) ?? null,
      },
      tools,
      craft: {
        isFurnace: (x, y, z) => craft.isFurnace(x, y, z),
        // かまど を右クリック: 中を開いて、もちもの画面（やく）を出す
        openFurnace: (x, y, z) => {
          craft.openFurnace(x, y, z);
          if (!screen.inventoryOpen()) screen.toggle();
        },
        furnaceBroken: (x, y, z) => craft.furnaceBroken(x, y, z),
        fixedDrop: (id) => craft.fixedDrop(id),
      },
      armor: { tryEquip: (item) => armor.tryEquip(item), canEquip: (item) => armor.slotFor(item) !== null },
      storage,
      onPickup: (item, count) => craft.notifyPickup(item, count),
      scatterItem: (pos, item, count) => {
        drops.scatter(pos, [{ item, count }]);
      },
      harapan: harapanPort,
      farm,
      water: createWatering({ farm, inventory, settings: m7, tick: () => game.tick }),
      bucket: createBucket({ inventory, emit: (e) => farm.emit(e), tick: () => game.tick, world }),
      pet,
      animals,
      eggHeal: () => live.animalEggHeal,
      meatHeal: () => live.meatHeal,
      coopMenu: (id) => shared.openCoopMenu(id),
      // HOUSE-1A: 建築士さん（wireHouse で あとから 作る ので 関数で 包む）
      // TOWN-1 1C: よろずやさんも 同じ 口で 話す（近い ほう）
      architects: withTownTalk(
        {
          rayHit: (origin, dir, reach) => shared.house?.manager.rayHit(origin, dir, reach) ?? null,
          talk: (id) => shared.house?.talkTo(id) ?? false,
          hit: (id) => shared.house?.hit(id),
        },
        shared, // TOWN-1 1C・1E: よろずやさん・かじやさん・やたいの 人も 同じ 口
        1,
      ),
      // HOUSE-1C PR-2: 建築中の 場所の 守りと みずもり・どうづき（wireHouse で あとから 作る ので 関数で 包む）
      build: buildPort,
      live: () => ({ netSwingTicks: live.netSwingTicks, carryHoldTicks: live.carryHoldTicks, coopCountMax: live.coopCountMax, coopMax: live.coopMax, kitEggMax: live.kitEggMax }),
      emitFarm: (e) => farm.emit(e),
      nowTick: () => game.tick,
      vitals: combat,
      blade,
      legend,
      parry,
      w2,
      yokai: yokaiOf1,
      partner: () => shared.duoMate()?.position ?? null,
      gadgets: gadgets.port,
      furniture: furniture.port,
      houseLook: () => shared.house?.book ?? null,
      placedLooks: () => shared.house?.placedLooks ?? null,
      scroll: createScrollPort(() => shared.house, 1), // HOUSE-2A: レシピの まきもの（もって 右クリックで よむ）
      ofuda: { use: (who) => shared.vendors?.ofuda.use(who) }, // TOWN-1 1E: かえりの おふだ
    },
  );
  dig.controls = deps.kidControls.get(1);
  hammer = createHammerSystem({
    world,
    yokai: yokaiOf1,
    focus: () => (dig.aimedYokaiId() !== null ? null : dig.target()), // ねらいが 妖怪の ときは ブロックを こわさない
    breakAt: (x, y, z) => dig.breakExternal(x, y, z),
    wear: () => inventory.wearHeld(LEGEND4_TUNING.daichi.wearPerSwing),
    sound: (n) => playHammer(fxSound, n),
  });
  // ねらいの線・矢・刀・パンチの出どころは 目でなく 回転の中心 P（CHAR-1 §4.5）
  dig.aimOrigin = (_p, out) => rig.aimOrigin(out); // ねらいの線の出どころは 肩の点 S
  dig.reachOrigin = (p, out) => aimPivot(world, p.position, out); // 届く距離は P から
  // WEAPON-3: 体の点 B = P の 真上で 肩の点 S と 同じ高さ（右へは ずらさない）
  dig.bodyOrigin = (_p, out) => rig.aimOrigin(out);
  // ねらい補助の 設定（settings の aimAssistDeg）と、そのつなぎ（CHAR-1 第 5.2 版 §4.5）
  const aimCfg = { aimAssistDeg: 4 };
  const assistP = { x: 0, y: 0, z: 0 };
  const assistDir = { x: 0, y: 0, z: 0 };
  const assistShoulder = { x: 0, y: 0, z: 0 };
  function aimAssistPick(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, reach: number): number | null {
    if (!(aimCfg.aimAssistDeg > 0)) return null;
    return pickAimAssist({
      camera: game.camera.position,
      dir,
      shoulder: eye,
      pivot: aimPivot(world, controller.state.position, assistP),
      reach,
      assistDeg: aimCfg.aimAssistDeg,
      boxes: shared.yokaiM.aimBoxes('melee'),
      blocked: (from, to) => {
        const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) return false;
        assistDir.x = dx / len; assistDir.y = dy / len; assistDir.z = dz / len;
        return raycastBlocks(world, from.x, from.y, from.z, assistDir.x, assistDir.y, assistDir.z, len, true) !== null;
      },
    });
  }
  /** ねらいの点 X（S から D の線で 最初に当たる 固いブロックか 妖怪の箱の点。なければ S + D × 64） */
  const AIM_FAR = 64;
  function aimPointInto(out: { x: number; y: number; z: number }, ignoreYokai = false): { x: number; y: number; z: number } {
    const st = controller.state;
    const S = rig.aimOrigin(assistShoulder);
    const D = lookDirection(st.yawDeg, st.pitchDeg, assistDir);
    const b = raycastBlocks(world, S.x, S.y, S.z, D.x, D.y, D.z, AIM_FAR, true);
    // LEGEND-4: 黒龍の や は 妖怪を つらぬく ので、ねらいの 点は 妖怪で 止めず 最初の ブロック（か 遠く）に する（肩から の 線が 手前の 1 体で 中心線を はなれない ように）
    const y = ignoreYokai ? null : shared.yokaiM.raycast(S, D, b ? b.distance : AIM_FAR);
    const t = y ? y.distance : b ? b.distance : AIM_FAR;
    out.x = S.x + D.x * t;
    out.y = S.y + D.y * t;
    out.z = S.z + D.z * t;
    return out;
  }
  // KIDCTRL-1: 弓の オートエイム（下の つつみより 先に つなぐ＝内がわ。矢の 出どころ P から の 向きを 差しかえる）
  wireBowAutoAim({ ctl: controller, controls: deps.kidControls.get(1), tools, world, yokai: () => shared.yokaiM, settings: w2, held: () => inventory.held()?.item, origin: (out) => void rig.aimOrigin(out) });
  // 矢は P から X へ向けて出す（CHAR-1 第 5.2 版 §4.5）
  {
    const toolStep = tools.step.bind(tools);
    const aimX = { x: 0, y: 0, z: 0 };
    const aimPv = { x: 0, y: 0, z: 0 };
    const aimV = { x: 0, y: 0, z: 0 };
    tools.step = (primary, _eye, dir) => {
      const pv = aimPivot(world, controller.state.position, aimPv);
      const held = inventory.held()?.item;
      aimPointInto(aimX, held !== undefined && w2.bowStraightByItem[held] !== undefined);
      const dx = aimX.x - pv.x, dy = aimX.y - pv.y, dz = aimX.z - pv.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-3) toolStep(primary, pv, dir);
      else {
        aimV.x = dx / len; aimV.y = dy / len; aimV.z = dz / len;
        toolStep(primary, pv, aimV);
      }
    };
  }
  return {
    combat, storage, craft, furnaceWorld, dropper, dropController, sprinklers, pet, farm, dig, aimCfg, aimPointInto, gadgets,
    hammer,
    seat: furniture.seat,
    /** COOP-1 5e: 2P の いす・おふろ（参加する たびに attach、やめる たびに detach） */
    seatFor: furniture.seatFor,
    attachSeat2: furniture.attach2,
    detachSeat2: furniture.detach2,
    /** COOP-1 5d: 本・建築士さんの 錠の あつかい（1 つを 共有。かけなおし待ちの 窓口）と、家具の はたらき（2P の ほるが who 2 で 呼ぶ） */
    modalLock: furniture.modal,
    furniture: furniture.port,
  };
}

export type WiredFighters = WiredWeapons & ReturnType<typeof wireFighters>;
