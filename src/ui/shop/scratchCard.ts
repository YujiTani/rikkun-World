type Point = { x: number; y: number };

const WIDTH = 64;
const HEIGHT = 40;
const BRUSH = 5;
const COVERAGE = 0.8;

/** 削ったマスを一度だけ数える。速く動かしたときも線の途中はつながる。 */
export class ScratchCard {
  readonly canvas = document.createElement('canvas');
  private readonly cursor = document.createElement('span');
  private readonly cover: CanvasRenderingContext2D | null;
  private readonly cells = new Uint8Array(WIDTH * HEIGHT);
  private count = 0;
  private pos: Point = { x: WIDTH / 2, y: HEIGHT / 2 };
  private pointer: number | null = null;

  constructor(parent: HTMLElement, private readonly update: (coverage: number) => void) {
    this.canvas.width = WIDTH * 6;
    this.canvas.height = HEIGHT * 6;
    this.canvas.className = 'chest-scratch__cover';
    this.cursor.className = 'chest-scratch__cursor';
    parent.append(this.canvas, this.cursor);
    this.cover = this.canvas.getContext('2d');
    this.paint();
    this.moveCursor(this.pos);

    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.pointer !== null) return;
      event.preventDefault();
      this.pointer = event.pointerId;
      this.canvas.setPointerCapture(event.pointerId);
      this.pos = this.at(event);
      this.scrape(this.pos);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.pointer) this.scrape(this.at(event));
      else if (this.pointer === null) this.moveCursor(this.at(event));
    });
    this.canvas.addEventListener('lostpointercapture', () => { this.pointer = null; });
  }

  /** パッドの十字や、ポインターロック中のマウスでカード上のカーソルを動かす。 */
  move(dx: number, dy: number, scraping: boolean): void {
    const to = {
      x: Math.max(0, Math.min(WIDTH, this.pos.x + dx)),
      y: Math.max(0, Math.min(HEIGHT, this.pos.y + dy)),
    };
    if (scraping) this.scrape(to);
    else {
      this.pos = to;
      this.moveCursor(to);
    }
  }

  moveMouse(dx: number, dy: number, scraping: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width && rect.height) this.move(dx * WIDTH / rect.width, dy * HEIGHT / rect.height, scraping);
  }

  private at(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  }

  private moveCursor(at: Point): void {
    this.cursor.style.left = `${at.x / WIDTH * 100}%`;
    this.cursor.style.top = `${at.y / HEIGHT * 100}%`;
  }

  private paint(): void {
    const ctx = this.cover;
    if (!ctx) return;
    ctx.scale(6, 6);
    ctx.fillStyle = '#0b0911';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = '#413853';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(2, 2, WIDTH - 4, HEIGHT - 4);
    ctx.fillStyle = '#241d31';
    ctx.font = '22px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', WIDTH / 2, HEIGHT / 2);
    ctx.globalCompositeOperation = 'destination-out';
  }

  private scrape(to: Point): void {
    if (this.count >= WIDTH * HEIGHT * COVERAGE) return;
    const from = this.pos;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = dx * dx + dy * dy;
    const ctx = this.cover;
    if (ctx) {
      ctx.lineWidth = BRUSH * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(to.x, to.y, BRUSH, 0, Math.PI * 2);
      ctx.fill();
    }
    const left = Math.max(0, Math.floor(Math.min(from.x, to.x) - BRUSH));
    const right = Math.min(WIDTH, Math.ceil(Math.max(from.x, to.x) + BRUSH));
    const top = Math.max(0, Math.floor(Math.min(from.y, to.y) - BRUSH));
    const bottom = Math.min(HEIGHT, Math.ceil(Math.max(from.y, to.y) + BRUSH));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        if (this.cells[y * WIDTH + x]) continue;
        const ax = x + 0.5 - from.x;
        const ay = y + 0.5 - from.y;
        const t = length ? Math.max(0, Math.min(1, (ax * dx + ay * dy) / length)) : 0;
        if ((ax - t * dx) ** 2 + (ay - t * dy) ** 2 > BRUSH * BRUSH) continue;
        this.cells[y * WIDTH + x] = 1;
        this.count++;
      }
    }
    this.pos = to;
    this.moveCursor(to);
    const coverage = this.count / this.cells.length;
    this.update(coverage >= COVERAGE ? 1 : coverage);
  }
}
