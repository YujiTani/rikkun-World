/** #529: いたずらっこ（うしろへ 回りこむ・フェイント） */
import { describe, expect, it } from 'vitest';
import { KARAKASA_STRIKES } from '../../content/yokai/karakasa';
import { flatDist, stepUntil } from './nopperaTestKit';
import { FEET, mindRig, run } from './mindTestKit';
import { MIND_TUNING, TEMPER_TUNING, type Temper } from './mindTuning';

const S = KARAKASA_STRIKES;
const NAMES = Object.keys(S) as (keyof typeof S)[];
const START = { stomp: 2, bigJump: 6, spin: 1.8 } as const;

/** フェイントを 始めた ステップで 止める */
function feint(strike: keyof typeof S, extra = {}) {
  const r = mindRig({ temper: 'trickster', strike, d: START[strike], extra });
  r.m.mind.forceFeint(r.id, true);
  expect(stepUntil(r, () => r.info(r.id).state === 'attack', 600)).toBeGreaterThan(0);
  expect(r.m.mind.info(r.id)!.feint).toBe(true);
  r.hits.length = 0;
  r.m.takeHookEvents();
  r.m.mind.strikeFx.clear();
  return r;
}

describe('フェイント', () => {
  it('数: いたずらっこは 攻撃の 35%。ほかの 性格は しない', () => {
    expect(TEMPER_TUNING.trickster.feint).toBe(0.35);
    for (const t of ['bold', 'timid', 'fickle'] as const) expect(TEMPER_TUNING[t].feint).toBe(0);
  });

  it.each(NAMES)('%s: 合図の 7 割くらいで やめて、当たりは 出ない。約 1 秒 その場で ぴょこぴょこして、また 攻撃する', (name) => {
    let asked = 0;
    const r = feint(name, { parry: { hit: () => (asked++, { result: 'success', amount: 0 }) } });
    const def = S[name];
    const cancel = (def as { feintStep?: number }).feintStep ?? Math.round(def.cueSteps * MIND_TUNING.feintAt);
    expect(cancel).toBeLessThan(def.cueSteps);
    const from = { ...r.info(r.id).position };
    expect(stepUntil(r, () => r.info(r.id).state !== 'attack', 200)).toBeGreaterThan(0);
    expect(r.m.mind.info(r.id)!.feinting).toBe(true);
    let len = 0;
    while (r.m.mind.info(r.id)!.feinting) {
      r.step(1);
      len++;
      expect(flatDist(from, r.info(r.id).position)).toBeLessThan(1e-6);
    }
    expect(len).toBeGreaterThanOrEqual(MIND_TUNING.feintSteps - 1);
    expect(len).toBeLessThanOrEqual(MIND_TUNING.feintSteps + 1);
    expect(r.hits).toHaveLength(0);
    expect(asked).toBe(0);
    expect(r.m.stagger(r.id)).toBeNull();
    expect(r.m.mind.strikeFx.length).toBe(0);
    expect(r.info(r.id).position.y).toBeCloseTo(FEET, 5);
    r.m.mind.forceStrike(r.id, name);
    expect(stepUntil(r, () => r.info(r.id).state === 'attack', 900)).toBeGreaterThan(0);
    // 続けて 2 回は しない（指定を といたので くじ）
    expect(r.m.mind.info(r.id)!.feint).toBe(false);
  });

  it('やめる ステップは 飛び上がりの エフェクトより 前', () => {
    for (const name of NAMES) {
      const def = S[name] as { feintStep?: number; cueSteps: number; fx: readonly { at: number | string }[] };
      const cancel = def.feintStep ?? Math.round(def.cueSteps * MIND_TUNING.feintAt);
      for (const c of def.fx) if (typeof c.at === 'number') expect(cancel, name).toBeLessThanOrEqual(c.at);
    }
  });

  it('フェイントは 大ジャンプの 9 秒の 待ちを 使わない', () => {
    const r = feint('bigJump');
    r.step(100);
    r.m.mind.forceStrike(r.id, 'bigJump');
    r.player.position = { x: r.info(r.id).position.x + 6, y: FEET, z: r.info(r.id).position.z };
    expect(stepUntil(r, () => r.info(r.id).state === 'attack', 300)).toBeGreaterThan(0);
    expect(r.m.mind.info(r.id)!.strike).toBe('bigJump');
  });

  function tally(temper: Temper, seeds: number) {
    const all: boolean[][] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const r = mindRig({ seed, temper, d: 3 });
      const list: boolean[] = [];
      for (let t = 0; t < 3000; t++) {
        r.step(1);
        const i = r.info(r.id);
        if (i.state === 'attack' && i.attackTick === 2) list.push(r.m.mind.info(r.id)!.feint);
        // 当たりを 見るのは 本物だけ
        for (const ev of r.m.takeHookEvents()) if (ev.type === 'attackHit') expect(list.at(-1)).toBe(false);
      }
      all.push(list);
    }
    return all;
  }

  it('約 35%・続けて 2 回は しない・同じ seed なら 同じ', () => {
    const all = tally('trickster', 40);
    for (const l of all) for (let i = 1; i < l.length; i++) expect(l[i] && l[i - 1]).toBeFalsy();
    const flat = all.flat();
    expect(flat.length).toBeGreaterThan(200);
    const share = flat.filter(Boolean).length / flat.length;
    expect(share).toBeGreaterThan(0.27);
    expect(share).toBeLessThan(0.43);
    expect(tally('trickster', 3)).toEqual(all.slice(0, 3));
    expect(tally('bold', 3).flat().some(Boolean)).toBe(false);
  });
});

describe('うしろへ 回りこむ', () => {
  /** 攻撃して いない 時間の うち、相手の 背中がわに いる わりあい。turn = 相手が 向きを かえる 間かく */
  function behind(temper: Temper, turn: number) {
    let back = 0;
    let all = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = mindRig({ seed, temper, d: 5 });
      const p = r.player as unknown as { facingDeg: number };
      run(r, 1500, (t) => {
        p.facingDeg = turn && Math.floor(t / turn) % 2 ? 90 : 270; // はじめは 妖怪の ほうを 向く
        const i = r.info(r.id);
        if (i.state === 'attack') return;
        const h = Math.sin((p.facingDeg * Math.PI) / 180);
        const dx = i.position.x - r.player.position.x;
        const dz = i.position.z - r.player.position.z;
        all++;
        if ((dx * h) / (Math.hypot(dx, dz) || 1) < -0.5) back++;
      });
    }
    return back / all;
  }

  it.each([0, 900])('いたずらっこは 強気より 背中がわに いる 時間が 長い（向きを かえる 間かく %i）', (turn) => {
    const t = behind('trickster', turn);
    const b = behind('bold', turn);
    expect(t).toBeGreaterThan(b + 0.2);
    expect(t).toBeGreaterThan(0.3);
  });
});

it('いたずらっこは めったに にげない（行動の くじの 1 割まで）', () => {
  let flee = 0;
  let all = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const r = mindRig({ seed, temper: 'trickster', d: 3 });
    r.step(1500);
    const { log } = r.m.mind.info(r.id)!;
    all += log.length;
    flee += log.filter((i) => i === 'flee').length;
  }
  expect(flee / all).toBeLessThan(0.1);
});
