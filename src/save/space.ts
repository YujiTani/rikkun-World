// WORLD-1 §4.6: 保存場所の 空き容量。

/** 空き（使える量 − 使った量）が これより 少ないと「少ない」（バイト） */
export const SPACE_LOW_BYTES = 50 * 1024 * 1024;

export interface Estimate {
  quota?: number;
  usage?: number;
}

/** null = ブラウザが 答えない・数が おかしい */
export function isLowSpace(e: Estimate | null | undefined): boolean | null {
  const { quota, usage } = e ?? {};
  if (quota === undefined || usage === undefined || !Number.isFinite(quota) || !Number.isFinite(usage) || quota < 0 || usage < 0) return null;
  return quota - usage < SPACE_LOW_BYTES;
}

export function createSpaceWatch(estimate: () => Promise<Estimate>) {
  let low = false;
  let fake: number | null = null;
  async function check(): Promise<void> {
    try {
      const r = isLowSpace(fake === null ? await estimate() : { quota: fake, usage: 0 });
      if (r !== null) low = r;
    } catch {
      /* 答えなし: 何も しない */
    }
  }
  return {
    check,
    low: (): boolean => low,
    /** テスト用: 空きの 答えを 差しかえて すぐ 調べる（null = もどす） */
    override(bytes: number | null): Promise<void> {
      fake = bytes;
      if (bytes === null) low = false;
      return check();
    },
  };
}
