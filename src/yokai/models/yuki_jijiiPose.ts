/**
 * ゆきじじいの 動き（見本 yuki/v2 の motion.ts の jijiAt の 写し）。時間 → ポーズ だけで 決まる（毎ステップ new しない）。
 * 見本の 時間は 秒。ゲームの わざの 長さ（合図・攻撃・隙）へは `sampleTime` で 引きのばす。角度は 度。
 */
import { kf, lerp, smooth } from './nopperaBase';
import type { JFace } from './yuki_jijiiShape';

export interface JPose { y: number; z: number; ry: number; rz: number; tx: number; ty: number; hx: number; hy: number; L: number; Lz: number; Le: number; R: number; Rz: number; Re: number; sx: number; sz: number; ls: number; rs: number; ll: number; rl: number; sq: number; grip: number; glow: number }
/** 立ち */
export const J0: JPose = { y: 0, z: 0, ry: 0, rz: 0, tx: -4, ty: 0, hx: 2, hy: 0, L: 30, Lz: 26, Le: 40, R: 52, Rz: 30, Re: 34, sx: 3, sz: -6, ls: 0, rs: 0, ll: 0, rl: 0, sq: 1, grip: 1, glow: 0 };
const KEYS = Object.keys(J0) as (keyof JPose)[];
const full = (p: Partial<JPose>): JPose => ({ ...J0, ...p });

/** 隙: 杖に よりかかって 息を つく */
const JT = full({ tx: -22, hx: -4, sq: 0.9, R: 74, Rz: 12, Re: 26, L: 66, Lz: -8, Le: 44, sx: 0, sz: 0, grip: 1, z: 0.05, ls: 0.08, rs: -0.08 });

type Keys = readonly (readonly [number, JPose])[];

const BALL_UP = full({ L: 158, Lz: 26, Le: 16, R: 138, Rz: 46, Re: 20, sx: 6, sz: -24, grip: 0, tx: 10, hx: 8, glow: 0.7, sq: 1.04 });
const BALL_TH = full({ L: 56, Lz: 8, Le: 8, R: 60, Rz: 30, Re: 10, sx: -30, sz: -14, grip: 0, tx: -26, hx: 14, z: -0.2, rs: 0.22, sq: 0.95, glow: 0.2 });
/** 雪玉: 合図の 終わり 1.0・当たり 1.42（見本の 秒） */
const BALL: Keys = [[0, J0], [0.12, full({ sq: 0.93, tx: -14, grip: 0.4 })], [0.34, BALL_UP], [0.8, { ...BALL_UP, sq: 1.02 }], [0.96, { ...BALL_UP, tx: 17, sq: 1.08, z: 0.1 }], [1.1, BALL_TH], [1.52, BALL_TH]];
const STAFF_UP = full({ R: 150, Rz: 14, Re: 34, L: 120, Lz: -6, Le: 40, sx: 38, sz: -6, grip: 0, tx: 16, hx: 6, glow: 1, sq: 1.07, z: 0.16, ls: 0.1 });
const STAFF_DN = full({ R: 52, Rz: 2, Re: 6, L: 48, Lz: 4, Le: 26, sx: -94, sz: 0, grip: 0, tx: -28, hx: 18, glow: 0.4, sq: 0.9, z: -0.34, ls: 0.3, rs: -0.12 });
const STAFF: Keys = [[0, J0], [0.12, full({ sq: 0.94, tx: -12, grip: 0.3 })], [0.42, STAFF_UP], [0.6, { ...STAFF_UP, tx: 19 }], [0.67, STAFF_DN], [1.0, { ...STAFF_DN, sq: 0.94 }]];
/** 杖の 隙: ふりおろした まま 前かがみ */
const STAFF_REST: JPose = { ...STAFF_DN, sq: 0.95, tx: -24 };
const WALL_UP = full({ R: 118, Rz: 30, Re: 24, sx: 2, sz: -4, grip: 0, L: 70, Lz: 30, Le: 20, tx: 8, glow: 1, sq: 1.06 });
const WALL_DN = full({ R: 48, sx: 0, sz: 0, tx: -12, L: 88, Lz: 14, Le: 8, sq: 0.93, glow: 0.8 });
const WALL: Keys = [[0, J0], [0.3, WALL_UP], [0.42, WALL_UP], [0.5, WALL_DN], [0.7, { ...WALL_DN, sq: 0.97 }]];

export type JMove = 'staff' | 'snowball' | 'wall';

/** ゲームの 秒 → 見本の 秒（それぞれ 合図と 当たりを 合わせる）。この 先は 隙 */
const TIMES: Record<JMove, readonly (readonly [number, number])[]> = {
  staff: [[0, 0], [0.93, 0.6], [1.0, 0.67], [1.2, 1.0]],
  snowball: [[0, 0], [1.05, 1.1], [1.2, 1.5]],
  wall: [[0, 0], [0.7, 0.7]],
};
/** 隙に 入る ゲームの 秒 */
export const RECOVER_AT: Record<JMove, number> = { staff: 1.2, snowball: 1.2, wall: 0.7 };
/** 隙の はじめに 息切れの ポーズへ・終わりに 立ちへ まぜる 長さ（秒） */
const BLEND_IN = 0.4;
const BLEND_OUT = 0.3;

export function sampleTime(move: JMove, t: number): number {
  const k = TIMES[move];
  for (let i = 1; i < k.length; i++) {
    const [g1, s1] = k[i]!;
    const [g0, s0] = k[i - 1]!;
    if (t <= g1) return lerp(s0, s1, (t - g0) / (g1 - g0));
  }
  return k[k.length - 1]![1];
}

function mix(out: JPose, a: JPose, b: JPose, k: number): JPose {
  for (const n of KEYS) out[n] = lerp(a[n], b[n], k);
  return out;
}
function track(out: JPose, keys: Keys, t: number): JPose {
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1] = keys[i]!;
    if (t < t1) {
      const [t0, p0] = keys[i - 1]!;
      return mix(out, p0, p1, smooth((t - t0) / (t1 - t0)));
    }
  }
  return mix(out, keys[keys.length - 1]![1], keys[keys.length - 1]![1], 0);
}

/** 歩き: 1 周 0.7 秒・1 歩 0.42 ブロック（= 1 秒に 1.2） */
export const WALK_CYCLE = 0.7;
const STEP = 0.21;

/** 立ち・歩き。moveT = 歩き始めてからの 秒。返り値は out */
export function walkPose(out: JPose, moving: boolean, moveT: number): JPose {
  mix(out, J0, J0, 0);
  if (!moving) return out;
  const u = (moveT / WALK_CYCLE) * Math.PI * 2;
  const s = Math.sin(u);
  const c = Math.cos(u);
  const w = smooth(moveT / 0.2);
  out.rz = 5 * c * w;
  out.ry = 6 * s * w;
  out.tx = lerp(J0.tx, -8, w);
  out.ls = STEP * s * w;
  out.rs = -STEP * s * w;
  out.ll = 0.12 * Math.max(0, c) * w;
  out.rl = 0.12 * Math.max(0, -c) * w;
  out.y = 0.05 * Math.abs(s) * w;
  out.L = J0.L + (-10 - 22 * s) * w;
  out.sx = J0.sx + (1 + 12 * s) * w;
  out.hy = -5 * s * w;
  return out;
}

const tmpTired: JPose = { ...J0 };
/** はあはあ（time = ずっと 進む 時計の 秒） */
function breathe(out: JPose, base: JPose, time: number): JPose {
  const b = Math.sin(time * 6.4);
  mix(out, base, base, 0);
  out.sq += 0.03 * b;
  out.tx += 3 * b;
  out.hx += 3 * b;
  return out;
}

/** 攻撃中の ポーズと 顔。t = 始めてからの 秒、total = 全部の 長さ（秒） */
export function attackPose(out: JPose, move: JMove, t: number, total: number, time: number): JFace | null {
  const rest = RECOVER_AT[move];
  if (t < rest) {
    const s = sampleTime(move, t);
    track(out, move === 'staff' ? STAFF : move === 'snowball' ? BALL : WALL, s);
    if (move === 'staff') return s > 0.08 ? (s < 1.0 ? 'power' : 'tired') : null;
    if (move === 'snowball') return s > 0.08 ? (s < 1.5 ? 'power' : 'tired') : null;
    return s > 0.06 ? 'power' : null;
  }
  // 隙: 杖は ふりおろした まま、ほかは 杖に よりかかる。息を ついて、終わりに 立ちへ もどる
  const from = move === 'staff' ? STAFF_REST : move === 'snowball' ? BALL_TH : WALL_DN;
  const into = move === 'staff' ? STAFF_REST : JT;
  mix(out, from, breathe(tmpTired, into, time), smooth((t - rest) / BLEND_IN));
  const left = total - t;
  if (left < BLEND_OUT) mix(out, out, J0, smooth(1 - left / BLEND_OUT));
  return left > 0.1 ? 'tired' : null;
}

/** 頭の上の 雪玉の 大きさ（見本の 秒） */
export function ballGrow(s: number): number {
  return kf(s, [[0.1, 0], [0.3, 0.45], [0.42, 0.42], [0.62, 0.8], [0.72, 0.76], [0.92, 1.0]]);
}
