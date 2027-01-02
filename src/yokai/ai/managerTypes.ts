import type {
  ArmorSlot,
  BlockId,
  Inventory,
  ItemId,
  LightField,
  PlayerCombat,
  PlayerState,
  ProjectileShot,
  TimeOfDay,
  ItemStack,
  Vec3,
  VoxelWorld,
  YokaiEvent,
  YokaiKind,
  YokaiTitle,
  W2Settings,
} from '../../contracts';
import type { StaggerBy } from '../stagger';
import type { StrengthLevel } from '../stats';
import type { YokaiRow } from '../countryPick';
import type { YokaiConfig } from './config';
import type { YokaiPartner } from './target';


/** テストの窓口用の出来事（画面用の YokaiEvent に、消えた・ドロップを足したもの） */
export type HookYokaiEvent =
  | YokaiEvent
  | { type: 'remove'; tick: number; id: number; kind: YokaiKind; position: Vec3 }
  | { type: 'drop'; tick: number; id: number; kind: YokaiKind; item: ItemId; count: number; added: number };

/** プレイヤーの位置と向きだけがあればよい */
export type PlayerLike = Pick<PlayerState, 'position'>;

/** MOMEN-1 PR 2: たこと 友だちの 窓口 */
interface MomenPorts {
  /** その 人の たこの 場所（上げて いなければ null） */
  kiteOf?: (who: 1 | 2) => Vec3 | null;
  /** 仲良しに なった ステップに 1 回（読みこみでは 呼ばない） */
  onMomenFriend?: (who: 1 | 2) => void;
}

/** MOMEN-1 PR 3: 乗る・飛ぶ の 窓口（無ければ「何も ない」） */
export interface MomenRidePorts {
  /** 地上・いす・だっこ・おふだ・まきつき などで 乗って よいか */
  rideAllowed?: (who: 1 | 2) => boolean;
  /** やられて いる */
  rideDown?: (who: 1 | 2) => boolean;
  /** 生成の 地形の 高さ（上の 上限） */
  terrainHeight?: (x: number, z: number) => number;
  /** まだ 絵の ない 列までの 残り距離（yawDeg の 向き） */
  rideRemaining?: (x: number, z: number, yawDeg: number) => { band: number; near: number };
  noRideZones?: () => readonly { x0: number; z0: number; x1: number; z1: number }[];
  /** 降りられない 所（がしゃどくろ・アスレチック） */
  noLandAt?: (x: number, y: number, z: number) => boolean;
  /** 壁と 同じに 通れない 体（がしゃどくろ） */
  solidBody?: (x: number, y: number, z: number) => boolean;
  /** 乗った（たこを おろす） */
  onMomenMount?: (who: 1 | 2, seat: 'front' | 'back') => void;
  /** のこり 1 分（持ち主。1 回の 飛行で 1 回） */
  onMomenNotice?: (who: 1 | 2) => void;
  /** 飛んで いる 1 ステップ（持ち主。実績） */
  onMomenRideStep?: (who: 1 | 2) => void;
  /** 降りる 所が ない（首を ふる） */
  onMomenRefuse?: (who: 1 | 2) => void;
}

export interface YokaiManagerOptions extends MomenPorts, MomenRidePorts {
  world: VoxelWorld;
  time: TimeOfDay;
  /** 足もとの中央 */
  getPlayer: () => PlayerLike;
  combat: PlayerCombat;
  /** COOP-1: 仲間（2P）。null / なし = 1 人のときと 同じ。targetable=false の 2P は ねらわない・数えない */
  partner?: () => YokaiPartner | null;
  inventory: Inventory;
  /** MOMEN-1: まきつきを 始めて・つかまえて よい 人か（画面を 開いて いる・ロープ などは false。なければ いつも true） */
  grabAllowed?: (who: 1 | 2) => boolean;
  /** あれば ドロップを地面にばらまく（なければ そのまま持ち物に入れる）。`DropField` がそのまま使える */
  drops?: {
    scatter(position: Vec3, stacks: ItemStack[], opts?: { kind?: 'death' | 'yokai' }): number;
  };
  /** 出来事に付ける「ゲームの何ステップ目か」。なければ update を呼んだ回数 */
  tick?: () => number;
  seed?: number;
  /** GOLD-1 §4.7: 妖怪 の 足もと の 高さ → はらぱんみみず が おちる か（`createHarapanRoll().yokai`） */
  harapan?: (y: number) => boolean;
  /** START-1: つよさ（その 世界の 妖怪の 体力・攻撃力に かける。なければ ふつう） */
  strength?: StrengthLevel;
  config?: YokaiConfig;
  /** 光（M4）。あれば 出現は「暗い所」、明るさは足もとの光。なければ 時刻だけで決める */
  light?: Pick<LightField, 'level'> & {
    isDarkForSpawn(x: number, y: number, z: number, ignoreSky?: boolean): boolean;
    brightness(x: number, y: number, z: number): number;
    /** MINE-1F: やかたの 中の 妖怪の 体の 明るさの 下限（なければ 0） */
    foeMin?(x: number, y: number, z: number): number;
  };
  /** 足もとの光の下限（人形の明るさ）。既定は LIGHT_CONFIG.yokaiMin（#76 で 0。光らせない） */
  lightMin?: number;
  /** プレイヤーが妖怪をたおした（経験値用。xp = 場所の倍率 M と二つ名を入れた数） */
  onDefeat?: (kind: YokaiKind, info: DefeatInfo) => void;
  /** YUKI-1: ペアの 雪の 2 人を 2 人とも たおした（2 人目の ときに 1 回。どちらかに 当てた 人） */
  onPairDefeat?: (info: { hit1: boolean; hit2: boolean }) => void;
  /** TOWN-1 1A: プレイヤーが たおした（ようかいダマ用。当てた 人は 人ごと。だれも 当てずに 消えた ときは 呼ばない） */
  onDama?: (info: DefeatDama) => void;
  /**
   * その x・z の「生成の 地形の 高さ」（地面。掘ったり 置いたり しても かわらない）。つなぎ込みは terrainFor(seed).height を わたす。
   * 地下に いる ＝ プレイヤーの 足が これより 6 マス 以上 下（MINE-1A §4.3）。なければ いつも 地上
   */
  groundY?: (x: number, z: number) => number;
  /** あれば、妖怪が出てよい (x, z) か聞く（VOX-D: つなぎ込みが「描く輪のメッシュずみの列」を渡す。無ければ 読みこんでいる列ならどこでも） */
  canSpawnAt?: (x: number, z: number) => boolean;
  /** MINE-1D §4.3・D6: 妖怪が 立つ 床の マス（x・足の y・z。整数）を 聞く。true なら そこには 出ない（ほたるの ほらあなの 床）。なければ どこでも 出る */
  noSpawnAt?: (x: number, y: number, z: number) => boolean;
  /** MINE-1F §4.5: true の 人〔1 = 1P・2 = 2P〕の まわりでは 自動の 出現の ためしを しない（やかたの 挑戦の 間）。なければ いつも false */
  quietFor?: (who: 1 | 2) => boolean;
  /** はじまりの場所（水平）。世界の設定から読む。複数なら いちばん近い所から d をはかる。省くと (0, 0) */
  origin?: () => { x: number; z: number } | readonly { x: number; z: number }[];
  /** 海面の高さ。世界の設定（contracts の SEA_Y）。省くと SEA_Y */
  seaY?: () => number;
  /** ブロックがこわれた・石になった（くだけるつぶ・音用。1 回の出来事ぶんをまとめて渡す） */
  /** MINE-1F: true の マスは ぬりかべの たおれこみでも こわさない（`hook.yakataLocked`） */
  protectAt?: (x: number, y: number, z: number) => boolean;
  onBlocks?: (cells: { x: number; y: number; z: number; from: BlockId; to: BlockId }[], why: 'crush' | 'stone') => void;
  /** NINJA-1: 着ている 防具を 聞く 入り口（忍び装束の とき 気づく 距離が 半分）。なければ 何も 着て いない */
  armor?: { equipped(slot: ArmorSlot): ItemId | null };
  /** SAMURAI-1 §4.2: 侍帳（手に 入れた ことの ある 侍装備）と 今 持って いる 物。ヌシの 表で 選べない 侍装備の 行を とばす ため。なければ 帳は 空・何も 持って いない */
  samurai?: () => { book: readonly ItemId[]; have: readonly ItemId[] };
  /** YUKI-1: 弓を 引いて いる 人の ねらい（引いて いなければ null）。氷の 壁の きっかけ。なければ いつも null */
  bowAim?: (who: 1 | 2) => { origin: Vec3; dir: Vec3 } | null;
  /** YUKI-1: その マスに 動物が いるか（氷の 壁の 列を 出さない）。なければ いつも false */
  animalAt?: (x: number, y: number, z: number) => boolean;
  /** WEAPON-5: 設定の入れ物（よろけ・はね返し。WEAPON-7: ヌシの ドロップ表 `nushiDrops`。なければ 初期値） */
  settings?: W2Settings;
  /**
   * WEAPON-7 §2.3・§2.6 (2): ヌシから レジェンダリーの 袋が 出た（テロップ・音の 合図。袋を 出した ステップに 呼ぶ）。
   * `added` = 持ち物に 入った 数（`drops` が ないとき）
   */
  onLegendDrop?: (info: { item: ItemId; yokaiId: number; kind: YokaiKind; position: Vec3 }) => void;
  /** WEAPON-5: パリィ。妖怪の攻撃・火の玉が プレイヤーに当たる直前に聞く（なければ 今のまま） */
  parry?: YokaiParryPort;
  /** WEAPON-9: シャイニングの ドームの 球（なければ null）。火の玉などの 弾は ふれた ステップに 消える */
  dome?: () => { x: number; y: number; z: number; r: number } | null;
  /** COOP-1 4d-2: 2 人分の ドームの 球（0 番目 = 1P、1 番目 = 2P。いない 人・出ていない ときは null）。あれば `dome` より こちらを 見る。毎回 同じ 配列を 返す */
  domes?: () => readonly ({ x: number; y: number; z: number; r: number } | null)[];
  /** WEAPON-9: 弾が ドームで 消えた（弾の id。who = 消した ドームの 持ち主 1 か 2。1 人の ときは いつも 1） */
  onDomeErase?: (projectileId: number, who: 1 | 2) => void;
  /** COUNTRY-1 §3.3: (x, z) の 国の kind を 聞く（つなぎ込みは countryAt を わたす。なければ いつも はらっぱ） */
  countryOf?: (x: number, z: number) => string;
  /** COUNTRY-1 §3.3: 国の表（kind と 妖怪の重み）。なければ 12 国の表 */
  countryTable?: readonly { kind: string; yokai: YokaiRow }[];
  /**
   * WEAPON-5: よろけ・2 倍・はね返しが当たった 出来事を パリィの 出来事の 列へ。
   * COOP-1 4d-1: who = その 出来事の もとに なった パリィの 人（stagger = 受けた 攻撃の ねらい、reflectHit = はね返した 火の玉の ねらい、staggerDouble = ダメージを 当てた 人）。1 人の ときは いつも 1
   */
  onParryEvent?: (e: { type: 'stagger' | 'staggerDouble' | 'reflectHit'; yokaiId: number; by?: StaggerBy; damage?: number }, who: 1 | 2) => void;
}

/** パリィの 答え（`createParry().hit` と 同じ形のうち 使う分） */
export interface YokaiParryVerdict {
  result: 'success' | 'early' | 'fail' | 'none';
  /** early のとき 半分にした 数 */
  amount: number;
}

export interface YokaiParryPort {
  /**
   * dirDeg = プレイヤーの足もとから 来た向き（0 = 北。null = 真上・真下）。amount = 元のダメージ。
   * COOP-1 4d-1: who = ねらっている 人（その人の パリィに 聞く）。1 人の ときは いつも 1
   */
  hit(h: { by: 'attack' | 'fireball'; yokaiId: number | null; dirDeg: number | null; amount: number }, who: 1 | 2): YokaiParryVerdict;
}

/** 飛んでいる 火の玉の 見た目の 情報（テストの窓口 `yokai.fireballList()`） */
export interface FireballView {
  position: Vec3;
  dir: Vec3;
  speed: number;
  reflected: boolean;
  owner: number;
  /** 火の玉か 雪玉か */
  shot: ProjectileShot;
}

/** たおした妖怪の 経験値・二つ名（onDefeat に渡す） */
export interface DefeatInfo {
  /** さいごの 1 発を 当てた人（COOP-1） */
  who: 1 | 2;
  xp: number;
  title: YokaiTitle;
  m: number;
}

/** たおした 妖怪の ようかいダマ用の 知らせ（TOWN-1 1A。onDefeat と 別に 渡す） */
export interface DefeatDama {
  id: number;
  kind: YokaiKind;
  title: YokaiTitle;
  /** 1 回でも 当てた 人 */
  hit1: boolean;
  hit2: boolean;
}

export interface SpawnOptions {
  /** false なら動かない・攻撃しない（たたかれる・押される・たおれるはする） */
  ai?: boolean;
  yawDeg?: number;
  /** 二つ名を決めて出す（テスト用。省くと なし。たいしょう・ヌシ は 1 体まで） */
  title?: YokaiTitle;
  /** 場所の倍率を決めて出す（テスト用。省くと 1。'auto' なら 自動の出現と同じに 出た場所から決める） */
  m?: number | 'auto';
  /** MINE-1F §4.5: ふつうの きまりの 外〔地下の 上限・横 64・夜明け・見つけられない で 消えない。たいしょうの おしらせ・出現音は 出さない〕。0.5 秒で あらわれる */
  free?: boolean;
  /** MINE-1F §4.5: あらわれて から この ステップ数は 攻撃しない・体当たりしない（`free` の とき） */
  graceSteps?: number;
}

/** 登場のおしらせ（画面の上のまん中） */
export interface AnnounceInfo {
  text: string;
  icon: 'taisho' | 'nushi';
  ticksLeft: number;
}
