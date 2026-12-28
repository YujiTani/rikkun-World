/**
 * ゆきおんなの 動き（見本 yuki/v2 の motion.ts の onnaAt の B の 写し）。時間 → ポーズ だけで 決まる（毎ステップ new しない）。
 * 見本の 秒は ゲームの 秒と 同じ（合図・当たり・攻撃の 終わりが content の ステップと 合う）。そのあとは 隙の「はあはあ」。角度は 度。
 */
import { lerp, smooth } from './nopperaBase';
import type { OFace } from './yuki_onnaShape';

export interface OPose {
  y: number; z: number; rx: number; ry: number; rz: number; tx: number; ty: number; tz: number; hx: number; hy: number; hz: number;
  L: number; Lz: number; Le: number; R: number; Rz: number; Re: number; lh: number; lk: number; rh: number; rk: number;
  lift: number; float: number; sq: number;
}
const P0: OPose = { y: 0, z: 0, rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0, hx: 0, hy: 0, hz: 0, L: 8, Lz: 12, Le: 18, R: 8, Rz: 12, Re: 18, lh: 0, lk: 0, rh: 0, rk: 0, lift: 0, float: 0, sq: 1 };
/** 立ち */
export const STAND: OPose = { ...P0, ry: 7, ty: -5, hz: -6, L: 14, Lz: 30, Le: 26, R: 60, Rz: 20, Re: 72, lh: 6, lk: 2, rh: -6, rk: 4 };
const KEYS = Object.keys(P0) as (keyof OPose)[];
const at = (p: Partial<OPose>): OPose => ({ ...STAND, ...p });

/** 隙: ひざに 手を ついて はあはあ */
const TIRED = at({ rx: -14, tx: -26, hx: 16, hz: -9, hy: 0, ry: 0, ty: 0, L: 46, Lz: 10, Le: 4, R: 46, Rz: 10, Re: 4, lh: 46, lk: 62, rh: 40, rk: 62, lift: 0 });

type Keys = readonly (readonly [number, OPose])[];

const IN = at({ rx: 6.25, tx: 21.25, hx: 14, hz: 0, hy: 0, ry: 0, ty: 0, L: -28, Lz: 58, Le: 22, R: -28, Rz: 58, Re: 22, sq: 1.09, z: 0.1, lift: 0.4, lh: 8, lk: 4, rh: -12, rk: 6 });
const OUT = at({ rx: -10, tx: -21.25, hx: 14, hz: 0, hy: 0, ry: 0, ty: 0, L: 62, Lz: -4, Le: 62, R: 62, Rz: -4, Re: 62, sq: 0.95, z: -0.16, lift: 1, lh: 34, lk: 26, rh: -14, rk: 8 });
const BREATH: Keys = [[0, STAND], [0.14, at({ sq: 0.96, rx: -4, lk: 14, rk: 14, lh: 8, rh: 6 })], [0.68, IN], [0.85, { ...IN, sq: 1.11 }], [0.92, OUT], [1.4, { ...OUT, z: -0.2 }], [1.9, { ...OUT, lift: 0.6 }]];

const UP = at({ L: 164, Lz: 44, Le: 8, R: 164, Rz: 44, Re: 8, ty: -8, tx: 8, hx: 12, hz: 0, hy: 14, y: 0.16, float: 1, lift: 0.8, lh: 14, lk: 34 });
const DOWN = at({ L: 58, Lz: 12, Le: 6, R: 58, Rz: 12, Re: 6, ty: 6, tx: -14, rx: -5, hx: 6, hz: 0, hy: -10, lift: 1, lh: 30, lk: 26, rh: -14, rk: 8 });
const ICICLE: Keys = [[0, STAND], [0.12, at({ sq: 0.94, lk: 20, rk: 20, lh: 10, rh: 10 })], [0.42, UP], [1.1, { ...UP, y: 0.24 }], [1.21, DOWN], [1.65, { ...DOWN, lift: 0.5 }]];

const HUG = at({ L: 62, Lz: -22, Le: 88, R: 66, Rz: -22, Re: 88, sq: 0.9, tx: -12, hx: -8, hz: 0, lh: 20, lk: 34, rh: 14, rk: 34, lift: 0.1 });
const OPEN = at({ L: 20, Lz: 96, Le: 8, R: 20, Rz: 96, Re: 8, sq: 1.08, tx: 8, hx: 10, hz: 0, y: 0.28, float: 1, lift: 1, lh: 12, lk: 30 });
const FREEZE: Keys = [[0, STAND], [0.25, HUG], [1.5, { ...HUG, sq: 0.86 }], [1.56, OPEN], [2.2, { ...OPEN, y: 0.24 }]];

export type OMove = 'breath' | 'icicle' | 'freeze';
const ACTS: Record<OMove, Keys> = { breath: BREATH, icicle: ICICLE, freeze: FREEZE };
/** 隙に 入る 秒（これより 前は 氷の 光） */
export const ONNA_RECOVER_AT: Record<OMove, number> = { breath: 1.9, icicle: 1.4, freeze: 2.2 };
/** 隙の はじめに はあはあ へ・終わりに 立ちへ まぜる 長さ（秒） */
const BLEND_IN = 0.4;
const BLEND_OUT = 0.3;
/** 歩き「とことこ」: 1 周の 秒（1 歩 0.56 ブロック ≒ 1 秒に 1.6） */
const WALK_CYCLE = 0.72;

function mix(out: OPose, a: OPose, b: OPose, k: number): OPose {
  for (const n of KEYS) out[n] = lerp(a[n], b[n], k);
  return out;
}
function track(out: OPose, keys: Keys, t: number): OPose {
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1] = keys[i]!;
    if (t < t1) {
      const [t0, p0] = keys[i - 1]!;
      return mix(out, p0, p1, smooth((t - t0) / (t1 - t0)));
    }
  }
  return mix(out, keys[keys.length - 1]![1], keys[keys.length - 1]![1], 0);
}

/** 立ち・歩き。moveT = 歩き始めてからの 秒。返り値は out */
export function onnaWalk(out: OPose, moving: boolean, moveT: number): OPose {
  mix(out, STAND, STAND, 0);
  if (!moving) return out;
  const u = (moveT / WALK_CYCLE) * Math.PI * 2;
  const s = Math.sin(u);
  const c = Math.cos(u);
  const bend = (v: number): number => 4 + 52 * Math.max(0, v) ** 1.5;
  const k = smooth(moveT / 0.2);
  const w = (n: keyof OPose, v: number): void => {
    out[n] = lerp(STAND[n], v, k);
  };
  w('ry', 0); w('ty', 12 * s); w('rx', -5); w('rz', 4 * c); w('hx', 2); w('hy', -5 * s); w('hz', -4 * c);
  w('lh', 29 * s + (c > 0 ? 9 * c : 0)); w('rh', -29 * s + (c < 0 ? -9 * c : 0)); w('lk', bend(c)); w('rk', bend(-c));
  w('lift', 0.35); w('L', -42 * s + 6); w('Lz', 24); w('Le', 44); w('R', 42 * s + 6); w('Rz', 24); w('Re', 44); w('y', 0.075 * Math.abs(s) ** 0.8);
  return out;
}

/** わざの 秒 t の ポーズと 顔。total = わざの 長さ（秒） */
export function onnaAttack(out: OPose, move: OMove, t: number, total: number, time: number): OFace | null {
  const start = ONNA_RECOVER_AT[move];
  if (t < start) {
    track(out, ACTS[move], t);
    if (move === 'breath') return t < 0.12 ? 'open' : t < 0.85 ? 'blink' : 'breath';
    if (move === 'icicle') return t > 0.08 ? 'power' : null;
    return t < 0.1 ? null : t < 1.5 ? 'blink' : 'power';
  }
  track(tired, ACTS[move], start);
  const b = Math.sin(time * 7.5);
  mix(out, tired, TIRED, smooth((t - start) / BLEND_IN));
  out.tx += 4 * b;
  out.sq += 0.025 * b;
  out.hx += 3 * b;
  const back = smooth((t - (total - BLEND_OUT)) / BLEND_OUT);
  if (back > 0) mix(out, out, STAND, back);
  return back > 0.5 ? 'open' : 'tired';
}
const tired: OPose = { ...P0 };
