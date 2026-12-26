/**
 * KIDCTRL-1（#507）段 D2: 弓の オートエイム。人ごとに 1 つ。three を 使わない・毎ステップ 新しい 物を 作らない。
 * step() は 視点の 入力を 足した 直後に 毎ステップ 呼ぶ（look の 向きを 書きかえる）。arrowDir() は はなした ステップの 矢の 向き。
 * どちらも 向きの 決まりは PlayerController と 同じ（yaw 0 = 北 -Z・90 = +X。pitch + は 上）。
 */
import type { Vec3 } from '../contracts';
import { MUZZLE } from '../tools/bow/BowSystem';

const BOW_AUTO_AIM = {
  /** えらぶ 角（単位: 度。視線から 水平に 左右。上下は 見ない） */
  pickHalfYawDeg: 70,
  /** 弓の 射程の この 倍を こえたら はなす（倍） */
  dropRangeMul: 1.1,
  /** 続けて かくれたら えらび直す（単位: ステップ） */
  hiddenSteps: 30,
  /** 引きはじめ（えらんだ とき）から 合い終わるまで（単位: ステップ） */
  alignSteps: 25,
  /** 合い終わった あと、1 ステップに 差の この 割合を 追う（0〜1） */
  followRate: 0.35,
  /** 追う 段で 1 ステップに 回る 上限（単位: 度） */
  followMaxDeg: 12,
  /** 相手が 目から 水平に これより 近ければ 目から 向きを 計算（単位: マス。肩は yaw と いっしょに 回るので、近いと 合う 向きが ない） */
  nearEyeDist: 0.9,
  /** ここから 先は ＋の 線の 出どころから 計算（単位: マス。間は なめらかに 混ぜる） */
  farOriginDist: 1.2,
  /** 1 回の 引きの 自分の 視点操作が この 合計を こえたら 止まる（単位: 度） */
  manualStopDeg: 1,
  /** 先読みに 使う 妖怪の 速さの 上限（単位: マス/秒。こえたら 瞬間移動と みて 0） */
  leadMaxSpeed: 12,
} as const;

/** 固定ステップ（単位: 秒） */
const DT = 1 / 60;
/** 矢の 向きを 求めなおす 回数 */
const SOLVE_ROUNDS = 8;
const DEG = Math.PI / 180;
/** 水平の きょりが これより 短ければ 真上・真下と みる（単位: マス） */
const OVERHEAD = 1e-3;

export interface BowAimBox {
  id: number;
  min: Vec3;
  max: Vec3;
}

export interface BowAimTargets {
  /** 妖怪の 当たりの 箱（1 体に いくつも ある） */
  boxes(): readonly BowAimBox[];
  alive(id: number): boolean;
  /** from から to への 線が 固い ブロックを 通るなら true */
  blocked(from: Vec3, to: Vec3): boolean;
}

export interface BowAimInput {
  /** 設定が ON */
  enabled: boolean;
  /** 弓を 引いて いる */
  drawing: boolean;
  /** この ステップの 自分の 視点操作の 大きさ（単位: 度） */
  manualDeg: number;
  /** 目 */
  eye: Vec3;
  /** ＋の 印の 線が 通る 点 */
  origin: Vec3;
  /** 手の 弓の 射程（単位: マス。目から 箱の 中心まで） */
  range: number;
}

export interface BowAimLook {
  yawDeg: number;
  pitchDeg: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

export class BowAutoAim {
  private target: number | null = null;
  /** 同じ 体の 何番目の 箱を 追うか */
  private boxNo = 0;
  /** えらんでからの ステップ（alignSteps + 1 で とめる） */
  private k = 0;
  private hidden = 0;
  private manual = 0;
  /** pick の 中の fits が 入れる 相手までの きょり（マス） */
  private dist = 0;
  private readonly center = { x: 0, y: 0, z: 0 };
  private readonly prev = { x: 0, y: 0, z: 0 };
  private readonly vel = { x: 0, y: 0, z: 0 };
  private readonly probe = { x: 0, y: 0, z: 0 };

  constructor(private readonly targets: BowAimTargets) {}

  reset(): void {
    this.drop();
    this.manual = 0;
  }

  private drop(): void {
    this.target = null;
    this.k = 0;
    this.hidden = 0;
  }

  step(input: BowAimInput, look: BowAimLook): void {
    if (!input.enabled || !input.drawing) {
      this.reset();
      return;
    }
    this.manual += input.manualDeg;
    if (this.manual >= BOW_AUTO_AIM.manualStopDeg) {
      this.drop();
      return;
    }
    if (this.target !== null) this.keep(input.eye, input.range);
    if (this.target === null && !this.pick(input.eye, input.range, look)) return;

    const c = this.center;
    const v = this.vel;
    if (this.k > 0) {
      v.x = (c.x - this.prev.x) / DT;
      v.y = (c.y - this.prev.y) / DT;
      v.z = (c.z - this.prev.z) / DT;
      if (Math.hypot(v.x, v.y, v.z) > BOW_AUTO_AIM.leadMaxSpeed) v.x = v.y = v.z = 0;
    } else v.x = v.y = v.z = 0;
    this.prev.x = c.x;
    this.prev.y = c.y;
    this.prev.z = c.z;

    const n = BOW_AUTO_AIM.alignSteps;
    this.k = Math.min(n + 1, this.k + 1);
    let rate: number = BOW_AUTO_AIM.followRate;
    if (this.k <= n) {
      const done = smooth((this.k - 1) / n);
      rate = (smooth(this.k / n) - done) / (1 - done);
    }
    // 近い 相手は 目から（0.9〜1.2 マスで 目から 出どころへ なめらかに 混ぜる）
    const eye = input.eye;
    const near = BOW_AUTO_AIM.nearEyeDist;
    const w = smooth(Math.min(1, Math.max(0, (Math.hypot(c.x - eye.x, c.z - eye.z) - near) / (BOW_AUTO_AIM.farOriginDist - near))));
    const dx = c.x - (eye.x + (input.origin.x - eye.x) * w);
    const dy = c.y - (eye.y + (input.origin.y - eye.y) * w);
    const dz = c.z - (eye.z + (input.origin.z - eye.z) * w);
    const flat = Math.hypot(dx, dz);
    // 真上・真下は 左右の 向きが 決まらないので yaw は そのまま
    const yaw = flat < OVERHEAD ? look.yawDeg : Math.atan2(dx, -dz) / DEG;
    const pitch = Math.atan2(dy, flat) / DEG;
    const max = this.k <= n ? Infinity : BOW_AUTO_AIM.followMaxDeg;
    const turnYaw = Math.min(max, Math.max(-max, wrap(yaw - look.yawDeg) * rate));
    const turnPitch = Math.min(max, Math.max(-max, (pitch - look.pitchDeg) * rate));
    look.yawDeg = (((look.yawDeg + turnYaw) % 360) + 360) % 360;
    look.pitchDeg += turnPitch;
  }

  /** えらんだ 相手を 見なおして center を 今の 箱に。たおれた・遠い・かくれ続けたら はなす */
  private keep(eye: Vec3, range: number): void {
    if (!this.targets.alive(this.target!)) return this.drop();
    let no = 0;
    let found: BowAimBox | null = null;
    for (const b of this.targets.boxes()) {
      if (b.id !== this.target) continue;
      found = b; // 箱が へった とき は 最後の 箱
      if (no++ === this.boxNo) break;
    }
    if (!found) return this.drop();
    this.centerOf(found, this.center);
    if (Math.hypot(this.center.x - eye.x, this.center.y - eye.y, this.center.z - eye.z) > range * BOW_AUTO_AIM.dropRangeMul) return this.drop();
    this.hidden = this.targets.blocked(eye, this.center) ? this.hidden + 1 : 0;
    if (this.hidden >= BOW_AUTO_AIM.hiddenSteps) this.drop();
  }

  private centerOf(b: BowAimBox, out: Vec3): void {
    out.x = (b.min.x + b.max.x) / 2;
    out.y = (b.min.y + b.max.y) / 2;
    out.z = (b.min.z + b.max.z) / 2;
  }

  /** いちばん 近い 体を えらび、その 体の 視線に いちばん 近い 箱を 追う */
  private pick(eye: Vec3, range: number, look: BowAimLook): boolean {
    const boxes = this.targets.boxes();
    let best: number | null = null;
    let bestDist = Infinity;
    for (const b of boxes) {
      // きょりを 先に 比べて、近い ものだけ 光線を 飛ばす
      if (this.inCone(b, eye, range, look) && this.dist < bestDist && this.visible(b.id, eye)) {
        best = b.id;
        bestDist = this.dist;
      }
    }
    if (best === null) return false;
    const yaw = look.yawDeg * DEG;
    const pitch = look.pitchDeg * DEG;
    const fx = Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    const p = this.probe;
    let no = 0;
    let bestCos = -Infinity;
    for (const b of boxes) {
      if (b.id !== best) continue;
      if (this.inCone(b, eye, range, look)) {
        const cos = ((p.x - eye.x) * fx + (p.y - eye.y) * fy + (p.z - eye.z) * fz) / this.dist;
        if (cos > bestCos && this.visible(b.id, eye)) {
          bestCos = cos;
          this.boxNo = no;
          this.centerOf(b, this.center);
        }
      }
      no++;
    }
    this.target = best;
    this.k = 0;
    this.hidden = 0;
    return true;
  }

  /** 箱の 中心を probe に、目からの きょりを dist に 入れる。射程内で 左右の はんいの 中なら true */
  private inCone(b: BowAimBox, eye: Vec3, range: number, look: BowAimLook): boolean {
    const p = this.probe;
    this.centerOf(b, p);
    this.dist = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    if (this.dist > range || this.dist < 1e-6) return false;
    const dx = p.x - eye.x;
    const dz = p.z - eye.z;
    return Math.hypot(dx, dz) < OVERHEAD || Math.abs(wrap(Math.atan2(dx, -dz) / DEG - look.yawDeg)) <= BOW_AUTO_AIM.pickHalfYawDeg;
  }

  /** 生きて いて、目から probe まで 固い ブロックが ない */
  private visible(id: number, eye: Vec3): boolean {
    return this.targets.alive(id) && !this.targets.blocked(eye, this.probe);
  }

  /**
   * 合い終わって いる 間は、origin から うつ 矢の 向き（長さ 1）を out に 入れて true。重力と 相手の 動きを 入れる。
   * speed = 矢の 速さ（マス/秒）、gravity = 矢の 重力（マス/秒²。まっすぐな 弓は 0）。とどかない ときは まっすぐ。
   */
  arrowDir(origin: Vec3, speed: number, gravity: number, out: Vec3): boolean {
    if (this.target === null || this.k < BOW_AUTO_AIM.alignSteps) return false;
    const c = this.center;
    const v = this.vel;
    const s2 = speed * speed;
    let t = Math.hypot(c.x - origin.x, c.y - origin.y, c.z - origin.z) / speed;
    let ux = 0;
    let uy = 0;
    let uz = 0;
    for (let i = 0; i < SOLVE_ROUNDS; i++) {
      const dx = c.x + v.x * t - origin.x - ux * MUZZLE;
      const dy = c.y + v.y * t - origin.y - uy * MUZZLE;
      const dz = c.z + v.z * t - origin.z - uz * MUZZLE;
      const x = Math.hypot(dx, dz);
      if (gravity <= 0 || x < 1e-3) {
        const len = Math.hypot(dx, dy, dz) || 1;
        ux = dx / len;
        uy = dy / len;
        uz = dz / len;
        t = len / speed;
        continue;
      }
      // BowSystem は 先に 速さ、次に 位置を 進める ので、落ちる 量は 0.5·g·t·(t + DT)
      const y = dy + 0.5 * gravity * DT * t;
      const disc = s2 * s2 - gravity * (gravity * x * x + 2 * y * s2);
      if (disc < 0) return this.straight(origin, out);
      const tan = (s2 - Math.sqrt(disc)) / (gravity * x);
      const cos = 1 / Math.hypot(1, tan);
      ux = (dx / x) * cos;
      uy = tan * cos;
      uz = (dz / x) * cos;
      t = x / (speed * cos);
    }
    out.x = ux;
    out.y = uy;
    out.z = uz;
    return true;
  }

  private straight(origin: Vec3, out: Vec3): boolean {
    const dx = this.center.x - origin.x;
    const dy = this.center.y - origin.y;
    const dz = this.center.z - origin.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    out.x = dx / len;
    out.y = dy / len;
    out.z = dz / len;
    return true;
  }
}
