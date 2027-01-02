import type { YokaiStrikeDef } from './mindTypes';
import type { YokaiDef } from './types';

/** わざの 表（ステップ = 1/60 秒・距離は ブロック）。動きの 形は yokai/models/karakasaPose.ts */
export const KARAKASA_STRIKES = {
  /** ふみつけ: 相手の 足もとへ 小さく 跳んで、もとの 所へ もどる */
  stomp: {
    range: { min: 0, max: 2.5 },
    maxDy: 2.7,
    weight: 3,
    cueSteps: 30, // 0.5 秒（小さく 跳んで いる 間も 合図）
    feintStep: 11, // フェイントは 足が はなれる（12）前に やめる
    hitStep: 30,
    totalSteps: 72, // 1.2 秒
    attackMul: 1,
    shape: { kind: 'model' },
    fx: [
      { at: 12, fx: 'hopOff' }, // 0.2 秒で 足が はなれる（形は models/karakasa.ts の poseStomp）
      { at: 'hit', fx: 'hopLand' },
    ],
  },
  /** 大ジャンプ: 高く 遠くへ 跳んで ふみつぶす */
  bigJump: {
    range: { min: 4, max: 7 },
    maxDy: 1.5,
    weight: 3,
    againSteps: 540, // 9 秒に 1 回まで（はなれて いる 性格が こればかりに ならない）
    cueSteps: 48, // 0.8 秒 しゃがむ
    hitStep: 90, // 0.7 秒 空中
    totalSteps: 186, // 着地の あと 1.6 秒の 隙
    attackMul: 2,
    shape: { kind: 'circle', radius: 1.6, height: 1.5 },
    knock: { distance: 4 },
    leap: { height: 4, short: 1.2 },
    fx: [
      { at: 'cue', fx: 'jumpOff' },
      { at: 86, fx: 'slamFall', atLanding: true }, // 着地の 4 ステップ 前
      { at: 'hit', fx: 'slamLand' },
    ],
  },
  /** かさ回し: その場で 回って まわり 全部 */
  spin: {
    range: { min: 0, max: 2 },
    maxDy: 1.2,
    weight: 2,
    cueSteps: 30, // 0.5 秒
    hitStep: 30,
    totalSteps: 84, // 1.4 秒
    attackMul: 1,
    shape: { kind: 'circle', radius: 2, height: 1.6 },
    // まわり始め（当たりの 4 ステップ 前）から まわりおわり まで。当たりの あとは うすく なる
    fx: [{ at: 26, fx: 'spinWind', steps: 38 }],
  },
} satisfies Record<string, YokaiStrikeDef>;

/**
 * からかさ（赤いかさの 1 本足）。値は ここ 1 か所（ルール #304）。形は yokai/models/karakasa.ts。
 * 強さの 物さしは「からかさ = 1」（体力 8・攻撃力 2。BALANCE §2.2）。
 * 値は これまでの 表から そのまま 写した もの（2026-10-25）。
 */
export const KARAKASA: YokaiDef = {
  name: 'からかさ',
  basis: { target: 1, attack: 2, xp: 3 }, // target = 強さ（からかさ = 1）・attack = 体力（1 = ハート半分）・xp = 経験値
  motion: {
    hitSeconds: KARAKASA_STRIKES.stomp.hitStep / 60, // 秒: 攻撃を始めてから 当たるまで（ふみつけ）
    attackSeconds: KARAKASA_STRIKES.stomp.totalSteps / 60, // 秒: 攻撃の 合計（ふみつけ）
    reach: KARAKASA_STRIKES.stomp.range.max, // ブロック
    speed: 1.5, // ブロック/秒
    cooldownSeconds: 2.0, // 秒: 次の 攻撃まで（こわさの 式・よろけの あと。ふだんは 下の cooldownSteps）
    avoidsWater: true,
  },
  ai: {
    stepUp: 2, // 段
    radius: 0.6, // ブロック
    height: 1.6, // ブロック
    eyeHeight: 1.1, // ブロック
    turnDegPerSec: 360, // 度/秒
    marksHeight: 2.1, // ブロック
    flies: false,
  },
  sense: { sight: 18, giveUp: 24, shinobi: true }, // ブロック
  approach: {
    hold: 1.5, // ブロック
  },
  mind: {
    keep: 3.5, // ブロック
    freeze: { delaySteps: 18, minSteps: 60, maxSteps: 90, minDistance: 2.5 }, // 0.3 秒 おくれて 1〜1.5 秒 固まる
  },
  strikes: KARAKASA_STRIKES,
  steps: { periodSteps: 60, hopSteps: 18, crouchSteps: 8, distance: 2 }, // 1 秒に 1 回、0.3 秒で 2 ブロック
  cooldownSteps: { min: 96, max: 168 }, // 次の 攻撃まで 1.6〜2.8 秒
  drops: [
    { item: 'paper', chance: 0.7, max: 4 },
    { item: 'string', chance: 0.7, max: 4 },
    { item: 'log', chance: 0.4, max: 3 },
    { item: 'oil', chance: 0.15, max: 2 },
    { item: 'iron_ore', chance: 0.05, max: 1 },
    { item: 'seed_tomato', chance: 0.05, max: 1 },
    { item: 'seed_pumpkin', chance: 0.05, max: 1 },
  ],
  colors: {
    2: { 0xe0503a: 0x9aaaff, 0x8b4a2b: 0x4b56b8, 0xf2c14e: 0xe2eaff, 0xa0703c: 0x7a86cc },
    3: { 0xe0503a: 0xffc83d, 0x8b4a2b: 0xff6a3d, 0xf2c14e: 0xfff2b0, 0xa0703c: 0xe89a30 },
  },
  // かさの 2 段め（y 1.43）・てっぺん（y 1.6）
  head: { bandY: 1.43, bandW: 0.74, bandD: 0.74, crownY: 1.6, crownW: 0.4, crownD: 0.4 },
  country: { base: 30 }, // はらっぱの 重み
  achievement: { name: 'からかさ' },
  traits: {
    floatsDown: true, // 高い所から ゆらゆら落ちて ダメージなし
  },
};
