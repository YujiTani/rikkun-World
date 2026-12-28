import type { YokaiKind } from '../../contracts';
import type { YokaiBase } from '../common';
import { Chochin } from './chochin';
import { IttanMomen } from './ittan_momen';
import { Karakasa } from './karakasa';
import { NopperaKazekiri } from './noppera_kazekiri';
import { NopperaOowaraji } from './noppera_oowaraji';
import { NopperaTsurutsuru } from './noppera_tsurutsuru';
import { Nurikabe } from './nurikabe';
import { Rokurokubi } from './rokurokubi';
import { TakoHachimaki } from './tako_hachimaki';
import { YukiJijii } from './yuki_jijii';
import { YukiOnna } from './yuki_onna';

/** 種類 → 形を 作る。ここ 1 か所（createYokai と 出現の 係が 読む。足し忘れは 型エラー） */
export const YOKAI_MODELS = {
  karakasa: () => new Karakasa(),
  chochin: () => new Chochin(),
  nurikabe: () => new Nurikabe(),
  rokurokubi: () => new Rokurokubi(),
  tako_hachimaki: () => new TakoHachimaki(),
  noppera_tsurutsuru: () => new NopperaTsurutsuru(),
  noppera_kazekiri: () => new NopperaKazekiri(),
  noppera_oowaraji: () => new NopperaOowaraji(),
  ittan_momen: () => new IttanMomen(),
  yuki_jijii: () => new YukiJijii(),
  yuki_onna: () => new YukiOnna(),
} satisfies Record<YokaiKind, () => YokaiBase>;
