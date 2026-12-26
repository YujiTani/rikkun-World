import { describe, expect, it } from 'vitest';
import { PLAYER_DEFAULTS } from '../player/config';
import { FakeStorage } from './gamepad/testPad';
import { KID_CONTROLS_DEFAULTS, KID_CONTROLS_KEY, KidControlsStore, MOUSE_SPEED, mouseLookScale } from './kidControls';

/**
 * KIDCTRL-1（#507。docs/tickets/KIDCTRL-1.md）: 人ごとの 操作の 設定と 保存。AC1・AC8・AC9・AC11。
 * 名前の 一覧は docs/tickets/KIDCTRL-1-tests.md。
 */

const BOOLS = ['alwaysRun', 'digNoRepress', 'autoJump', 'invertX', 'invertY', 'bowFirstPerson'] as const;

describe('AC1: 既定', () => {
  it('保存が なければ 1P・2P とも 今の 動きと 同じ', () => {
    const s = new KidControlsStore(new FakeStorage());
    for (const who of [1, 2] as const) {
      expect(s.get(who)).toEqual({ alwaysRun: false, digNoRepress: false, autoJump: true, invertX: false, invertY: false, mouseSpeed: PLAYER_DEFAULTS.mouseSensitivity, bowFirstPerson: false, bowAutoAim: false });
    }
    expect(KID_CONTROLS_DEFAULTS).toEqual(s.get(1));
  });
});

describe('AC8: マウスの はやさの はば', () => {
  it('今の はやさが はばの 真ん中ぐらい・上限は 今の 約 2.5 倍', () => {
    const now = PLAYER_DEFAULTS.mouseSensitivity;
    expect(MOUSE_SPEED.max / now).toBeGreaterThanOrEqual(2.3);
    expect(MOUSE_SPEED.max / now).toBeLessThanOrEqual(2.7);
    expect(MOUSE_SPEED.min).toBeGreaterThan(0);
    const at = (now - MOUSE_SPEED.min) / (MOUSE_SPEED.max - MOUSE_SPEED.min);
    expect(at).toBeGreaterThan(0.25);
    expect(at).toBeLessThan(0.75);
    expect(MOUSE_SPEED.step).toBeGreaterThan(0);
  });
  it('マウスの 動きに かける 倍率は 今の はやさで 1', () => {
    expect(mouseLookScale({ mouseSpeed: PLAYER_DEFAULTS.mouseSensitivity })).toBeCloseTo(1, 9);
    expect(mouseLookScale({ mouseSpeed: PLAYER_DEFAULTS.mouseSensitivity * 2 })).toBeCloseTo(2, 9);
  });
});

describe('AC9: 1P と 2P は 別', () => {
  it('2P だけ かえても 1P は そのまま（読みなおしても）', () => {
    const st = new FakeStorage();
    const s = new KidControlsStore(st);
    s.set(2, { invertX: true });
    expect(s.get(2).invertX).toBe(true);
    expect(s.get(1).invertX).toBe(false);
    const again = new KidControlsStore(st);
    expect(again.get(2).invertX).toBe(true);
    expect(again.get(1).invertX).toBe(false);
  });
  it('get は 同じ 物を 返しつづけ、set が その 中身を かえる（毎ステップ 作らない・つないだ 先に すぐ 効く）', () => {
    const s = new KidControlsStore(new FakeStorage());
    const live = s.get(1);
    s.set(1, { alwaysRun: true });
    expect(s.get(1)).toBe(live);
    expect(live.alwaysRun).toBe(true);
    expect(s.get(2)).not.toBe(live);
  });
});

describe('AC11: 保存', () => {
  it('ぜんぶの 値が 読みなおしても のこる', () => {
    const st = new FakeStorage();
    const v = { alwaysRun: true, digNoRepress: true, autoJump: false, invertX: true, invertY: true, mouseSpeed: MOUSE_SPEED.max, bowFirstPerson: true, bowAutoAim: true };
    new KidControlsStore(st).set(1, v);
    expect(st.data.has(KID_CONTROLS_KEY)).toBe(true);
    expect(new KidControlsStore(st).get(1)).toEqual(v);
  });

  const broken = ['not json{', '"abc"', '3', 'null', '[]', '{}', '{"p1":3,"p2":"x"}'];
  for (const raw of broken) {
    it(`こわれた 保存 ${raw} → 既定`, () => {
      const s = new KidControlsStore(new FakeStorage({ [KID_CONTROLS_KEY]: raw }));
      expect(s.get(1)).toEqual(KID_CONTROLS_DEFAULTS);
      expect(s.get(2)).toEqual(KID_CONTROLS_DEFAULTS);
    });
  }

  it('型が ちがう 項目は その 項目だけ 既定。はやさは はばの 中へ', () => {
    const st = new FakeStorage();
    new KidControlsStore(st).set(1, { invertX: true });
    const raw = JSON.parse(st.data.get(KID_CONTROLS_KEY)!) as Record<string, Record<string, unknown>>;
    const p1 = Object.values(raw).find((o) => o.invertX === true)!;
    for (const k of BOOLS) if (k !== 'invertX') p1[k] = 'yes';
    p1.mouseSpeed = 999;
    const s = new KidControlsStore(new FakeStorage({ [KID_CONTROLS_KEY]: JSON.stringify(raw) }));
    expect(s.get(1)).toEqual({ ...KID_CONTROLS_DEFAULTS, invertX: true, mouseSpeed: MOUSE_SPEED.max });
  });

  it('set の はやさも はばの 中に。数で ない 値は 既定', () => {
    const s = new KidControlsStore(new FakeStorage());
    s.set(1, { mouseSpeed: -5 });
    expect(s.get(1).mouseSpeed).toBe(MOUSE_SPEED.min);
    s.set(1, { mouseSpeed: Number.NaN });
    expect(s.get(1).mouseSpeed).toBe(KID_CONTROLS_DEFAULTS.mouseSpeed);
  });

  it('保存が つかえなくても（null・投げる）遊べる', () => {
    for (const st of [null, new FakeStorage({}, { get: true, set: true })]) {
      const s = new KidControlsStore(st);
      expect(() => s.set(1, { alwaysRun: true })).not.toThrow();
      expect(s.get(1).alwaysRun).toBe(true);
    }
  });
});
