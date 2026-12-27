// WORLD-1 AC3・AC4（docs/design/WORLD-1.md §2.3）: なまえの 字の 決まりと おまかせの 名前。
import { describe, expect, it } from 'vitest';
import { cleanName, filterTyped, NAME_MAX, omakaseAll, pickOmakase, toKata, transformLast } from './worldName';

const ALLOWED = /^[ぁ-ゖァ-ヺー ]*$/;

describe('AC3 ゛゜・ちいさく', () => {
  it.each<[string, 'dakuten' | 'handakuten' | 'small', string]>([
    ['か', 'dakuten', 'が'],
    ['は', 'dakuten', 'ば'],
    ['は', 'handakuten', 'ぱ'],
    ['ば', 'handakuten', 'ぱ'],
    ['う', 'dakuten', 'ゔ'],
    ['つ', 'small', 'っ'],
    ['や', 'small', 'ゃ'],
    ['ツ', 'small', 'ッ'],
    ['カ', 'dakuten', 'ガ'],
  ])('%s を %s → %s。もう一度で 戻る', (from, mark, to) => {
    expect(transformLast(`あ${from}`, mark)).toBe(`あ${to}`);
    const back = transformLast(to, mark);
    expect(back).toBe(to === 'ぱ' && from === 'ば' ? 'は' : from);
  });
  it('変えられない字・空は null', () => {
    expect(transformLast('', 'dakuten')).toBeNull();
    expect(transformLast('あ', 'dakuten')).toBeNull();
    expect(transformLast('か', 'handakuten')).toBeNull();
    expect(transformLast('か', 'small')).toBeNull();
    expect(transformLast('ん', 'small')).toBeNull();
    expect(transformLast('ー', 'dakuten')).toBeNull();
    expect(transformLast('あ ', 'small')).toBeNull();
  });
  it('カタカナに する', () => {
    expect(toKata('あがゃんを')).toBe('アガャンヲ');
    expect(toKata('ー ')).toBe('ー ');
  });
});

describe('AC3 打った 字', () => {
  it('漢字・英字・数字・記号は 入らない', () => {
    expect(filterTyped('お城abc12!？・りっくん')).toEqual({ text: 'おりっくん', removed: true, over: false });
  });
  it('全角の あきは あき 1 字。半角カナは カタカナに する', () => {
    expect(filterTyped('りく　ｶﾞｰ')).toEqual({ text: 'りく ガー', removed: false, over: false });
  });
  it('10 字を こえた分は 入れない', () => {
    expect(filterTyped('あいうえおかきくけこさし')).toEqual({ text: 'あいうえおかきくけこ', removed: false, over: true });
    expect(NAME_MAX).toBe(10);
  });
  it('スタートの とき: 前後の あきを 取り、続いた あきは 1 つ', () => {
    expect(cleanName('  りっくんの   しろ ')).toBe('りっくんの しろ');
    expect(cleanName('   ')).toBe('');
  });
});

describe('AC4 おまかせの 名前', () => {
  it('144 とおり 全部が 10 字以内で 使える字だけ', () => {
    const all = omakaseAll();
    expect(new Set(all).size).toBe(144);
    for (const n of all) {
      expect([...n].length, n).toBeLessThanOrEqual(NAME_MAX);
      expect(n, n).toMatch(ALLOWED);
    }
  });
  it('今ある名前と 同じなら 引き直す', () => {
    const all = omakaseAll();
    let i = 0;
    const seq = [0, 0, 0, 0, 0.5, 0.5]; // 1 回目・2 回目は 同じ 名前、3 回目で ちがう
    const got = pickOmakase(() => seq[i++]!, [all[0]!]);
    expect(got).not.toBe(all[0]);
    expect(i).toBe(6);
  });
  it('144 全部 あっても 止まらない（20 回で あきらめる）', () => {
    let n = 0;
    const got = pickOmakase(() => ((n++ % 12) / 12), omakaseAll());
    expect(omakaseAll()).toContain(got);
    expect(n).toBeLessThanOrEqual(2 * 21);
  });
});
