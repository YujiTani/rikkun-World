// WORLD-1 AC2（docs/design/WORLD-1.md §3.2）: 一覧の 日時・時間・ようかいダマ・「せかい 3つ」の 表し方。
import { describe, expect, it } from 'vitest';
import { formatCount, formatDama, formatDate, formatPlayTime, UNKNOWN } from './worldFormat';

const H = 3600;
const D = 24 * H;

describe('AC2 遊んだ 時間', () => {
  it.each<[number, string[]]>([
    [0, ['1ぷん みまん']],
    [59, ['1ぷん みまん']],
    [60, ['1ぷん']],
    [45 * 60, ['45ふん']],
    [59 * 60 + 59, ['59ふん']],
    [60 * 60, ['1じかん 0ぷん']],
    [200 * 60, ['3じかん 20ぷん']],
    [725 * 60, ['12じかん 5ふん']],
    [23 * H + 59 * 60, ['23じかん 59ふん']],
    [D, ['1にち', '0じかん 0ぷん']],
    [27 * H + 20 * 60, ['1にち', '3じかん 20ぷん']],
    [100 * D, ['100にち', '0じかん 0ぷん']],
  ])('%i 秒', (sec, want) => {
    expect(formatPlayTime(sec)).toEqual(want);
  });
  it('ふん・ぷん: 1 の位 0〜9', () => {
    const got = Array.from({ length: 10 }, (_, d) => formatPlayTime((20 + d) * 60)[0]!.replace(/^\d+/, ''));
    expect(got).toEqual(['ぷん', 'ぷん', 'ふん', 'ぷん', 'ぷん', 'ふん', 'ぷん', 'ふん', 'ぷん', 'ふん']);
  });
  it('分からない は －', () => {
    expect(formatPlayTime(null)).toEqual([UNKNOWN]);
  });
});

describe('AC2 日時', () => {
  const now = new Date(2026, 11, 27, 12, 0).getTime();
  it('今年: 月/日 (曜日) 時:分（時は 0 を つけない・分は 2 けた）', () => {
    expect(formatDate(new Date(2026, 11, 27, 9, 10).getTime(), now)).toBe('12/27 (にち) 9:10');
    expect(formatDate(new Date(2026, 0, 3, 0, 5).getTime(), now)).toBe('1/3 (ど) 0:05');
  });
  it('曜日 7 つ', () => {
    const got = Array.from({ length: 7 }, (_, i) => /\((.+)\)/.exec(formatDate(new Date(2026, 11, 20 + i, 10, 0).getTime(), now))![1]);
    expect(got).toEqual(['にち', 'げつ', 'か', 'すい', 'もく', 'きん', 'ど']);
  });
  it('今年で なければ 年から・時刻なし', () => {
    expect(formatDate(new Date(2025, 11, 27, 9, 10).getTime(), now)).toBe('2025/12/27 (ど)');
  });
  it('null は －', () => {
    expect(formatDate(null, now)).toBe(UNKNOWN);
  });
});

describe('AC2 ようかいダマ・世界の 数', () => {
  it('3 けたごとに ,', () => {
    expect([formatDama(0), formatDama(80), formatDama(1240), formatDama(1999998), formatDama(null)]).toEqual(['0', '80', '1,240', '1,999,998', UNKNOWN]);
  });
  it('1〜9 は つ、10 からは こ', () => {
    expect([formatCount(1), formatCount(9), formatCount(10), formatCount(50)]).toEqual(['せかい 1つ', 'せかい 9つ', 'せかい 10こ', 'せかい 50こ']);
  });
});
