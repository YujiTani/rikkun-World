/**
 * ゆきおんなの 形と 絵（オーナー OK の 見本 yuki/v2 の onna.ts の B「雪ん子 むすめ」の 写し。前 = -Z、足もと = 原点）。
 * 形と テクスチャは はじめの 1 回だけ 作って、体ごとに Object3D を 写す（形・絵は 使いまわし、材料は 体ごと）。
 * 見本との ちがいは 描画の 分け方だけ: 同じ 節の 面は 1 つの メッシュに まとめる。
 */
import * as THREE from 'three';
import { variantColor, type VariantStage } from '../variants';
import { Art, Atlas, Sculpt, packTexture, type V3 } from './yukiSculpt';

const DEG = Math.PI / 180;
const ID = 'yuki_onna' as const;

const C = {
  white: 0xfcfdff, white2: 0xe3eefa, white3: 0xb9d3ee, skin: 0xfff0e6, skin2: 0xf8d6c8, blush: 0xffb3ae, lip: 0xe2697a, mouth: 0x9c3550, lash: 0x222c58, eye1: 0x1d4a9a, eye2: 0x2d8ade, eye3: 0x7fe3fa, sclera: 0xf3f8ff,
  hair: 0x6cd0f2, hair2: 0x3fabde, hair3: 0x2b86c4, hairL: 0xc6f5ff, tip: 0xeefcff, ice: 0xa5e4fb, ice2: 0x62bfe9, gold: 0xf6c84c, coral: 0xf0665c, coral2: 0xc94650, straw: 0xe3bd68, straw2: 0xc29645, green: 0x46a37c,
} as const;

export type OFace = 'open' | 'blink' | 'breath' | 'power' | 'tired';

/** かみと むすびの かげの 色の 色ちがい（絵の 中だけ。表の かみ・むすびの 色〈content の colors〉に 合わせる） */
const SHADES: Partial<Record<VariantStage, Record<number, number>>> = {
  2: { [C.hair2]: 0xa478d8, [C.hair3]: 0x8456b8, [C.coral2]: 0x2f64c0 },
  3: { [C.hair2]: 0xd99b2b, [C.hair3]: 0xb07818, [C.coral2]: 0x642a88 },
};
/** 絵を 使わない 1 色の 面（色ちがいは 材料の 色を かえる） */
export const FLAT = { hair: C.hair, coral: C.coral } as const;
export type OFlat = keyof typeof FLAT;

const PAL: Record<string, number> = { k: C.lash, n: C.eye1, b: C.eye2, c: C.eye3, w: C.sclera, W: 0xffffff, s: C.skin2, p: C.blush, r: C.lip, m: C.mouth, t: 0xffd9dd };
const EYE = {
  x: [3, 19] as const,
  y: 11,
  rows: ['..kkkkkk..', '.kkkkkkkk.', 'kkknnnnkkk', 'k.wnnnnnwk', '..wnnnnnw.', '..nnnnnnn.', '..nnnbbnn.', '..nbbbbbn.', '..nbbccbn.', '..nbccccn.', '...bcccb..', '....kkk...'],
  hi: [[4, 4], [5, 4], [4, 5], [5, 5], [4, 6], [6, 9]] as const,
};

function face(f: OFace): Art {
  const a = new Art(32, 32, (x, y) => (y < 9 || (y < 11 && (x < 4 || x > 27)) ? C.skin2 : y > 29 ? 0xfbe0d4 : C.skin));
  const pal = f === 'power' ? { ...PAL, n: 0x2b78cf, b: 0x66d4fa, c: 0xd8fbff } : PAL;
  const both = (rows: readonly string[], dy: number): void => {
    a.stamp(rows, EYE.x[0], EYE.y + dy, pal);
    a.stamp(rows, EYE.x[1], EYE.y + dy, pal, true);
  };
  if (f === 'open' || f === 'power') {
    both(EYE.rows, 0);
    for (const ex of EYE.x) for (const [hx, hy] of EYE.hi) a.set(ex + hx, EYE.y + hy, 0xffffff);
  } else if (f === 'blink') both(['k........k', '.kk....kk.', '..kkkkkk..', '...k..k...'], 6);
  else if (f === 'breath') both(['..kkkkkk..', '.kk....kk.', 'kk......kk', 'k........k'], 5);
  else both(['kk........', '.kkk......', '...kkkk...', '......kkkk', '...kkkk...', '.kkk......', 'kk........'], 3);
  // まゆ
  const br = (y: number, d: number): void => {
    for (let i = 0; i < 7; i++) {
      const yy = Math.round(y - d * (i / 6));
      a.set(11 - i, yy, C.hair3);
      a.set(20 + i, yy, C.hair3);
      if (i > 0 && i < 6) {
        a.set(11 - i, yy + 1, C.hair2);
        a.set(20 + i, yy + 1, C.hair2);
      }
    }
  };
  if (f === 'tired') br(7, -2);
  else if (f === 'power') br(9, 3);
  else
    for (let i = 0; i < 6; i++) {
      const yy = i === 0 || i === 5 ? 8 : 7;
      a.set(5 + i, yy, C.hair3);
      a.set(21 + i, yy, C.hair3);
    }
  // ほほ・はな
  const cheek = ['.oooo.', 'oppppo', 'oppppo', '.oooo.'];
  a.stamp(cheek, 1, 22, { o: 0xffd8cd, p: C.blush });
  a.stamp(cheek, 25, 22, { o: 0xffd8cd, p: C.blush });
  a.set(15, 23, C.skin2).set(16, 23, C.skin2);
  // 口
  if (f === 'breath') a.stamp(['.rr.', 'rmmr', 'rmmr', '.rr.'], 14, 25, pal);
  else if (f === 'tired') a.stamp(['.rrrr.', 'rmmmmr', '.rttr.'], 13, 25, pal);
  else if (f === 'power') a.stamp(['rrrrrr', 'rWWWWr', '.rmmr.'], 13, 25, pal);
  else a.stamp(['rrrrrrrr', 'rWWWWWWr', '.rmmmmr.', '..rttr..'], 12, 25, pal);
  if (f === 'tired') a.stamp(['c.', 'cc', 'cc'], 28, 11, { c: 0x8fdcf7 });
  return a;
}

export interface OnnaAssets {
  proto: THREE.Group;
  faces: Record<OFace, THREE.DataTexture>;
  /** 段階 1〜3 の 絵（色ちがい） */
  atlas: Record<VariantStage, THREE.DataTexture>;
}

const dith = (x: number, y: number, k: number): boolean => k > (((x * 5 + y * 3) % 8) + 0.5) / 8;
const STRAND = [0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 0, 3, 0, 0, 1];
const strand = (x: number, y: number): number => {
  const k = STRAND[(x + ((y / 40) | 0)) & 15]!;
  return k === 1 ? 0x58c2ea : k === 2 ? C.hair2 : k === 3 ? 0x84dbf6 : C.hair;
};

function build(): OnnaAssets {
  const atlas = new Atlas(512);
  const jobs = new Map<THREE.Object3D, Sculpt>();
  const proto = new THREE.Group();
  const g = (parent: THREE.Object3D, name: string, at: V3 = [0, 0, 0]): THREE.Group => {
    const o = new THREE.Group();
    o.name = name;
    o.position.set(...at);
    parent.add(o);
    return o;
  };
  /** その 節の 面（同じ 節は 1 つに まとめる） */
  const s = (node: THREE.Object3D): Sculpt => {
    let q = jobs.get(node);
    if (!q) jobs.set(node, (q = new Sculpt(atlas)));
    return q;
  };

  const flats = new Map<string, { node: THREE.Object3D; mat: OFlat; sculpt: Sculpt }>();
  /** その 節の 1 色の 面 */
  const flat = (node: THREE.Object3D, mat: OFlat): Sculpt => {
    const key = `${node.id}:${mat}`;
    let q = flats.get(key);
    if (!q) flats.set(key, (q = { node, mat, sculpt: new Sculpt(null) }));
    return q.sculpt;
  };

  const HAIRCAP = new Art(32, 28, (x, y) => {
    const d = y - 10 - ((x * 3) % 4 === 0 ? 1 : 0) + 1.6 * Math.cos((x - 15.5) / 4.8);
    return d > -1 && d < 1.2 && x % 8 !== 5 ? C.hairL : d >= 1.2 && d < 2.4 && x % 3 === 1 ? 0x9be6fa : strand(x, y);
  });
  const TIPS = new Art(16, 40, (x, y) => {
    const k = (y - 16) / 22;
    return dith(x, y, k * 1.5 - 0.45) ? C.tip : dith(x, y, k * 1.9) ? C.hairL : (x === 4 || x === 5) && y > 3 && y < 20 ? 0x9be6fa : strand(x, y);
  });
  const BANG = new Art(9, 18, (x, y) => (x === 0 || x === 8 ? C.hair2 : y >= 5 && y <= 7 && x >= 2 && x <= 6 - (y - 5) ? C.hairL : y === 8 && x === 3 ? C.hairL : y > 14 ? 0x58c2ea : x === 4 && y > 9 ? 0x58c2ea : C.hair));
  const FUR = new Art(16, 12, (x, y) => (y > 9 - ((x * 5) % 4) ? C.white3 : (x * 3 + y * 5) % 11 === 0 ? C.white2 : C.white));

  const body = g(proto, 'body');
  const torso = g(body, 'torso');
  const head = g(torso, 'head', [0, 0.36, 0]);

  // 胸・おび・せなかの 大きな リボン
  const collar = new Art(24, 20, (x, y) => {
    const v = 13 - y;
    const d = Math.abs(x - 11.5);
    if (v > 0 && d < v * 0.4) return C.skin;
    const e = Math.abs(d - v * 0.4);
    if (v > 0) return e < 1.4 ? C.coral : e < 2.4 ? C.white2 : C.white;
    const o = x - 11.5 - (y - 13) * 0.4;
    return o > -0.8 && o < 0.9 ? C.coral : C.white;
  });
  const t = s(torso);
  t.loft({ rings: [{ y: 0.31, w: 0.29, d: 0.2, c: 0.05 }, { y: 0.1, w: 0.27, d: 0.22, c: 0.05 }], paint: collar, side: C.white, back: C.white, capB: false, capT: false, absU: 0.29 })
    .loft({ rings: [{ y: 0.15, w: 0.29, d: 0.245, c: 0.05 }, { y: 0.0, w: 0.3, d: 0.255, c: 0.055 }], paint: new Art(24, 14, (x, y) => (y === 0 || y === 13 ? C.coral2 : y === 6 || y === 7 ? 0xffffff : (x + y) % 6 === 0 ? 0xff9184 : C.coral)), capT: false, capB: false })
    .gem([0, 0.075, -0.145], 0.055, 0.04, 0.04, C.gold)
    .box(0.09, 0.1, 0.09, [0, 0.12, 0.17], C.coral2);
  const RIB = new Art(16, 12, (x, y) => (y === 0 || y === 11 ? 0xffffff : (x + y * 2) % 9 === 0 ? 0xff9184 : C.coral));
  [-1, 1].forEach((side, i) => {
    const rib = g(torso, `rib${i}`, [side * 0.03, 0.13, 0.18]);
    s(rib)
      .loft({ rings: [{ y: 0, w: 0.07, d: 0.05 }, { y: 0.16, w: 0.2, d: 0.08 }, { y: 0.32, w: 0.23, d: 0.05 }], paint: RIB, rot: [-12, 0, -side * 68], bottom: C.coral2 })
      .loft({ rings: [{ y: 0, w: 0.07, d: 0.03 }, { y: -0.3, w: 0.13, d: 0.03, z: 0.03 }, { y: -0.36, w: 0.02, d: 0.02, x: side * 0.05, z: 0.04 }], paint: RIB, rot: [-8, 0, side * 16], capT: false });
  });
  // ケープ（毛皮の ふち）
  const CP = new Art(32, 16, (_x, y) => (y > 13 ? C.ice2 : y > 11 ? C.ice : C.white));
  CP.crystal(8, 7, 3, C.ice2).crystal(24, 7, 3, C.ice2);
  t.loft({ rings: [{ y: 0.36, w: 0.2, d: 0.18, c: 0.05 }, { y: 0.27, w: 0.4, d: 0.3, c: 0.09 }, { y: 0.17, w: 0.47, d: 0.36, c: 0.1 }], paint: CP, capT: false, capB: false })
    .loft({ rings: [{ y: 0.19, w: 0.49, d: 0.38, c: 0.1 }, { y: 0.135, w: 0.5, d: 0.39, c: 0.1 }], paint: FUR, capT: false, bottom: C.white3 })
    .loft({ rings: [{ y: 0.4, w: 0.23, d: 0.21, c: 0.06 }, { y: 0.335, w: 0.27, d: 0.25, c: 0.07 }], paint: FUR, bottom: C.white3 });
  for (const side of [-1, 1])
    flat(torso, 'coral').box(0.015, 0.1, 0.015, [side * 0.035, 0.27, -0.165], 0, { capT: false, capB: false, skip: 'b', rot: [16, 0, side * 8] });
  for (const side of [-1, 1])
    t.loft({ rings: [{ y: 0.04, w: 0.04, d: 0.04 }, { y: 0, w: 0.078, d: 0.075 }, { y: -0.04, w: 0.04, d: 0.04 }], paint: C.white, at: [side * 0.045, 0.2, -0.195] });

  // 頭
  const q = s(head);
  q.loft({ rings: [{ y: 0.53, w: 0.26, d: 0.24, c: 0.09, z: 0.02 }, { y: 0.47, w: 0.48, d: 0.45, c: 0.15, z: 0.015 }, { y: 0.3, w: 0.6, d: 0.5, c: 0.15, z: 0.04 }, { y: 0.03, w: 0.52, d: 0.36, c: 0.1, z: 0.1 }], paint: HAIRCAP, side: HAIRCAP, back: HAIRCAP, capT: false, capB: false });
  // てっぺん（1 色の 面だけ）
  flat(head, 'hair').loft({ rings: [{ y: 0.53, w: 0.26, d: 0.24, c: 0.09, z: 0.02 }, { y: 0.47, w: 0.48, d: 0.45, c: 0.15, z: 0.015 }], paint: 0, skip: 'f fc s bc b', capB: false });
  // 前がみ: ななめに 流す
  for (const [x, r, w, l] of [[0.225, 3, 0.1, 0.22], [0.15, 10, 0.12, 0.2], [0.05, 15, 0.13, 0.21], [-0.06, 14, 0.13, 0.19], [-0.16, -10, 0.12, 0.21]] as const)
    q.lock([x, 0.45, -0.235 + Math.abs(x) * 0.16], [2, 0, -r], w, 0.06, l, BANG, { skip: 'b', bend: [-0.02, -0.025], end: [-0.035, 0.0] });
  for (const side of [-1, 1])
    q.loft({ rings: [{ y: 0, w: 0.07, d: 0.14, x: -side * 0.02 }, { y: -0.22, w: 0.11, d: 0.15, x: side * 0.03 }, { y: -0.36, w: 0.06, d: 0.09, x: side * 0.03, z: -0.03 }, { y: -0.42, w: 0.004, d: 0.004, z: -0.07 }], paint: TIPS, at: [side * 0.25, 0.43, -0.135], capT: false, capB: false });
  // すそが 外へ はねる
  for (let i = 0; i < 6; i++) {
    const a = (-105 + 42 * i) * DEG;
    q.lock([Math.sin(a) * 0.24, 0.1, 0.09 + Math.cos(a) * 0.17], [0, a / DEG, 0], 0.2, 0.09, 0.22, TIPS, { skip: 'f', order: 'YXZ', bend: [0, 0.03], end: [0, 0.13] });
  }
  q.lock([0.0, 0.51, 0], [160, 0, 30], 0.055, 0.05, 0.2, BANG, { skip: 'b', bend: [0.03, 0.02], end: [0.12, 0.02] })
    .lock([0.02, 0.51, 0.02], [165, 0, -25], 0.05, 0.05, 0.13, BANG, { skip: 'b', bend: [-0.02, 0.01], end: [-0.07, 0.02] });
  // ゆきうさぎの かみかざり
  q.loft({ rings: [{ y: 0.055, w: 0.08, d: 0.04 }, { y: 0, w: 0.155, d: 0.085 }, { y: -0.045, w: 0.13, d: 0.07 }], paint: new Art(9, 6, C.white).set(2, 3, C.coral).set(6, 3, C.coral), side: C.white, capB: false, at: [-0.2, 0.4, -0.225], rot: [-6, -24, 8] })
    .lock([-0.17, 0.44, -0.225], [176, -24, 16], 0.05, 0.025, 0.13, C.green, { mid: 0 })
    .lock([-0.235, 0.44, -0.205], [176, -24, -30], 0.05, 0.025, 0.13, C.green, { mid: 0 });

  // うで: ふくらんだ そでと 毛皮の そで口
  const SL = new Art(20, 24, (x, y) => (y > 17 ? C.ice2 : y > 15 && x % 4 < 2 ? C.ice2 : y > 13 ? C.ice : C.white));
  SL.crystal(10, 8, 4, C.ice2);
  [-1, 1].forEach((side, i) => {
    const up = g(torso, `armUp${i}`, [side * 0.15, 0.285, 0]);
    s(up).loft({ rings: [{ y: 0.02, w: 0.1, d: 0.11 }, { y: -0.16, w: 0.12, d: 0.13 }], paint: C.white, capB: false });
    const fo = g(up, `armFo${i}`, [0, -0.15, 0]);
    s(fo)
      .loft({ rings: [{ y: 0.02, w: 0.12, d: 0.13 }, { y: -0.12, w: 0.17, d: 0.19 }], paint: SL, capT: false })
      .loft({ rings: [{ y: -0.1, w: 0.19, d: 0.21 }, { y: -0.155, w: 0.18, d: 0.2 }], paint: FUR, bottom: C.white })
      .loft({ rings: [{ y: -0.14, w: 0.06, d: 0.06 }, { y: -0.2, w: 0.07, d: 0.066 }, { y: -0.265, w: 0.044, d: 0.044, z: -0.008 }], paint: C.skin, warm: true, capT: false })
      .box(0.024, 0.05, 0.027, [-side * 0.042, -0.2, -0.018], C.skin, { warm: true, capT: false, rot: [0, 0, -side * 22] });
    const sl = g(fo, `sleeve${i}`, [0, -0.08, 0]);
    s(sl).loft({ rings: [{ y: 0.02, w: 0.09, d: 0.17, z: 0.04 }, { y: -0.2, w: 0.08, d: 0.2, z: 0.06 }], paint: C.white2, side: SL, capT: false });
  });
  // ひざまでの ひろがる すそ
  const SK = new Art(48, 28, (x, y) => (y > 22 ? (x % 6 === 0 ? C.hair3 : C.ice2) : y > 19 - (x % 6 < 3 ? 2 : 0) ? C.ice : x % 6 === 0 && y > 5 ? C.white2 : C.white));
  SK.crystal(12, 12, 5, C.ice2).crystal(35, 11, 5, C.ice2).crystal(24, 14, 3, C.ice);
  s(body)
    .loft({ rings: [{ y: 0.03, w: 0.3, d: 0.25, c: 0.05 }, { y: -0.1, w: 0.42, d: 0.36, c: 0.09 }, { y: -0.27, w: 0.55, d: 0.48, c: 0.13 }], paint: SK, capT: false, bottom: C.white3 })
    .loft({ rings: [{ y: -0.25, w: 0.57, d: 0.5, c: 0.13 }, { y: -0.305, w: 0.58, d: 0.51, c: 0.13 }], paint: FUR, capT: false, bottom: C.ice2 });
  // 足: わらの 雪ぐつ
  const LG = new Art(12, 24, (x, y) => ((x + y) % 8 === 0 || (x - y + 48) % 8 === 0 ? C.coral : C.white));
  const BT = new Art(14, 14, (x, y) => (y > 11 ? 0x97702f : (x + (y >> 1)) % 4 === 0 ? C.straw2 : C.straw));
  [-1, 1].forEach((side, i) => {
    const th = g(body, `thigh${i}`, [side * 0.09, -0.02, 0]);
    s(th).loft({ rings: [{ y: 0, w: 0.13, d: 0.14 }, { y: -0.25, w: 0.115, d: 0.12 }], paint: LG, capT: false, capB: false });
    const sh = g(th, `shin${i}`, [0, -0.24, 0]);
    s(sh)
      .loft({ rings: [{ y: 0.01, w: 0.115, d: 0.12 }, { y: -0.13, w: 0.105, d: 0.11 }], paint: LG, capT: false, capB: false })
      .loft({ rings: [{ y: -0.1, w: 0.17, d: 0.18 }, { y: -0.155, w: 0.175, d: 0.185 }], paint: FUR, bottom: C.white2 })
      .loft({ rings: [{ y: -0.15, w: 0.14, d: 0.15, c: 0.03 }, { y: -0.24, w: 0.145, d: 0.16, c: 0.03 }], paint: BT, capT: false, capB: false, warm: true });
    const ft = g(sh, `foot${i}`, [0, -0.23, 0]);
    s(ft).loft({ rings: [{ y: 0.01, w: 0.15, d: 0.16, c: 0.03 }, { y: -0.05, w: 0.165, d: 0.24, c: 0.04, z: -0.04 }, { y: -0.11, w: 0.17, d: 0.27, c: 0.04, z: -0.055 }], paint: BT, capT: false, warm: true });
  });

  // 顔: 絵の 箱（横・うしろの 面は はだ色 1 色に する）
  const W = 0.47;
  const H = 0.42;
  const D = 0.42;
  const front = -D / 2;
  const R = (y: number, w: number, d: number, c: number, back = 0): { y: number; w: number; d: number; c: number; z: number } => ({ y: y * H, w: w * W, d: d * D, c, z: front + (d * D) / 2 + back });
  const fq = new Sculpt(null);
  fq.loft({ rings: [R(1, 0.94, 0.9, 0.05), R(0.42, 1, 0.94, 0.055), R(0.2, 0.93, 0.86, 0.06, 0.002), R(0, 0.46, 0.55, 0.05, 0.02)], paint: 0, warm: true, absU: W, skip: 'b bc', capT: false });
  const faceGeo = fq.geometry();
  const uv = faceGeo.attributes.uv as THREE.BufferAttribute;
  const pos = faceGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 3)
    if (Math.max(pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2)) > front + 0.07) for (let j = 0; j < 3; j++) uv.setXY(i + j, 0.02, 0.5);

  // 絵は 全部の 面を 作った あとで 1 枚に する
  const placeholder = new THREE.MeshBasicMaterial();
  for (const [node, sculpt] of jobs) {
    const mesh = new THREE.Mesh(sculpt.geometry(), placeholder);
    mesh.userData.mat = 'atlas';
    node.add(mesh);
  }
  for (const { node, mat, sculpt } of flats.values()) {
    const mesh = new THREE.Mesh(sculpt.geometry(), placeholder);
    mesh.userData.mat = mat;
    node.add(mesh);
  }
  const faceMesh = new THREE.Mesh(faceGeo, placeholder);
  faceMesh.userData.mat = 'face';
  head.add(faceMesh);
  const at = (stage: VariantStage): THREE.DataTexture => packTexture(atlas.size, atlas.size, atlas.px, (c) => SHADES[stage]?.[c] ?? variantColor(ID, stage, c));
  const tex = (a: Art): THREE.DataTexture => packTexture(a.w, a.h, a.px);
  return {
    proto,
    atlas: { 1: at(1), 2: at(2), 3: at(3) },
    faces: { open: tex(face('open')), blink: tex(face('blink')), breath: tex(face('breath')), power: tex(face('power')), tired: tex(face('tired')) },
  };
}

let cache: OnnaAssets | null = null;
export function onnaAssets(): OnnaAssets {
  return (cache ??= build());
}
