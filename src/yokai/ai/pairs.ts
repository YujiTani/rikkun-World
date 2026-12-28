/**
 * 雪の 2 人の ペア（YUKI-1 §4.3）の 係: つなぐ・たおされた・のこされた（ひるんで 早くなる）・2 人目を たおした 知らせ。
 * 相手が たおされた ときだけ。遠くで 消えた・朝で 帰った ときは 何も しない。
 */
import type { Ent, YokaiField } from './entity';
import type { IceWalls } from './iceWall';
import type { YokaiMoves } from './moves';
import type { YokaiManagerOptions } from './managerTypes';
import type { YokaiReeler } from './reeler';
import { YUKI_TUNING as Y } from './yukiTuning';

interface PairDeps {
  f: YokaiField;
  walls: Pick<IceWalls, 'melt'>;
  reeler: Pick<YokaiReeler, 'cancel'>;
  moves: Pick<YokaiMoves, 'coolAfter'>;
  /** onPairDefeat を 呼ぶときに 読む */
  opts: Pick<YokaiManagerOptions, 'onPairDefeat'>;
}

export class YokaiPairs {
  constructor(private readonly d: PairDeps) {}

  link(a: Ent, b: Ent): void {
    a.mate = b;
    b.mate = a;
  }

  /** たおされた（YokaiDefeat が 呼ぶ）。壁は とける。2 人目なら 知らせる */
  felled(e: Ent): void {
    e.felled = true;
    this.d.walls.melt(e.id);
    const m = e.mate;
    if (!m?.felled) return;
    const hit1 = e.hit1 || m.hit1;
    const hit2 = e.hit2 || m.hit2;
    if ((e.hit1 || e.hit2) && (m.hit1 || m.hit2)) this.d.opts.onPairDefeat?.({ hit1, hit2 });
  }

  /** ステップの はじめ: 相手が たおされた 子は 1 回だけ ひるむ（同じ ステップで 2 人 たおれた ときは 何も 起きない） */
  tick(): void {
    for (const e of this.d.f.ents) {
      if (e.widow || e.felled || !e.mate?.felled || e.state === 'leaving' || e.remove) continue;
      e.widow = true;
      this.d.reeler.cancel(e);
      e.daze = Y.widowDazeSteps;
      e.cool = this.d.moves.coolAfter(e) ?? e.cool;
    }
  }

  /** ひるみの 1 ステップ（ふらふら。歩かない・向きを かえない・攻撃しない。2 倍の ダメージは つかない） */
  dazeStep(e: Ent): void {
    e.daze--;
    e.model.staggerTilt = Math.sin(e.daze * 0.32) * 0.2;
    e.model.staggerTwist = Math.sin(e.daze * 0.21 + 1) * 0.3;
  }
}
