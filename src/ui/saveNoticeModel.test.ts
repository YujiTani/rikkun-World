// WORLD-1 AC12: お知らせの 出し方
import { describe, expect, it } from 'vitest';
import { NOTICE_PLAY_TICKS, SaveNoticeModel } from './saveNoticeModel';

const make = () => {
  const sounds: string[] = [];
  return { m: new SaveNoticeModel(() => sounds.push('dry')), sounds };
};

describe('SaveNoticeModel', () => {
  it('失敗を くりかえしても 遊びの 間は 1 回・20 秒で 消える。案内画面では 出たまま。成功で 消える', () => {
    const { m, sounds } = make();
    m.setFailed(true);
    expect(m.view(false)).toBe('fail');
    for (let i = 0; i < NOTICE_PLAY_TICKS; i++) m.step();
    expect(NOTICE_PLAY_TICKS).toBe(1200);
    expect(m.view(false)).toBeNull();
    for (let i = 0; i < 5; i++) {
      m.setFailed(true);
      expect(m.view(false)).toBeNull();
    }
    expect(m.view(true)).toBe('fail');
    m.setFailed(false);
    expect(m.view(true)).toBeNull();
    m.setFailed(true);
    expect(m.view(false)).toBeNull();
    expect(sounds).toEqual(['dry']);
  });
  it('重なったら 保存できない だけ', () => {
    const { m } = make();
    m.setLowSpace(true);
    expect(m.view(false)).toBe('space');
    m.setFailed(true);
    expect(m.view(false)).toBe('fail');
    expect(m.view(true)).toBe('fail');
    m.setFailed(false);
    expect(m.view(true)).toBe('space');
  });
});
