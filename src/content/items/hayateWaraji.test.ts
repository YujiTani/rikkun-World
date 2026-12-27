import { describe, expect, it } from 'vitest';
import { hasHeldModel } from '../../camera/heldTools';
import type { ItemId } from '../../contracts';
import { ITEM_INFO } from '../../craft/info/table';
import { ALL_RECIPES } from '../../craft/recipes';
import { itemRarity, rarityTier } from '../../drops/rarity';
import { ITEM_TYPES } from '../../inventory/items';
import { hasAtlasIcon } from '../../ui/iconAtlas';
import { itemCategory, CATEGORY_ITEMS } from '../../ui/itemCategory';
import { itemIconPixels } from '../../ui/itemIcon';
import { chestExcluded, chestPool } from '../../world/gen/mineChest';
import { GADGET_ID, GADGET_TUNING, jumpHeightWith } from './gadgetTuning';
import { GADGET_IDS } from './ids';
import { itemDef } from './registry';

/** NOPPERA-1 PR2（docs/design/NOPPERA-1.md §4.8）: はやてわらじ の 登録。AC27（宝箱）・AC28（絵・説明・図鑑の 文）。約束は docs/tickets/NOPPERA-1-contract.md「PR2」 */

const ID = 'hayate_waraji' as ItemId;
const def = () => itemDef(ID)!;

describe('登録表', () => {
  it('id は 小物の 並びで わらじの すぐ あと（持ち物の 順・色分けも 同じ）', () => {
    const after = (list: readonly string[]) => list[list.indexOf('waraji') + 1];
    expect(after(GADGET_IDS)).toBe(ID);
    expect(after(ITEM_TYPES.map((t) => t.id))).toBe(ID);
    expect(after(CATEGORY_ITEMS.home)).toBe(ID);
    expect((GADGET_ID as Record<string, string>).hayateWaraji).toBe(ID);
  });

  it('名前・重ね数 1・★3（rare）・分類・こわれない・足の 装備で まもり 0（わらじと 同じ）・作り方は ない', () => {
    expect(def()).toMatchObject({ name: 'はやてわらじ', maxStack: 1, rarity: 'rare', category: 'home', wear: 'permanent' });
    expect(rarityTier(itemRarity(ID)).stars).toBe(3);
    expect(itemCategory(ID)).toBe('home');
    expect(def().armor).toEqual(itemDef('waraji')!.armor);
    expect(def().recipe).toBeUndefined();
    expect(ALL_RECIPES.filter((r) => r.output.item === ID)).toEqual([]);
  });

  it('AC28: 説明は 仕様の 文。図鑑の 文が ある。画面の 文に 倍率の 数字は 書かない', () => {
    expect(ITEM_INFO[ID]?.use).toBe('はくと はやく はしれて、ジャンプ が すこし たかく なる（あし）');
    const zukan = (def() as { zukan: string }).zukan;
    expect(zukan.length).toBeGreaterThan(0);
    expect(zukan).not.toBe((itemDef('waraji') as { zukan: string }).zukan);
    for (const text of [zukan, ITEM_INFO[ID]!.use, ITEM_INFO[ID]!.how]) expect(text).not.toMatch(/[0-9０-９]/);
  });

  it('AC28: 2D の 絵は 32×32 と 16×16 が あり、わらじ・石の 代わりの 絵と ちがう。手に 持つ 形も ある', () => {
    expect(hasAtlasIcon(ID)).toBe(true);
    expect(itemIconPixels(ID)).toHaveLength(256);
    expect(itemIconPixels(ID)).not.toEqual(itemIconPixels('waraji'));
    expect(itemIconPixels(ID)).not.toEqual(itemIconPixels('stone'));
    expect(hasHeldModel(ID)).toBe(true);
  });
});

describe('AC27: 宝箱・たからばこの くじは 前と 同じ', () => {
  // くじの 箱は「登録表 − のぞく 表」から 作る ので、のぞけば 中身の くじは かわらない（たからばこも 同じ rollChest）
  it('chestPool に 入らず、chestExcluded に 理由つきで ある', () => {
    expect(chestExcluded().find((e) => e.item === ID)?.reason).toContain('のっぺら');
    expect(Object.values(chestPool()).flat()).not.toContain(ID);
  });
});

describe('AC26: ジャンプの 高さは わらじと 同じ 数', () => {
  it('jumpHeightWith: わらじと 同じ。黒龍と いっしょなら 高い ほう', () => {
    const base = 1.25;
    expect(jumpHeightWith(ID, base)).toBe(GADGET_TUNING.waraji.jumpHeight);
    expect(jumpHeightWith(ID, base, 'kokuryu')).toBe(jumpHeightWith('waraji', base, 'kokuryu'));
  });
});
