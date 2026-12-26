// PERF-DUO-1 C: 「とても かるい」（小ブロックの 半径 0・影なし）の 箱の 段は 軽い 塗り方。
import { afterEach, describe, expect, it } from 'vitest';
import { DataTexture, MeshBasicMaterial, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three';
import { ArrayVoxelWorld } from '../../VoxelWorld';
import { WorldRenderer } from '../WorldRenderer';
import { shadowPatch } from '../shadow/shadowPatch';
import { setSimpleVoxel } from './simpleVoxel';
import { createVoxelMaterial, createVoxelShared } from './voxelMaterial';

function compile(m: MeshBasicMaterial): { vertex: string; fragment: string } {
  const s = { uniforms: {}, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
  (m.onBeforeCompile as (s: unknown, r: unknown) => void)(s, null);
  return { vertex: s.vertexShader, fragment: s.fragmentShader };
}
const key = (m: MeshBasicMaterial): string => m.customProgramCacheKey();
const renderer = (microR: number) => new WorldRenderer(new ArrayVoxelWorld({ x: 32, y: 48, z: 32 }), microR);
const boxOf = (r: WorldRenderer): MeshBasicMaterial => r.materials()[0]!;
const simpleMaterial = (): MeshBasicMaterial => {
  const m = createVoxelMaterial(createVoxelShared(new DataTexture(new Uint8Array(4), 1, 1)), null);
  setSimpleVoxel(m, true);
  return m;
};

afterEach(() => {
  shadowPatch.active = false;
});

describe('箱の段の 軽い 塗り方', () => {
  it('半径 0・影なしは 軽い 方。半径が ある・影が ある ときは 今の 方', () => {
    const full = key(boxOf(renderer(12)));
    expect(key(boxOf(renderer(0)))).not.toBe(full);
    expect(compile(boxOf(renderer(12))).fragment).toContain('vec3 lit = c * vShade * ao * vLit;');
    shadowPatch.active = true;
    expect(key(boxOf(renderer(0)))).toBe(key(boxOf(renderer(12))));
    expect(compile(boxOf(renderer(0))).fragment).toContain('shRatio(');
  });

  it('遊び中に 半径が 0 と 0 以外の あいだで 変わると 切りかわる。同じ 側なら 作りなおさない', () => {
    const r = renderer(12);
    const m = boxOf(r);
    const full = key(m);
    const set = (v: number): void => {
      r.config.microRadius = v;
      r.update();
    };
    const v0 = m.version;
    set(24);
    expect(m.version).toBe(v0);
    set(0);
    expect(key(m)).not.toBe(full);
    expect(m.version).toBe(v0 + 1);
    set(0);
    expect(m.version).toBe(v0 + 1);
    set(12);
    expect(key(m)).toBe(full);
    expect(m.version).toBe(v0 + 2);
  });

  it('影が あとから 作られると 今の 材料に もどる', () => {
    const m = simpleMaterial();
    const simple = key(m);
    shadowPatch.active = true;
    expect(key(m)).not.toBe(simple);
    expect(compile(m).fragment).toContain('shRatio(');
  });

  it('フラグメントに AO・つぶ・uniform の 配列が ない', () => {
    const f = compile(simpleMaterial()).fragment;
    for (const word of ['uAo', 'aoCorner', 'uGrain']) expect(f).not.toContain(word);
    expect(f).not.toMatch(/uniform\s[^;]*\[/);
    expect(f.match(/texelFetch\(/g)).toHaveLength(1);
  });

  it('タイルの 番号が 負（絵の ない ブロック）は 平均色 = 白 だけに なる', () => {
    const { vertex, fragment } = compile(simpleMaterial());
    expect(vertex).toContain('vAvg = tile < -0.5 ? vec3(1.0) :');
    expect(vertex).toContain('vFar = tile < -0.5 ? 1.0 :');
    expect(fragment).toContain('vAvg, smoothstep(0.0, 1.0, vFar))');
  });
});
