// GFX-1 G1・G2・G4: おもさの 表・くわしくの 保存の 読み書き・がめんの こまかさの 決め方。
import { describe, expect, it } from 'vitest';
import { MICRO_RADII } from '../world/render/voxel/tier';
import { GFX_STORAGE_KEY, MICRO_CHOICES, WEIGHT_SPEC, clearGfxDetail, decideAutoRes, decidePaint, decideRes, decideResScale, readGfxSaved, ringNoteNeeded, saveGfxPart, type GfxStore } from './gfxPref';

function store(initial: Record<string, string> = {}, throws = false): GfxStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => {
      if (throws) throw new Error('denied');
      return data.get(k) ?? null;
    },
    setItem: (k, v) => {
      if (throws) throw new Error('quota');
      data.set(k, v);
    },
    removeItem: (k) => void data.delete(k),
  };
}

describe('G2 おもさの 表', () => {
  it('GFX-1 §1 の とおり', () => {
    expect(WEIGHT_SPEC).toEqual({
      min: { microR: 0, ring: 'small', shadow: false, res: 0.75, autoRes: true, paint: 1 },
      xlight: { microR: 0, ring: 'small', shadow: false, res: 1, autoRes: true, paint: 1 },
      light: { microR: 12, ring: 'small', shadow: false, res: 1.5, autoRes: true, paint: 1 },
      normal: { microR: 24, ring: 'full', shadow: true, res: 2, autoRes: false, paint: 0 },
      fine: { microR: 28, ring: 'full', shadow: true, res: 2, autoRes: false, paint: 0 },
    });
  });
  it('ちかくの こまかさの えらびは なし(0) / 8 / 12 / 16 / 24 / 28。おもさの microR は ぜんぶ その 中', () => {
    expect([...MICRO_CHOICES]).toEqual([0, 8, 12, 16, 24, 28]);
    expect([...MICRO_RADII]).toEqual([8, 12, 16, 24, 28]);
    for (const w of Object.values(WEIGHT_SPEC)) expect(MICRO_CHOICES).toContain(w.microR);
  });
});

describe('G4 くわしくの 保存（rikkun.gfx.v1）', () => {
  it('なければ 空。1 つずつ 書いて、もう 1 つは のこる', () => {
    const s = store();
    expect(readGfxSaved(s)).toEqual({});
    saveGfxPart(s, { res: 1 });
    saveGfxPart(s, { micro: 0 });
    expect(readGfxSaved(s)).toEqual({ res: 1, micro: 0 });
  });
  it('こわれた・ゆるされない 値は 無視。読み書きで 例外でも 止まらない・null でも 止まらない', () => {
    expect(readGfxSaved(store({ [GFX_STORAGE_KEY]: 'nope' }))).toEqual({});
    expect(readGfxSaved(store({ [GFX_STORAGE_KEY]: '{"res":9,"micro":5}' }))).toEqual({});
    expect(readGfxSaved(store({}, true))).toEqual({});
    expect(() => saveGfxPart(store({}, true), { res: 1 })).not.toThrow();
    expect(() => saveGfxPart(null, { res: 1 })).not.toThrow();
    expect(readGfxSaved(null)).toEqual({});
  });
  it('clearGfxDetail は くわしくと かげの 保存を 消す（おもさの 保存は 消さない）', () => {
    const s = store({ [GFX_STORAGE_KEY]: '{}', 'rikkun.shadow.v1': 'on', 'rikkun.weight.v1': 'fine' });
    clearGfxDetail(s, 'rikkun.shadow.v1');
    expect([...s.data.keys()]).toEqual(['rikkun.weight.v1']);
  });
});

describe('decideRes・ringNoteNeeded', () => {
  it('URL ＞ 保存 ＞ おもさ', () => {
    expect(decideRes('', {}, 'light')).toBe(1.5);
    expect(decideRes('', { res: 1 }, 'fine')).toBe(1);
    expect(decideRes('?res=2', { res: 1 }, 'light')).toBe(2);
  });
  it('G6: 輪が ちがう ときだけ', () => {
    expect(ringNoteNeeded('small', 'fine')).toBe(true);
    expect(ringNoteNeeded('small', 'light')).toBe(false);
    expect(ringNoteNeeded('full', 'xlight')).toBe(true);
    expect(ringNoteNeeded('full', 'normal')).toBe(false);
  });
});

describe('PERF-DUO-1 B 画面の こまかさの 倍率（#498）', () => {
  it('?resScale= は 1・0.85・0.75 だけ 固定。ほかは なし', () => {
    expect(decideResScale('?resScale=0.85')).toBe(0.85);
    expect(decideResScale('?resScale=1')).toBe(1);
    expect(decideResScale('?resScale=0.5')).toBeNull();
    expect(decideResScale('?resScale=')).toBeNull();
    expect(decideResScale('')).toBeNull();
  });
  it('自動は 保存 ＞ おもさ。?nosave=1・count の 時計では いつも しない', () => {
    expect(decideAutoRes('', 'time', {}, 'min')).toBe(true);
    expect(decideAutoRes('', 'time', {}, 'xlight')).toBe(true);
    expect(decideAutoRes('', 'time', {}, 'light')).toBe(true);
    expect(decideAutoRes('', 'time', {}, 'normal')).toBe(false);
    expect(decideAutoRes('', 'time', {}, 'fine')).toBe(false);
    expect(decideAutoRes('', 'time', { auto: true }, 'fine')).toBe(true);
    expect(decideAutoRes('', 'time', { auto: false }, 'min')).toBe(false);
    expect(decideAutoRes('?nosave=1', 'time', { auto: true }, 'xlight')).toBe(false);
    expect(decideAutoRes('', 'count', { auto: true }, 'xlight')).toBe(false);
  });
});

describe('PERF-DUO-1 B・C の 仕上げ: ぬりかた・じどう・こまかさ 0.75/0.5（#498）', () => {
  it('paint・auto も 読む。変な 値は 捨てる', () => {
    const s = store();
    saveGfxPart(s, { paint: 2 });
    saveGfxPart(s, { auto: false });
    saveGfxPart(s, { res: 0.5 });
    expect(readGfxSaved(s)).toEqual({ paint: 2, auto: false, res: 0.5 });
    expect(readGfxSaved(store({ [GFX_STORAGE_KEY]: '{"paint":3,"auto":"on"}' }))).toEqual({});
    expect(readGfxSaved(store({ [GFX_STORAGE_KEY]: '{"paint":"1","auto":0}' }))).toEqual({});
  });
  it('ぬりかた: URL ?paint=0|1|2 ＞ 保存 ＞ おもさ', () => {
    expect(decidePaint('', {}, 'min')).toBe(1);
    expect(decidePaint('', {}, 'fine')).toBe(0);
    expect(decidePaint('', { paint: 2 }, 'fine')).toBe(2);
    expect(decidePaint('?paint=0', { paint: 2 }, 'min')).toBe(0);
    expect(decidePaint('?paint=2', {}, 'fine')).toBe(2);
    expect(decidePaint('?paint=', {}, 'min')).toBe(1);
    expect(decidePaint('?paint=3', {}, 'min')).toBe(1);
  });
  it('?res=0.75・0.5 も きく', () => {
    expect(decideRes('?res=0.5', {}, 'fine')).toBe(0.5);
    expect(decideRes('?res=0.75', { res: 2 }, 'fine')).toBe(0.75);
    expect(decideRes('', {}, 'min')).toBe(0.75);
  });
});
