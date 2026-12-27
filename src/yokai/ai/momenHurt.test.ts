/** MOMEN-1: プレイヤーの 攻撃を 受ける 箱は、見えて いる 長い 布を おおう（体の 箱 ＋ 頭 ＋ 胴） */
import { describe, expect, it } from 'vitest';
import type { YokaiTitle } from '../../contracts';
import { TITLE_RULES } from '../title';
import { CENTER, FEET, KIND, rig } from './momenTestKit';

/** 北（-Z）向きで 空に 置く（うしろ = +Z） */
function placed(title: YokaiTitle) {
  const r = rig();
  const y = FEET + 12;
  r.m.spawn(KIND, CENTER, y, CENTER, { ai: false, yawDeg: 0, title });
  const s = TITLE_RULES[title].bodyScale;
  /** うしろへ back の 所を 上から ねらう */
  const down = (back: number) => r.m.raycast({ x: CENTER, y: y + 8, z: CENTER + back * s }, { x: 0, y: -1, z: 0 }, 20);
  return { r, y, s, down };
}

describe('一反木綿の 当たりの 箱', () => {
  for (const title of ['none', 'nushi'] as const) {
    it(`${title}: 布の まん中に 当たる`, () => {
      const { down, r, y, s } = placed(title);
      expect(down(1.7)).not.toBeNull();
      expect(down(2.8)).not.toBeNull();
      expect(r.m.raycastAll({ x: CENTER, y: y + 8, z: CENTER + 1.7 * s }, { x: 0, y: -1, z: 0 }, 20)).toHaveLength(1);
    });

    it(`${title}: 頭に 当たる（体の 箱より 上）`, () => {
      const { r, y, s } = placed(title);
      expect(r.m.raycast({ x: CENTER - 8, y: y + 1.6 * s, z: CENTER - 0.2 * s }, { x: 1, y: 0, z: 0 }, 20)).not.toBeNull();
    });

    it(`${title}: しっぽの 先より 外は 当たらない`, () => {
      const { down } = placed(title);
      expect(down(3.6)).toBeNull();
      expect(down(4.5)).toBeNull();
    });
  }

  it('ブロックを 置けない 範囲は 体の 箱だけ', () => {
    const { r, y } = placed('none');
    expect(r.m.occupies(Math.floor(CENTER), y, Math.floor(CENTER))).toBe(true);
    expect(r.m.occupies(Math.floor(CENTER), y, Math.floor(CENTER + 2))).toBe(false);
  });
});
