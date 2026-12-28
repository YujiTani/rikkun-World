import { defineConfig } from 'vitest/config';
import TimeSequencer from './scripts/vitestTimeSequencer';

// #184: 8192 四方を 数えるユニット（biome.test.ts）は expect を 数百万回 呼ぶので 5 秒では足りない。
// 重いファイルだけ 120 秒、ほかは 今まで どおりの 5 秒（おそいテストを見のがさない）
// YUKI-1: yukiDodge.test.ts は 2 人の わざの 重なりを 総当たりする（1 本 ひとりで 3 秒ちかく、こむと 5 秒こえ）
const HEAVY = ['src/world/gen/biome.test.ts', 'src/yokai/ai/yukiDodge.test.ts'];

export default defineConfig({
  test: {
    environment: 'node',
    // CPU を ぜんぶ 使う（ふだんは 1 つ 残す。CI の 4 コアで 3 つ → 4 つにすると 245 秒 → 187 秒）
    maxWorkers: '100%',
    // #447: --shard=i/n は 時間の 表で 分ける（CI で ユニットを 2 つに 分ける）。--shard なしは 今までどおり 全部
    sequence: { sequencer: TimeSequencer },
    projects: [
      { extends: true, test: { name: 'heavy', include: HEAVY, testTimeout: 120_000 } },
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: HEAVY } },
    ],
  },
});
