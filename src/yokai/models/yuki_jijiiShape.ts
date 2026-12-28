/**
 * ゆきじじいの 形と 絵（オーナー OK の 見本 yuki/v2 の jiji.ts の 写し。前 = -Z、足もと = 原点）。
 * 形と テクスチャは はじめの 1 回だけ 作って、体ごとに Object3D を 写す（形・絵は 使いまわし、材料は 体ごと）。
 * 見本との ちがいは 描画の 分け方だけ: しめなわと こしの 布を べつの 面に した（色ちがいで 色を 差しかえる ため。三角形は 同じ）。
 */
import * as THREE from 'three';
import { variantColor, type VariantStage } from '../variants';
import { Art, Atlas, Sculpt, packTexture, type Ring, type V3 } from './yukiSculpt';

const DEG = Math.PI / 180;
const ID = 'yuki_jijii' as const;

const C = { ice: 0xa5e4fb, ice2: 0x62bfe9, iceL: 0xeafaff, navy: 0x2f4a8c, navy2: 0x22366d, gold: 0xf6c84c, coral: 0xf0665c, lash: 0x222c58 } as const;
const J = { skin: 0xf0bd98, skin2: 0xd99a7a, nose: 0xf08f78, st: 0xe6bf66, st2: 0xc6964a, st3: 0x946b2f, st4: 0xf5d98c, beard: 0xf7faff, beard2: 0xcfe0f2, beard3: 0x9fbfe2, rope: 0xf3e6c4, rope2: 0xcdb27e } as const;

export type JFace = 'open' | 'blink' | 'power' | 'tired';
/** 材料の 種類（体ごとに 1 こずつ 作る） */
export type JMatKind = 'atlas' | 'face' | 'cloth' | 'rope';

function face(f: JFace): Art {
  const a = new Art(32, 24, (_x, y) => (y < 6 ? J.skin2 : y > 19 ? J.beard2 : J.skin));
  const P = { k: C.lash, b: 0x2f86d6, c: 0x8df0ff, W: 0xffffff, d: J.skin2, n: J.nose };
  const eyes: Record<JFace, string[]> = {
    power: ['kkkkkkk..', '.kccccckk', '.kcWWccck', '..kcccckk', '...kkkk..'],
    open: ['kkkkkkk..', '.kbcccbkk', '.kbWWcbk.', '..kbccbk.', '...kkkk..'],
    blink: ['.........', '.........', 'kkkkkkkk.', '.kkkkkk..'],
    tired: ['k......k.', '.kk..kk..', '...kk....', '.kk..kk..', 'k......k.'],
  };
  a.stamp(eyes[f], 3, 9, P);
  a.stamp(eyes[f], 20, 9, P, true);
  a.rect(1, 15, 6, 2, J.nose).rect(25, 15, 6, 2, J.nose);
  for (const x of [2, 28]) a.set(x, 12, J.skin2).set(x + 1, 13, J.skin2);
  return a;
}

export interface JijiAssets {
  proto: THREE.Group;
  faces: Record<JFace, THREE.DataTexture>;
  /** 段階 1〜3 の 絵（色ちがい） */
  maps: Record<'atlas' | 'cloth' | 'rope', Record<VariantStage, THREE.DataTexture>>;
}

interface Job {
  node: THREE.Object3D;
  sculpt: Sculpt;
  mat: JMatKind;
}

function stageMaps(art: { w: number; h: number; px: Int32Array }): Record<VariantStage, THREE.DataTexture> {
  const at = (stage: VariantStage): THREE.DataTexture => packTexture(art.w, art.h, art.px, (c) => variantColor(ID, stage, c));
  return { 1: at(1), 2: at(2), 3: at(3) };
}

function build(): JijiAssets {
  const atlas = new Atlas(512);
  const jobs: Job[] = [];
  const proto = new THREE.Group();
  const g = (parent: THREE.Object3D, name: string, at: V3 = [0, 0, 0]): THREE.Group => {
    const o = new THREE.Group();
    o.name = name;
    o.position.set(...at);
    parent.add(o);
    return o;
  };
  const s = (node: THREE.Object3D, mat: JMatKind = 'atlas'): Sculpt => {
    const q = new Sculpt(mat === 'atlas' ? atlas : null);
    jobs.push({ node, sculpt: q, mat });
    return q;
  };

  const body = g(proto, 'body');
  const torso = g(body, 'torso', [0, 0.16, 0]);
  const mid = g(torso, 'mid', [0, 0.42, 0]);
  const head = g(mid, 'head', [0, 0.46, -0.17]);
  const brow = g(head, 'brow', [0, 0.335, -0.25]);

  const STR = (snow = 0, w = 40, h = 24): Art =>
    new Art(w, h, (x, y) => {
      const v = (x * 7) % 5;
      const edge = ((x * 3) % 5) * 0.6;
      return y < snow - edge ? 0xffffff : y < snow + 1.5 - edge ? J.beard2 : y > h - 3 ? J.st3 : (x + ((y / 7) | 0) * 2) % 4 === 0 ? (v < 2 ? J.st3 : J.st2) : (x + ((y / 9) | 0)) % 6 === 2 ? J.st4 : J.st;
    });
  const FR = new Art(6, 12, (x, y) => (x === 0 || x === 5 ? J.st3 : y > 8 ? J.st2 : x === 2 ? J.st4 : J.st));
  const CL = new Art(32, 24, (x, y) => ((x % 8 === 3 && y % 8 === 3) || ((x + 4) % 8 === 3 && (y + 4) % 8 === 3) ? C.ice : C.navy));
  /** みのの 1 だん: かさなる ふさ つき */
  const tier = (q: Sculpt, y0: number, y1: number, w0: number, w1: number, d0: number, d1: number, art: Art, n: number, len: number, z = 0): void => {
    q.loft({ rings: [{ y: y0, w: w0, d: d0, c: Math.min(w0, d0) * 0.26, z }, { y: y1, w: w1, d: d1, c: Math.min(w1, d1) * 0.26, z }], paint: art, capT: false, capB: false, warm: true });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.12;
      const cx = Math.sin(a);
      const cz = -Math.cos(a);
      const k = 1 / Math.max(Math.abs(cx) / (w1 / 2), Math.abs(cz) / (d1 / 2), (Math.abs(cx) + Math.abs(cz)) / ((w1 + d1) / 2 - Math.min(w1, d1) * 0.26));
      q.lock([cx * k * 0.99, y1 + 0.03, cz * k * 0.99 + z], [14, -a / DEG, 0], ((Math.PI * (w1 + d1)) / 2 / n) * 1.15, 0.03, len * (i % 2 ? 1 : 0.75), FR, { mid: 0, skip: 'b s', order: 'YXZ', warm: true });
    }
  };

  const hem: Ring[] = [{ y: 0.1, w: 0.96, d: 0.8, c: 0.2 }, { y: -0.07, w: 1.02, d: 0.86, c: 0.22 }];
  s(torso, 'cloth').loft({ rings: hem, paint: CL, capT: false, capB: false });
  const t = s(torso);
  t.loft({ rings: hem, paint: C.navy2, capT: false, skip: 'f fc s bc b' }); // こしの 布の 下の ふた
  tier(t, 0.34, 0.06, 1.0, 1.36, 0.8, 1.08, STR(), 20, 0.13);
  tier(t, 0.56, 0.3, 0.84, 1.18, 0.7, 0.94, STR(), 18, 0.13);
  const m = s(mid);
  tier(m, 0.36, 0.08, 0.62, 1.0, 0.52, 0.8, STR(4), 16, 0.12);
  tier(m, 0.5, 0.27, 0.4, 0.84, 0.36, 0.68, STR(9), 14, 0.11, 0.02);
  // しめなわ（たすき）と 氷の かたあて
  const RP = new Art(24, 4, (x, y) => ((x + y) % 6 < 2 ? J.rope2 : J.rope));
  s(mid, 'rope').loft({ rings: [{ y: 0.075, w: 1.03, d: 0.83, c: 0.21 }, { y: -0.0, w: 1.06, d: 0.86, c: 0.22 }], paint: RP, warm: true, capT: false, capB: false });
  const IC = new Art(12, 24, (x, y) => (x === 0 || x === 6 ? 0xffffff : y < 7 ? C.iceL : x > 6 ? (y > 16 ? C.ice2 : C.ice) : y > 18 ? C.ice : 0xc9f0ff));
  for (const side of [-1, 1])
    for (const [x, y, l, r, w] of [[0.42, 0.3, 0.46, 44, 0.22], [0.5, 0.2, 0.36, 72, 0.18], [0.36, 0.34, 0.3, 20, 0.16]] as const)
      m.lock([side * x, y, 0.06], [180, 0, -side * r], w, w * 0.9, l, IC, { mid: 0.8 });

  // 頭: 顔の 絵の 箱
  s(head, 'face').loft({ rings: [{ y: 0.46, w: 0.5, d: 0.4, c: 0.05 }, { y: 0.0, w: 0.54, d: 0.42, c: 0.06 }], paint: 0, warm: true, skip: 'b bc', capT: false, capB: false });
  const HB = new Art(16, 16, (x, y) => (x % 5 === 1 ? J.beard2 : y > 13 ? J.beard3 : J.beard));
  const BD = new Art(10, 32, (x, y) => (y > 27 ? C.ice : y > 24 && x % 3 ? C.iceL : x === 2 || x === 7 ? J.beard2 : x === 5 && y > 6 ? 0xe3edf9 : J.beard));
  const q = s(head);
  q.loft({ rings: [{ y: 0.5, w: 0.56, d: 0.34, c: 0.08, z: 0.08 }, { y: -0.12, w: 0.66, d: 0.36, c: 0.09, z: 0.1 }], paint: HB, capT: false, capB: false, skip: 'f' });
  q.loft({ rings: [{ y: 0.21, w: 0.1, d: 0.06 }, { y: 0.1, w: 0.17, d: 0.17, z: -0.03 }, { y: 0.06, w: 0.12, d: 0.1 }], paint: J.nose, at: [0, 0, -0.23], warm: true });
  // かさ: 八角の 山。上に 雪、ふちに つらら
  const KS = new Art(48, 24, (x, y) => (y > 21 ? J.st3 : y % 6 === 5 ? J.st2 : (x + ((y / 6) | 0) * 2) % 4 === 0 ? J.st2 : (x + y) % 7 === 0 ? J.st4 : J.st));
  const kasa = g(head, 'kasa', [0, 0.45, 0.07]);
  kasa.rotation.x = 4 * DEG;
  const kq = s(kasa);
  kq.loft({ rings: [{ y: 0.5, w: 0.24, d: 0.24, c: 0.07 }, { y: 0.24, w: 0.74, d: 0.72, c: 0.21 }, { y: 0.0, w: 1.26, d: 1.2, c: 0.36 }], paint: KS, warm: true, capT: false, bottom: J.st3 });
  kq.loft({ rings: [{ y: 0.72, w: 0.05, d: 0.05, c: 0.015 }, { y: 0.56, w: 0.3, d: 0.28, c: 0.08 }, { y: 0.36, w: 0.6, d: 0.58, c: 0.17 }], paint: new Art(24, 16, (x, y) => (y > 13 && x % 4 < 2 ? J.beard2 : 0xffffff)), capB: false });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    kq.lock([Math.sin(a) * 0.29, 0.39, -Math.cos(a) * 0.28], [-47, -a / DEG, 0], 0.17, 0.05, i % 3 === 0 ? 0.22 : 0.13, 0xffffff, { mid: 0, order: 'YXZ', skip: 'b' });
  }
  for (const [x, l] of [[-0.5, 0.2], [-0.4, 0.12], [-0.3, 0.16], [0.3, 0.13], [0.41, 0.19], [0.52, 0.12]] as const)
    kq.lock([x, 0.01, -0.57 + Math.max(0, Math.abs(x) - 0.27) * 0.95], [0, 0, 0], 0.075, 0.07, l, IC, { mid: 0 });
  // まゆ・口ひげ・あごひげ
  const br = s(brow);
  for (const side of [-1, 1])
    br.loft({ rings: [{ y: 0, w: 0.09, d: 0.1 }, { y: -0.15, w: 0.1, d: 0.1, z: -0.02 }, { y: -0.4, w: 0.004, d: 0.004, x: -side * 0.2, z: 0.03 }], paint: BD, at: [side * 0.02, 0, 0], rot: [0, 0, side * 102], capB: false });
  const mu = g(head, 'beard0', [0, 0.1, -0.25]);
  const mq = s(mu);
  for (const side of [-1, 1])
    mq.loft({ rings: [{ y: 0, w: 0.11, d: 0.11 }, { y: -0.2, w: 0.12, d: 0.1, z: -0.03 }, { y: -0.44, w: 0.004, d: 0.004, x: side * 0.13, z: 0.02 }], paint: BD, at: [side * 0.02, 0, -0.03], rot: [0, 0, side * 52], capB: false });
  const b1 = g(head, 'beard1', [0, 0.07, -0.2]);
  const q1 = s(b1);
  q1.loft({ rings: [{ y: 0, w: 0.52, d: 0.18, c: 0.05 }, { y: -0.26, w: 0.5, d: 0.2, c: 0.06, z: -0.03 }], paint: new Art(26, 16, (x, y) => (x % 6 === 2 && y > 2 ? J.beard2 : J.beard)), skip: 'b', capT: false, capB: false });
  for (const side of [-1, 1]) q1.lock([side * 0.23, -0.12, -0.02], [0, 0, side * 12], 0.18, 0.12, 0.42, BD, { bend: [0, -0.02], skip: 'b' });
  const b2 = g(b1, 'beard2', [0, -0.24, -0.03]);
  const q2 = s(b2);
  for (const [x, w, l] of [[-0.15, 0.19, 0.34], [0.15, 0.19, 0.34], [0, 0.24, 0.5]] as const)
    q2.lock([x, 0.01, x ? 0 : -0.02], [0, 0, x * 30], w, 0.16, l, BD, { bend: [0, -0.03], end: [0, 0.04], skip: 'b' });
  q2.loft({ rings: [{ y: -0.2, w: 0.2, d: 0.17 }, { y: -0.27, w: 0.185, d: 0.16 }], paint: new Art(8, 3, (_x, y) => (y === 1 ? C.gold : C.navy)), at: [0, 0, -0.045], capT: false, capB: false }).gem([0, -0.235, -0.14], 0.055, 0.045, 0.045, IC);
  // うで: みのの そで・氷の こて
  const GL = new Art(12, 12, (x, y) => (y < 3 ? 0xffffff : x === 0 || y === 11 ? C.navy2 : C.navy));
  const arms: THREE.Group[] = [];
  [-1, 1].forEach((side, i) => {
    const up = g(mid, `armUp${i}`, [side * 0.37, 0.3, -0.04]);
    const u = s(up);
    u.loft({ rings: [{ y: 0.07, w: 0.2, d: 0.22 }, { y: -0.26, w: 0.36, d: 0.38 }], paint: STR(5, 20, 20), warm: true, capB: false });
    for (let k = 0; k < 6; k++) {
      const a = k * 60 * DEG;
      u.lock([Math.sin(a) * 0.17, -0.24, -Math.cos(a) * 0.175], [10, -a / DEG, 0], 0.2, 0.03, 0.12, FR, { mid: 0, order: 'YXZ', warm: true, skip: 'b s' });
    }
    const fo = g(up, `armFo${i}`, [0, -0.24, 0]);
    s(fo)
      .loft({ rings: [{ y: 0.02, w: 0.2, d: 0.21 }, { y: -0.16, w: 0.19, d: 0.2 }], paint: CL, capT: false })
      .loft({ rings: [{ y: -0.12, w: 0.25, d: 0.26 }, { y: -0.2, w: 0.23, d: 0.24 }], paint: 0xffffff })
      .box(0.19, 0.18, 0.2, [0, -0.27, 0], GL)
      .lock([side * 0.09, -0.16, 0], [0, 0, side * 142], 0.12, 0.13, 0.2, IC, { mid: 0 });
    arms.push(fo);
  });
  // 足: 雪ぐつ
  [-1, 1].forEach((side, i) => {
    const foot = g(body, `foot${i}`, [side * 0.25, 0.16, 0]);
    s(foot)
      .loft({ rings: [{ y: 0.02, w: 0.24, d: 0.26 }, { y: -0.06, w: 0.27, d: 0.38, z: -0.06 }, { y: -0.16, w: 0.29, d: 0.44, z: -0.09 }], paint: new Art(12, 10, (x, y) => (y > 8 ? J.st3 : (x + y) % 4 === 0 ? J.st2 : J.st)), capT: false, warm: true })
      .loft({ rings: [{ y: 0.05, w: 0.3, d: 0.31 }, { y: -0.03, w: 0.29, d: 0.31 }], paint: 0xffffff, bottom: J.beard2 });
  });
  // 氷の 杖: ねじれた 柄・金の わ・大きな けっしょう
  const staff = g(arms[1]!, 'staff', [0, -0.27, 0]);
  const st = s(staff);
  const SH = new Art(8, 40, (x, y) => ((x + y) % 8 < 2 ? 0xffffff : (x + y) % 8 < 5 ? C.ice : C.ice2));
  st.loft({ rings: [{ y: 0.86, w: 0.12, d: 0.12, c: 0.035 }, { y: 0.3, w: 0.09, d: 0.09, c: 0.025, x: 0.012 }, { y: -0.3, w: 0.1, d: 0.1, c: 0.03, x: -0.01 }, { y: -0.7, w: 0.075, d: 0.075, c: 0.02 }], paint: SH, capT: false, capB: false })
    .lock([0, -0.69, 0], [0, 0, 0], 0.12, 0.12, 0.17, IC, { mid: 0 });
  for (const [y, w] of [[0.8, 0.17], [0.2, 0.13], [-0.66, 0.13]] as const) st.box(w, 0.055, w, [0, y, 0], C.gold);
  const staffTop = g(staff, 'staffTop', [0, 0.86, 0]);
  const tp = s(staffTop);
  for (const [a, l, w] of [[58, 0.36, 0.13], [-58, 0.36, 0.13], [112, 0.24, 0.1], [-112, 0.24, 0.1]] as const)
    tp.lock([Math.sin(a * DEG) * 0.05, 0.1, 0], [180, 0, -a], w, 0.1, l, IC, { mid: 0.75 });
  tp.lock([0, 0.05, 0.07], [150, 0, 0], 0.1, 0.1, 0.3, IC, { mid: 0 }).lock([0, 0.05, -0.07], [210, 0, 0], 0.1, 0.1, 0.3, IC, { mid: 0 });
  const gem = g(staffTop, 'gem', [0, 0.14, 0]);
  s(gem).loft({ rings: [{ y: 0.62, w: 0.004, d: 0.004 }, { y: 0.16, w: 0.24, d: 0.2 }, { y: -0.12, w: 0.07, d: 0.06 }], paint: IC, capT: false, capB: false });
  for (const side of [-1, 1])
    st.loft({ rings: [{ y: 0.78, w: 0.02, d: 0.02, x: side * 0.09 }, { y: 0.62, w: 0.02, d: 0.02, x: side * 0.13 }], paint: C.gold, capT: false, capB: false }).gem([side * 0.13, 0.58, 0], 0.06, 0.05, 0.08, C.coral);

  // 絵は 全部の 面を 作った あとで 1 枚に する
  const placeholder = new THREE.MeshBasicMaterial();
  for (const j of jobs) {
    const mesh = new THREE.Mesh(j.sculpt.geometry(), placeholder);
    mesh.userData.mat = j.mat;
    j.node.add(mesh);
  }
  const maps = {
    atlas: stageMaps({ w: atlas.size, h: atlas.size, px: atlas.px }),
    cloth: stageMaps(CL),
    rope: stageMaps(RP),
  };
  const tex = (a: Art): THREE.DataTexture => packTexture(a.w, a.h, a.px);
  return { proto, maps, faces: { open: tex(face('open')), blink: tex(face('blink')), power: tex(face('power')), tired: tex(face('tired')) } };
}

let cache: JijiAssets | null = null;
export function jijiAssets(): JijiAssets {
  return (cache ??= build());
}
