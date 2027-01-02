import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createYokai } from '../index';

/** MOMEN-1 PR 3（AC90・AC91）: 乗せている 形と、すわる 絵の ふち。見た目そのものは オーナー確認 */
type Rideable = ReturnType<typeof createYokai> & {
  setDaylight(d: boolean): boolean;
  setRide?(look: { go: number; up: number; turn: number; dip: number } | null): void;
  rideSeat?(back: number, out: THREE.Vector3): THREE.Vector3;
};

describe('AC90: 乗せている 間は 顔の 布が ねる', () => {
  it('昼の 形より 低く、席より 1.2 を こえて 高くならない。もどすと 立つ', () => {
    const m = createYokai('ittan_momen') as unknown as Rideable;
    m.setDaylight(true);
    expect(m.setRide, 'setRide が ある').toBeDefined();
    const top = () => {
      m.root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(m.root, true).max.y;
    };
    const run = (n: number) => {
      let max = -Infinity;
      for (let i = 0; i < n; i++) {
        m.update(1 / 60);
        max = Math.max(max, top());
      }
      return max;
    };
    const standing = run(120);
    for (const look of [{ go: 0, up: 0, turn: 0, dip: 0 }, { go: 1, up: 0, turn: 1, dip: 0 }]) {
      m.setRide!(look);
      run(30);
      const flying = run(120);
      expect(flying).toBeLessThanOrEqual(standing - 0.5);
      const front = m.rideSeat!(0.55, new THREE.Vector3());
      const back = m.rideSeat!(1.42, new THREE.Vector3());
      expect(flying - front.y).toBeLessThanOrEqual(1.2);
      expect(Math.hypot(front.x - back.x, front.z - back.z)).toBeGreaterThan(0.5);
    }
    m.setRide!(null);
    expect(run(120)).toBeGreaterThan(standing - 0.4);
    m.dispose();
  });
});

/** 8bit RGBA・インターレースなし の PNG を 読む */
function png(path: string) {
  const b = readFileSync(path);
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  expect([b[24], b[25], b[28]], '8bit RGBA').toEqual([8, 6, 0]);
  const chunks: Buffer[] = [];
  for (let at = 8; at < b.length; ) {
    const len = b.readUInt32BE(at);
    if (b.toString('ascii', at + 4, at + 8) === 'IDAT') chunks.push(b.subarray(at + 8, at + 8 + len));
    at += len + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const line = width * 4;
  const data = new Uint8Array(line * height);
  const paeth = (a: number, up: number, c: number) => {
    const p = a + up - c;
    const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - up), Math.abs(p - c)];
    return pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)]!;
    for (let x = 0; x < line; x++) {
      const a = x >= 4 ? data[y * line + x - 4]! : 0;
      const up = y > 0 ? data[(y - 1) * line + x]! : 0;
      const c = x >= 4 && y > 0 ? data[(y - 1) * line + x - 4]! : 0;
      const add = filter === 1 ? a : filter === 2 ? up : filter === 3 ? (a + up) >> 1 : filter === 4 ? paeth(a, up, c) : 0;
      data[y * line + x] = raw[y * (line + 1) + 1 + x]! + add;
    }
  }
  return { width, height, data };
}

describe('AC91: すわる 絵の こい ふち', () => {
  it.each(['girl/sit_front', 'girl/sit_back', 'boy/sit_front', 'boy/sit_back'])('%s.png: 8 コマ。すきとおる 点の となりは こい色', (name) => {
    const img = png(`public/models/char/${name}.png`);
    expect([img.width, img.height]).toEqual([2048, 256]);
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[(y * img.width + x) * 4 + 3]! >= 128;
    const frames = new Set<number>();
    let edge = 0;
    let bright = 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        if (!solid(x, y)) continue;
        frames.add(Math.floor(x / 256));
        if (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) continue;
        edge++;
        const i = (y * img.width + x) * 4;
        if (Math.max(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!) > 110) bright++;
      }
    }
    expect(frames.size).toBe(8);
    expect(edge).toBeGreaterThan(0);
    expect(bright, 'ふちの ない 点').toBe(0);
  });
});
