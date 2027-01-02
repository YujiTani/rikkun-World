import type { ChillEffect, KnockSpec, PlayerCombat } from '../../contracts';
import { YOKAI_DEFS } from '../../content/yokai/registry';
import { KIND_TRAITS, isMover } from '../traits';
import { boxesOf, localOverlap, playerBox } from './body';
import { AI_CONST, type YokaiConfig } from './config';
import { dashOf, markDashHit } from './dash';
import type { Ent, YokaiField } from './entity';
import type { YokaiEvents } from './events';
import { aabbOverlap, obbBounds, toWorldXZ, type Aabb, type OBox } from './geometry';
import type { YokaiFireballs } from './fireballs';
import type { YokaiMoves, YokaiStrikeName } from './moves';
import type { YokaiManagerOptions } from './managerTypes';
import { askParry } from './parry';
import type { YokaiReeler } from './reeler';
import { aim, aimAt } from './target';
import type { YokaiStone } from './stone';
import { strikeResult, strikesAfterStep } from './strikes';

/** 丸い 体の ふちの 上（ちょうど）は ふれて いない ことに する ための ゆとり（ブロック） */
const TOUCH_EPS = 1e-6;

const tmp = { x: 0, z: 0 };
const tmpBox: Aabb = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
const tmpBox2: Aabb = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };

interface ContactDeps {
  f: YokaiField;
  combat: Pick<PlayerCombat, 'damage' | 'dead'>;
  config: Pick<YokaiConfig, 'contactDamage'>;
  events: Pick<YokaiEvents, 'emit' | 'tick' | 'cues'>;
  /** parry を 呼ぶときに 読む */
  opts: Pick<YokaiManagerOptions, 'parry'>;
  reeler: Pick<YokaiReeler, 'applyStagger'>;
  stone: Pick<YokaiStone, 'crush'>;
  fireballs: Pick<YokaiFireballs, 'take' | 'throwSnow'>;
  moves: Pick<YokaiMoves, 'onHit' | 'attackOf'>;
}

/**
 * 攻撃と当たりの係: 妖怪の体にふれたダメージ、攻撃の当たり（パリィ・つぶす・火の玉を出す）。
 */
export class YokaiContact {
  private readonly boxList: OBox[] = [];

  constructor(private readonly d: ContactDeps) {}

  /** 妖怪の体（当たりの箱）にふれたら ダメージ。むてきのあいだは combat 側で はじかれる */
  contactTick(): void {
    const { f, combat, config, events } = this.d;
    strikesAfterStep(f.ents);
    for (const e of f.ents) if (e.state === 'attack' && !e.stag) this.dashTick(e);
    aim(f, 1);
    const dmg = config.contactDamage;
    if (!(dmg > 0)) return;
    // 1 ステップに 1 人あたり 1 回まで（ねらっている 相手の 箱で 見る）
    let done1 = false;
    let done2 = false;
    for (const e of f.ents) {
      if (e.target === 2 ? done2 : done1) continue;
      if (KIND_TRAITS[e.kind].swims) continue; // およぐ 妖怪は 体当たりしない（ぺちんだけ）
      if (!(KIND_TRAITS[e.kind].contactMul > 0)) continue; // 体当たりの ない 妖怪（いったんもめん）
      if (f.steps < e.graceUntil) continue; // やかたの 二つ名は あらわれて しばらく 当たらない（MINE-1F）
      if (e.state === 'dying' || e.state === 'leaving' || e.state === 'appear' || e.state === 'attack' || e.stag) continue; // 攻撃中は攻撃のダメージだけ。よろけ中は 体当たりしない
      aimAt(f, e);
      if (combat.dead()) continue;
      const pb = playerBox(f, tmpBox);
      // YUKI-1 §4.4: 雪の 2 人の 体に ふれるのは 丸い 体（半径 ＋ 体の 半分。雪じじい 0.9・雪女 0.65）。箱の かどでは ふれない
      if (isMover(e.kind) && Math.hypot(f.px - e.x, f.pz - e.z) >= e.dims.radius + AI_CONST.playerWidth / 2 - TOUCH_EPS) continue;
      for (const b of boxesOf(e, this.boxList)) {
        if (aabbOverlap(obbBounds(b, e.x, e.y, e.z, e.yaw, tmpBox2), pb) && localOverlap(f, e, b)) {
          if (combat.damage(dmg * KIND_TRAITS[e.kind].contactMul, e.kind, { x: e.x, y: e.y, z: e.z })) {
            events.cues.hurt.push(e.id);
            if (f.who === 2) done2 = true;
            else done1 = true;
          }
          break;
        }
      }
    }
    aim(f, 1);
  }

  /** 攻撃の model が「当たりを見る」瞬間（ちょうちんは 火の玉を 出す） */
  onModelHit(e: Ent, box: { cx: number; cy: number; cz: number; w: number; h: number; d: number }): void {
    const { events } = this.d;
    toWorldXZ(box.cx * e.bodyScale, box.cz * e.bodyScale, e.yaw, tmp);
    const wpos = { x: e.x + tmp.x, y: e.y + box.cy * e.bodyScale, z: e.z + tmp.z };
    if (YOKAI_DEFS[e.kind].basis.projectile) {
      this.d.fireballs.take(e);
      events.emit({ type: 'attackHit', tick: events.tick(), id: e.id, kind: e.kind, hitPlayer: false, position: wpos });
      events.emit({ type: 'fireball', tick: events.tick(), id: e.id, position: wpos });
      return;
    }
    const move = this.d.moves.onHit(e);
    if (move === 'done') return; // 氷の 壁（攻撃では ない）
    if (move === 'throw') {
      const at = this.d.fireballs.throwSnow(e);
      events.emit({ type: 'attackHit', tick: events.tick(), id: e.id, kind: e.kind, hitPlayer: false, position: at });
      events.emit({ type: 'fireball', tick: events.tick(), id: e.id, position: at, shot: 'snow' });
      return;
    }
    if (dashOf(e.kind)) return; // ダッシュの 当たりは 毎ステップ dashTick が 見る
    // 箱をワールドでの外わくにして、プレイヤーの体の箱と重なるか
    const bs = e.bodyScale;
    const ob: OBox = { cx: box.cx * bs, cy: box.cy * bs, cz: box.cz * bs, hx: (box.w / 2) * bs, hy: (box.h / 2) * bs, hz: (box.d / 2) * bs };
    const boxHit = this.overlaps(e, ob);
    const s = strikeResult(e, this.d.f, boxHit); // わざの 表（strikes）
    if (s) this.strike(e, wpos, s.hit, s.knock, s.attack);
    else this.strike(e, wpos, boxHit, undefined, move);
  }

  /**
   * ダッシュ中（NOPPERA-1 かぜきり）: 妖怪の 向きで 見た プレイヤーの 中心が 左右・前後の 内なら 当たり。体の 半分や ゆとりは 足さない。
   * 1 回の ダッシュで 当たりを 見るのは 1 回。当てたら のこりの 連続は 出ない（むてきで 受けなければ よけたのと 同じ）
   */
  private dashTick(e: Ent): void {
    const s = dashOf(e.kind);
    const d = e.dash;
    if (!s || !d || d.part !== 'dash' || d.struck) return;
    const { f } = this.d;
    aimAt(f, e);
    const bs = e.bodyScale;
    const h = YOKAI_DEFS[e.kind].circle!.hitBox.height * bs;
    const fx = Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const dx = f.px - e.x;
    const dz = f.pz - e.z;
    const hit =
      Math.abs(dx * fx + dz * fz) < s.halfDepth && Math.abs(dz * fx - dx * fz) < s.halfWidth && f.py < e.y + h && f.py + AI_CONST.playerHeight > e.y;
    if (!hit && d.step < s.dashSteps) return;
    d.struck = hit;
    this.strike(e, { x: e.x, y: e.y + h / 2, z: e.z }, hit, { dir: { x: fx, z: fz }, distance: s.knockbackDistance });
  }

  /** 箱を ワールドでの 外わくに して、ねらって いる プレイヤーの 体の 箱と 重なるか（当たりの ゆとり つき） */
  private overlaps(e: Ent, ob: OBox): boolean {
    const { f } = this.d;
    const padXZ = AI_CONST.attackPad;
    const padY = AI_CONST.attackPadY;
    return aabbOverlap(obbBounds(ob, e.x, e.y, e.z, e.yaw, tmpBox), playerBox(f, tmpBox2, padXZ, padY)) && localOverlap(f, e, ob, padXZ, padY);
  }

  /** YUKI-1: 氷の わざが ねらって いる 人に 当たった。パリィは 防ぐだけ（成功 = なにも つかない・よろけない）。おしいは 半分で おそい・こおるは つく */
  iceStrike(e: Ent, move: YokaiStrikeName, effect?: ChillEffect): void {
    const { f, combat, events } = this.d;
    if (combat.dead()) return;
    const at = { x: e.x, y: e.y, z: e.z };
    let dmg = this.d.moves.attackOf(e, move);
    const v = askParry(this.d.opts.parry, f, 'attack', e.id, at, dmg);
    if (v?.result === 'success') return;
    if (v?.result === 'early') dmg = v.amount;
    events.emit({ type: 'attackHit', tick: events.tick(), id: e.id, kind: e.kind, hitPlayer: true, position: at });
    if (combat.damage(dmg, e.kind, at, 'normal', undefined, effect)) events.cues.hurt.push(e.id);
  }

  /** 当たりを 見た あと: パリィ・つぶす・出来事・ダメージ */
  private strike(e: Ent, wpos: { x: number; y: number; z: number }, hit: boolean, knock?: KnockSpec, attack = e.attack): void {
    const { f, combat, events } = this.d;
    // WEAPON-5: パリィに 聞く（ろくろくびは 首の頭への 向き、ほかは 妖怪の足もとへの 向き）
    let dmg = attack;
    if (hit) {
      const v = askParry(this.d.opts.parry, f, 'attack', e.id, KIND_TRAITS[e.kind].longNeck ? wpos : { x: e.x, y: e.y, z: e.z }, attack);
      if (v?.result === 'success') {
        // 受けた: 攻撃は 取り消し（ダメージ 0・押されない・こわさない・attackHit なし）
        this.d.reeler.applyStagger(e.id, 'parry', f.who);
        return;
      }
      if (v?.result === 'early') {
        dmg = v.amount;
        knock = undefined; // おしい パリィは ふっとばない
      }
    }
    if (KIND_TRAITS[e.kind].crushesBlocks) this.d.stone.crush(e);
    events.emit({ type: 'attackHit', tick: events.tick(), id: e.id, kind: e.kind, hitPlayer: hit, position: wpos });
    if (hit && combat.damage(dmg, e.kind, { x: e.x, y: e.y, z: e.z }, 'normal', knock)) {
      events.cues.hurt.push(e.id);
      markDashHit(e.kind, e.dash);
    }
  }
}
