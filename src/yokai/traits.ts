import { CIRCLING_YOKAI_IDS, MOVE_YOKAI_IDS, SOARING_YOKAI_IDS } from '../content/yokai/ids';
import { yokaiTraits } from '../content/yokai/registry';
import type { YokaiKind } from '../contracts';

/**
 * 妖怪ごとの動きの分かれ道の印（浮く・石になる・重い攻撃だけでのけぞる など）。値は content/yokai/<kind>.ts の traits。
 * ai/ の動きは `e.kind === 'nurikabe'` と書かず、ここを読む（国の妖怪を足すときは 印を書くだけで 同じ動きが 使える）。
 */
export const KIND_TRAITS = yokaiTraits();

/** 回りこむ 妖怪か。型も せばめるので、この 先の switch に case を 書かなくて よい（一覧は content/yokai/ids.ts） */
export const isCircler = (kind: YokaiKind): kind is (typeof CIRCLING_YOKAI_IDS)[number] => (CIRCLING_YOKAI_IDS as readonly YokaiKind[]).includes(kind);

/** 空を 飛ぶ 妖怪か。型も せばめる（一覧は content/yokai/ids.ts） */
export const isSoarer = (kind: YokaiKind): kind is (typeof SOARING_YOKAI_IDS)[number] => (SOARING_YOKAI_IDS as readonly YokaiKind[]).includes(kind);

/** わざの 表を 持つ 妖怪か。型も せばめる（一覧は content/yokai/ids.ts） */
export const isMover = (kind: YokaiKind): kind is (typeof MOVE_YOKAI_IDS)[number] => (MOVE_YOKAI_IDS as readonly YokaiKind[]).includes(kind);
