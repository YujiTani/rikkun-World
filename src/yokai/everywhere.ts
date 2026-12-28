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
} = {
  /** 陸の 妖怪が 1 回 出る ごとに 入れかえる 確率（0〜1） */
  chance: 0.1,
  /** 当たった ときの 種類の 重み（出やすさの 倍率 yokaiWeights も かかる） */
  weights: { noppera_tsurutsuru: 6, noppera_kazekiri: 2, noppera_oowaraji: 2 },
  /** くじの 数 r（0 以上 1 未満）が from 以上 to 未満 なら その 種類（0.10 以上 0.20 未満は 雪の 2 人の 分） */
  bands: { ittan_momen: { from: 0.2, to: 0.25 } },
};

/**
 * くじ 1 回。当たれば 入れかえる 種類、外れ（または 重みの 合計が 0）は null。
 * r は 1 回だけ 引き、先に `r < chance`（weights）、そのあと bands を 見る（bands では 乱数を もう 引かない）。
 */
export function rollEverywhere(scale: YokaiScale, rng: Rng): YokaiKind | null {
  const r = rng();
  if (r < EVERYWHERE_SPAWN.chance) return pickYokaiKind(EVERYWHERE_SPAWN.weights, scale, false, rng());
  for (const kind of YOKAI_DRAW_ORDER) {
    const band = EVERYWHERE_SPAWN.bands[kind];
    // 出やすさの 倍率が 0 の 種類は 出さない
    if (band && r >= band.from && r < band.to && weightOf({ [kind]: 1 }, scale, kind) > 0) return kind;
  }
  return null;
}
