// WORLD-1 §4.5: サムネイルを 撮る 時と 撮りかた。

/** 世界を 開いて 1 枚目まで（ステップ = 遊んだ 時間 30 秒） */
const FIRST_TICKS = 30 * 60;
/** 2 枚目からの 間（ステップ = 5 分） */
const EVERY_TICKS = 5 * 60 * 60;
/** 絵の 大きさ（ドット） */
const WIDTH = 320;
const HEIGHT = 180;
const JPEG_QUALITY = 0.7;

export class ThumbSchedule {
  private ticks = 0;
  private next = FIRST_TICKS;
  step(): void {
    this.ticks++;
  }
  due(): boolean {
    return this.ticks >= this.next;
  }
  /** 撮った（失敗でも 次は 5 分後） */
  taken(): void {
    this.next += EVERY_TICKS;
  }
}

export interface ThumbTakerDeps {
  schedule: ThumbSchedule;
  /** 遊びの 画面か（もちもの・お店などが 開いて いない） */
  ready: () => boolean;
  /** 保存を 使って いるか */
  on: () => boolean;
  /** 描いた 直後の 同じ コマで よぶ。呼ばれた その場で 絵を 縮めて 写す */
  grab: () => Promise<Blob | null>;
  write: (blob: Blob) => Promise<boolean>;
}

export function createThumbTaker(d: ThumbTakerDeps) {
  const take = async (): Promise<boolean> => {
    try {
      const blob = await d.grab(); // grab は 最初の await より 前に 写す
      return blob !== null && (await d.write(blob));
    } catch {
      return false; // 前の 絵の まま
    }
  };
  return {
    step: (): void => d.schedule.step(),
    /** 世界を 描いた 直後に 毎回。撮る 時で なければ 何も しない */
    afterRender(): void {
      if (!d.schedule.due() || !d.ready() || !d.on()) return;
      d.schedule.taken();
      void take();
    },
    take,
  };
}

/** 元の 絵の まん中を、行き先と 同じ 比で 切る 四角 */
export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(srcW / dstW, srcH / dstH);
  const w = dstW * scale;
  const h = dstH * scale;
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

/** 世界の キャンバスを 320×180 の JPEG に する 係（縮める 先の キャンバスは 使いまわす） */
export function createCanvasGrabber(source: () => HTMLCanvasElement): () => Promise<Blob | null> {
  let small: HTMLCanvasElement | null = null;
  return () => {
    const src = source();
    small ??= Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
    const g = small.getContext('2d');
    if (!g || src.width === 0 || src.height === 0) return Promise.resolve(null);
    const r = coverRect(src.width, src.height, WIDTH, HEIGHT);
    g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, WIDTH, HEIGHT);
    const out = small;
    return new Promise((ok) => out.toBlob(ok, 'image/jpeg', JPEG_QUALITY));
  };
}
