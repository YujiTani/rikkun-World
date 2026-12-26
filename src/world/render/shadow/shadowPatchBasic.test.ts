// 3D の キャラ（MeshBasicMaterial）が 地形の 影を 受ける 差し込み。
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { patchBasicMaterial, shadowPatch } from './shadowPatch';

describe('patchBasicMaterial', () => {
  it('three の basic の シェーダーに 差し込める。2 回 呼んでも 1 回だけ', () => {
    const mat = new THREE.MeshBasicMaterial();
    patchBasicMaterial(mat);
    const version = mat.version;
    patchBasicMaterial(mat);
    expect(mat.version).toBe(version);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
    mat.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.uShP).toBe(shadowPatch.uniforms.uShP);
    expect(shader.vertexShader).toContain('vShW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    expect(shader.fragmentShader).toContain('outgoingLight *= shK;');
    expect(mat.customProgramCacheKey()).toContain('char3d-sh');
  });
});
