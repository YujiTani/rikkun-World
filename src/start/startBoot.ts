// START-1・WORLD-1: 起動で スタートメニューを 出して、えらんだ 物（StartPlan）を 返す（START-1 §4.1・§4.6・§4.7、WORLD-1 §4.9）。
// メニューを 出さない（URL で 始める）ときも 同じ 形の StartPlan を 返す。窓口 start は どちらでも ある。
import type { CharMode } from '../char/charPref';
import type { WorldPick, WorldRow, WorldShelf } from '../save/worldTypes';
import type { StrengthLevel } from '../yokai/stats';
import { RING_SMALL, type RingSpec } from '../world/stream/ring';
import { saveIdFor, saveLastSeed } from './lastWorld';
import { mountStartMenu, type StartMenuView } from './startMenu';
import { shouldShowStartMenu } from './startMenuPolicy';
import { createStartModel, type StartChoice, type StartModel, type StartViewState } from './startModel';
import { decideWeight, type Weight } from './weightPref';
import { DEFAULT_WEIGHT } from './gfxPref';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 世界を 作る ときに 使う えらんだ 物 */
export interface StartPlan {
  from: 'menu' | 'url';
  seed: number;
  /** メニューで えらんだ つよさ（URL・保存が なければ これ。URL で 始めたときは null） */
  strength: StrengthLevel | null;
  /** メニューで えらんだ キャラ（URL で 始めたときは null = CHAR-5 の 決め方） */
  char: CharMode | null;
  weight: Weight;
  /** メニューで えらんだ 世界（URL で 始めたときは ない） */
  world?: WorldPick;
  /** メニューの 画面を 消す（世界の 準備が はじまってから 呼ぶ） */
  close(): void;
}

export interface StartHookState {
  shown: boolean;
  screen: StartViewState['screen'] | null;
  continue: { count: number } | null;
  checking: boolean;
  seedText: string;
  nameText: string;
  field: 'name' | 'seed';
  kana: 'hira' | 'kata';
  adult: boolean;
  confirm: 0 | 1 | 2;
  /** 出ている 順 */
  worlds: (Omit<WorldRow, 'strength'> & { thumb: boolean })[];
  strength: StrengthLevel;
  char: CharMode;
  weight: Weight;
}

export interface StartInfo {
  from: 'menu' | 'url';
  saveId: string;
  /** URL で 始めた ときは 空 */
  name: string;
  seed: number;
  strength: StrengthLevel;
  weight: Weight;
  microR: number;
  ring: 'small' | 'full';
  shadowBuilt: boolean;
}

export interface StartHook {
  state(): StartHookState;
  info(): StartInfo | null;
}

export interface StartBoot {
  hook: StartHook;
  run(o: BootOptions): Promise<StartPlan>;
  /** えらんだ 世界が 読めなかった（plan.close() の 前に 呼ぶ）: 一覧へ もどして 文を 出し、もう一度 えらばれる のを 待つ */
  failed(saveId: string): Promise<StartPlan>;
  /** 世界を 作ったあと: 窓口 info に 入れる */
  setInfo(o: WorldSetup): void;
}

/** 世界を 作った あとで 分かる 物。seed = 本体の 読みで きまった シード */
export interface WorldSetup {
  seed?: number;
  strength: StrengthLevel;
  microR: number;
  ring: RingSpec;
  shadowBuilt: boolean;
}

export interface BootOptions {
  search: string;
  /** localStorage（使えない・?nosave=1 のとき null でも よい） */
  store: KeyValueStore | null;
  /** 世界の 入れ物（保存場所が 開けない・返事なし は null。メニューを 出さない・?nosave=1 の ときは 呼ばない） */
  shelf: Promise<WorldShelf | null>;
  /** 新しい 世界の saveId（`vox-w-<ランダム>`。今ある id と 重ならない） */
  newSaveId(): Promise<string>;
  envStartMenu: string | undefined;
  sound(name: 'tab' | 'dry' | 'sparkle'): void;
  /** URL で 始めるときの シード（readSeed） */
  readSeed(): number;
  random?: () => number;
}

type Plan = { from: 'menu' | 'url'; seed: number; weight: Weight; saveId: string; name: string };

export function createStartBoot(mount: (model: () => StartModel) => StartMenuView = mountStartMenu): StartBoot {
  let model: StartModel | null = null;
  let view: StartMenuView | null = null;
  let last: StartHookState | null = null;
  let plan: Plan | null = null;
  let infoRest: WorldSetup | null = null;
  let choose: ((c: StartChoice) => void) | null = null;
  const urls: string[] = [];
  /** メニューを 消した（あとから 届く 絵の URL は 作らない。片づける 人が いない） */
  let closed = false;

  const snapshot = (m: StartModel): StartHookState => {
    const s = m.state();
    return {
      shown: true,
      screen: s.screen,
      continue: s.continue,
      checking: s.checking,
      seedText: s.seedText,
      nameText: s.nameText,
      field: s.field,
      kana: s.kana,
      adult: s.adult,
      confirm: s.confirm,
      worlds: s.worlds.map(({ saveId, seed, name, lastPlayedAt, playSec, dama, thumb }) => ({ saveId, seed, name, lastPlayedAt, playSec, dama, thumb })),
      strength: s.strength,
      char: s.char,
      weight: s.weight,
    };
  };

  const empty = (): StartHookState => ({ shown: false, screen: null, continue: null, checking: false, seedText: '', nameText: '', field: 'name', kana: 'hira', adult: false, confirm: 0, worlds: [], strength: 'normal', char: 'girl', weight: DEFAULT_WEIGHT });

  const hook: StartHook = {
    state: () => (model ? snapshot(model) : (last ?? empty())),
    info: () =>
      plan && infoRest
        ? { from: plan.from, saveId: plan.saveId, name: plan.name, seed: infoRest.seed ?? plan.seed, weight: plan.weight, strength: infoRest.strength, microR: infoRest.microR, ring: infoRest.ring === RING_SMALL ? 'small' : 'full', shadowBuilt: infoRest.shadowBuilt }
        : null,
  };

  function close(): void {
    closed = true;
    if (model) {
      last = { ...snapshot(model), shown: false, screen: null };
      model = null;
    }
    view?.close();
    view = null;
    for (const u of urls.splice(0)) URL.revokeObjectURL(u);
  }

  /** 次に えらばれる まで 待つ */
  async function next(): Promise<StartPlan> {
    const c = await new Promise<StartChoice>((resolve) => (choose = resolve));
    plan = { from: 'menu', seed: c.seed, weight: c.weight, saveId: c.world.saveId, name: c.world.name };
    return { from: 'menu', seed: c.seed, strength: c.strength, char: c.char, weight: c.weight, world: c.world, close };
  }

  async function run(o: BootOptions): Promise<StartPlan> {
    const nosave = new URLSearchParams(o.search).get('nosave') === '1';
    const store = nosave ? null : o.store;
    if (!shouldShowStartMenu(o.search, o.envStartMenu)) {
      const seed = o.readSeed();
      const weight = decideWeight(o.search, store);
      saveLastSeed(store, seed);
      plan = { from: 'url', seed, weight, saveId: saveIdFor(seed), name: '' };
      return { from: 'url', seed, strength: null, char: null, weight, close() {} };
    }
    const chosen = next();
    model = createStartModel({
      search: o.search,
      store: o.store,
      shelf: o.shelf,
      newSaveId: o.newSaveId,
      random: o.random ?? Math.random,
      sound: o.sound,
      shake: (target) => view?.shake(target),
      begin: (c) => choose?.(c),
      onChange: () => view?.render(),
      thumbUrl: (blob) => {
        if (closed) return '';
        const url = URL.createObjectURL(blob);
        urls.push(url);
        return url;
      },
    });
    view = mount(() => model!);
    return chosen;
  }

  return {
    hook,
    run,
    failed(saveId) {
      const chosen = next();
      model?.failed(saveId);
      return chosen;
    },
    setInfo(i) {
      infoRest = i;
    },
  };
}
