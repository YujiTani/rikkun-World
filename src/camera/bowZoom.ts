/**
 * KIDCTRL-1（#507）段 D1: 弓の 視点の 寄り・もどり。固定ステップごとに step を 1 回。1P（CameraRig）と 2P（duo.ts）で 同じ 部品を 人ごとに 持つ。
 */
export const BOW_ZOOM = {
  /** 肩ごし → 目まで（単位: ステップ = 1/60 秒） */
  inSteps: 18,
  /** はなしてから もどり はじめるまで（単位: ステップ） */
  holdSteps: 9,
  /** 目 → 肩ごしまで（単位: ステップ） */
  outSteps: 24,
} as const;

/** 進み z が 端に 着いたと みなす 差（小数の 足し算の 誤差） */
const EPS = 1e-9;

export class BowZoom {
  /** 進み（0 = 肩ごし、1 = 目）。一定の 速さで 動く */
  private z = 0;
  private wait = 0;

  /** なめらかに した 進み（0〜1） */
  get ease(): number {
    return this.z * this.z * (3 - 2 * this.z);
  }

  /** drawn: 一人称に したい（設定 ON で 弓を 引いて いる）。返り値は ease */
  step(drawn: boolean): number {
    if (drawn) {
      this.wait = BOW_ZOOM.holdSteps;
      this.z = Math.min(1, this.z + 1 / BOW_ZOOM.inSteps);
      if (this.z > 1 - EPS) this.z = 1;
    } else if (this.wait > 0) this.wait--;
    else {
      this.z = Math.max(0, this.z - 1 / BOW_ZOOM.outSteps);
      if (this.z < EPS) this.z = 0;
    }
    return this.ease;
  }

  reset(): void {
    this.z = 0;
    this.wait = 0;
  }
}
