import type { Game, RenderStats } from '../game/Game';
import type { createCameraHook } from '../camera/hook';
import type { createSettingsHook } from '../game/settings';
import type { createInputHook, createLockHook } from '../input';
import type { createDigHook } from '../dig';
import type { createInventoryHook } from '../inventory';
import type { createSaveHook } from '../save';
import type { createTimeHook } from '../time';
import type { createCombatHook } from '../combat';
import type { createArmorHook, createCraftHook, createFurnaceHook } from '../craft';
import type { createCraftUiHook } from '../ui/craftUi';
import type { createToolHook } from '../tools';
import type { createBladeHook } from '../tools/blade/hook';
import type { createLevelHook } from '../level';
import type { createAchievementsHook } from '../achievements';
import type { createLogHook } from '../ui/log';
import type { UiAlpha, AnimalEvent, AnimalHintKind, AnimalInfo, AnimalSpawnOpts, AnimalWindowHint, AnimalSaveV2, AnimalSaveV3, AnimalSaveV4, CoopInfo, CoopPlaceResult, KitInfo, NatsukiView, ThrowSpot } from '../contracts';
import type { createRarityHook } from '../drops/rarityHook';
import type { createStorageHook } from '../storage/hook';
import type { createYokaiHook } from '../yokai';
import type { YokaiMind } from '../yokai/ai/mind';
import type { createFarmHook } from '../farm';
import type { WorldHook } from '../world/hook';
import type { BiomeHook } from '../world/gen/biomeHook';
import type { MineHook } from '../world/gen/mineHook';
import type { createRenderHook } from '../world/render/renderHook';
import type { AudioHook } from '../fx/bgm/hook';
import type { ShadowHook } from '../world/render/shadow/shadowHook';
import type { FrameClock } from '../world/frameClock';
import type { PerfOverlay } from './perfOverlay';
import type { ThunderHook } from '../fx/thunderFx';
import type { CharSprite, SpriteInfo } from '../char';
import type { SpriteMotion } from '../char';
import type { StartHook } from '../start/startBoot';
import type { GfxState } from '../start/gfxController';
import type { Paint } from '../start/gfxPref';
import type { WorkHook } from './workHook';
import type { WaterHook } from '../world/water/waterSystem';
import type { GashaHook } from '../gasha/release';
import type { HouseHook } from '../house/hook';
import type { DuoHook } from '../duo/types';
type VendorHook = import('../game/wire/vendors').WiredVendors['vendorHook'];

type CameraHook = ReturnType<typeof createCameraHook>;
/** `__rikkun.gfx.state()`: GfxState（start/gfxController.ts）に、いまの pixelRatio と 影の しくみの 有無を 足した もの */
type GfxHookState = GfxState & { /** renderer の 今の pixelRatio（min(devicePixelRatio, res)） */ pixelRatio: number; /** 画面の こまかさの 倍率（PERF-DUO-1 B。count の 時計では 1） */ resScale: number; /** 箱の段に 今 効いている 塗り方の 段（0 = ふつう。えらんだ 値は paint） */ paintNow: Paint; /** 影の しくみを 作ってあるか */ shadowBuilt: boolean; /** 今 効いている どこまで みえるか（えらんだ 値は view） */ viewNow: number };
type PlayerHook = {
  get(): unknown;
  set(v: { position?: object; velocity?: object; yaw?: number; pitch?: number }): void;
  doll: CameraHook['doll'];
  /** WEAPON-5: 青白い光（visible・のこりステップ・強さ 0〜1） */
  glow(): { visible: boolean; ticksLeft: number; level: number };
};

/**
 * 自動テスト（テストチーム・性能チーム）からゲームを操作するための窓口。
 * window.__rikkun でアクセスする。遊ぶ人には見えない。
 * 名前の一覧と決まりは docs/design/M1-02-movement.md §6.1。
 */
export interface TestHook {
  ready: boolean;
  /** START-1 §4.7: スタートメニュー（メニューの あいだも 出さない ときも ある） */
  start: StartHook;
  tick(): number;
  pause(): void;
  /** 描画を止める／再開（再開すると次の 1 回を描く） */
  suspendRender(on: boolean): void;
  resume(): void;
  step(count?: number): void;
  renderStats(): RenderStats;
  /** #179: 1 コマの仕事を 時間（ms）で決めるか 数で決めるか（E2E のサーバーは 'count'） */
  clock(): FrameClock;
  perfOverlayVisible(): boolean;
  /** #255: 重さを 仕事の数で 見る（start → step → read → stop。docs/tickets/PERF-255.md） */
  work: WorkHook;
  /** WATER-1 §6.1: 水の 量・リスト・パス・止める（グループ water） */
  water: WaterHook;
  world: WorldHook;
  /** VOX-I-1 §8.1: 12 の国（at・here・find・take.path） */
  biome: BiomeHook;
  /** MINE-1A（docs/design/MINE-1.md §6.1）: 炭鉱。3 つの層・鉱石の量とかたまり・地下の判定（underground） */
  mine: MineHook;
  /** SHADOW-1: 光の位置から計算する影（docs/design/SHADOW.md §8.1） */
  shadow: ShadowHook;
  /** GFX-1: おもさ・かげ・がめんの こまかさ・ちかくの こまかさ・輪の 今の ようす（せっていの「がめん」と 同じ 物を 読む） */
  gfx: { state(): GfxHookState };
  /** CHAR-5 §4.6: キャラ（girl|boy|block）を 聞く・切りかえる */
  char: { get(): { kind: 'girl' | 'boy' | 'block' }; set(kind: 'girl' | 'boy'): void };
  /** M5: 距離で描くチャンクの数 */
  render: ReturnType<typeof createRenderHook>;
  player: PlayerHook & { /** WEAPON-8 §7: 剣を 持つ 手の 位置 */ handPos(): unknown };
  camera: CameraHook['camera'];
  /** CHAR-1 第 5.2 版 §4.9: ねらいの点 X・ねらい補助で えらんだ妖怪の id */
  aim: { point(): { x: number; y: number; z: number }; assist(): number | null };
  input: ReturnType<typeof createInputHook>;
  /** COOP-1（#395。docs/design/COOP-1.md §12.0）: 2 人で あそぶ。join・place は ?duo=dev の ときだけ 効く */
  duo: DuoHook & VendorHook['duo'];
  gamepad?: {
    injectPad(pad: Gamepad | null): void;
    /** COOP-1: 偽パッドを 何本でも（null は ぬけた）。injectPad(pad) は injectPads([pad]) と 同じ */
    injectPads(pads: Array<Gamepad | null>): void;
    hasPad(): boolean;
    snapshot(): unknown;
    openPanel(): void;
    closePanel(): void;
    binds(): unknown;
    /** 最後に さわった 入力。setLastInput('gamepad') で パッドの 見た目（ヘルプ帯・ツールチップ・ヒント）を パッドなしで 見られる（マウスを 動かすと もどる） */
    lastInput(): 'gamepad' | 'keyboard' | 'mouse';
    setLastInput(k: 'gamepad' | 'keyboard' | 'mouse'): void;
    /** KIDCTRL-1: who を 省くと 1P */
    settings(who?: 1 | 2): { deadZone: number; lookSensitivity: number };
  } | null;
  /** LOCK-1: がめんを こてい */
  screenLock: { isOn(): boolean };
  /** KIDCTRL-1（#507）: 人ごとの 操作の 設定（型は src/input/kidControls.ts の KidControls）。set は せってい画面と 同じ 保存を 通す */
  controls: {
    get(who: 1 | 2): { alwaysRun: boolean; digNoRepress: boolean; autoJump: boolean; invertX: boolean; invertY: boolean; mouseSpeed: number; bowFirstPerson: boolean; bowAutoAim: boolean };
    set(who: 1 | 2, partial: Partial<{ alwaysRun: boolean; digNoRepress: boolean; autoJump: boolean; invertX: boolean; invertY: boolean; mouseSpeed: number; bowFirstPerson: boolean; bowAutoAim: boolean }>): void;
  };
  lock: ReturnType<typeof createLockHook> & { tab(name: string): void; book(target: string): void; bookStats(): { calls: number; triangles: number } };
  settings: ReturnType<typeof createSettingsHook>;
  target: ReturnType<typeof createDigHook>['target'];
  dig: ReturnType<typeof createDigHook>['dig'];
  inventory: ReturnType<typeof createInventoryHook>;
  save: ReturnType<typeof createSaveHook>;
  time: ReturnType<typeof createTimeHook>;
  /** ITEM-FX-1: ふとんで ねる（ねている・のこりステップ・暗さ 0〜1・「よる に ねようね」の 文） */
  sleep: { get(): { sleeping: boolean; stepsLeft: number; fade: number; notice: string | null } };
  /** ITEM-FX-1: たこ（上がっている・位置・プレイヤーの足もとからの高さ・当たり判定なし） */
  kite: { get(): { up: boolean; position: { x: number; y: number; z: number } | null; height: number | null; solid: false } };
  combat: ReturnType<typeof createCombatHook> & { arrows(): unknown[]; sounds(): string[] };
  /** NINJA-1（#299）: 調整表の 上書き（`tune` = 忍者装備の 数・`sense` = 妖怪の 感知の 表）・忍者帳・追い打ちの 待ち */
  ninja: {
    tune: Record<string, number>;
    sense: { kinds: Record<string, { sight: number; giveUp: number; shinobi: boolean }>; sightDy: number; giveUpDyMul: number; shinobiSightMul: number };
    book: { got(): string[]; set(items: string[]): void };
    pending(): number;
  };
  /** SAMURAI-1（#300）: 侍帳（`book`）・いまの とばされにくさの 倍率・下駄の 数え。調整表の 上書きは `ninja.tune`（同じ 表） */
  samurai: {
    book: { got(): string[]; set(items: string[]): void };
    knockbackMul(): number;
    getaTicks(): number;
  };
  /** M4 §6.1 */
  craft: Omit<ReturnType<typeof createCraftHook>, 'click'> & ReturnType<typeof createCraftUiHook>['craft'];
  furnace: ReturnType<typeof createFurnaceHook>;
  armor: ReturnType<typeof createArmorHook>;
  tool: ReturnType<typeof createToolHook>['tool'];
  /** WEAPON-2 §6.1: 刀・弓 */
  blade: ReturnType<typeof createBladeHook>['blade'];
  bow: ReturnType<typeof createToolHook>['bow'];
  /** WEAPON-3 §4.8: 近接の 攻撃の 向き */
  attack: { preview(): unknown; last(): unknown };
  /** WEAPON-5 §4.8: 刀のパリィ（状態・出来事。events は 読んでも 空にならない） */
  parry: { state(): unknown; events(): unknown[] };
  /** M4 追加: 経験値とレベル */
  level: ReturnType<typeof createLevelHook>;
  yokai: ReturnType<typeof createYokaiHook>['yokai'];
  /** #529: 妖怪の 心（性格・次の わざを 決める・中身を 見る。テスト・動画用） */
  yokaiMind: Pick<YokaiMind, 'forceTemper' | 'forceStrike' | 'forceFeint' | 'info'>;
  /** M6 §6.1: 実績・おめでとう画面 */
  achievements: ReturnType<typeof createAchievementsHook> & { modal(): unknown; sounds(): string[]; mute(on: boolean): void };
  /** FIX-action-hint: 照準の下に出している 絵（アイテム名）と 1 語 */
  hud: { /** あう道具のヒント（BAL-D）: 光っているホットバーのマス（0 はじまり）と のこりステップ。出ていなければ null */ toolHint(): { slot: number; ticksLeft: number } | null; /** ふちどりを付けている妖怪の id（なければ null） */ yokaiFocus(): number | null; /** ふちどりの複製の数 */ yokaiFocusHulls(): number; /** 妖怪の体力のバー（BALANCE.md §4.7）。いない id は null */ hpBar(yokaiId: number): { visible: boolean; bars: number; left: number; big: number; icon: 'oyabun' | 'taisho' | 'nushi' | null } | null; /** 登場のおしらせ（たいしょう・ヌシ。180 ステップ）。出ていなければ null */ announce(): { text: string; icon: 'taisho' | 'nushi'; ticksLeft: number } | null; /** 頭の上の名前（二つ名の妖怪。16 ブロック以内で visible）。いない id は null */ nameplate(yokaiId: number): { visible: boolean; text: string } | null; actionHint(): { right?: { icon: string; word: string }; left?: { icon: string; word: string } }; /** WEAPON-5: よろけアイコン（2 倍が のこっている あいだ visible）。いない id は null */ staggerIcon(yokaiId: number): { visible: boolean } | null };
  /** M6 §6.1: たんす */
  storage: ReturnType<typeof createStorageHook>;
  /** M7 §6.1: 農業 */
  farm: ReturnType<typeof createFarmHook>;
  /** CRAFT-2 §6.1: ログとできごと */
  log: ReturnType<typeof createLogHook>['log'];
  /** SOUND-1: 何を鳴らすと決めたか（docs/audio/SOUND.md §8） */
  audio: AudioHook;
  /** RARITY-7 §4.4: めずらしさの表と当てはめ */
  rarity: ReturnType<typeof createRarityHook>;
  /** LIVE-1 §6.1: にわとり */
  animals: {
    spawn(x: number, y: number, z: number, opts?: AnimalSpawnOpts): number | null;
    list(): AnimalInfo[];
    /** GOLD-1 §6: なかよし パネル の 状態。いない id は null */
    natsukiView(id: number): NatsukiView | null;
    clear(): void;
    trySpawn(): number | null;
    target(): number | null;
    events(): AnimalEvent[];
    fx(): unknown; // 実体 は AnimalFxRecord（contracts）
    fxReset(): void;
    lastHint(): AnimalHintKind | AnimalWindowHint | null;
    /** 版 3.2: だっこ している id か null */
    carrying(): number | null;
    // ---- LIVE-2.1（§6.2）
    /** だっこ 中 の 着地点 `{ x, y, z, ok, home, toss, why }`（照準 の ねらい で きめる。だっこ して いなければ null） */
    throwSpot(): ThrowSpot | null;
    /** テスト 用: だっこ 中 の 子 を その 足もと の 点 へ なげる（ゲーム と 同じ とびかた・きまり）。なげ はじめたら true */
    throwTo(x: number, y: number, z: number): boolean;
    /** LIVE-4: たたかえる マッチョ の id（なかま に なった 順。0 こ か `machoFighters` こ まで） */
    fighters(): number[];
    // ---- LIVE-2（§6.1）
    /** 小屋 を 置く（ゲーム の 置く と 同じ 判定）。x・z は 5×5 の まん中、y は いちばん 下 の 空気 の 高さ。小屋 id か 理由 */
    placeCoop(x: number, y: number, z: number, dir?: 0 | 1 | 2 | 3): CoopPlaceResult;
    coops(): CoopInfo[];
    kits(): KitInfo[];
    /** かえす くじ の はずれ 数（`n` を 渡す と 設定） */
    machoMiss(n?: number): number;
    /** LIVE-3（§6.1）: その 小屋 の えらべる 子 の id */
    meatList(coopId: number): number[];
    /** LIVE-3（§6.1）: いただきます を 押した の と 同じ（準備 用） */
    meat(coopId: number, id: number): { ok: boolean; reason: null | 'notEligible' | 'busy' };
    /** 保存 v 3 の 形 を 取り出す・流しこむ */
    serialize(): AnimalSaveV4 | AnimalSaveV3 | AnimalSaveV2;
    deserialize(data: unknown): void;
  };
  /** CRAFT-2 §6.1: 画面の不透明度 */
  /** #276 手ごたえ: ヒットストップの のこり（ステップ）・画面の ゆれの 量（0〜1）・最近の 当たり（tick・段） */
  impact: { stopLeft(): number; trauma(): number; log(): { tick: number; level: string }[] };
  ui: { /** LIVE-3: とりごや の メニュー の ようす */ coopMenu(): { open: boolean; coop: number | null; page: 'top' | 'pick' | 'confirm'; kids: number[]; selected: number | null; eggs: number; meatDisabled: boolean }; /** LIVE-3: メニュー の ボタン を 押す（'collect'｜'meat'｜'back'｜'cancel'｜'ok'｜'close'｜'card'｜'hover'） */ coopMenuPress(button: string, id?: number): void; /** LIVE-3: いただきます の 一言（出て いなければ 空） */ meatText(): string; alpha(): UiAlpha; /** NINJA-1: 上の 帯の テロップを 列に 入れる（テストの 準備用。source = 'nushi' | 'gasha' | 'chest'） */ telop(item: string, source?: 'nushi' | 'gasha' | 'chest'): void; /** WEAPON-7 §9: 画面の 上の 帯 */ topBand(): { kind: 'achieve' | 'telop' | 'appear' | 'house' | null; item: string | null; source: 'nushi' | 'gasha' | 'chest' | null; age: number; leftSteps: number; queue: string[] }; /** WEAPON-8 §7: 速さバフの アイコン */ buffs(): unknown[]; /** HOUSE-1C: 家の 名前の 帯（戸を 外から 通って 中に 入った とき 180 ステップ。上の 帯の 列に ならぶ。出て いなければ null） */ houseNameBand(): { text: string; ticksLeft: number } | null };
  /** WEAPON-7 §9: レジェンダリー武器（ため・ためわざ） */
  legend: {
    state(): unknown;
    events(): unknown[];
    /** LEGEND-4 PR5: 大地のハンマーの 状態 `{ phase: 'idle'|'swing'|'hover'|'dive'; f; diveFrom: number | null; last: { h; damage; depth; broken: {x,y,z}[] } | null }` */
    hammer(): unknown;
    waves(): unknown[];
    /** WEAPON-8 §7 */
    debris(): unknown;
    chargeFx(): unknown;
    chargeSound(): unknown;
    spiralSound(): unknown;
  };
  /** ART-PIPE-1: 雷 B の 見た目（コマ・板の 向き・輪・つぶ・まわりの 明るさ・絵の 読み方）。型は e2e/helpers/thunder.ts */
  thunder: ThunderHook;
  /** HOUSE-1A（#338）: 建築士さん・メニュー・エディター（docs/design/HOUSE-1.md §6.1。src/house/hook.ts。1E: くらは ない。前の セーブの 物は legacyKura()） */
  house: HouseHook;
  /** TOWN-1 1B-1: 街の 窓口（街が なければ info は null） */
  /** TOWN-1 1B-2（AC47）: ゴールの 太鼓。その 人が はじめて たたいたか */
  athletic: { drum(p: 1 | 2): { cleared: boolean } };
  town: { info(): import('../town/townPlan').TownInfo | null; inSafe(x: number, y: number, z: number): boolean; inTown(x: number, y: number, z: number): boolean; smoke(): number; /** 1.4: まだ もどって いない マス（保存と 同じ 中身）と まとまり（TOWN-1.md §6.1） */ repairs(): { cells: import('../town/townRepairs').RepairCell[]; groups: { day: number; min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number }; left: number; waiting: boolean }[] }; /** 1.4（テストの 準備）: 妖怪の わざと 同じ 口で マスを かえて 記録する。かえた 数 */ damage(cells: { x: number; y: number; z: number }[], to?: 'air' | 'stone'): number; /** 1.4（1B-2）: こやの 建築士さん（TOWN-1.md §6.1） */ carpenter(): { out: boolean; state: 'home' | 'walk' | 'fix' | 'wait' | 'back'; pos: { x: number; y: number; z: number }; target: number | null; sign: boolean }; /** 1.4（1B-2）: いま 出て いる 足場 */ scaffolds(): { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }[]; /** 1.4: その マスの 設計・生成の 中身（ブロック id） */ planBlock(x: number, y: number, z: number): string; /** 1.4: 妖怪の わざでも かわらない 所（あきち・石段・はしの 石がき）か */ keeps(x: number, y: number, z: number): boolean };
  /** TOWN-1 1C: よろずや（open・close・select・buy・state。e2e/town1c.spec.ts の 頭の 約束） */
  shop: import('../game/wire/shop').WiredShop['shopHook'];
  /** TOWN-1 1E: かえりの おふだ・かじやさん・かいとりの やたい・食事（e2e/town1e.spec.ts の 頭の 約束） */
  ofuda: VendorHook['ofuda'];
  smith: VendorHook['smith'];
  stall: VendorHook['stall'];
  food: VendorHook['food'];
  /** TOWN-1 1A（docs/design/TOWN-1.md §6.1）: ようかいダマ。p ＝ 1 | 2（2P が いなければ count(2) は null） */
  dama: ReturnType<typeof import('../game/wire/dama').createDamaHook>;
  /** TOWN-1 1F（e2e/town1f.spec.ts の 頭の 約束）: 地面の 落とし物（ぜんぶ）を 見る・足もとに 置く（DropField.scatter と 同じ） */
  drops: { list(): { item: string; count: number; x: number; y: number; z: number }[]; place(at: { x: number; y: number; z: number }, stacks: { item: string; count: number }[]): void };
  /** #293 リリース: がしゃどくろ（いま すぐ 出す・たおした ことに する・調整表。src/gasha/release.ts）。起動の おわりに 足される */
  gasha?: GashaHook;
}

declare global {
  interface Window {
    __rikkun?: TestHook;
  }
}

export type TestHookGroups = Pick<TestHook, 'start' | 'gfx' | 'work' | 'water' | 'shadow' | 'char' | 'world' | 'biome' | 'mine' | 'render' | 'player' | 'camera' | 'aim' | 'input' | 'gamepad' | 'screenLock' | 'controls' | 'lock' | 'settings' | 'target' | 'dig' | 'inventory' | 'save' | 'time' | 'sleep' | 'kite' | 'combat' | 'yokai' | 'yokaiMind' | 'craft' | 'furnace' | 'armor' | 'tool' | 'blade' | 'attack' | 'bow' | 'level' | 'achievements' | 'storage' | 'hud' | 'farm' | 'log' | 'ui' | 'audio' | 'rarity' | 'animals' | 'parry' | 'legend' | 'thunder' | 'impact' | 'ninja' | 'samurai' | 'house' | 'duo' | 'dama' | 'drops' | 'town' | 'athletic' | 'shop' | 'ofuda' | 'smith' | 'stall' | 'food'>;

export function installTestHook(game: Game, overlay: PerfOverlay, isReady: () => boolean, groups: TestHookGroups, clock: FrameClock = 'time'): void {
  window.__rikkun = {
    // 起動の ChunkStream が そろってから true（一度 true になったら そのまま。VOX-D）
    get ready(): boolean {
      return isReady();
    },
    tick: () => game.tick,
    pause: () => {
      game.paused = true;
    },
    suspendRender: (on: boolean) => {
      game.renderSuspended = on;
      if (!on) game.renderNow();
    },
    resume: () => {
      game.paused = false;
    },
    step: (count = 1) => game.step(count),
    renderStats: () => game.getRenderStats(),
    clock: () => clock,
    perfOverlayVisible: () => overlay.visible,
    ...groups,
  };
}

/**
 * `player.doll()` に キャラの板の窓口 `sprite` を足す（CHAR-1 §4.9）。
 * 板が箱人形の入れ物ごと かくれているとき（見下ろしカメラなど）は visible を false にする。
 * ?char=block のときは 板がないので loaded false・visible false。
 */
export function withSpriteDoll(base: () => object, sprite: CharSprite | null, group: { visible: boolean }) {
  return () => {
    const info: SpriteInfo | null = sprite ? sprite.info() : null;
    return {
      ...base(),
      sprite: {
        ...(info ?? {
          visible: false, motion: 'idle', frame: 0, dir: 0, tier: 0, elevDeg: 0, tiltDeg: 0, upDeg: 0,
          tint: { r: 1, g: 1, b: 1 }, loaded: false, gpuBytes: 0,
          scene: 'stand', want: { motion: 'idle', frame: 0 }, status: {}, cpuBytes: 0, bladeColors: null, kind: 'girl', palette: [],
        }),
        visible: !!info && info.visible && group.visible,
        restartMotion: () => sprite?.restartMotion(),
        readCell: (motion: SpriteMotion, tier: 0 | 1 | 2, dir: number, frame: number) =>
          sprite ? sprite.readCell(motion, tier, dir, frame) : new Uint8ClampedArray(256 * 256 * 4),
      },
    };
  };
}
