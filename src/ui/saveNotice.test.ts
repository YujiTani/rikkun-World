// WORLD-1 §2.5: お知らせの ボタンが キーを とめない
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSaveNotice } from './saveNotice';

class FakeEl {
  children: FakeEl[] = [];
  dataset: Record<string, string> = {};
  className = '';
  textContent = '';
  type = '';
  hidden = false;
  blurs = 0;
  private readonly on = new Map<string, (e: unknown) => void>();
  appendChild(c: FakeEl): void {
    this.children.push(c);
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    this.on.set(type, fn);
  }
  fire(type: string, e: Record<string, unknown> = {}): boolean {
    let stopped = false;
    this.on.get(type)?.({ ...e, stopPropagation: () => (stopped = true) });
    return stopped;
  }
  blur(): void {
    this.blurs++;
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('お知らせの ボタン', () => {
  it('止める キーは Enter と あき だけ。押したら フォーカスを はなす', () => {
    vi.stubGlobal('document', { createElement: () => new FakeEl() });
    const parent = new FakeEl();
    let exported = 0;
    createSaveNotice(parent as unknown as HTMLElement, { sound: () => {}, onExport: () => void exported++ });
    const button = parent.children[0]!.children.find((c) => c.dataset.testid === 'save-notice-export')!;
    expect(button.fire('keydown', { key: 'Enter' })).toBe(true);
    expect(button.fire('keydown', { key: ' ' })).toBe(true);
    for (const key of ['w', 'ArrowUp', 'Escape', 'Tab', 'Shift']) expect(button.fire('keydown', { key }), key).toBe(false);
    button.fire('click');
    expect([exported, button.blurs]).toEqual([1, 1]);
  });
});
