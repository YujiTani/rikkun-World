/**
 * COOP-1 §3: 2P の 体。1P と 同じ 見た目（キャラの 板）＋ 頭の 上の 2P の 色の ▼。
 * 参加したとき だけ 世界に 入れ、やめたら 取りだす（1 人のときの 描画の 数を 変えない。AC14）。
 */
import * as THREE from 'three';
import { createCharSprite, type CharKind, type CharSprite } from '../char';
import type { Lighting } from '../sky/lighting';
import type { ParryCell } from '../char/parryCells';
import type { PlayerState } from '../contracts';
import { DUO_COLORS, DUO_TUNING } from './tuning';

/** ▼ の 大きさ（マス）と ゆらぎ */
/** 色案 B で 今の 1.5 倍（0.17 → 0.255・0.3 → 0.45）。COOP-1 §11.1 */
const MARK = { radius: 0.255, height: 0.45, bobTiles: 0.05, bobSteps: 90 } as const;
/** すわって いる 間に ▼ を さげる 分（マス） */
const SEATED_MARK_DROP = 0.75;
/** キャラの 板が 使えない（?char=block）ときの 箱の 体（マス） */
const BOX = { w: 0.6, h: 1.7, d: 0.4 } as const;

export interface DuoBodyDeps {
  scene: THREE.Scene;
  camera: THREE.Camera;
  lighting: Lighting;
  /** 板の キャラ（参加のたびに 読む）。null = 箱の 体 */
  kind: () => CharKind | null;
  basePath: (kind: CharKind) => string;
  initTexture?: (t: THREE.Texture) => void;
}

export class DuoBody {
  readonly group = new THREE.Group();
  private mark: THREE.Mesh | null = null;
  private box: THREE.Mesh | null = null;
  private readonly input = {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    onGround: false,
    inWater: false,
    running: false,
    facingDeg: 0,
    weapon: 'none' as const,
    blade: null,
    bow: null,
  };
  private kindNow: CharKind | null = null;
  private sprite: CharSprite | null = null;
  private inScene = false;
  private shown = true;
  private stepCount = 0;
  private seated = false;

  constructor(private readonly d: DuoBodyDeps) {
    this.group.name = 'duoBody';
  }

  get visible(): boolean {
    return this.inScene;
  }

  /** 世界に 入れる（はじめてなら キャラの 板も ここで 作る） */
  show(): void {
    if (this.inScene) return;
    const kind = this.d.kind();
    this.build(kind);
    this.d.scene.add(this.group);
    this.inScene = true;
  }

  /** ▼ と（板が 使えない とき）箱は ここで 作る。板は キャラが かわっていたら かえる */
  private build(kind: CharKind | null): void {
    if (!this.mark) {
      const mark = new THREE.Mesh(
        new THREE.ConeGeometry(MARK.radius, MARK.height, 4),
        new THREE.MeshBasicMaterial({ color: DUO_COLORS.p2 }),
      );
      mark.rotation.x = Math.PI; // 先を 下に（▼）
      mark.userData.noDim = true; // 夜でも 色を 暗くしない
      mark.name = 'duoMark';
      this.mark = mark;
      this.group.add(mark);
    }
    if (kind === null && !this.box) {
      this.box = new THREE.Mesh(new THREE.BoxGeometry(BOX.w, BOX.h, BOX.d), new THREE.MeshBasicMaterial({ color: 0xcfd8ff }));
      this.box.position.y = BOX.h / 2;
      this.group.add(this.box);
    }
    if (this.box) this.box.visible = kind === null;
    if (kind !== null) {
      if (!this.sprite) {
        this.sprite = createCharSprite({
          parent: this.group,
          camera: this.d.camera,
          lighting: this.d.lighting,
          kind,
          basePath: this.d.basePath(kind),
          initTexture: this.d.initTexture,
        });
      } else if (this.kindNow !== kind) this.sprite.setChar(kind, this.d.basePath(kind));
    }
    this.kindNow = kind;
  }

  /** 世界から 取りだす（板の 絵は 持ったまま。次の 参加で すぐ 出せる） */
  hide(): void {
    if (!this.inScene) return;
    this.d.scene.remove(this.group);
    this.inScene = false;
  }

  /** 1 ステップ: 足もとの 位置・歩きの コマ・▼ */
  step(s: PlayerState): void {
    if (!this.inScene) return;
    this.stepCount++;
    this.group.position.set(s.position.x, s.position.y, s.position.z);
    this.group.updateMatrixWorld(true);
    const bob = Math.sin((this.stepCount / MARK.bobSteps) * Math.PI * 2) * MARK.bobTiles;
    if (this.mark) this.mark.position.y = DUO_TUNING.markHeightTiles + bob - (this.seated ? SEATED_MARK_DROP : 0);
    if (!this.sprite || this.kindNow === null) return;
    const i = this.input;
    Object.assign(i.position, s.position);
    Object.assign(i.velocity, s.velocity);
    i.onGround = s.onGround;
    i.inWater = s.inWater;
    i.running = s.running;
    i.facingDeg = s.facingDeg;
    this.sprite.step(i);
    this.sprite.render();
  }

  /** COOP-1 4d-1: パリィの 絵を 見せる（null で 元に もどす。1P の CharSprite と 同じ 口。箱の 体は 何も しない） */
  setParry(cell: ParryCell | null): void {
    this.sprite?.setParry(cell);
  }

  /** NOPPERA-1: ふっとばし中の 形（1P の CharSprite と 同じ 口。箱の 体は 何も しない） */
  setKnock(pose: Parameters<CharSprite['setKnock']>[0]): void {
    this.sprite?.setKnock(pose);
  }

  /** COOP-1 4d-1: 青白い 光（0〜1。1P の CharSprite と 同じ 口） */
  setGlow(level: number): void {
    this.sprite?.setGlow(level);
  }

  /** COOP-1 4d-1: パリィの 絵を 先に 読む（刀を 持って Shift を 押した とき） */
  preloadParry(): void {
    this.sprite?.preloadParry();
  }

  /** MOMEN-1: 一反木綿に すわって いる 間は 立って いる 体を かくして ▼ を さげる（すわる 絵は char/sitRider.ts） */
  setSeated(on: boolean): void {
    if (this.seated === on) return;
    this.seated = on;
    this.group.traverse((o) => {
      if (o.name === 'charSprite') o.layers.mask = on ? 0 : 1;
    });
  }

  /** 倒れている あいだは 体と ▼ を 消す（戻ると また 出る。世界には 入ったまま） */
  setShown(v: boolean): void {
    this.shown = v;
    this.group.visible = v;
  }

  /** KIDCTRL-1: 区画を 描く 間だけ 隠す（2P が 弓の 一人称の とき、2P の 区画では 出さない。描いた あと false で もどす） */
  setPaneHidden(hidden: boolean): void {
    this.group.visible = this.shown && !hidden;
  }

  /** 区画ごとに 板を そのカメラへ 向ける */
  faceCamera(cam: THREE.Camera): void {
    if (this.kindNow !== null) this.sprite?.render(cam);
  }

  dispose(): void {
    this.hide();
    this.sprite?.dispose();
    this.sprite = null;
    this.mark?.geometry.dispose();
    (this.mark?.material as THREE.Material | undefined)?.dispose();
  }
}
