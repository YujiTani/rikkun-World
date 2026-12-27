import { describe, expect, it } from 'vitest';
import { createW2Settings, type ItemId } from '../contracts';
import { createPlayerSettings } from '../player/config';
import { buffsOf } from './buffIconsModel';
import { createBuffSources } from './buffSources';

/** NOPPERA-1 PR2 AC27: はやてわらじ を はくと 速さの アイコンが 1 つ（1P・2P が 使う createBuffSources と buffsOf の まま 確かめる） */

const ID = 'hayate_waraji' as ItemId;
const S = createW2Settings();
const src = createBuffSources(S, () => createPlayerSettings().jumpHeight);
const speed = (held: ItemId | null, legs: ItemId | null) => buffsOf(held, legs, src).filter((r) => r.id === 'speed');

describe('AC27: 速さの アイコン', () => {
  it('はくと 1 つ出る（出どころは はやてわらじ・1.15 倍）。ジャンプの アイコンも わらじと 同じに 出る', () => {
    const rows = speed(null, ID);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ item: ID });
    expect(rows[0]!.mul).toBeCloseTo(1.15, 9);
    expect(buffsOf(null, ID, src).map((r) => r.id)).toEqual(['speed', 'jumpUp']);
  });

  it('風神剣・黒龍を 持っても 1 つ（大きい ほうの 倍率）', () => {
    expect(speed(null, ID)).toHaveLength(1);
    for (const held of ['fujin_ken', 'kokuryu'] as ItemId[]) {
      const rows = speed(held, ID);
      expect(rows, held).toHaveLength(1);
      expect(rows[0]!.mul, held).toBeCloseTo(1.2, 9);
      expect(rows[0]!.item, held).toBe(held);
    }
  });

  it('わらじ・ほかの 武器では 速さの アイコンは 出ない。はやてわらじ なら 出る', () => {
    expect(speed('katana', 'waraji')).toEqual([]);
    expect(speed('katana', ID)).toHaveLength(1);
  });
});
