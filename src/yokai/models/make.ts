import type { YokaiKind } from '../../contracts';
import type { YokaiBase } from '../common';
import { Chochin } from './chochin';
import { Karakasa } from './karakasa';
import { NopperaTsurutsuru } from './noppera_tsurutsuru';
import { Nurikabe } from './nurikabe';
import { Rokurokubi } from './rokurokubi';
import { TakoHachimaki } from './tako_hachimaki';
import { YukiJijii } from './yuki_jijii';

/** 種類 → 形を 作る。ここ 1 か所（createYokai と 出現の 係が 読む。足し忘れは 型エラー） */
export const YOKAI_MODELS = {
  karakasa: () => new Karakasa(),
  chochin: () => new Chochin(),
  nurikabe: () => new Nurikabe(),
  rokurokubi: () => new Rokurokubi(),
  tako_hachimaki: () => new TakoHachimaki(),
  noppera_tsurutsuru: () => new NopperaTsurutsuru(),
  yuki_jijii: () => new YukiJijii(),
} satisfies Record<YokaiKind, () => YokaiBase>;
