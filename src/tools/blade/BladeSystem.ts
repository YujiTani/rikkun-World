import type {
  BladeAdvanceCurve,
  BladeDeps,
  BladeEvent,
  BladeShapeInfo,
  BladeStance,
  BladeStep,
  BladeTechFrames,
  BladeState,
  BladeStepContext,
  BladeSystem,
  BladeTech,
  ItemId,
  PlayerMotionMod,
  Vec3,
  YokaiInfo,
} from '../../contracts';
import { TECH_PHASES } from '../../char/techCurves';
import { boxOf, capsuleDist, normDeg, thrustTilt, wallBetween } from '../../combat/attackFacing';
import { iceWallBetween, iceWallInFan, strikeIceWall } from '../../combat/iceWallStrike';
import { bladeReachOf, techAdvance } from './advance';
import { BLADE_ITEMS } from '../bladeSets';
import { isGnomeAxe } from '../../dig/gnomeChop';
import { createGnomeSweep } from '../gnome/gnomeSweep';

const DEG = Math.PI / 180;
const MAX_QUEUE = 256;


/** 刀の集まりは tools/bladeSets.ts が出どころ（ここからも今までどおり読める） */
export { BLADE_ITEMS };

/** わざのダメージ = 刀の強さ × 倍率。0.01 の位に まるめるだけ（四捨五入も 最低 1 も しない。WEAPON-4 §4.3） */
export function techDamage(base: number, mul: number): number {
  return Math.round(base * mul * 100 + 1e-7) / 100;
}

export function isBladeItem(item: ItemId | null | undefined): boolean {
  return !!item && BLADE_ITEMS.has(item);
}

/** 絵の わざの 長さ（`atlas.json` の phases。初期値の bladeTech と 同じ）。設定の 長さが ちがうとき 比で のばす もとになる */
const PICTURE_PHASES = TECH_PHASES;

const TECH_OF_STANCE: Record<BladeStance, BladeTech> = { chudan: 'thrust', jodan: 'kesa', gedan: 'kiriage' };
const THREE_HIT_ORDER: readonly BladeTech[] = ['thrust', 'kiriage', 'kesa'];
const NEXT_STANCE: Record<BladeStance, BladeStance> = { chudan: 'jodan', jodan: 'gedan', gedan: 'chudan' };

/** 刀のしくみ（WEAPON-2 §2.1・§4.2・§4.3）。1 ステップ 1 回 `update` を呼ぶ */
export function createBladeSystem(deps: BladeDeps): BladeSystem {
  const S = deps.settings;
  let item: ItemId | null = null;
  let manualStance = false;
  let stance: BladeStance = 'chudan';
  let tech: BladeTech | null = null;
  let phase: BladeState['phase'] = 'idle';
  let frame = 0;
  let buffered: 'tech' | 'stance' | null = null;
  let switchFrom: BladeStance | null = null;
  let shapeInfo: BladeShapeInfo | null = null;
  let hitSet = new Set<number>();
  let hitReported = false;
  /** YUKI-1: この 1 振りで 氷の 壁を たたいたか・その 壁の うしろで 当てない 妖怪 */
  let wallStruck = false;
  const shielded = new Set<number>();
  /** CHAR-2: わざの ふみこみ（わざの あいだだけ）。向き u・始めた足もと O・ねらいの向き（突きの線）は 始めたステップで 固定 */
  let move: BladeState['move'] = null;
  /** WEAPON-3: 突きの 線の 向き（u と かたむき）と 出どころ B。始めたステップで 固定 */
  let aimDir: Vec3 = { x: 0, y: 0, z: -1 };
  const bodyStart: Vec3 = { x: 0, y: 0, z: 0 };
  /** WEAPON-4: このわざの 射程 R（始めたステップの 刀で 固定） */
  let reach = 2.2;
  /** WEAPON-6: 何段目か・つなぎを おぼえているか・この段の 長さ・ふりぬき・ふみこみの 線（始めたステップの 値を その段の間 使う） */
  let stage: BladeStep = 1;
  let queued = false;
  let curLen: BladeTechFrames = { ...S.bladeTech.thrust };
  let curFollow = 0;
  let curCurve: BladeAdvanceCurve = S.bladeAdvance.thrust;
  let drainQ: BladeEvent[] = [];
  const peekQ: BladeEvent[] = [];

  function emit(e: BladeEvent): void {
    drainQ.push(e);
    peekQ.push(e);
    if (drainQ.length > MAX_QUEUE) drainQ.shift();
    if (peekQ.length > MAX_QUEUE) peekQ.shift();
  }

  // LEGEND-4: ノームの斧の よこなぎ（刀の わざとは べつ。出来事・動きの 制限・たいきゅうは この 口を 通る）
  const gnome = createGnomeSweep({ world: deps.world, yokai: deps.yokai, tick: deps.tick, emit, onHit: (count) => deps.onHit({ tech: 'kiriage', count }) });

  function totalOf(_t: BladeTech): number {
    return curLen.startup + curLen.active + curLen.recovery;
  }

  function comboOrder(): readonly BladeTech[] {
    if (!item) return [];
    if (!manualStance) return THREE_HIT_ORDER;
    return S.bladeCombo.items.includes(item) ? S.bladeCombo.order[stance] : [];
  }

  /** いまの 段から 次の 段へ つなげるか（1・2 段目で、かまえの 順に 次が ある） */
  function chainable(): boolean {
    return phase !== 'idle' && phase !== 'switch' && !!tech && stage < 3 && comboOrder()[stage] !== undefined;
  }

  /** キャンセルできる F（C） */
  function cancelAt(): number {
    return curLen.startup + curLen.active + curFollow + 1;
  }

  /** 先行入力を 受け始める F */
  function windowStart(): number {
    if (phase === 'switch') return 1;
    if (!tech) return 1;
    const f = curLen;
    const total = totalOf(tech);
    if (f.recovery <= S.bladeBufferTicks) return f.startup + 1;
    return total - S.bladeBufferTicks + 1;
  }

  function resetIdle(): void {
    tech = null;
    phase = 'idle';
    frame = 0;
    switchFrom = null;
    shapeInfo = null;
    buffered = null;
    hitSet = new Set<number>();
    move = null;
    queued = false;
    stage = 1;
  }

  function cancelAll(): void {
    if (phase !== 'idle') emit({ type: 'cancel', tick: deps.tick() });
    resetIdle();
  }

  function startStance(): void {
    const from = stance;
    stance = NEXT_STANCE[stance];
    phase = 'switch';
    tech = null;
    frame = 1;
    switchFrom = from;
    emit({ type: 'stance', tick: deps.tick(), from, to: stance });
  }

  function startTech(ctx: BladeStepContext, st: BladeStep = 1): void {
    const order = comboOrder();
    tech = order[st - 1] ?? TECH_OF_STANCE[stance];
    stage = st;
    queued = !manualStance && order[st] !== undefined;
    buffered = null;
    const base = S.bladeTech[tech];
    curLen = st > 1 ? { startup: S.bladeCombo.stepStartup[tech], active: base.active, recovery: base.recovery } : { ...base };
    curFollow = S.bladeCombo.follow[tech] ?? 0;
    curCurve = (st === 2 ? S.bladeCombo.step2Advance[tech] : undefined) ?? S.bladeAdvance[tech];
    frame = 1;
    switchFrom = null;
    hitSet = new Set<number>();
    hitReported = false;
    wallStruck = false;
    shielded.clear();
    reach = bladeReachOf(S, item);
    const u = normDeg(ctx.attackDirDeg);
    const tiltDeg = tech === 'thrust' && ctx.attackTarget ? thrustTilt(ctx.body, ctx.attackTarget, S.thrustTiltMaxDeg) : 0;
    move = { dirDeg: u, origin: { ...ctx.position }, target: 0, moved: 0, tiltDeg };
    const ur = u * DEG;
    const tr = tiltDeg * DEG;
    aimDir = { x: Math.sin(ur) * Math.cos(tr), y: Math.sin(tr), z: -Math.cos(ur) * Math.cos(tr) };
    bodyStart.x = ctx.body.x;
    bodyStart.y = ctx.body.y;
    bodyStart.z = ctx.body.z;
    emit({ type: 'techStart', tick: deps.tick(), tech, step: stage });
    processFrame(ctx);
  }

  function phaseOfFrame(_t: BladeTech, f: number): BladeState['phase'] {
    const c = curLen;
    if (f <= c.startup) return 'startup';
    if (f <= c.startup + c.active) return 'active';
    return 'recovery';
  }

  /** frame が 決まった あとの 仕事（phase・当たり・ふみこみ） */
  function processFrame(ctx: BladeStepContext): void {
    if (!tech) return;
    phase = phaseOfFrame(tech, frame);
    shapeInfo = null;
    // わざの向き u（始めたステップで 固定）へ ふみこむ
    const yawR = (move ? move.dirDeg : ctx.attackDirDeg) * DEG;
    const fx = Math.sin(yawR);
    const fz = -Math.cos(yawR);
    if (move) {
      move.target = techAdvance(curCurve, PICTURE_PHASES[tech], curLen, frame);
      const want = move.target - move.moved; // かべで 止まった ぶんも 押しつづける（とおりぬけない）
      if (deps.lunge) {
        const got = deps.lunge(fx * want, fz * want);
        move.moved += got.x * fx + got.z * fz;
      } else move.moved = move.target;
    }
    if (phase !== 'active') return;
    const c = curLen;
    shapeInfo = makeShape(tech, ctx, fx, fz);
    const hits = strikeWall(tech, ctx) + evalHits(tech, ctx, fx, fz);
    if (hits > 0 && !hitReported) {
      hitReported = true;
      deps.onHit({ tech, count: hits });
    }
    if (hitSet.size === 0 && frame === c.startup + c.active) {
      emit({ type: 'techMiss', tick: deps.tick(), tech, step: stage });
    }
  }

  function makeShape(t: BladeTech, ctx: BladeStepContext, fx: number, fz: number): BladeShapeInfo {
    if (t === 'thrust') {
      const sh = S.bladeShape.thrust;
      return {
        kind: 'capsule',
        from: { ...bodyStart },
        to: { x: bodyStart.x + aimDir.x * reach, y: bodyStart.y + aimDir.y * reach, z: bodyStart.z + aimDir.z * reach },
        radius: sh.radius,
      };
    }
    const sh = t === 'kesa' ? S.bladeShape.kesa : S.bladeShape.kiriage;
    return {
      kind: 'fan',
      center: { ...ctx.position },
      forward: { x: fx, y: 0, z: fz },
      halfAngleDeg: sh.halfAngleDeg,
      rMin: sh.rMin,
      rMax: reach,
      yMin: ctx.position.y + sh.yMin,
      yMax: ctx.position.y + sh.yMax,
    };
  }

  /** B から 箱の 中心への 線が 固いブロックか 氷の 壁に さえぎられるか */
  function blocked(ctx: BladeStepContext, cx: number, cy: number, cz: number): boolean {
    if (wallBetween(deps.world, ctx.body, cx, cy, cz)) return true;
    const yw = deps.yokai();
    return yw.hasIceWall?.() !== false && iceWallBetween(yw, ctx.body, { x: cx, y: cy, z: cz }) !== null;
  }

  /**
   * YUKI-1 §4.5: とどく 所に 氷の 壁が あれば 1 振りで 1 回だけ たたく。たたいたら 1。
   * この 振りでは 壁の うしろの 妖怪に 当てない（たたいて われた あとも）
   */
  function strikeWall(t: BladeTech, ctx: BladeStepContext): number {
    if (wallStruck || !move) return 0;
    const yw = deps.yokai();
    if (yw.hasIceWall?.() === false) return 0;
    const id =
      t === 'thrust'
        ? (yw.iceWallRay?.(bodyStart, aimDir, reach)?.id ?? null)
        : iceWallInFan(yw, ctx.body, move.dirDeg, (t === 'kesa' ? S.bladeShape.kesa : S.bladeShape.kiriage).halfAngleDeg, reach);
    if (id === null) return 0;
    wallStruck = true;
    for (const y of yw.list()) {
      if (iceWallBetween(yw, ctx.body, { x: y.position.x, y: y.position.y + boxOf(y).h / 2, z: y.position.z }) !== null) shielded.add(y.id);
    }
    strikeIceWall(yw, id, item);
    return 1;
  }

  /** 扇形の 柱に 当たるか（箱は 円柱で 近づける） */
  function inFan(t: BladeTech, ctx: BladeStepContext, fx: number, fz: number, y: YokaiInfo): boolean {
    const sh = t === 'kesa' ? S.bladeShape.kesa : S.bladeShape.kiriage;
    const { r, h } = boxOf(y);
    const py = ctx.position.y;
    if (y.position.y + h < py + sh.yMin || y.position.y > py + sh.yMax) return false;
    const dx = y.position.x - ctx.position.x;
    const dz = y.position.z - ctx.position.z;
    const d = Math.hypot(dx, dz);
    // rMin 側は 自分の 体の ぶん。近い 妖怪は 当てる
    if (d > reach + r) return false;
    if (d <= r) return true;
    const cos = (dx * fx + dz * fz) / d;
    const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
    const tol = Math.asin(Math.min(1, r / d));
    return ang <= sh.halfAngleDeg * DEG + tol;
  }

  function applyHit(t: BladeTech, ctx: BladeStepContext, y: YokaiInfo): void {
    const base = item ? deps.weaponDamage(item) : 1;
    const dmg = techDamage(base, S.bladeDamageMul[t]);
    const [dist, up] = S.bladeKnock[t];
    hitSet.add(y.id);
    const dealt = deps.yokai().damage(y.id, dmg, { ...ctx.position }, { dist, up });
    const shown = typeof dealt === 'number' && dealt > 0 ? dealt : dmg; // よろけの 2 倍の あとの 数
    emit({
      type: 'techHit',
      tick: deps.tick(),
      tech: t,
      yokaiId: y.id,
      damage: shown,
      knock: dist,
      up,
      position: { ...y.position },
      step: stage,
    });
  }

  function evalHits(t: BladeTech, ctx: BladeStepContext, fx: number, fz: number): number {
    const yw = deps.yokai();
    const list = yw.list();
    let count = 0;
    if (t === 'thrust') {
      if (hitSet.size > 0) return 0; // 1 体 だけ
      let best: YokaiInfo | null = null;
      let bestD = Infinity;
      for (const y of list) {
        if (y.friend || y.state === 'dying' || y.state === 'leaving' || shielded.has(y.id)) continue;
        // WEAPON-4 §4.2: ＋マークの 線で 当てる近道は なくす（当たり判定の 箱が 絵の 半径より 広く R を こえて とどくため）。カプセルだけ
        const d = capsuleDist(bodyStart, aimDir, reach, S.bladeShape.thrust.radius, y);
        if (d < 0) continue;
        const { h } = boxOf(y);
        if (blocked(ctx, y.position.x, y.position.y + h / 2, y.position.z)) continue;
        if (d < bestD) {
          bestD = d;
          best = y;
        }
      }
      if (best) {
        applyHit(t, ctx, best);
        count = 1;
      }
      return count;
    }
    for (const y of list) {
      if (y.friend || y.state === 'dying' || y.state === 'leaving') continue;
      if (hitSet.has(y.id) || shielded.has(y.id)) continue;
      if (!inFan(t, ctx, fx, fz, y)) continue;
      const { h } = boxOf(y);
      if (blocked(ctx, y.position.x, y.position.y + h / 2, y.position.z)) continue;
      applyHit(t, ctx, y);
      count++;
    }
    return count;
  }

  function currentTotal(): number {
    if (phase === 'switch') return S.stanceSwitchTicks;
    return tech ? totalOf(tech) : 0;
  }

  const motionOut: PlayerMotionMod = { speedMul: 1, jumpLocked: false };

  return {
    state(): BladeState {
      let combo: BladeState['combo'] = null;
      if (tech && phase !== 'idle' && phase !== 'switch' && comboOrder().length > 0) {
        combo = chainable()
          ? { step: stage, queued, open: manualStance && frame > curLen.startup && frame <= totalOf(tech), cancelAt: cancelAt() }
          : { step: stage, queued: false, open: false, cancelAt: null };
      }
      const lengths = tech && phase !== 'idle' && phase !== 'switch' ? curLen : null;
      const sw = gnome.state();
      // よこなぎの 間は 向きの 固定（attackFaceDeg）に 使う move だけ 返す
      const gmove = sw.dirDeg !== null ? { dirDeg: sw.dirDeg, origin: { ...bodyStart }, target: 0, moved: 0, tiltDeg: 0 } : null;
      return { item, stance, tech, phase, frame, buffered, switchFrom, move: move ? { ...move, origin: { ...move.origin } } : gmove, lengths, combo };
    },
    setStance(s: BladeStance): void {
      manualStance = true;
      stance = s;
      if (phase === 'switch') {
        phase = 'idle';
        frame = 0;
        switchFrom = null;
      }
    },
    update(ctx: BladeStepContext): void {
      // LEGEND-4: ノームの斧は よこなぎ（刀の わざは おわらせて、持ちかえたら よこなぎも おわる）
      if (isGnomeAxe(ctx.item) && ctx.active) {
        if (item !== null) {
          cancelAll();
          item = null;
          stance = 'chudan';
        }
        gnome.update({ active: true, pressed: ctx.techPressed, held: ctx.techHeld, position: ctx.position, yawDeg: ctx.yawDeg });
        return;
      }
      gnome.reset();
      const isBlade = isBladeItem(ctx.item);
      if (!isBlade) {
        cancelAll();
        item = null;
        stance = 'chudan';
        return;
      }
      if (ctx.item !== item) {
        // 刀を えらんだ（べつの 刀に かえた）: 毎回 中段から
        cancelAll();
        item = ctx.item;
        stance = 'chudan';
      }
      if (!ctx.active) {
        cancelAll();
        return;
      }
      shapeInfo = null;

      // WEAPON-6: おぼえた つなぎを 出す（キャンセルできる F から）
      if (queued && chainable() && frame + 1 >= cancelAt()) {
        startTech(ctx, (stage + 1) as BladeStep);
        return;
      }

      // すすめる
      if (phase !== 'idle') {
        frame++;
        if (frame > currentTotal()) {
          tech = null;
          phase = 'idle';
          frame = 0;
          switchFrom = null;
          move = null;
          queued = false;
          stage = 1;
        }
      }

      // 先行入力
      if (phase !== 'idle') {
        if (frame >= windowStart()) {
          if (manualStance && ctx.stancePressed) buffered = 'stance';
          if (ctx.techPressed && (manualStance || !queued)) buffered = 'tech';
        }
        // WEAPON-6: つなぎの窓（当たりの はじめ〜わざの おわり）。おぼえて、C か 押した F ＋ 1 の おそい方で 次の段
        if (manualStance && ctx.techPressed && chainable() && frame > curLen.startup) queued = true;
        if (phase === 'active' || phase === 'startup' || phase === 'recovery') processFrame(ctx);
        return;
      }

      // idle: 出す
      let next: 'tech' | 'stance' | null = buffered;
      if (manualStance && ctx.stancePressed) next = 'stance';
      if (ctx.techPressed) next = 'tech';
      if (!next && ctx.techHeld) next = 'tech';
      buffered = null;
      if (next === 'stance') startStance();
      else if (next === 'tech') startTech(ctx);
    },
    shape(): BladeShapeInfo | null {
      return phase === 'active' ? shapeInfo : null;
    },
    sweep: () => gnome.state(),
    motion(): PlayerMotionMod {
      if (gnome.state().phase !== 'idle') return gnome.motion();
      motionOut.speedMul = 1;
      motionOut.jumpLocked = false;
      if (phase === 'idle' || phase === 'switch' || !tech) return motionOut;
      // CHAR-2: わざの あいだは ジャンプできない。歩く倍率は 設定（初期値は 4 つとも 0）
      const m = S.bladeMoveMul;
      motionOut.jumpLocked = true;
      if (tech === 'thrust') motionOut.speedMul = m.thrust;
      else if (tech === 'kiriage') motionOut.speedMul = m.kiriage;
      else motionOut.speedMul = phase === 'recovery' ? m.kesaRecovery : m.kesaStartupActive;
      return motionOut;
    },
    dropBuffer(): void {
      buffered = null;
      queued = false;
    },
    busyNext(parryPress = false): { busy: boolean; accepts: boolean } {
      if (phase === 'idle') return { busy: false, accepts: false };
      const f = frame + 1;
      if (f > currentTotal()) return { busy: false, accepts: false };
      // WEAPON-6: つなぎの窓では パリィも 押せる。始まるのは C か 押した F ＋ 1 の おそい方
      if (chainable() && f > curLen.startup) return { busy: parryPress || f < cancelAt(), accepts: manualStance || parryPress };
      return { busy: true, accepts: f >= windowStart() };
    },
    yieldToParry(): void {
      if (phase !== 'idle' && phase !== 'switch') resetIdle();
    },
    nextStart(held = item): { tech: BladeTech; step: BladeStep } {
      if (held !== item) return { tech: 'thrust', step: 1 };
      let st: BladeStep = 1;
      if (chainable() && (queued || (manualStance && frame < totalOf(tech!) && frame + 1 > curLen.startup))) st = (stage + 1) as BladeStep;
      const t = comboOrder()[st - 1] ?? TECH_OF_STANCE[stance];
      return { tech: t, step: st };
    },
    drainEvents(): BladeEvent[] {
      const out = drainQ;
      drainQ = [];
      return out;
    },
    peekEvents(): BladeEvent[] {
      return peekQ.slice();
    },
  };
}
