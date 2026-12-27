import type { YokaiKind } from '../contracts';
import type { Rng } from '../world/gen/random';
import { pickYokaiKind, type YokaiScale } from './countryPick';

/**
 * 「どこの国でも 同じ わりあい」で 出る 妖怪の 表（NOPPERA-1 §4.6）。数は ここ 1 か所。
 * 国の表（world/gen/countryTable.ts）に 足すと 国ごとに わりあいが かわるので、国の 重みは 0 に して ここで くじを 引く。
 * テストが chance を 一時的に 書きかえるので、使う ときに 読む。
 */
export const EVERYWHERE_SPAWN: { chance: number; weights: Partial<Record<YokaiKind, number>> } = {
  /** 陸の 妖怪が 1 回 出る ごとに 入れかえる 確率（0〜1） */
  chance: 0.1,
  /** 当たった ときの 種類の 重み（出やすさの 倍率 yokaiWeights も かかる） */
  weights: { noppera_tsurutsuru: 6 },
};

/** くじ 1 回。当たれば 入れかえる 種類、外れ（または 重みの 合計が 0）は null */
export function rollEverywhere(scale: YokaiScale, rng: Rng): YokaiKind | null {
  if (!(rng() < EVERYWHERE_SPAWN.chance)) return null;
  return pickYokaiKind(EVERYWHERE_SPAWN.weights, scale, false, rng());
}
