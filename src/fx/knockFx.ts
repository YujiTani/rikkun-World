import * as THREE from 'three';
import type { KnockPhase } from '../combat/knockdown';
import { COMBAT_DEFAULTS } from '../combat/config';
import { StarFx } from '../yokai/models/nopperaFx';
import { playCombat } from './combatSounds';
import type { SoundFx } from './sound';

/**
 * ふっとばし（NOPPERA-1 §4.10）の 見た目と 音（プレイヤー 1 人に 1 つ）: 今の キャラの 絵を 回して 飛ばす・寝かせる・起こす、
 * ダウン中の 頭の 上の 星、「ぽーん」「ぽてん」（今ある 音）。新しい 絵は 作らない。
 */
export interface KnockPose {
  /** 画面の 中で 絵を 回す 角度（ラジアン） */
  roll: number;
  /** 寝かせる 度合い 0〜1（1 = 絵の まん中が 地面の 近く） */
  lie: number;
  /** 足す 高さ（ブロック。起きる ときの ぴょこん） */
  lift: number;
}

const LYING = Math.PI / 2;
/** 起き上がりの うち 体を 起こす 割合（のこりは ぴょこん） */
const RISE = 0.7;
/** ぴょこんの 高さ（ブロック） */
const HOP = 0.22;
/** 星の 高さ（足もとから。ブロック） */
const STAR_Y = 0.9;

const smooth = (v: number): number => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};

/** 区間と のこりステップから 絵の 形。reduced（動きを 減らす）では 回らず、かたむいた まま 飛ぶ */
export function knockPose(phase: KnockPhase, left: number, reduced: boolean, out: KnockPose): KnockPose | null {
  const c = COMBAT_DEFAULTS;
  out.lift = 0;
  switch (phase) {
    case 'none':
      return null;
    case 'fly': {
      const k = 1 - left / c.knockFlyTicks;
      out.roll = reduced ? LYING / 2 : (Math.PI * 2 + LYING) * k;
      out.lie = smooth((k - 0.7) / 0.3);
      return out;
    }
    case 'fall':
      out.roll = reduced ? LYING / 2 : LYING;
      out.lie = 1; // fly の おわりと down に つなげる（寝た まま 落ちる）
      return out;
    case 'down':
      out.roll = LYING;
      out.lie = 1;
      return out;
    case 'getup': {
      const k = 1 - left / c.knockGetupTicks;
      const up = smooth(k / RISE);
      out.roll = LYING * (1 - up);
      out.lie = 1 - up;
      if (k > RISE && !reduced) out.lift = HOP * Math.sin((Math.PI * (k - RISE)) / (1 - RISE));
      return out;
    }
    default: {
      const unreachable: never = phase;
      throw new Error(`knockPose: 知らない 区間 ${String(unreachable)}`);
    }
  }
}

export class KnockFx {
  private readonly stars = new StarFx();
  private readonly at = new THREE.Vector3();
  private readonly pose: KnockPose = { roll: 0, lie: 0, lift: 0 };
  private last: KnockPhase = 'none';
  private t = 0;

  constructor(
    scene: THREE.Object3D,
    private readonly sound: Pick<SoundFx, 'playTones'>,
    private readonly reduced: () => boolean,
  ) {
    scene.add(this.stars.group);
  }

  /** 毎ステップ。絵の 形を 返す（ふっとんで いなければ null）。yawDeg = その人の カメラの 向き（星の 板を そちらへ 向ける） */
  step(state: { phase: KnockPhase; left: number }, position: { x: number; y: number; z: number }, yawDeg: number): KnockPose | null {
    const { phase } = state;
    if (phase !== this.last) {
      if (phase === 'fly') playCombat(this.sound, 'spawn'); // ぽーん
      if (phase === 'down') playCombat(this.sound, 'dropCommon'); // ぽてん
      this.last = phase;
    }
    this.t += 1 / 60;
    this.at.set(position.x, position.y + STAR_Y, position.z);
    this.stars.update(phase === 'down' ? 1 : 0, this.t, this.at);
    this.stars.group.rotation.y = (-yawDeg * Math.PI) / 180;
    return knockPose(phase, state.left, this.reduced(), this.pose);
  }

  /** 2P が 抜けた とき: 星を 消して、区間の おぼえを もどす */
  reset(): void {
    this.last = 'none';
    this.stars.update(0, this.t, this.at);
  }

  dispose(): void {
    this.stars.group.removeFromParent();
    this.stars.dispose();
  }
}
