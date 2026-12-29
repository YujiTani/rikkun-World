import type { YokaiKind } from '../contracts';
import type { Rng } from '../world/gen/random';
import { YOKAI_DRAW_ORDER, pickYokaiKind, weightOf, type YokaiScale } from './countryPick';

/**
 * 「どこの国でも 同じ わりあい」で 出る 妖怪の 表（NOPPERA-1 §4.6）。数は ここ 1 か所。
 * 国の表（world/gen/countryTable.ts）に 足すと 国ごとに わりあいが かわるので、国の 重みは 0 に して ここで くじを 引く。
 * テストが chance を 一時的に 書きかえるので、使う ときに 読む。
 */
export const EVERYWHERE_SPAWN: {
  chance: number;
  weights: Partial<Record<YokaiKind, number>>;
  bands: Partial<Record<YokaiKind, { from: number; to: number }>>;
  yuki: { from: number; to: number; pair: number; onna: number; jijii: number };
} = {
  /** 陸の 妖怪が 1 回 出る ごとに 入れかえる 確率（0〜1） */
  chance: 0.1,
  /** 当たった ときの 種類の 重み（出やすさの 倍率 yokaiWeights も かかる） */
  weights: { noppera_tsurutsuru: 6, noppera_kazekiri: 2, noppera_oowaraji: 2 },
  /** くじの 数 r（0 以上 1 未満）が from 以上 to 未満 なら その 種類 */
  bands: { ittan_momen: { from: 0.2, to: 0.25 } },
  /** YUKI-1 §4.2: 雪の 2 人の 分（r が from 以上 to 未満）。中の 出方の 重み: ペア・雪女 だけ・雪じじい だけ */
  yuki: { from: 0.1, to: 0.2, pair: 8, onna: 1, jijii: 1 },
};

/** 昼の 屋外は 一反木綿の くじだけ。夜と 同じ はばを 使う。 */
export function rollDayMomen(scale: YokaiScale, rng: Rng): boolean {
  const band = EVERYWHERE_SPAWN.bands.ittan_momen;
  if (!band || weightOf({ ittan_momen: 1 }, scale, 'ittan_momen') <= 0) return false;
  const r = rng();
  return r >= band.from && r < band.to;
}

/** くじの 答え。'yuki_pair' = 雪じじいと ゆきおんなを 2 人で */
export type EverywherePick = YokaiKind | 'yuki_pair';

/** 雪の 中の くじ。出やすさの 倍率が 0 の 種類は 出さない（ペアは 2 人とも 出せる ときだけ） */
function pickYuki(scale: YokaiScale, rng: Rng): EverywherePick | null {
  const y = EVERYWHERE_SPAWN.yuki;
  const sOnna = weightOf({ yuki_onna: 1 }, scale, 'yuki_onna');
  const sJijii = weightOf({ yuki_jijii: 1 }, scale, 'yuki_jijii');
  const pair = y.pair * Math.min(sOnna, sJijii);
  const onna = y.onna * sOnna;
  const jijii = y.jijii * sJijii;
  const total = pair + onna + jijii;
  if (!(total > 0)) return null;
  const n = rng() * total;
  if (n < pair) return 'yuki_pair';
  return n < pair + onna ? 'yuki_onna' : 'yuki_jijii';
}

/**
 * くじ 1 回。当たれば 入れかえる 種類、外れ（または 重みの 合計が 0）は null。
 * r は 1 回だけ 引き、先に `r < chance`（weights）、そのあと yuki、bands を 見る。
 * 雪の 分は `yukiRng` を わたした ときだけ（雪の 中の くじは その 乱数で 引き、`rng` の 列を ずらさない）。
 */
export function rollEverywhere(scale: YokaiScale, rng: Rng): YokaiKind | null;
export function rollEverywhere(scale: YokaiScale, rng: Rng, yukiRng: Rng): EverywherePick | null;
export function rollEverywhere(scale: YokaiScale, rng: Rng, yukiRng?: Rng): EverywherePick | null {
  const r = rng();
  if (r < EVERYWHERE_SPAWN.chance) return pickYokaiKind(EVERYWHERE_SPAWN.weights, scale, false, rng());
  const y = EVERYWHERE_SPAWN.yuki;
  if (yukiRng && r >= y.from && r < y.to) return pickYuki(scale, yukiRng);
  for (const kind of YOKAI_DRAW_ORDER) {
    const band = EVERYWHERE_SPAWN.bands[kind];
    // 出やすさの 倍率が 0 の 種類は 出さない
    if (band && r >= band.from && r < band.to && weightOf({ [kind]: 1 }, scale, kind) > 0) return kind;
  }
  return null;
}
