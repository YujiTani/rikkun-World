// 2 人で あそぶ: テストの 窓口 `__rikkun.duo` の 2P の あそびの 分（duoPlay.ts から 分けた。中身は 同じ）。
import type * as THREE from 'three';
import type { Inventory } from '../../contracts';
import type { PlayerController } from '../../player/PlayerController';
import { sampleStacks } from '../../duo/sample';
import { ALL_RECIPES } from '../../craft/recipes';
import { ITEM_TYPES } from '../../inventory/items';
import { pickLegend } from '../../duo/rules';
import { kiteInfo, seatInfo } from '../../duo/p2Gadgets';
import { shoulderAimDeg } from '../../duo/shoulderAim';
import type { DuoPlayHook } from '../../duo/types';
import type { ThunderHook } from '../../fx/thunderFx';
import type { BladeSystem } from '../../contracts';
import type { DigSystemImpl } from '../../dig/DigSystem';
import type { DigFx } from '../../fx/DigFx';
import type { P2Life } from '../../duo/p2Life';
import type { DuoFarm } from './duoFarm';
import type { DuoAnimals } from './duoAnimals';
import type { DuoGadgets } from './duoGadgets';
import type { DuoLegend } from './duoLegend';
import type { WiredLoop } from './save';

const DEG = Math.PI / 180;

/** 窓口が 読む 2P の 一式の 分 */
interface DuoPlayHookLive {
  blade: Pick<BladeSystem, 'state'>;
  dig: DigSystemImpl;
  fx: DigFx;
  life: P2Life;
  farm: DuoFarm;
  animals: DuoAnimals;
  gadgets: DuoGadgets;
  legend: DuoLegend;
}

interface DuoPlayHookDeps {
  deps: WiredLoop;
  ctl2: () => PlayerController;
  lookBy: (deg: number) => void;
  aimHint: DuoPlayHook['actionHint'];
  dev: boolean;
  live: () => DuoPlayHookLive | null;
}

export function createDuoPlayHook(d: DuoPlayHookDeps): DuoPlayHook {
  const { deps } = d;
  const { shared, game, controller, combat: combat1, animals, coopMenu: coopMenu1, dig: dig1 } = deps;
  const p2 = shared.p2;
  const dev = d.dev;
  let thunder1: ThunderHook | null = null;
  const thunder1Hook = (): ThunderHook => (thunder1 ??= deps.thunderFx.hook(game));

  const invOf = (who: 1 | 2): Inventory | null => (who === 1 ? deps.inventory : d.live() ? p2.inventory : null);
  const ctlOf = (who: 1 | 2): PlayerController | null => (who === 1 ? controller : d.live() ? d.ctl2() : null);

  const hook: DuoPlayHook = {
    blade2: () => d.live()?.blade.state() ?? null,
    aimAt(who, cell) {
      const ctl = ctlOf(who);
      if (!dev || !ctl) return;
      if (who === 1) {
        // 1P の ねらいの 線は 肩の 点 S から 出る（目から 向けると 右へ ずれて 外れる）ので、S から まとの 中心を 通る 向きに する
        ctl.set(shoulderAimDeg(deps.rig.getInfo().pivot, cell));
        return;
      }
      const p = ctl.state.position;
      const dx = cell.x + 0.5 - p.x;
      const dy = cell.y + 0.5 - (p.y + ctl.settings.eyeHeight);
      const dz = cell.z + 0.5 - p.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const yaw = Math.atan2(dx, -dz) / DEG;
      // 2P の 向き（yaw）は 毎ステップ 2P の カメラから もどされる ので、カメラも 同じ だけ 回す（ctl.set だけだと 次の ステップで 消える）
      if (who === 2) d.lookBy((((yaw - ctl.state.yawDeg + 180) % 360) + 360) % 360 - 180);
      ctl.set({ yawDeg: yaw, pitchDeg: Math.asin(dy / len) / DEG });
    },
    target(who) {
      const t = who === 1 ? dig1.target() : (d.live()?.dig.target() ?? null);
      return t ? { block: { ...t.block }, place: { ...t.place }, id: t.id } : null;
    },
    frame(who) {
      const fx = who === 1 ? shared.fx : d.live()?.fx;
      if (!fx) return { visible: false, color: '' };
      const mat = fx.outline.mesh.material as THREE.MeshBasicMaterial;
      return { visible: fx.outline.mesh.visible, color: `#${mat.color.getHexString()}` };
    },
    give(who, item, count, slot = 0) {
      const inv = invOf(who);
      if (!dev || !inv) return;
      inv.setSlot(slot, { item, count });
      inv.select(slot);
    },
    sample(who) {
      const inv = invOf(who);
      if (!dev || !inv) return;
      inv.clear();
      sampleStacks(ITEM_TYPES, ALL_RECIPES, inv.size).forEach((s, i) => inv.setSlot(i, s));
      inv.select(0);
    },
    // COOP-1 5f-2（§12.0）: その人の ホットバーの 選びを slot（0 はじまり）に する（2P の えらんだ 名前を UI 検査で 出す ため）
    select(who, slot) {
      const inv = invOf(who);
      if (!dev || !inv) return;
      inv.select(slot);
    },
    count: (who, item) => invOf(who)?.count(item) ?? 0,
    armor: (who) => (who === 1 ? deps.armor.snapshot() : d.live() ? p2.armor.snapshot() : null),
    equip(who, head, body, arms = null, legs = null) {
      if (!dev) return;
      if (who === 1) deps.armor.set(head, body, arms, legs);
      else if (d.live()) p2.armor.set(head, body, arms, legs);
    },
    // COOP-1 5f-1（§12.0・AC174）: その人の 半分に 出ている ヒント。1P は 今の `#action-hint` の 中身 ＋ pad。2P が いなければ who 2 は null
    actionHint: (who) => d.aimHint(who),
    hearts(who) {
      if (who === 1) return { hp: combat1.hp(), maxHp: combat1.maxHp(), down: combat1.dead() };
      const l = d.live();
      return l ? { hp: l.life.hp, maxHp: l.life.maxHp, down: l.life.down } : { hp: 0, maxHp: 0, down: false };
    },
    level: (who) => (who === 1 ? deps.level.get() : d.live() ? p2.levels.get() : null),
    setLevel(who, level, xp = 0) {
      if (!dev) return;
      (who === 1 ? deps.level : p2.levels).set(level, xp);
    },
    addXp(who, amount) {
      if (!dev) return;
      (who === 1 ? deps.level : p2.levels).addXp(amount);
    },
    hurt(who, amount) {
      if (!dev) return;
      if (who === 1) {
        // by なしの debugDamage は playerHit を 出さない ので、1P の ふちは ここで 光らせる（2P の life.damage と 同じ 見え方）
        combat1.debugDamage(amount);
        deps.combatUi.edge.flash();
      } else d.live()?.life.damage(amount, { type: 'yokai' });
    },
    legend: (who) => shared.legendFor(who)?.state() ?? null, // 4d-2（§12.0）: その人の わざ（legend.state() と 同じ 形）。下は 雷の 絵の 窓口
    // COOP-1 5a（§12.0）: その人の 半分の 畑の 合図・しるしの 中身（1P は 今の チップと farm.hud()。2P が いなければ who 2 は null）
    farmHint: (who) => (who === 1 ? deps.farmHint.model.current() : (d.live()?.farm.hintKind() ?? null)),
    farmAim: (who) => {
      if (who === 2) return shared.p2FarmAim();
      const t = dig1.target();
      return t ? deps.farm.aim(t.block.x, t.block.y, t.block.z) : null;
    },
    // COOP-1 5e（§12.0）: その人の すわって いる 物・たこ（1P は 今の seat・kite と 同じ 中身。2P が いなければ who 2 は null）
    seat: (who) => seatInfo(who === 1 ? deps.seat : (d.live()?.gadgets.seat ?? null)),
    kite: (who) => kiteInfo(who === 1 ? deps.gadgets.kite : (d.live()?.gadgets.kite ?? null)),
    thunder: (who) => pickLegend(who, d.live() !== null, thunder1Hook(), d.live()?.legend.thunderHook() ?? null),
    // COOP-1 5c（§12.0）: だっこ・とりごやの メニュー（1P は 今の 物。2P が いなければ who 2 は null）
    carrying: (who) => (who === 1 || d.live() ? animals.carrying(who) : null),
    coopMenu: (who) => (who === 1 ? coopMenu1.model.info() : (d.live()?.animals.menuInfo() ?? null)),
    coopMenuPress(who, button, id) {
      if (!dev) return;
      if (who === 1) coopMenu1.press(button, id);
      else d.live()?.animals.menuPress(button, id);
    },
  };
  return hook;
}
