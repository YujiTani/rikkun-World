// WORLD-1 §2.5: 保存の お知らせを いつ 出すか（DOM なし）。

/** 遊びの 画面で 出して いる 時間（ステップ = 20 秒） */
export const NOTICE_PLAY_TICKS = 20 * 60;

export type NoticeKind = 'fail' | 'space';

export class SaveNoticeModel {
  private failed = false;
  private lowSpace = false;
  /** 遊びの 画面で 出す のこり。ない = まだ 出して いない（ページを 開いて いる 間、種類ごとに 1 回） */
  private readonly left: Partial<Record<NoticeKind, number>> = {};
  private readonly heard = new Set<NoticeKind>();
  private playing = false;

  constructor(private readonly sound: () => void) {}

  setFailed(on: boolean): void {
    this.failed = on;
  }

  setLowSpace(on: boolean): void {
    this.lowSpace = on;
  }

  private kind(): NoticeKind | null {
    return this.failed ? 'fail' : this.lowSpace ? 'space' : null; // 重なったら「保存できない」だけ
  }

  /** 今 出す 物。guide = 案内画面（なおるまで 出したまま） */
  view(guide: boolean): NoticeKind | null {
    const k = this.kind();
    this.playing = !guide;
    if (k === null) return null;
    if (!this.heard.has(k)) {
      this.heard.add(k);
      this.sound();
    }
    if (guide) return k;
    return (this.left[k] ??= NOTICE_PLAY_TICKS) > 0 ? k : null;
  }

  /** 遊びの 1 ステップ */
  step(): void {
    const k = this.kind();
    const left = k === null ? undefined : this.left[k];
    if (this.playing && k !== null && left !== undefined && left > 0) this.left[k] = left - 1;
  }
}
