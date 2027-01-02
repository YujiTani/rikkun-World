import type { LockStatus, LookSource, PlayerState, SpawnPoint, VoxelWorld, YokaiInfo } from '../contracts';
import { KIND_AI } from '../yokai/ai/config';
import { LEGEND4_TUNING } from '../content/items/legend4Tuning';
import { AirJumpState } from './tenshiMove';
import { WORLD_LIMIT } from '../contracts';
import type { ActionState } from '../input/actions';
import { KID_CONTROLS_DEFAULTS, type KidControls } from '../input/kidControls';
import {
  AUTOJUMP_CLEAR_TOP,
  AUTOJUMP_HEAD_TOP,
  AUTOJUMP_PROBE,
  BODY_HALF,
  BODY_HEIGHT,
  AIM_HOLD_STEPS,
  EPS,
  MOVING_SPEED_EPS,
  PITCH_LIMIT_DEG,
  VOID_Y,
  createPlayerSettings,
  type PlayerSettings,
} from './config';
import { isDeepWater, isWater, waterAmount } from '../world/blocks/water';
import { isMagma } from '../world/blocks/magma';
import { ROPE_STAKE, ROPE_TUNING, isClimbBlock } from '../world/blocks/rope';
import { tetherOf, type TetherBody } from '../world/blocks/ropeTether';

const DEG = Math.PI / 180;
/** ふみこみを 区切る 長さ（がけ・妖怪の 手前で 止める 細かさ） */
const LUNGE_SUBSTEP = 0.05;

/** 箱の各軸の足もとからの範囲 [下, 上] */
const LO = [-BODY_HALF, 0, -BODY_HALF] as const;
const HI = [BODY_HALF, BODY_HEIGHT, BODY_HALF] as const;

export function normalizeYaw(yaw: number): number {
  let y = ((yaw % 360) + 360) % 360;
  if (y >= 360) y = 0;
  return y;
}

/** 近いほうへ回る（ちょうど 180 度のときは 時計まわり＝プラス）。1 回に step 度まで */
export function turnToward(from: number, to: number, step: number): number {
  let diff = (((to - from) % 360) + 360) % 360; // 0 以上 360 未満
  if (diff > 180) diff -= 360;
  if (Math.abs(diff) <= step) return normalizeYaw(to);
  return normalizeYaw(from + Math.sign(diff) * step);
}

function clampPitch(p: number): number {
  return Math.max(-PITCH_LIMIT_DEG, Math.min(PITCH_LIMIT_DEG, p));
}

type Vec = Partial<{ x: number; y: number; z: number }>;

/**
 * プレイヤーの動き（M1-02）。描画には何も触らない。
 * 位置は足もとの中央。順番: 向き → 水平の速さ → ジャンプ → 上下の速さ → 軸ごとに動かす。
 */
/** ROPE-1 版 3: つなぎの 長さを はかる 体の 点（足もとから の 高さ） */
const TETHER_WAIST = 0.9;

export class PlayerController {
  readonly state: PlayerState;
  readonly settings: PlayerSettings;
  /** KIDCTRL-1: その人の 操作の 設定（いつも はしる・じどう ジャンプ・はんてん。つなぎ込みが KidControlsStore の 物を わたす） */
  controls: Readonly<KidControls> = KID_CONTROLS_DEFAULTS;
  /** KIDCTRL-1: 弓の オートエイムの 口。視点の 入力を 足した 直後に 向きを 書きかえる（manualDeg = 足した 視点操作の 大きさ。度） */
  aimHook: ((look: { yawDeg: number; pitchDeg: number }, manualDeg: number) => void) | null = null;
  /** わらじ（ITEM-FX-1）: はいている 間の ジャンプの 高さ（null = 設定の jumpHeight） */
  private jumpOverride: number | null = null;
  /** WEAPON-2: 刀・弓が かける 歩く倍率と ジャンプ止め（つなぎ込みが 毎ステップ 書く） */
  readonly motion: { speedMul: number; jumpLocked: boolean; faceDeg: number | null; stopNow: boolean; leftAims: boolean; noRun: boolean; hoverY: number | null; noMoveInput: boolean; tenshi: boolean } = {
    speedMul: 1,
    /** LEGEND-4: 天使の弓を 持って いる（空中ジャンプ・ゆっくり 落ちる。tenshiMove.ts の applyTenshiMotion が 毎ステップ 書く） */
    tenshi: false,
    jumpLocked: false,
    /** CHAR-2: null でない あいだ facing は これ（わざの向き）。回らない */
    faceDeg: null,
    /** CHAR-2: true の ステップは 水平の速さを 0 に する */
    stopNow: false,
    /** WEAPON-3: false の ステップは 左クリックを「ねらう行動」にしない（刀・パンチの 攻撃・空ぶり） */
    leftAims: true,
    /** WEAPON-7: true の あいだは はしらない（ため中） */
    noRun: false,
    /** WEAPON-9: null でない あいだ 足もとの 高さを これへ 動かす（シャイニングの うかぶ。重力は 使わない） */
    hoverY: null,
    /** HURT-1: true の あいだは 歩く・走る・ジャンプの 入力を 受けない（怯み。向きと 押される・重力は そのまま） */
    noMoveInput: false,
  };
  /** WEAPON-4: ふみこみが 手前で 止まる 妖怪の 一覧（つなぎ込みが わたす） */
  lungeYokai: (() => ReadonlyArray<YokaiInfo>) | null = null;
  private readonly p = [0, 0, 0]; // 作業用: 位置
  private readonly idx = [0, 0, 0];
  /** ねらう行動のあと、向きをねらいに合わせつづける残りステップ */
  private aimHold = 0;
  /** ROPE-1 版 3: つないだ ロープ いっぱいで ぶら下がって いる（のぼる・おりる・落ちない） */
  readonly tetherBody: TetherBody = { hanging: false, bouncing: false, calm: 0, hangLen: 0 };
  /** ROPE-1: 足もと か こしが ロープの マス（updateWater で 水と いっしょに 読む） */
  private ropeCell = false;
  /** LEGEND-4: 天使の弓の 空中ジャンプ（のこりは 人ごと）。ジャンプの 押しなおしを 見分ける ため 前の ステップの 押しも 覚える */
  private readonly airJump = new AirJumpState();
  private prevJumpHeld = false;
  /** LEGEND-4: 空中ジャンプが 出た ステップに 呼ぶ（何回目か = 1・2・3。足もとの 羽・音は つなぎ込みが 受ける） */
  onAirJump: ((nth: number) => void) | null = null;

  constructor(
    private readonly world: VoxelWorld,
    private readonly actions: ActionState,
    private readonly look: LookSource,
    private readonly lock: LockStatus,
    private readonly spawn: () => SpawnPoint,
    settings: PlayerSettings = createPlayerSettings(),
  ) {
    this.settings = settings;
    this.state = {
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      yawDeg: 0,
      pitchDeg: 0,
      onGround: false,
      inWater: false,
      moving: false,
      facingDeg: 0,
      running: false,
    };
    this.respawn();
  }

  /** LEGEND-4: 空中ジャンプの のこり（`player.get().airJumpsLeft`） */
  get airJumpsLeft(): number {
    return this.airJump.left;
  }

  /** 体 の 当たり 用 の 固さ（LIVE-2: とりごやの さく は 高さ 2） */
  private solid(w: VoxelWorld, x: number, y: number, z: number): boolean {
    return w.isSolidForPlayer ? w.isSolidForPlayer(x, y, z) : w.isSolid(x, y, z);
  }

  /** スタート地点に戻す（速さ 0、向きはスタートの向き） */
  respawn(): void {
    const s = this.spawn();
    const st = this.state;
    st.position.x = s.x;
    st.position.y = s.y;
    st.position.z = s.z;
    st.velocity.x = st.velocity.y = st.velocity.z = 0;
    st.yawDeg = normalizeYaw(s.yawDeg);
    st.pitchDeg = clampPitch(s.pitchDeg);
    st.facingDeg = st.yawDeg;
    st.running = false;
    this.aimHold = 0;
    st.onGround = false;
    st.moving = false;
    this.updateWater();
  }

  /** ジャンプの 高さを かえる（わらじ）。null で 設定の 高さに もどる */
  setJumpHeight(h: number | null): void {
    this.jumpOverride = h;
  }

  /** テスト用: 置き直す。書かなかった項目はそのまま */
  set(v: { position?: Vec; velocity?: Vec; yawDeg?: number; pitchDeg?: number; facingDeg?: number }): void {
    const st = this.state;
    if (v.position) {
      Object.assign(st.position, v.position);
      st.onGround = false; // 次のステップで決め直す
    }
    if (v.velocity) Object.assign(st.velocity, v.velocity);
    if (v.yawDeg !== undefined) st.yawDeg = normalizeYaw(v.yawDeg);
    if (v.pitchDeg !== undefined) st.pitchDeg = clampPitch(v.pitchDeg);
    if (v.facingDeg !== undefined) st.facingDeg = normalizeYaw(v.facingDeg);
    this.updateWater();
  }

  /**
   * わざの ふみこみ: 水平に dx, dz だけ 動かす。実際に 動いた量を 返す。
   * 止まるもの（WEAPON-4 §4.5）: かべ・1 段の段差（`sweep`）、がけ（体の箱の下 2 段に 足場が 1 つも ない所）、
   * 妖怪（体の半分 + 妖怪の半径 + 0.1 より 近づく所）。水は 足場。
   */
  lunge(dx: number, dz: number): { x: number; z: number } {
    const st = this.state;
    const p = this.p;
    const x0 = st.position.x;
    const z0 = st.position.z;
    p[0] = x0;
    p[1] = st.position.y;
    p[2] = z0;
    const len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(len / LUNGE_SUBSTEP));
    const sx = dx / n;
    const sz = dz / n;
    const yl = len > 0 ? this.lungeYokai?.() : undefined;
    for (let i = 0; i < n; i++) {
      const px = p[0];
      const pz = p[2];
      this.sweep(0, sx);
      this.sweep(2, sz);
      if (p[0] === px && p[2] === pz) continue;
      if (!this.hasSupport(p[0], p[1], p[2]) || (yl !== undefined && this.nearYokai(yl, px, pz, p[0], p[1], p[2]))) {
        p[0] = px;
        p[2] = pz;
        break;
      }
    }
    st.position.x = p[0];
    st.position.z = p[2];
    return { x: p[0] - x0, z: p[2] - z0 };
  }

  /** 体の箱の 下（足もとの 1 段下・2 段下）に 固いブロックか 水が 1 つでも あるか。読みこんでいない列は あるとする */
  private hasSupport(x: number, y: number, z: number): boolean {
    const w = this.world;
    const i0 = Math.floor(x - BODY_HALF + EPS);
    const i1 = Math.floor(x + BODY_HALF - EPS);
    const k0 = Math.floor(z - BODY_HALF + EPS);
    const k1 = Math.floor(z + BODY_HALF - EPS);
    const j1 = Math.floor(y + EPS) - 1;
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        if (!w.isLoaded(i, k)) return true;
        for (let j = j1; j >= j1 - 1; j--) if (this.solid(w, i, j, k) || isWater(w.getBlock(i, j, k))) return true;
      }
    }
    return false;
  }

  /** (nx, nz) が 高さの かさなる 妖怪の 手前の きょりより 近く、しかも 今より 近づくか */
  private nearYokai(list: ReadonlyArray<YokaiInfo>, ox: number, oz: number, nx: number, y: number, nz: number): boolean {
    for (const e of list) {
      if (e.friend || e.state === 'dying' || e.state === 'leaving') continue;
      const ai = KIND_AI[e.kind];
      if (e.position.y + ai.height * e.scale <= y || e.position.y >= y + BODY_HEIGHT) continue;
      const lim = ai.radius * e.scale + BODY_HALF + 0.1;
      const dn = Math.hypot(nx - e.position.x, nz - e.position.z);
      if (dn >= lim) continue;
      if (dn < Math.hypot(ox - e.position.x, oz - e.position.z) - 1e-9) return true;
    }
    return false;
  }

  /** 1 ステップ進める（通常 1/60 秒） */
  update(dt: number): void {
    const st = this.state;
    const cfg = this.settings;
    const enabled = this.lock.playInputEnabled();

    // 向き（ロックなしのときは動きを捨てる）
    const { dx, dy } = this.look.consume();
    if (enabled) {
      // KIDCTRL-1: はんてんは マウスも 右スティックも ここで（足した あとの 量に かける）
      st.yawDeg = normalizeYaw(st.yawDeg + (this.controls.invertX ? -dx : dx) * cfg.mouseSensitivity);
      st.pitchDeg = clampPitch(st.pitchDeg - (this.controls.invertY ? -dy : dy) * cfg.mouseSensitivity);
      if (this.aimHook) {
        this.aimHook(st, Math.hypot(dx, dy) * cfg.mouseSensitivity);
        st.yawDeg = normalizeYaw(st.yawDeg);
        st.pitchDeg = clampPitch(st.pitchDeg);
      }
    }

    // 移動の入力 → 水平の目標速度
    let fwd = 0;
    let right = 0;
    let jumpHeld = false;
    let runHeld = false;
    let aiming = false;
    if (enabled) {
      const a = this.actions;
      if (!this.motion.noMoveInput) {
        fwd = (a.isHeld('moveForward') ? 1 : 0) - (a.isHeld('moveBack') ? 1 : 0);
        right = (a.isHeld('moveRight') ? 1 : 0) - (a.isHeld('moveLeft') ? 1 : 0);
        jumpHeld = a.isHeld('jump');
        runHeld = a.isHeld('run');
      }
      aiming =
        (this.motion.leftAims && (a.isHeld('primary') || a.wasPressed('primary'))) ||
        a.isHeld('secondary') || a.isHeld('drop') || a.isHeld('dropStack') ||
        a.wasPressed('secondary') || a.wasPressed('drop') || a.wasPressed('dropStack');
    }
    // ROPE-1 版 3: ロープに つかまって いる 間は スペース（jump）= のぼる、シフト（run）= おりる、どちらも なし = とまる。
    // まえ・うしろ・よこは ふつうに 歩く（がけの 上へ もどる・はなれる）。ロープの 上では 走らない
    // 版 5: つないで ぶら下がって いる 間は Shift+スペース = のぼる、Shift+C（ropeDown）= おりる。スペース だけ・シフト だけ では うごかない
    const hang = this.motion.hoverY === null && this.tetherBody.hanging && !this.ropeCell;
    const climb = (this.motion.hoverY === null && this.ropeCell) || hang;
    const downHeld = enabled && !this.motion.noMoveInput && this.actions.isHeld('ropeDown');
    const climbDir = !climb ? 0 : hang ? (runHeld && jumpHeld ? 1 : runHeld && downHeld ? -1 : 0) : jumpHeld ? 1 : runHeld ? -1 : 0;
    const yaw = st.yawDeg * DEG;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    let wx = fwd * sin + right * cos;
    let wz = -fwd * cos + right * sin;
    const wlen = Math.hypot(wx, wz);
    if (wlen > 1e-9) {
      wx /= wlen;
      wz /= wlen;
    } else {
      wx = wz = 0;
    }

    // 水平の速さ: 目標へ一定の割合で近づける（先に速さを変えてから位置を動かす）
    const waterMul = st.inWater || st.inMagma === true ? cfg.waterSpeedMul : 1; // WATERFALL-1: マグマの 中も おそい
    const walkSpeed = cfg.walkSpeed * waterMul;
    // KIDCTRL-1: いつも はしる は 速さだけ 入れかえる（run の Action は 作らない）。ロープの 上では 走らない
    const running = !climb && runHeld !== this.controls.alwaysRun && wlen > 0 && !this.motion.noRun;
    const topSpeed = (running ? cfg.runSpeed : cfg.walkSpeed) * waterMul;
    const mul = this.motion.speedMul;
    const tx = wx * topSpeed * mul;
    const tz = wz * topSpeed * mul;
    // 加速は 歩く速さ基準のまま（仕様 §4.4: 0.1 秒で歩く速さぶん → 走る 5.6 までは 約 0.14 秒）
    const maxDelta = (walkSpeed / Math.max(cfg.accelTime, 1e-6)) * dt;
    st.running = running;

    // キャラの向き（CHAR-1 §4.2）: ねらう行動のあいだと、そのあと 30 ステップはカメラの yaw、そうでなければ歩く向き
    if (aiming) this.aimHold = AIM_HOLD_STEPS;
    let faceTo = -1;
    if (aiming || this.aimHold > 0) {
      if (!aiming) this.aimHold--;
      faceTo = st.yawDeg;
    } else if (wlen > 0) {
      faceTo = normalizeYaw(Math.atan2(wx, -wz) / DEG);
    }
    if (this.motion.faceDeg !== null) st.facingDeg = normalizeYaw(this.motion.faceDeg);
    else if (faceTo >= 0) st.facingDeg = turnToward(st.facingDeg, faceTo, cfg.turnDegPerSecond * dt);
    const ex = tx - st.velocity.x;
    const ez = tz - st.velocity.z;
    const elen = Math.hypot(ex, ez);
    if (elen <= maxDelta) {
      st.velocity.x = tx;
      st.velocity.z = tz;
    } else {
      st.velocity.x += (ex / elen) * maxDelta;
      st.velocity.z += (ez / elen) * maxDelta;
    }
    if (this.motion.stopNow) st.velocity.x = st.velocity.z = 0;

    // ジャンプ（地面にいるときだけ。押しっぱなしで着地のたびに続けて跳ぶ）
    const p = this.p;
    p[0] = st.position.x;
    p[1] = st.position.y;
    p[2] = st.position.z;
    let vy = st.velocity.y;
    // LEGEND-4: 天使の弓 ── 地面・水・ロープで のこりを 3 に もどし、空中で 押しなおしたら 速さを 置きかえる。持って いる 間は 落ちる 速さを おさえる
    const onTenshiGround = st.onGround || st.inWater || st.inMagma === true || climb || this.motion.hoverY !== null;
    if (onTenshiGround) this.airJump.refill();
    const airJumped = this.airJump.tryJump({ air: !onTenshiGround, pressed: jumpHeld && !this.prevJumpHeld, held: this.motion.tenshi, free: !this.motion.jumpLocked });
    this.prevJumpHeld = jumpHeld;
    // ROPE-1: ロープの 上では 重力なし（なにも しないと その 場に とまる）
    if (climb) vy = climbDir * ROPE_TUNING.climbSpeed;
    else if (airJumped) {
      vy = Math.sqrt(2 * cfg.gravity * (this.jumpOverride ?? cfg.jumpHeight)); // 今の ジャンプと 同じ 高さに なる 速さ（足し算 しない）
      this.onAirJump?.(this.airJump.used);
    } else if (st.onGround && !this.motion.jumpLocked && (jumpHeld || (wlen > 0 && cfg.autoJump && this.controls.autoJump && this.shouldAutoJump(wx, wz)))) {
      vy = Math.sqrt(2 * cfg.gravity * (this.jumpOverride ?? cfg.jumpHeight) * (st.inWater ? cfg.waterJumpMul : 1));
    }

    // 上下: はじめと終わりの速さの平均で動かす（§4.5）
    // WEAPON-9: うかぶ ときは 目標の 高さへ（1 ステップ 0.5 まで）。重力・ジャンプは 使わない
    const hover = this.motion.hoverY;
    const fallMax = this.motion.tenshi ? Math.min(cfg.maxFallSpeed, LEGEND4_TUNING.tenshi.fallSpeedMax) : cfg.maxFallSpeed; // LEGEND-4: 天使の弓は ゆっくり 落ちる（上がる ときは かえない）
    if (!climb && vy < -fallMax) vy = -fallMax;
    const vyNew = hover !== null ? 0 : climb ? vy : Math.max(vy - cfg.gravity * dt, -fallMax);
    const moveY0 = hover !== null ? Math.max(-0.5, Math.min(0.5, hover - st.position.y)) : ((vy + vyNew) / 2) * dt;

    // ROPE-1 版 3（つなぎ）: くいから ロープの 長さより 先へ 行く うごきを けす（がけから 落ちたら ぶら下がる）
    const tether = tetherOf(this.world);
    const anchor = hover === null ? tether.live((x, y, z) => this.world.getBlock(x, y, z), ROPE_STAKE) : null;
    const waist = { x: p[0], y: p[1] + TETHER_WAIST, z: p[2] };
    let vyStep = vyNew;
    let moveY = moveY0;
    if (anchor) {
      const v = { x: st.velocity.x, y: vyNew, z: st.velocity.z };
      moveY = tether.step(anchor, waist, v, moveY0, dt, this.tetherBody, p[1]);
      st.velocity.x = v.x;
      st.velocity.z = v.z;
      vyStep = v.y;
    } else this.tetherBody.hanging = this.tetherBody.bouncing = false;
    const hitX = this.sweep(0, st.velocity.x * dt);
    const hitZ = this.sweep(2, st.velocity.z * dt);
    const hitY = this.sweep(1, moveY);
    if (hitX) st.velocity.x = 0;
    if (hitZ) st.velocity.z = 0;
    st.velocity.y = hitY ? 0 : vyStep;

    st.position.x = p[0];
    st.position.y = p[1];
    st.position.z = p[2];
    st.onGround = hover === null && hitY && moveY < 0;
    // 地面に ついたら ぶら下がり・ゆれ おわり
    if (st.onGround || tether.anchor === null) {
      this.tetherBody.hanging = false;
      this.tetherBody.bouncing = false;
      this.tetherBody.calm = 0;
    }
    st.moving = wlen > 0 || Math.hypot(st.velocity.x, st.velocity.z) > MOVING_SPEED_EPS;
    this.updateWater();

    if (st.position.y < VOID_Y) this.respawn();
  }

  // ------------------------------------------------------------ 当たり判定

  /** 軸 a（0=x,1=y,2=z）に d だけ動かす。ぶつかったら true（面で止める） */
  private sweep(a: 0 | 1 | 2, d: number): boolean {
    if (d === 0) return false;
    const p = this.p;
    let hit = false;
    let target = p[a] + d;

    // 世界の果ての見えない壁（x・z のみ。VOX-D W2。読みこんでいない列は 'outside'＝固いので、それ以外のはしは要らない）
    if (a !== 1) {
      const lo = -WORLD_LIMIT - LO[a];
      const hi = WORLD_LIMIT - HI[a];
      if (target < lo) {
        target = lo;
        hit = true;
      } else if (target > hi) {
        target = hi;
        hit = true;
      }
    }

    if (d > 0) {
      const edge0 = p[a] + HI[a];
      const edge1 = target + HI[a];
      for (let c = Math.floor(edge0 - EPS) + 1; c <= Math.floor(edge1 - EPS); c++) {
        if (this.cellBlocked(a, c)) {
          target = c - HI[a];
          hit = true;
          break;
        }
      }
    } else {
      const edge0 = p[a] + LO[a];
      const edge1 = target + LO[a];
      for (let c = Math.floor(edge0 + EPS) - 1; c >= Math.floor(edge1 + EPS); c--) {
        if (this.cellBlocked(a, c)) {
          target = c + 1 - LO[a];
          hit = true;
          break;
        }
      }
    }
    p[a] = target;
    return hit;
  }

  /** 軸 a の c 番目の層に、箱と重なる固いブロックがあるか */
  private cellBlocked(a: 0 | 1 | 2, c: number): boolean {
    const p = this.p;
    const b = a === 0 ? 1 : 0;
    const e = a === 2 ? 1 : 2;
    const b0 = Math.floor(p[b] + LO[b] + EPS);
    const b1 = Math.floor(p[b] + HI[b] - EPS);
    const e0 = Math.floor(p[e] + LO[e] + EPS);
    const e1 = Math.floor(p[e] + HI[e] - EPS);
    const idx = this.idx;
    idx[a] = c;
    for (let i = b0; i <= b1; i++) {
      for (let j = e0; j <= e1; j++) {
        idx[b] = i;
        idx[e] = j;
        // 読みこんでいない列は 固い（'outside'。VOX-D: 世界のはしの面のかわり）
        if (!this.world.isLoaded(idx[0], idx[2]) || this.solid(this.world, idx[0], idx[1], idx[2])) return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ オートジャンプ（§4.6 の 3〜5）

  private shouldAutoJump(wx: number, wz: number): boolean {
    const w = this.world;
    const [x, y, z] = this.p;
    const sx = x + wx * AUTOJUMP_PROBE;
    const sz = z + wz * AUTOJUMP_PROBE;
    const x0 = Math.floor(sx - BODY_HALF + EPS);
    const x1 = Math.floor(sx + BODY_HALF - EPS);
    const z0 = Math.floor(sz - BODY_HALF + EPS);
    const z1 = Math.floor(sz + BODY_HALF - EPS);
    const f0 = Math.floor(y + EPS);
    const f1 = Math.floor(y + 1 - EPS);
    const c0 = Math.floor(y + 1 + EPS);
    const c1 = Math.floor(y + AUTOJUMP_CLEAR_TOP - EPS);
    let hit = false;
    for (let i = x0; i <= x1; i++) {
      for (let k = z0; k <= z1; k++) {
        let foot = false;
        for (let j = f0; j <= f1; j++) if (this.solid(w, i, j, k)) foot = true;
        if (!foot) continue;
        hit = true;
        for (let j = c0; j <= c1; j++) if (this.solid(w, i, j, k)) return false; // 段の上に体が入らない
      }
    }
    if (!hit) return false;
    // 頭の上が空いているか
    const hx0 = Math.floor(x - BODY_HALF + EPS);
    const hx1 = Math.floor(x + BODY_HALF - EPS);
    const hz0 = Math.floor(z - BODY_HALF + EPS);
    const hz1 = Math.floor(z + BODY_HALF - EPS);
    const h0 = Math.floor(y + BODY_HEIGHT + EPS);
    const h1 = Math.floor(y + AUTOJUMP_HEAD_TOP - EPS);
    for (let i = hx0; i <= hx1; i++)
      for (let k = hz0; k <= hz1; k++)
        for (let j = h0; j <= h1; j++) if (this.solid(w, i, j, k)) return false;
    return true;
  }

  /** ROPE-1: 体（足もと か こし）が ロープの マスに かかって いるか */
  onRope(): boolean {
    return this.tetherBody.hanging || this.tetherBody.bouncing || this.ropeCell;
  }

  private updateWater(): void {
    const { x, y, z } = this.state.position;
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    // WATER-1 §4.6: 量 4〜8 の 水の マスの 中 かつ 水面(マスの 底 + 量 / 8)より 下
    // ROPE-1: 同じ 2 マス（足もと・こし）を 1 回ずつ 読んで、ロープに かかって いるかも ここで きめる（getBlock を ふやさない）
    const fy = Math.floor(y + EPS);
    const wy = Math.floor(y + 0.9);
    const feet = this.world.getBlock(bx, fy, bz);
    const waist = this.world.getBlock(bx, wy, bz);
    this.state.inWater = this.surfaceBelow(feet, fy, y) || this.surfaceBelow(waist, wy, y);
    this.ropeCell = isClimbBlock(feet) || isClimbBlock(waist);
    this.state.inMagma = isMagma(feet) || isMagma(waist); // WATERFALL-1: 同じ 2 マスで（getBlock を ふやさない）
  }

  /** マス（高さ by・中身 id）が 深い 水で、点の 高さ y が その 水面より 下か */
  private surfaceBelow(id: string, by: number, y: number): boolean {
    return isDeepWater(id) && y < by + waterAmount(id) / 8;
  }
}
