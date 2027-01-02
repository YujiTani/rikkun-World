import * as THREE from 'three';
import type {
  IceWallHitBy,
  IceWallView,
  TimeOfDay,
  Vec3,
  VoxelWorld,
  W2Settings,
  YokaiEvent,
  YokaiHurtBy,
  YokaiInfo,
  YokaiKind,
  YokaiKnock,
  YokaiRayHit,
  YokaiTitle,
  YokaiWorld,
} from '../../contracts';
import { createW2Settings } from '../../contracts';
import { createRng, type Rng } from '../../world/gen/random';
import type { YokaiBase } from '../common';
import { createStaggerBook, type StaggerBook, type StaggerBy, type StaggerInfo } from '../stagger';
import { YOKAI_STATS } from '../stats';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { KIND_TRAITS } from '../traits';
import { syncTransform } from './body';
import { YokaiHitQuery } from './hitQuery';
import { YokaiMomenFriends, type MomenBondInfo, type MomenMark, type MomenSave } from './momenFriend';
import { YokaiMomenRides, type RideHintState, type RideInfo, type RideMount, type RideSit } from './momenRide';
import type { RideInput } from './rideControls';
import { YokaiChaser } from './chase';
import { AI_CONST, createYokaiConfig, type YokaiConfig } from './config';
import { YokaiContact } from './contact';
import { YokaiDefeat } from './defeat';
import { BurstFx } from './effects';
import { dashInfoOf, isShine, type DashInfo, type DashPosed } from './dash';
import { DT, isFriend, type CirclePhase, type Ent, type YokaiField } from './entity';
import { YokaiEvents } from './events';
import { YokaiFall } from './fall';
import { YokaiFireballs } from './fireballs';
import { YokaiGrabber, type GrabInfo } from './grabber';
import { yawToward } from './geometry';
import { disposeHpBarMaterials, type HpBarState } from './hpBar';
import { YokaiHurt } from './hurt';
import { YokaiIceMoves, type IcicleShadow } from './iceMoves';
import { IceWalls } from './iceWall';
import { YokaiPairs } from './pairs';
import { YokaiMoves, type MoveInfo, type YokaiMoveName } from './moves';
import type { AnnounceInfo, FireballView, HookYokaiEvent, PlayerLike, SpawnOptions, YokaiManagerOptions } from './managerTypes';
import { YokaiMover } from './mover';
import { YokaiPlacement } from './placement';
import { YokaiPresenter } from './presenter';
import { YokaiReeler } from './reeler';
import { YokaiSoarer, type SoarInfo } from './soar';
import { SoarShadows } from './soarShadow';
import { YokaiSpawner } from './spawner';
import { YokaiStone } from './stone';
import { YokaiSwimmer } from './swim';
import { aim, aimAt, currentTarget, pickTarget, writePlayers } from './target';

// 外から使う型の名前は、これまでどおり この ファイルから 読める
export type { HookYokaiEvent, SpawnOptions, YokaiManagerOptions } from './managerTypes';

/**
 * 妖怪たち（出現・AI・攻撃・火の玉・たおれる・帰る）。仕様 M3-combat §2.3〜§2.5・§2.9・§4.2〜§4.4
 *
 * 中身は「係」ごとの部品に分けてある（同じ ai/ フォルダ）。このクラスは、部品を作ってつなぎ、
 * 毎ステップの順番（update・stepEntity）と、外へ見せる窓口（YokaiWorld ＋ テストの窓口）だけを持つ。
 *   出現と片づけ spawner.ts ／ 場所と二つ名 placement.ts ／ 追いかけと向き chase.ts ／ 歩く・ぶつかる mover.ts
 *   落下と水 fall.ts ／ 石とつぶす stone.ts ／ 攻撃と当たり contact.ts ／ 火の玉 fireballs.ts ／ ダメージ hurt.ts
 *   たおす defeat.ts ／ よろけ reeler.ts ／ 見た目 presenter.ts ／ 出来事 events.ts
 */
export class YokaiManager implements YokaiWorld {
  private shines = 0;
  readonly config: YokaiConfig;
  /** シーンに入れる */
  readonly group = new THREE.Group();

  private readonly getPlayer: () => PlayerLike;
  private readonly S: W2Settings;
  private readonly stagBook: StaggerBook;
  private readonly burst = new BurstFx();
  /** 係どうしで共有する「いまのステップ」（妖怪の列・ステップの数・プレイヤーの足もと） */
  private readonly f: YokaiField = { ents: [], steps: 0, px: 0, py: 0, pz: 0, who: 1, p1: { x: 0, y: 0, z: 0 }, p2: { on: false, x: 0, y: 0, z: 0 } };
  /** 部品は ここから 呼ぶときに 読む（つなぎ込みやテストが あとから 書きかえても 効く） */
  private readonly opts: YokaiManagerOptions;

  private readonly events: YokaiEvents;
  private readonly presenter: YokaiPresenter;
  private readonly reward: YokaiDefeat;
  private readonly hurt: YokaiHurt;
  private readonly mover: YokaiMover;
  private readonly fall: YokaiFall;
  private readonly stone: YokaiStone;
  private readonly reeler: YokaiReeler;
  private readonly fireballs: YokaiFireballs;
  private readonly contact: YokaiContact;
  private readonly chaser: YokaiChaser;
  private readonly placement: YokaiPlacement;
  private readonly spawner: YokaiSpawner;
  private readonly swimmer: YokaiSwimmer;
  private readonly soarer: YokaiSoarer;
  private readonly shadows: SoarShadows;
  private readonly grabber: YokaiGrabber;
  private readonly walls: IceWalls;
  private readonly moves: YokaiMoves;
  private readonly ice: YokaiIceMoves;
  private readonly pairs: YokaiPairs;

  private readonly hits: YokaiHitQuery;
  private readonly momen: YokaiMomenFriends;
  private readonly rides: YokaiMomenRides;

  /** 妖怪の列（係どうしで共有する入れ物 `f` の中身。テストも この名前で のぞく） */
  private get ents(): Ent[] {
    return this.f.ents;
  }

  constructor(options: YokaiManagerOptions) {
    this.opts = options;
    const opts = this.opts;
    const world: VoxelWorld = opts.world;
    const time: TimeOfDay = opts.time;
    const f = this.f;
    this.getPlayer = opts.getPlayer;
    this.hits = new YokaiHitQuery({ f, time });
    this.S = opts.settings ?? createW2Settings();
    this.stagBook = createStaggerBook(this.S);
    this.config = opts.config ?? createYokaiConfig();
    const rng: Rng = createRng((opts.seed ?? 20240612) ^ 0x7a11);
    const titleRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x71713);
    const nushiRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x1e6e17d); // WEAPON-7 §2.3: ヌシの 表は べつの 乱数（ほかの ドロップの 列を ずらさない）
    // NOPPERA-1: どこの国でも の くじ・回りこみの 右左と 角度は べつの 乱数（出現の 列を ずらさない）
    const lotRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x40bbe2);
    const dayMomenRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x6d0e31);
    const circleRng: Rng = createRng((opts.seed ?? 20240612) ^ 0xc19c1e);
    const yukiRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x70c1e5); // YUKI-1: 雪の 出方と ペアの 場所
    this.group.add(this.burst.group);

    const events = (this.events = new YokaiEvents(f, opts.tick ?? null));
    const presenter = (this.presenter = new YokaiPresenter(this.group, f, time, opts, this.stagBook));
    const reward = (this.reward = new YokaiDefeat({
      drops: opts.drops,
      inventory: opts.inventory,
      stag: this.stagBook,
      events,
      opts,
      rng,
      nushiRng,
      settings: this.S,
      onFelled: (e) => this.pairs.felled(e),
    }));
    this.hurt = new YokaiHurt({ f, config: this.config, stag: this.stagBook, events, opts, marks: presenter, reward, calmHit: (e, from) => this.soarer.calmHit(e, from) });
    const mover = (this.mover = new YokaiMover({ world, f, config: this.config }));
    const fall = (this.fall = new YokaiFall({ world, config: this.config, events, marks: presenter, reward }));
    const stone = (this.stone = new YokaiStone({ world, reward, opts }));
    const reeler = (this.reeler = new YokaiReeler({ f, stag: this.stagBook, opts }));
    // 部品には「いま f が ねらっている 人」へ ダメージを とどける 窓口を わたす（1P は PlayerCombat・2P は partner.hurt）
    const target = currentTarget(f, opts.combat, () => this.opts.partner?.());
    const walls = (this.walls = new IceWalls({
      world,
      group: this.group,
      events,
      f,
      playerWidth: AI_CONST.playerWidth,
      playerHeight: AI_CONST.playerHeight,
      animalAt: opts.animalAt ? (x, y, z) => this.opts.animalAt?.(x, y, z) ?? false : undefined,
    }));
    const moves = (this.moves = new YokaiMoves({ world, f, opts, walls, startAttack: (e) => this.chaser.startAttack(e) }));
    const fireballs = (this.fireballs = new YokaiFireballs({ world, f, combat: target, events, opts, settings: this.S, hurt: this.hurt, reeler, burst: this.burst, group: this.group, walls, moves }));
    const contact = (this.contact = new YokaiContact({ f, combat: target, config: this.config, events, opts, reeler, stone, fireballs, moves }));
    this.ice = new YokaiIceMoves({ world, f, walls, strike: (e, move, effect) => contact.iceStrike(e, move, effect) });
    const pairs = (this.pairs = new YokaiPairs({ f, walls, reeler, moves, opts }));
    this.chaser = new YokaiChaser({ world, f, combat: target, config: this.config, events, opts, rng, circleRng, mover, fall, moves });
    this.swimmer = new YokaiSwimmer({ world, f, combat: target, events, group: this.group, rng, hasPartner: () => this.opts.partner?.() != null });
    this.shadows = new SoarShadows(this.group);
    const grabber = (this.grabber = new YokaiGrabber({ world, f, combat: opts.combat, opts, rise: (e) => this.soarer.release(e), miss: (e) => this.soarer.giveUpGrab(e) }));
    const grabRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x93a2b); // MOMEN-1: まきつきの くじ
    const driftRng: Rng = createRng((opts.seed ?? 20240612) ^ 0x2b91f7);
    const momen = (this.momen = new YokaiMomenFriends({ world, time, f, config: this.config, opts, spawn: (x, y, z) => this.byId(this.spawner.spawnByHand('ittan_momen', x, y, z, {}))! }));
    this.rides = new YokaiMomenRides({ world, time, f, config: this.config, opts, friends: momen });
    this.soarer = new YokaiSoarer({ momen, world, time, rng: driftRng, config: this.config, f, combat: target, events, opts, reeler, chaser: this.chaser, leave: (e) => this.spawner.startLeave(e, 'forget'), grabRng, grabber });
    const placement = (this.placement = new YokaiPlacement({ world, f, events, opts, titleRng, marks: presenter }));
    this.spawner = new YokaiSpawner({
      world,
      time,
      f,
      config: this.config,
      events,
      opts,
      group: this.group,
      rng,
      lotRng,
      dayMomenRng,
      yukiRng,
      pairs,
      stag: this.stagBook,
      placement,
      momen,
      onModelHit: (e, box) => contact.onModelHit(e, box),
    });
  }

  // ---------------------------------------------------------------- YokaiWorld

  /** その妖怪の見た目（ふちどり用。いなければ null） */
  modelOf(id: number): YokaiBase | null {
    return this.ents.find((q) => q.id === id)?.model ?? null;
  }

  private byId(id: number): Ent | undefined {
    return this.ents.find((q) => q.id === id);
  }

  /** 生きて いる 妖怪の id か〔作らない。やかたの 挑戦が 毎ステップ 見る〕 */
  has(id: number): boolean {
    for (const e of this.ents) if (e.id === id) return e.state !== 'dying' && e.state !== 'leaving' && !e.remove; // たおれる 演出の 間は 数えない
    return false;
  }

  list(): YokaiInfo[] {
    return this.ents.map((e) => this.presenter.infoOf(e));
  }

  /** ねらい補助用（CHAR-1）: 妖怪の 当たりの 箱の 外接の 箱（hitQuery.ts） */
  aimBoxes(by: 'bow' | 'melee' = 'bow'): readonly { id: number; min: Vec3; max: Vec3 }[] {
    return this.hits.aimBoxes(by);
  }

  raycast(origin: Vec3, dir: Vec3, maxDistance: number): YokaiRayHit | null {
    return this.hits.raycast(origin, dir, maxDistance);
  }

  /** LEGEND-4（黒龍の や）: 線に かかる 妖怪を ぜんぶ（近い 順） */
  raycastAll(origin: Vec3, dir: Vec3, maxDistance: number): readonly YokaiRayHit[] {
    return this.hits.raycastAll(origin, dir, maxDistance);
  }

  /** テスト用: 体力を 決める（最大を こえて も よい。0 以下 は 1 に する） */
  setHp(id: number, hp: number): boolean {
    const e = this.ents.find((q) => q.id === id);
    if (!e || e.state === 'dying' || e.state === 'leaving' || e.remove) return false;
    if (hp <= 0) {
      // 0 以下は たおす（経験値・ドロップなし。テストで「たおれかけ」を作る）
      e.hp = 0;
      this.presenter.showMarks(e);
      this.reward.defeat(e, false);
      return true;
    }
    e.hp = hp;
    this.presenter.showMarks(e);
    return true;
  }

  /** knock（WEAPON-2）: 押す 距離（水平。省くと 1.0）・上への 初速（省くと 0）。ぬりかべ は 押されない */
  damage(id: number, amount: number, from: Vec3, knock?: YokaiKnock, by: YokaiHurtBy = 'player', who: 1 | 2 = 1): number {
    const done = this.hurt.hurtYokai(id, amount, from, knock, by, who);
    if (done > 0) this.grabber.hit(id, who); // MOMEN-1: つかまって いない 人の 当たりで ほどける
    return done;
  }

  /** WEAPON-9 §5.3.1: (x, z) の ほうへ 水平に dist だけ すいよせる。ふだんの 当たり判定の 中で 動く（かべで 止まる）。上下は かえない */
  pull(id: number, x: number, z: number, dist: number): void {
    const e = this.ents.find((q) => q.id === id);
    if (!e || isFriend(e) || e.state === 'dying' || e.state === 'leaving' || e.remove || e.knockLeft > 0) return;
    const dx = x - e.x;
    const dz = z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6 || !(dist > 0)) return;
    this.mover.walk(e, dx / d, dz / d, Math.min(dist, d));
    syncTransform(e);
  }

  /** HOUSE-1C PR-2: 建築が はじまる 場所から 外へ うつす（箱 x0〜x1・z0〜z1・y0〜y1 の 中に いる 妖怪を 立てる 場所 spots へ。足りなければ くりかえす）。うつした 数 */
  evictFrom(box: { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number }, spots: readonly Vec3[]): number {
    let n = 0;
    for (const e of this.ents) {
      if (e.state === 'dying' || e.state === 'leaving' || e.remove) continue;
      if (e.x < box.x0 || e.x >= box.x1 || e.z < box.z0 || e.z >= box.z1 || e.y < box.y0 - 1 || e.y >= box.y1) continue;
      const to = spots[n % spots.length]!;
      e.x = to.x;
      e.y = to.y;
      e.z = to.z;
      syncTransform(e);
      n++;
    }
    return n;
  }

  occupies(x: number, y: number, z: number): boolean {
    return this.walls.at(x, y, z) || this.hits.occupies(x, y, z); // YUKI-1: 氷の 壁の マスにも 置けない
  }

  // ---------------------------------------------------------------- 氷の 壁・雪の ペア（YUKI-1）

  /** テスト窓口: 雪じじいと ゆきおんなを ペアで 出す（出たばかりと 同じで、すこし 待ってから 攻撃する） */
  spawnPair(jijii: Vec3, onna: Vec3, opts: { aiJijii?: boolean; aiOnna?: boolean; title?: YokaiTitle } = {}): { jijii: number; onna: number } {
    const a = this.spawner.spawnByHand('yuki_jijii', jijii.x, jijii.y, jijii.z, { ai: opts.aiJijii, title: opts.title });
    const b = this.spawner.spawnByHand('yuki_onna', onna.x, onna.y, onna.z, { ai: opts.aiOnna, title: opts.title });
    const ea = this.ents.find((e) => e.id === a)!;
    const eb = this.ents.find((e) => e.id === b)!;
    ea.age = 0;
    eb.age = 0;
    this.pairs.link(ea, eb);
    return { jijii: a, onna: b };
  }

  /** テスト窓口: owner の 氷の 壁を protect の 前（toward の 向き）に 出す。板の ならびが プレイヤーを はさむ ほど 近い ときは 出せない */
  placeIceWall(owner: number, protect: Vec3, toward: Vec3): boolean {
    writePlayers(this.f, this.getPlayer().position, this.opts.partner?.() ?? null);
    if (!this.walls.place(owner, protect.x, protect.y, protect.z, toward.x, toward.z)) return false;
    const { p1 } = this.f;
    if (!this.walls.covers(owner, p1.x, p1.z, AI_CONST.playerWidth / 2)) return true;
    this.walls.removeOwned(owner);
    return false;
  }

  /** 出て いる つららの 影 */
  icicleShadows(): IcicleShadow[] {
    return this.ice.shadows();
  }

  /** 出て いる 氷の 壁（写し） */
  iceWalls(): IceWallView[] {
    return this.walls.list();
  }

  hasIceWall(): boolean {
    return this.walls.any();
  }

  iceWallRay(origin: Vec3, dir: Vec3, max: number): { id: number; distance: number } | null {
    return this.walls.ray(origin, dir, max);
  }

  iceWallAt(x: number, y: number, z: number): boolean {
    return this.walls.at(x, y, z);
  }

  hitIceWall(id: number, by: IceWallHitBy): 'crack' | 'broken' | null {
    return this.walls.hit(id, by);
  }

  breakIceWalls(center: Vec3, radius: number): void {
    this.walls.breakAround(center, radius);
  }

  drainEvents(): YokaiEvent[] {
    return this.events.drainEvents();
  }

  // ---------------------------------------------------------------- LIVE-4: マッチョ と いっしょ に たたかう ための 口

  /** この ステップ の「きっかけ」を 取り出す（呼ぶと 空）。数 は かえない。`hit` = りっくん が 体力 を へらした、`hurt` = りっくん の 体力 を へらした（火の玉 は うった 妖怪） */
  takeCues(): { hit: number[]; hurt: number[] } | null {
    return this.events.takeCues();
  }

  /** マッチョ が たたく 相手 の 体（水平 の 半径・高さ・たおれた か 帰る か）。いなければ null */
  fightBody(id: number): { x: number; y: number; z: number; radius: number; height: number; state: 'alive' | 'dying' | 'leaving'; sliding: boolean } | null {
    const e = this.ents.find((q) => q.id === id);
    if (!e || e.remove) return null;
    const state = e.state === 'dying' ? 'dying' : e.state === 'leaving' ? 'leaving' : 'alive';
    return { x: e.x, y: e.y, z: e.z, radius: e.dims.radius, height: e.dims.height, state, sliding: e.knockLeft > 0 };
  }

  /** ねらい の しるし（顔）を 置く 場所: 体力 の バー の すぐ 上。二つ名 の 名前 が 出て いる ときは `titled` */
  markAnchor(id: number): { x: number; y: number; z: number; titled: boolean } | null {
    return this.presenter.markAnchor(id);
  }

  /** たこを 使った 人の そばに、時刻に かかわらず 一反木綿を 出す（友だちの いる 人には 出さない） */
  spawnFromKite(position: Vec3, yawDeg: number, who: 1 | 2 = 1): boolean {
    return !this.momen.has(who) && this.spawner.spawnFromKite(position, yawDeg);
  }

  // ---------------------------------------------------------------- MOMEN-1 PR 2: 友だち（momenFriend.ts）

  /** 一反木綿の 仲良し（一反木綿で なければ null） */
  momenBond(id: number): MomenBondInfo | null {
    const e = this.byId(id);
    return e && !e.remove && KIND_TRAITS[e.kind].soars ? this.momen.bondInfo(e) : null;
  }

  momenFriend(who: 1 | 2): number | null {
    return this.momen.idOf(who);
  }

  hasMomenFriend(who: 1 | 2): boolean {
    return this.momen.has(who);
  }

  serializeMomen(): MomenSave | null {
    return this.momen.serialize();
  }

  restoreMomen(data: unknown): void {
    this.rides.clear();
    this.momen.restore(data);
  }

  /** 画面の ハート・手がかり用: 友だちで ない 昼の 子 */
  momenMark(): MomenMark | null {
    return this.momen.mark();
  }

  // ---------------------------------------------------------------- MOMEN-1 PR 3: 乗る・飛ぶ（momenRide.ts）

  momenRideTarget(origin: Vec3, dir: Vec3, who: 1 | 2): number | null { return this.rides.target(origin, dir, who); }
  momenMount(who: 1 | 2, origin: Vec3, dir: Vec3): RideMount { return this.rides.mount(who, origin, dir); }
  momenRideInput(who: 1 | 2, input: RideInput): void { this.rides.input(who, input); }
  momenRide(who: 1 | 2): RideInfo | null { return this.rides.info(who); }
  momenGauge(who: 1 | 2): number { return this.rides.gauge(who); }
  setMomenGauge(who: 1 | 2, n: number): void { this.rides.setGauge(who, n); }
  momenRideHintState(who: 1 | 2, origin: Vec3, dir: Vec3): RideHintState { return this.rides.hintState(who, origin, dir); }
  momenSit(who: 1 | 2, out: RideSit): boolean { return this.rides.sit(who, out); }
  momenSaveSpot(who: 1 | 2): Vec3 | null { return this.rides.saveSpot(who); }
  /** 操作の絵用: 持ち主の 何回目の 乗りか・乗ってからの ステップ */
  momenFlight(who: 1 | 2): { rides: number; steps: number } { return { rides: this.rides.rides(who), steps: this.rides.steps(who) }; }

  // ---------------------------------------------------------------- テストの窓口用

  /** 前に呼んでから起きた出来事（呼ぶと空になる）。画面側の列とは別 */
  takeHookEvents(): HookYokaiEvent[] {
    return this.events.takeHookEvents();
  }

  spawn(kind: YokaiKind, x: number, y: number, z: number, opts: SpawnOptions = {}): number {
    return this.spawner.spawnByHand(kind, x, y, z, opts);
  }

  /** MINE-1F: 指す 妖怪を そっと 去らせる（おとし物 なし。やかたの 挑戦の まけ・ふさいだ 門の 中の ふつうの 妖怪） */
  leave(ids: readonly number[]): void {
    this.spawner.leaveIds(ids);
  }

  /** 妖怪と火の玉をすぐ全部消す（イベントは出さない） */
  clear(): void {
    this.placement.clearAnnounce();
    this.rides.clear();
    for (const e of this.ents) this.disposeEnt(e);
    this.f.ents = [];
    this.grabber.clear();
    this.fireballs.clear();
    this.walls.clear();
    this.swimmer.clear();
    this.stagBook.clear();
  }

  private disposeEnt(e: Ent): void {
    this.group.remove(e.model.root);
    this.shadows.remove(e.id);
    if (e.marks) {
      this.group.remove(e.marks.group);
      e.marks.dispose();
    }
    e.model.dispose();
  }

  dispose(): void {
    this.clear();
    this.fireballs.dispose();
    this.walls.dispose();
    this.burst.dispose();
    this.shadows.dispose();
    disposeHpBarMaterials();
  }

  // ---------------------------------------------------------------- 1 ステップ

  private readonly noticeableFn = (e: Ent, p: { x: number; y: number; z: number }): boolean => this.chaser.noticeable(e, p);

  update(dt: number = DT): void {
    const f = this.f;
    f.steps++;
    // よろけ（WEAPON-5）: このステップに よろけている 妖怪を 決めてから のこりを へらす（90 ステップ ぶん 動かない）
    for (const e of f.ents) e.stag = this.stagBook.get(e.id) !== null;
    this.stagBook.step();
    this.placement.tickAnnounce();
    writePlayers(f, this.getPlayer().position, this.opts.partner?.() ?? null);
    aim(f, 1);
    this.walls.tick(dt);
    this.pairs.tick();
    const p1Alive = !this.opts.combat.dead();
    // ねらう 相手: ねらえる 人のうち 近い方（攻撃中は かえない）
    for (const e of f.ents) if (e.state !== 'attack') e.target = pickTarget(f, p1Alive, e, this.noticeableFn);

    this.spawner.spawnTick();
    this.spawner.leaveTick();
    this.spawner.farTick();
    this.rides.tick(); // MOMEN-1: 乗せて いる 友だちは 先に 動かす（2P が やめたら 友だちが 消える 前に 降ろす）
    this.momen.tick();
    this.grabber.tick();

    for (const e of f.ents) {
      aimAt(f, e);
      this.stepEntity(e, dt);
      if (KIND_TRAITS[e.kind].soars) this.shadows.sync(e);
    }
    aim(f, 1);
    this.spawner.forgetTick();
    this.mover.separate();
    this.contact.contactTick();
    this.fireballs.tick(dt);
    this.swimmer.tickWorld();
    this.burst.update(dt);

    this.presenter.applyLight();
    this.presenter.tickMarks();

    if (this.hasRemoved()) {
      const keep: Ent[] = [];
      for (const e of f.ents) {
        if (e.remove) {
          this.stagBook.remove(e.id);
          this.events.emit(
            { type: 'remove', tick: this.events.tick(), id: e.id, kind: e.kind, position: { x: e.x, y: e.y, z: e.z } },
            true,
          );
          this.disposeEnt(e);
        } else keep.push(e);
      }
      f.ents = keep;
    }
  }

  private hasRemoved(): boolean {
    for (const e of this.ents) if (e.remove) return true;
    return false;
  }

  // ---------------------------------------------------------------- 1 体の 1 ステップ

  private stepEntity(e: Ent, dt: number): void {
    const f = this.f;
    if (e.state === 'dying' || e.state === 'leaving') {
      syncTransform(e);
      e.model.update(dt);
      if (e.model.dead) e.remove = true;
      return;
    }
    if (e.state === 'appear') {
      e.age++;
      e.appearScale = Math.min(1, e.age / AI_CONST.appearTicks);
      e.model.root.scale.setScalar(Math.max(e.appearScale, 1e-4) * e.bodyScale);
      if (e.age >= AI_CONST.appearTicks) e.state = 'idle';
    } else if (e.stag) {
      this.reeler.pose(e);
      this.moves.rest(e);
    } else if (e.daze > 0) {
      this.pairs.dazeStep(e);
      this.moves.rest(e);
    } else {
      this.reeler.clear(e);
      if (e.ai && !KIND_TRAITS[e.kind].soars) {
        if (KIND_TRAITS[e.kind].swims) this.swimmer.tick(e);
        else {
          this.moves.watch(e);
          this.chaser.think(e, dt);
        }
      }
    }
    // MOMEN-1: 空を 飛ぶ 妖怪は ai/soar.ts が 動かす（ai を 止めた 子の attackNow・よろけ中の 落下も）。地面に 合わせない
    const soars = KIND_TRAITS[e.kind].soars;
    if (soars && e.state !== 'appear') this.soarer.tick(e);
    if (KIND_TRAITS[e.kind].turnsToStone && this.stone.stoneTick(e)) return;
    this.mover.applyKnock(e);
    if (KIND_TRAITS[e.kind].swims) {
      e.knockUpV = 0; // およぐ 妖怪は 落ちない・うきあがらない（高さは 水面に 合わせる = swim.ts）
      e.airSafe = false;
    } else if (soars) {
      e.knockUpV = 0;
      e.airSafe = false;
    } else {
      // よろけ中の ちょうちんは その場で ふわふわ（高さも かえない）
      if (!this.fall.rise(e, dt) && !(e.stag && e.dims.flies)) this.fall.settle(e, dt);
      this.fall.endAirSafe(e);
    }
    if (e.y < AI_CONST.voidY) {
      e.remove = true;
      return;
    }
    if (e.state === 'attack') {
      e.attackSteps++;
      this.moves.tick(e);
      this.ice.tick(e);
    }
    syncTransform(e);
    if (isShine(e)) this.shines++;
    (e.model as Partial<DashPosed>).setDash?.(dashInfoOf(e));
    e.model.update(dt);
    if (e.state === 'attack' && !soars && e.model.attackPhase() === null) {
      e.state = 'chase';
      e.attackSteps = 0;
      e.cool = this.moves.coolAfter(e) ?? Math.round(YOKAI_STATS[e.kind].cooldownSeconds * 60);
      e.bestDist = Infinity;
      e.lastProgress = f.steps;
    }
  }

  // ---------------------------------------------------------------- 見た目・名前・二つ名の窓口

  /** 体力のバーの 状態（テスト窓口 hud.hpBar 用）。いない id は null */
  hpBarInfo(id: number): HpBarState | null {
    return this.presenter.hpBarInfo(id);
  }

  /** テスト窓口 yokai.palette 用: 色の段階・暗さ・いまの材料の色（テクスチャなし）・ぬりかべの もよう（2 色のテクスチャ）の色 */
  paletteInfo(id: number): { stage: 1 | 2 | 3; brightness: number; colors: number[]; textureColors: number[] } | null {
    return this.presenter.paletteInfo(id);
  }

  /** テスト窓口 yokai.marks 用: 頭の印・ヌシの光 */
  marksInfo(id: number): ReturnType<YokaiPresenter['marksInfo']> {
    return this.presenter.marksInfo(id);
  }

  /** NOPPERA-1: 前に 呼んでから「しゃきん」（ダッシュの かまえ）が 出た 回数 */
  takeShines(): number {
    const n = this.shines;
    this.shines = 0;
    return n;
  }

  /** テスト窓口: ダッシュの わざ（かぜきり）の 今の 区間。攻撃中で ない・いない id は null */
  dashInfo(id: number): DashInfo | null {
    const e = this.f.ents.find((q) => q.id === id);
    return e ? dashInfoOf(e) : null;
  }

  /** テスト窓口 `yokai.circle(id)`: 回りこみの 段・ねらって いる 人・まわった 角度（度）。回りこまない 妖怪・いない id は null */
  circleInfo(id: number): { phase: CirclePhase; who: 1 | 2; swept: number } | null {
    const e = this.ents.find((q) => q.id === id);
    if (!e || e.remove || !KIND_TRAITS[e.kind].circles) return null;
    return { phase: e.circle?.phase ?? 'approach', who: e.target, swept: e.circle?.swept ?? 0 };
  }

  /** テスト窓口 `yokai.soar(id)`: 空を 飛ぶ 妖怪の 段・ねらい・影。飛ばない 妖怪・いない id は null */
  soarInfo(id: number): SoarInfo | null {
    const e = this.ents.find((q) => q.id === id);
    if (!e || e.remove || !KIND_TRAITS[e.kind].soars) return null;
    return this.soarer.info(e);
  }

  /** MOMEN-1: まきつき落としの ようす（入れ物は 使いまわす）。つかまって いなければ null */
  grabInfo(): GrabInfo | null {
    return this.grabber.info();
  }

  /** MOMEN-1: つかまった 人が ジャンプか たたく を 押した 瞬間 */
  grabPress(who: 1 | 2): void {
    this.grabber.press(who);
  }

  /** MOMEN-1: つかまって いる 人の 保存に 書く 場所（はなす所の 地面） */
  grabSavePos(who: 1 | 2): Vec3 | null {
    return this.grabber.savePos(who);
  }

  /** 二つ名を決めなおす（体力・攻撃力・大きさを 計算しなおす。体力は割合をたもつ。§6 のきまりを通る） */
  setTitle(id: number, title: YokaiTitle): boolean {
    return this.placement.setTitle(id, title);
  }

  /** 登場のおしらせ（テスト窓口 hud.announce と画面用）。出ていなければ null */
  announce(): AnnounceInfo | null {
    return this.placement.announce();
  }

  /** 頭の上の名前（テスト窓口 hud.nameplate 用）。いない id は null。二つ名なしは visible = false */
  nameplateInfo(id: number): { visible: boolean; text: string } | null {
    return this.presenter.nameplateInfo(id);
  }

  /** 画面に出す名前の一覧（二つ名の妖怪で 16 ブロック以内。バーの上に置く）。who = その 人の 足もとから（既定 1P。2P が いなければ who 2 は 空。COOP-1 5f-2） */
  nameplates(out: { id: number; text: string; x: number; y: number; z: number; dist: number }[] = [], who: 1 | 2 = 1): typeof out {
    if (who === 2 && !this.opts.partner?.()) {
      out.length = 0;
      return out;
    }
    return this.presenter.nameplates(out, who);
  }

  /** テストの窓口 `yokai.spawnWeights(x, z)`: その場所で 使う 行 × 全体の倍率（ぬりかべ の 同時の数は 入れない） */
  spawnWeights(x: number, z: number): { country: string; weights: Record<string, number> } {
    return this.spawner.spawnWeights(x, z);
  }

  /** 画面を 暗くする 黒い 板の こさ（0〜1。タコはちまきの すみの けむりの 中に 目が ある とき 0.4。TAKO-1） */
  inkDim(who: 1 | 2 = 1): number {
    return this.swimmer.inkDim(who);
  }

  /** テスト窓口 `yokai.ink()`: 出ている すみの けむり（中心・半径・はいてからの 秒）と 画面の 暗さ */
  inkInfo(): { dim: number; clouds: { x: number; y: number; z: number; radius: number; age: number }[] } {
    return { dim: this.swimmer.inkDim(), clouds: this.swimmer.cloudList() };
  }

  // ---------------------------------------------------------------- 火の玉・よろけの窓口

  /** テスト用: いま飛んでいる火の玉の数（はね返した分も 数える） */
  fireballCount(): number {
    return this.fireballs.count();
  }

  /** テスト窓口 `yokai.fireballList()`: 飛んでいる 火の玉（コピー） */
  fireballList(): FireballView[] {
    return this.fireballs.list();
  }

  /** index 番めの 火の玉を はね返す。できたら true（もう はね返した・消えた 火の玉は false） */
  reflectFireball(index: number): boolean {
    return this.fireballs.reflect(index);
  }

  /** よろけの のこり（なければ null）。窓口 `yokai.stagger(id)` */
  stagger(id: number): StaggerInfo | null {
    return this.stagBook.get(id);
  }

  /** 画面の よろけアイコン用: 2 倍が のこっている 妖怪。頭の上の 位置（名前・バーより 上） */
  staggerIcons(out: { id: number; x: number; y: number; z: number; titled: boolean }[] = []): typeof out {
    return this.presenter.staggerIcons(out);
  }

  /** 窓口 `hud.staggerIcon(id)`: いない id は null。アイコンは 2 倍が のこっている あいだ 見える */
  staggerIconInfo(id: number): { visible: boolean } | null {
    return this.presenter.staggerIconInfo(id);
  }

  /** 攻撃を 取り消して よろける（パリィの 成功・はね返しが 当たった）。できたら true */
  applyStagger(id: number, by: StaggerBy, who: 1 | 2 = 1): boolean {
    return this.reeler.applyStagger(id, by, who);
  }

  /**
   * テスト窓口 `yokai.attackNow(id)`: すぐ 攻撃を 始めさせる（ai が false でも。きょり・次の攻撃までは 見ない）。
   * hitInSteps = 攻撃を 始めてから 当たりを 見るまで（ちょうちんは 火の玉を 投げるまで）。できない（倒れかけ など）は null。
   * わざの 表の ある 妖怪は `move` の わざ（省くと いまの 距離で えらぶ。moves.ts の pickNow）。
   */
  attackNow(id: number, move?: YokaiMoveName | 'grab'): { hitInSteps: number } | null {
    const f = this.f;
    const e = f.ents.find((q) => q.id === id);
    if (!e || e.state === 'dying' || e.state === 'leaving' || e.state === 'appear' || e.state === 'attack' || e.remove) return null;
    writePlayers(f, this.getPlayer().position, this.opts.partner?.() ?? null); // 前の update の あとで うごいた ぶんも 見る
    // わざの 表の ある 妖怪は、ねらう 相手も 今の きょりで えらびなおす（2P の 方が 近ければ 2P）
    if (this.moves.has(e)) e.target = pickTarget(f, !this.opts.combat.dead(), e, this.noticeableFn);
    aimAt(f, e);
    if (KIND_TRAITS[e.kind].soars) {
      const out = this.soarer.attackNow(e, move === 'grab' ? 'grab' : 'dive');
      aim(f, 1);
      return out;
    }
    const dx = f.px - e.x;
    const dz = f.pz - e.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-6) e.yaw = yawToward(dx / d, dz / d); // プレイヤーの方を すぐ向く
    if (KIND_TRAITS[e.kind].longNeck && !this.chaser.planNeck(e)) {
      aim(f, 1);
      return null;
    }
    if (this.moves.has(e)) {
      const name = (move === 'grab' ? undefined : move) ?? this.moves.pickNow(e, d);
      const t = name ? YOKAI_DEFS[e.kind].moves![name] : undefined;
      if (name && t) this.moves.start(e, name);
      aim(f, 1);
      return t ? { hitInSteps: t.hitStep } : null;
    }
    this.chaser.startAttack(e);
    aim(f, 1);
    return { hitInSteps: Math.round(YOKAI_STATS[e.kind].hitSeconds * 60) };
  }

  /** テスト窓口 `yokai.move(id)`: わざの 表の ない 妖怪・いない id は null */
  moveInfo(id: number): MoveInfo | null {
    const e = this.ents.find((q) => q.id === id);
    return e && !e.remove ? this.moves.info(e) : null;
  }
}
