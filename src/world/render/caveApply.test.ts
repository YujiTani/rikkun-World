import { Object3D, PerspectiveCamera, Scene, type Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CaveSearch } from './caveCull';
import { ArrayVoxelWorld } from '../VoxelWorld';
import { WorldRenderer } from './WorldRenderer';
import { viewFarOf } from './config';

/** 光と メッシュが 落ちつくまで 進める */
function settle(r: WorldRenderer): void {
  for (let n = 0; n < 2000; n++) {
    r.update();
    if (r.light.pendingCount() === 0 && r.meshStats().pending === 0) return;
  }
  throw new Error('settle: おわらない');
}

/**
 * 32×48×32。y 0〜31 は 石、その上は 空気。
 * (8,8) の 下（y 4〜8）に ほらあな。つなぐ たて穴は テストが ほる。
 */
function world(): { w: ArrayVoxelWorld; r: WorldRenderer } {
  const w = new ArrayVoxelWorld({ x: 32, y: 48, z: 32 });
  w.fill(0, 0, 0, 31, 31, 31, 'stone');
  w.fill(6, 4, 6, 12, 8, 12, 'air');
  const r = new WorldRenderer(w, 0);
  r.setViewer(8, 8);
  r.attach(new Scene());
  settle(r);
  return { w, r };
}

function look(r: WorldRenderer, eye: [number, number, number], at: [number, number, number]): void {
  const cam = new PerspectiveCamera(70, 16 / 9, 0.1, 200);
  cam.position.set(eye[0], eye[1], eye[2]);
  cam.lookAt(at[0], at[1], at[2]);
  cam.updateProjectionMatrix();
  r.applyView(cam);
}

describe('地下の メッシュを かくす', () => {
  it('ふさがった ほらあなは 描かず、地面は 描く。穴を あけて のぞくと 描き、そらすと かくす', () => {
    const { w, r } = world();
    // たて穴の まえ: ほらあなは 空と つながっていないので メッシュが 無い（見えない 印）か、あっても かくす
    look(r, [8.5, 40, 8.5], [8.5, 0, 8.5]);
    expect(r.sectionMeshVisible(0, 1, 0), '地面').toBe(true);
    const sealed = r.sectionMeshVisible(0, 0, 0);
    expect(sealed === null || sealed === false, 'ふさがった ほらあな').toBe(true);

    for (let y = 9; y <= 40; y++) w.setBlock(8, y, 8, 'air');
    settle(r);
    look(r, [8.5, 40, 8.5], [8.5, 4, 8.5]);
    expect(r.caveStats().complete, 'さがしきる').toBe(true);
    expect(r.sectionMeshVisible(0, 0, 0), '穴を のぞく').toBe(true);
    expect(r.sectionMeshVisible(0, 1, 0), 'のぞいても 地面').toBe(true);

    look(r, [8.5, 40, 24], [8.5, 40, 40]);
    expect(r.sectionMeshVisible(0, 0, 0), '穴から 目を そらす').toBe(false);
    expect(r.sectionMeshVisible(0, 1, 1), '前の 地面').toBe(true);

    // 別の カメラで 描く 物（影の 地図・調べる用の 1 画素）は かくした 分も 見る。おわったら また かくす
    expect(r.withAllSections(() => r.sectionMeshVisible(0, 0, 0)), '一時 ぜんぶ 見せる').toBe(true);
    expect(r.sectionMeshVisible(0, 0, 0), 'おわったら また かくす').toBe(false);

    for (let y = 9; y <= 40; y++) w.setBlock(8, y, 8, 'stone');
    settle(r);
    look(r, [8.5, 40, 8.5], [8.5, 4, 8.5]);
    const closed = r.sectionMeshVisible(0, 0, 0);
    expect(closed === null || closed === false, '穴を ふさいだら ほらあなは 見えない').toBe(true);
    expect(r.sectionMeshVisible(0, 1, 0), 'ふさいても 地面').toBe(true);
  });
});

describe('PERF-DUO-1 D3 遠くを 描かない', () => {
  /** z に のびる 平らな 地面（16×16×160） */
  function flat(): { w: ArrayVoxelWorld; r: WorldRenderer; scene: Scene; cam: PerspectiveCamera } {
    const w = new ArrayVoxelWorld({ x: 16, y: 16, z: 160 });
    w.fill(0, 0, 0, 15, 3, 159, 'stone');
    const r = new WorldRenderer(w, 0);
    r.setViewer(8, 8);
    const scene = new Scene();
    r.attach(scene);
    settle(r);
    const cam = new PerspectiveCamera(70, 16 / 9, 0.1, 500);
    cam.position.set(8, 6, 0);
    cam.lookAt(8, 6, 100);
    return { w, r, scene, cam };
  }
  /** この カメラ（layer 0）が 描く メッシュの 数 */
  function drawn(scene: Scene): number {
    let n = 0;
    scene.traverseVisible((o) => {
      if ((o as Mesh).isMesh && o.layers.isEnabled(0)) n++;
    });
    return n;
  }
  /** 列 (0,cz) の セクション・LOD を 描くか（メッシュが なければ null） */
  const lodMeshes = (scene: Scene, cam: PerspectiveCamera): { depth: number; on: boolean }[] => {
    const out: { depth: number; on: boolean }[] = [];
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.visible) return;
      m.geometry.computeBoundingBox();
      // 箱は 列・セクションの 16 の ます目に そろえて、いちばん 近い 面の 奥行き（カメラは +Z を 向く）
      const z = Math.floor((m.geometry.boundingBox!.min.z + m.position.z + 0.5) / 16) * 16;
      out.push({ depth: z - cam.position.z, on: m.layers.isEnabled(0) });
    });
    return out;
  };

  it('奥行きが far より 先の セクション・LOD だけ かくす。80 以上は 全部（今と 同じ）', () => {
    const { r, scene, cam } = flat();
    r.applyView(cam);
    const all = drawn(scene);
    const shown = r.caveStats().shown;
    for (const far of [32, 48, 64]) {
      r.config.viewDist = far;
      r.update();
      r.applyView(cam); // カメラも 中身も 同じ（探しなおさない 道）でも 効く
      const list = lodMeshes(scene, cam);
      expect(list.some((m) => m.depth > far), 'far より 先の 物が ある').toBe(true);
      for (const m of list) expect(m.on, `depth ${m.depth} far ${far}`).toBe(m.depth <= far);
      expect(drawn(scene)).toBeLessThan(all);
      // セクションは 奥行き 48 まで しか ない（その先は LOD）。32 では 数も へる
      if (far < 48) expect(r.caveStats().shown).toBeLessThan(shown);
    }
    for (const far of [80, 96]) {
      r.config.viewDist = far;
      r.update();
      r.applyView(cam);
      expect(drawn(scene), `far ${far}`).toBe(all);
      expect(r.caveStats().shown).toBe(shown);
    }
  });
  it('カメラが 動くと もどる。影の 地図（withAll）は 全部 見る', () => {
    const { r, scene, cam } = flat();
    r.applyView(cam);
    const all = drawn(scene);
    r.config.viewDist = 32;
    r.update();
    r.applyView(cam);
    const near = drawn(scene);
    expect(near).toBeLessThan(all);
    expect(r.withAllSections(() => drawn(scene))).toBe(all);
    expect(drawn(scene)).toBe(near);
    cam.position.z = 40;
    r.applyView(cam);
    // 前の 場所の きょりで かくしたままに しない: 今の カメラから 32 までは 全部 見える
    const moved = lodMeshes(scene, cam);
    expect(moved.some((m) => m.depth > 0 && m.on && m.depth + 40 > 32), 'かくれて いた 物が もどる').toBe(true);
    for (const m of moved) expect(m.on, `depth ${m.depth}`).toBe(m.depth <= 32);
  });
  it('さがしが とちゅう（complete でない）でも 効く。作り直した LOD にも 効く', () => {
    const { w, r, scene, cam } = flat();
    r.config.viewDist = 32;
    r.update();
    const spy = vi.spyOn(CaveSearch.prototype, 'stats');
    spy.mockReturnValue({ shown: 0, hidden: 0, complete: false } as never);
    r.applyView(cam);
    spy.mockRestore();
    for (const m of lodMeshes(scene, cam)) expect(m.on).toBe(m.depth <= 32);
    w.setBlock(8, 3, 150, 'air');
    settle(r);
    r.applyView(cam);
    for (const m of lodMeshes(scene, cam)) expect(m.on).toBe(m.depth <= 32);
  });

  /** 太陽・月の 代わり: カメラから dir の 向きへ 200 */
  function disc(cam: PerspectiveCamera, dx: number, dy: number): Object3D {
    const o = new Object3D();
    const k = 200 / Math.hypot(dx, dy, 1);
    o.position.set(cam.position.x + dx * k, cam.position.y + dy * k, cam.position.z + k);
    return o;
  }

  it('太陽・月の 円と 画面で 重なる 物は かくさない（地形に 切りぬかれる 見え方を たもつ）', () => {
    const { r, scene, cam } = flat();
    r.config.viewDist = 32;
    r.update();
    const sun = disc(cam, 0, 0); // まっすぐ 前 = 地平線の 上
    r.config.skyDiscs = [sun];
    r.applyView(cam);
    for (const m of lodMeshes(scene, cam)) expect(m.on, `前 depth ${m.depth}`).toBe(true);
    sun.visible = false; // しずんで いる
    r.applyView(cam);
    for (const m of lodMeshes(scene, cam)) expect(m.on, `見えない 太陽 depth ${m.depth}`).toBe(m.depth <= 32);
    r.config.skyDiscs = [disc(cam, 0, 1)]; // 高い 空
    r.applyView(cam);
    for (const m of lodMeshes(scene, cam)) expect(m.on, `高い depth ${m.depth}`).toBe(m.depth <= 32);
    r.config.skyDiscs = [disc(cam, 0, 0.001), disc(cam, 0.26, 0)];
    (r.config.skyDiscs[0] as Object3D).visible = false;
    r.applyView(cam);
    const side = lodMeshes(scene, cam); // 横に よった 円: 近い 物だけ 重なる（画面の はし 8/depth >= 0.144）
    expect(side.some((m) => m.depth === 48)).toBe(true);
    expect(side.some((m) => m.depth >= 64)).toBe(true);
    for (const m of side) expect(m.on, `横 depth ${m.depth}`).toBe(m.depth <= 48);
  });
  it('上空の 間の 下限（viewFloor）: えらんだ 距離と 大きい 方。もどせば もとどおり', () => {
    const { r, scene, cam } = flat();
    r.applyView(cam);
    const all = drawn(scene);
    r.config.viewDist = 32;
    r.update();
    r.config.viewFloor = 80;
    expect(viewFarOf(r.config)).toBe(80);
    r.applyView(cam);
    expect(drawn(scene)).toBe(all);
    r.config.viewFloor = 0;
    expect(viewFarOf(r.config)).toBe(32);
    r.applyView(cam);
    expect(drawn(scene)).toBeLessThan(all);
    expect(viewFarOf({ ...r.config, viewDist: 96, viewFloor: 80 })).toBe(96);
  });
});
