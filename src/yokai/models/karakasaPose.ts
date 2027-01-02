import type { KARAKASA_STRIKES } from '../../content/yokai/karakasa';
import type { MindView } from '../ai/mind';
import type { Temper } from '../ai/mindTuning';
import { clamp01, easeOut, overshoot, smooth, wobble } from './poseKit';

/**
 * からかさの 動きの 計算（#529 段階 1）。今の ようす → 形の 数 だけ（Three.js を 使わない）。形へ うつすのは karakasa.ts。
 * 長さは 秒・角度は ラジアン・距離は ブロック。
 */
export interface KarakasaPose {
  /** 体の 高さ・左右の ずれ */
  y: number;
  x: number;
  /** つぶれ（＋）・のび（−） */
  squash: number;
  /** 前へ（＋）・右へ（＋）の かたむき・まわる 向き */
  pitch: number;
  roll: number;
  yaw: number;
  /** かさの 開き（1 = いつも・0.5 = ほぼ 閉じる・1.5 = ぱっと 開く） */
  open: number;
  /** かさを 目深に 下げる 0〜1 */
  hood: number;
  /** 足を ちぢめる 0〜1 */
  tuck: number;
  /** べろの 長さ（1 = いつも・0 = しまう） */
  tongue: number;
  /** 顔を かくす（ただの かさの ふり） */
  faceless: boolean;
  /** 地面の 輪（かさ回しの 届く 所）の こさ 0〜1 */
  ring: number;
}

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export const newKarakasaPose = (): KarakasaPose => ({ y: 0, x: 0, squash: 0, pitch: 0, roll: 0, yaw: 0, open: 1, hood: 0, tuck: 0, tongue: 1, faceless: false, ring: 0 });

export function resetPose(o: KarakasaPose): void {
  o.y = o.x = o.squash = o.pitch = o.roll = o.yaw = o.hood = o.tuck = o.ring = 0;
  o.open = o.tongue = 1;
  o.faceless = false;
}

/** わざの 長さ（秒） */
export interface StrikeTimes {
  cue: number;
  hit: number;
  total: number;
}

/** 大ジャンプ: 深く しゃがむ → のびて 跳ぶ（かさは 閉じる）→ 上で ぱっと 開く → ぺたん → 目を まわす */
function bigJump(t: number, s: StrikeTimes, o: KarakasaPose): void {
  if (t < s.cue) {
    const k = easeOut(t / (s.cue * 0.6));
    const shake = smooth((t - s.cue * 0.45) / (s.cue * 0.5));
    o.squash = 0.48 * k + 0.03 * shake * Math.sin(TAU * 14 * t);
    o.x = 0.03 * shake * Math.sin(TAU * 18 * t);
    o.pitch = 10 * DEG * k;
    o.open = 1 - 0.32 * k;
    o.tongue = 1 - 0.7 * k;
    return;
  }
  if (t < s.hit) {
    const u = (t - s.cue) / (s.hit - s.cue);
    const rise = clamp01(u / 0.42);
    const pop = overshoot((u - 0.42) / 0.2);
    o.squash = u < 0.42 ? -0.42 * (1 - rise * 0.6) : -0.17 * (1 - pop) + 0.06 * pop;
    o.open = u < 0.42 ? 0.55 : 0.55 + 1.05 * pop;
    o.pitch = u < 0.42 ? 14 * DEG : 14 * DEG * (1 - pop) + 6 * DEG * pop * Math.sin(TAU * 2.2 * (t - s.cue));
    o.tuck = smooth(u / 0.2);
    o.tongue = 1 + 0.9 * pop * (u < 0.42 ? 0 : 1);
    // 落ちる おわりに 足を のばして ふみつぶす
    if (u > 0.85) o.tuck = 1 - (u - 0.85) / 0.15;
    return;
  }
  const a = t - s.hit;
  const rest = s.total - s.hit;
  o.squash = 0.55 * wobble(a, 2.1, 0.9);
  o.open = 1 + 0.5 * wobble(a, 1.6, 1);
  o.tongue = 1 + 0.5 * Math.exp(-3 * a);
  // 目を まわす（隙）。さいごに すっと もどる
  const dizzy = smooth(a / 0.35) * (1 - smooth((a - rest + 0.35) / 0.3));
  o.roll = 15 * DEG * dizzy * Math.sin(TAU * 1.1 * a);
  o.pitch = 10 * DEG * dizzy * Math.cos(TAU * 1.1 * a);
  o.squash += 0.1 * dizzy;
}

/** かさ回しが まわり始める（当たりの 少し 前。秒）・まわる 長さ・まわる 角度（度） */
const SPIN = { lead: 0.07, seconds: 0.62, turnDeg: 1080, windDeg: 135 };
/** ための おわりの かさの 開き（細い）・ふるえの はば（ブロック）と 速さ（回/秒）・ひねりの ふるえ（度） */
const WIND = { open: 0.42, shake: 0.05, shakeHz: 15, shakeDeg: 6 };

/** かさ回し: 逆へ ひねって 閉じる → かさを 広げて 3 回転 → ふらふら */
function spin(t: number, s: StrikeTimes, o: KarakasaPose): void {
  const from = s.hit - SPIN.lead;
  o.ring = 0.35 * smooth(t / (s.hit * 0.6));
  if (t < from) {
    // はじめに ぐっと ひねって、そのあとも 最後まで しぼりつづける
    const u = clamp01(t / from);
    const k = 0.6 * easeOut(u * 2.5) + 0.4 * u;
    const shake = Math.sin(TAU * WIND.shakeHz * t);
    o.x = WIND.shake * u * shake;
    o.yaw = (SPIN.windDeg * k + WIND.shakeDeg * u * shake) * DEG;
    o.squash = 0.3 * k;
    o.open = 1 - (1 - WIND.open) * (0.5 * k + 0.5 * u);
    o.roll = 11 * DEG * k;
    return;
  }
  const u = (t - from) / SPIN.seconds;
  o.yaw = (SPIN.windDeg - (SPIN.turnDeg + SPIN.windDeg) * easeOut(u * 0.9 + 0.1 * clamp01(u))) * DEG;
  const spread = overshoot((t - from) / 0.12) * (1 - smooth((u - 0.75) / 0.45));
  o.open = WIND.open + (1 - WIND.open) * clamp01((t - from) / 0.1) + 0.95 * spread;
  o.squash = 0.14 * spread;
  o.y = 0.18 * Math.sin(Math.PI * clamp01(u));
  o.tongue = 1 + 1.2 * spread;
  const after = t - s.hit;
  o.ring = after < 0 ? 0.35 : Math.max(0, 1 - after / 0.35);
  if (u < 1) return;
  const a = t - from - SPIN.seconds;
  const left = s.total - from - SPIN.seconds;
  const dizzy = 1 - smooth(a / left);
  o.roll = 13 * DEG * dizzy * Math.sin(TAU * 1.5 * a);
  o.squash = 0.16 * wobble(a, 2.4, 0.6);
}

/** わざ → 動き。ふみつけは 今のまま（karakasa.ts の poseStomp） */
export const STRIKE_POSES = { stomp: null, bigJump, spin } satisfies Record<keyof typeof KARAKASA_STRIKES, ((t: number, s: StrikeTimes, o: KarakasaPose) => void) | null>;

/** 性格の しぐさ（t = しぐさを 始めてから）。k = つよさ */
const GESTURES = {
  /** 胸を はって 足ぶみ */
  bold: (t, o) => {
    const beat = Math.sin(TAU * 1.4 * t);
    const k = smooth(t / 0.15);
    o.pitch = -15 * DEG * k;
    o.y = 0.2 * Math.abs(beat) * k;
    o.roll = 7 * DEG * Math.sign(beat) * Math.min(1, Math.abs(beat) * 3) * k;
    o.squash = (-0.12 + 0.2 * (1 - Math.min(1, Math.abs(beat) * 3))) * k;
    o.open = 1 + 0.16 * k;
  },
  /** べろを 長く 出して くるっと 1 回転 */
  trickster: (t, o) => {
    const k = smooth(t / 0.12);
    const u = clamp01((t % 1.4) / 0.7);
    o.tongue = 1 + 1.9 * k;
    o.yaw = TAU * smooth(u);
    o.y = 0.35 * Math.sin(Math.PI * u) * k;
    o.squash = (u < 1 ? -0.12 * Math.sin(Math.PI * u) : 0.14 * wobble((t % 1.4) - 0.7, 3, 0.5)) * k;
    o.open = 1 + 0.14 * Math.sin(Math.PI * u);
    o.roll = 10 * DEG * k * Math.sin(TAU * 1.4 * t);
  },
  /** 小さく ふるえて きょろきょろ */
  timid: (t, o) => {
    const k = smooth(t / 0.12);
    const look = Math.floor(t / 0.38) % 2 === 0 ? 1 : -1;
    const turn = easeOut((t % 0.38) / 0.12) * 2 - 1;
    o.squash = 0.24 * k + 0.02 * Math.sin(TAU * 11 * t);
    o.x = 0.035 * k * Math.sin(TAU * 13 * t);
    o.yaw = 34 * DEG * k * look * turn;
    o.open = 1 - 0.18 * k;
    o.tongue = 1 - 0.7 * k;
  },
  /** 首を かしげる（右・左） */
  fickle: (t, o) => {
    const side = Math.floor(t / 0.8) % 2 === 0 ? 1 : -1;
    const turn = overshoot((t % 0.8) / 0.25);
    const from = t < 0.8 ? 0 : -1;
    o.roll = 24 * DEG * side * (from + (1 - from) * turn);
    o.y = 0.1 * Math.sin(Math.PI * clamp01((t % 0.8) / 0.25));
    o.yaw = 12 * DEG * side * turn;
    o.tongue = 1.6;
  },
} satisfies Record<Temper, (t: number, o: KarakasaPose) => void>;

/** 固まる: かさを 閉じて ただの かさの ふり（はじめだけ ぴたっと ゆれる） */
function frozen(t: number, o: KarakasaPose): void {
  const k = overshoot(t / 0.14);
  o.open = 1 - 0.5 * k;
  o.hood = smooth(t / 0.1);
  o.squash = -0.1 * k;
  o.tongue = 0;
  o.faceless = true;
  o.roll = 5 * DEG * wobble(t, 4, 0.5);
}

/** フェイントの はじめの 空ジャンプ: 長さ（秒）・高さ（ブロック）・のび */
const FAKE_HOP = { seconds: 0.24, height: 0.7, stretch: 0.3 };

/** フェイントの あと: ためた 力で その場に ぴょんと 跳んで（攻撃と 見せかけ）、べろを 出して 左右に ぴょこぴょこ */
function feint(at: number, o: KarakasaPose): void {
  if (at < FAKE_HOP.seconds) {
    const up = Math.sin((Math.PI * at) / FAKE_HOP.seconds);
    o.y = FAKE_HOP.height * up;
    o.squash = -FAKE_HOP.stretch * up;
    o.tuck = up;
    o.open = 1 - 0.3 * up;
    return;
  }
  const t = at - FAKE_HOP.seconds;
  const k = overshoot(t / 0.16);
  const beat = Math.sin(TAU * 1.6 * t);
  const up = Math.abs(beat);
  o.x = 0.42 * k * beat;
  o.y = 0.35 * k * up;
  o.roll = 18 * DEG * k * beat;
  o.squash = (0.16 * (1 - Math.min(1, up * 3)) - 0.1 * up) * k;
  o.open = 1 + 0.15 * k;
  o.pitch = -8 * DEG * k;
  o.tongue = 1 + 1.6 * k + 0.35 * k * Math.sin(TAU * 6.4 * t);
}

/** ステップの 高さ（ブロック） */
const HOP_HEIGHT = 0.75;

/** 心の ようす → 動き */
export function mindPose(v: MindView, o: KarakasaPose): void {
  const t = v.poseSteps / 60;
  switch (v.pose) {
    case 'frozen':
      frozen(t, o);
      return;
    case 'tremble':
      GESTURES.timid(t, o);
      o.x *= 1.8;
      o.hood = 0.35 * smooth(t / 0.2);
      return;
    case 'feint':
      feint(t, o);
      return;
    case 'gesture':
      GESTURES[v.temper](t, o);
      break;
    case 'none':
      break;
    default: {
      const unreachable: never = v.pose;
      throw new Error(`karakasaPose: 知らない ようす ${String(unreachable)}`);
    }
  }
  if (v.hop >= 0) {
    const u = v.hop;
    o.y = HOP_HEIGHT * Math.sin(Math.PI * u);
    o.squash = -0.26 * Math.sin(Math.PI * Math.min(1, u * 1.6));
    o.pitch = 24 * DEG * v.leanF * (1 - u * 1.5);
    o.roll = 24 * DEG * v.leanR * (1 - u * 1.5);
    o.tuck = 0.7 * Math.sin(Math.PI * u);
    o.open = 1 - 0.14 * Math.sin(Math.PI * Math.min(1, u * 2)) + 0.18 * smooth((u - 0.5) * 2);
    return;
  }
  // 着地: ぺたん → 小さく ゆれる。次に ふむ 前は しゃがむ
  const a = v.landed / 60;
  const calm = v.pose === 'none' ? 1 : 0;
  o.squash += 0.36 * wobble(a, 2.8, 0.55) + 0.26 * smooth(v.crouch) * calm;
  o.open += 0.12 * wobble(a, 2.2, 0.6);
  o.roll += 5 * DEG * v.leanR * wobble(a, 2, 0.8);
  o.pitch += 8 * DEG * v.crouch * v.leanF * calm;
}
