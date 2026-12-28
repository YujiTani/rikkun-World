/**
 * 妖怪の種類の「ひとつだけの出どころ」（#307・ルール #304）。
 * 種類の名前を文字で書くのは、ここ 1 回だけ。ほかのファイルは ここから型を作る
 * （contracts.ts の YokaiKind・yokai/index.ts の YokaiId・yokai/variants.ts の YokaiKindId は 別名）。
 * 葉のファイル（何も import しない）。scripts/content-ids.mjs も ここを 読む。
 * 並びは 昔からの 見本ページの 順（抽選の順 YOKAI_DRAW_ORDER とは 別もの）。
 */
/**
 * 回りこむ 妖怪（traits.circles）。ここに 書くと 型が せばまり、ai/ の switch に case を 書かなくて よく なる。
 * 印（traits.circles）・わざ（circle）との そろいは yokai/traits.test.ts が 確かめる。
 */
export const CIRCLING_YOKAI_IDS = ['noppera_tsurutsuru', 'noppera_kazekiri', 'noppera_oowaraji'] as const;
/**
 * 空の 高い 所を 飛ぶ 妖怪（traits.soars。動かすのは ai/soar.ts）。ここに 書くと 型が せばまる（CIRCLING_YOKAI_IDS と 同じ 使い方）。
 */
export const SOARING_YOKAI_IDS = ['ittan_momen'] as const;
/**
 * わざの 表（content の moves）を 持つ 妖怪（YUKI-1）。ここに 書くと 型が せばまる（CIRCLING_YOKAI_IDS と 同じ 使い方）。
 */
export const MOVE_YOKAI_IDS = ['yuki_jijii', 'yuki_onna'] as const;
export const YOKAI_IDS = ['karakasa', 'chochin', 'nurikabe', 'rokurokubi', 'tako_hachimaki', ...CIRCLING_YOKAI_IDS, ...SOARING_YOKAI_IDS, ...MOVE_YOKAI_IDS] as const;
export type YokaiKind = (typeof YOKAI_IDS)[number];
