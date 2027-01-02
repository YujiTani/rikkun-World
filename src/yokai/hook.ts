import type { IceWallHitBy, Vec3, YokaiKind } from '../contracts';
import type { YokaiMoveName } from './ai/moves';
import type { SpawnOptions, YokaiManager } from './ai/YokaiManager';

/** `window.__rikkun.yokai`（M3 §6.1）を返す */
export function createYokaiHook(m: YokaiManager) {
  return {
    yokai: {
      spawn: (kind: YokaiKind, x: number, y: number, z: number, opts?: SpawnOptions): number => m.spawn(kind, x, y, z, opts),
      list: () => m.list(),
      clear: (): void => m.clear(),
      /** 前に呼んでから起きた出来事（呼ぶと空になる）。spawn・attackStart・attackHit・fireball・fireballEnd・hurt・defeat・leave・remove・drop */
      events: () => m.takeHookEvents(),
      /** 飛んでいる火の玉の数 */
      fireballs: (): number => m.fireballCount(),
      /** 体力を 決める（準備用。最大を こえて も よい） */
      setHp: (id: number, hp: number): boolean => m.setHp(id, hp),
      /** 色の段階・暗さ・いまの色（BAL-G。テスト用） */
      palette: (id: number) => m.paletteInfo(id),
      /** 頭の印・ヌシの光（BAL-G。テスト用） */
      marks: (id: number) => m.marksInfo(id),
      /** WEAPON-5: よろけの のこり。よろけて いなければ null */
      stagger: (id: number) => m.stagger(id),
      /** WEAPON-5: すぐ 攻撃を 始めさせる（ai が false でも）。hitInSteps = 当たりを 見るまで（火の玉は 投げるまで）。できなければ null */
      attackNow: (id: number, move?: YokaiMoveName | 'grab') => m.attackNow(id, move),
      /** YUKI-1: わざの 表の ある 妖怪の 今の わざ・区間・次の 攻撃まで。ほかは null */
      move: (id: number) => m.moveInfo(id),
      /** YUKI-1: 出て いる 氷の 壁 */
      iceWalls: () => m.iceWalls(),
      /** YUKI-1: 氷の 壁を たたく */
      hitIceWall: (id: number, by: IceWallHitBy) => m.hitIceWall(id, by),
      /** YUKI-1: 雪じじいと ゆきおんなを ペアで 出す */
      spawnPair: (...a: Parameters<YokaiManager['spawnPair']>) => m.spawnPair(...a),
      /** YUKI-1: ようかいに ダメージ（ゲームの 当たりと 同じ 口。テスト用） */
      damage: (id: number, amount: number, from: Vec3) => m.damage(id, amount, from),
      /** WEAPON-5: 飛んでいる 火の玉（はね返した分も） */
      fireballList: () => m.fireballList(),
      /** COUNTRY-1 §8: その場所で 使う 国の行 × 全体の倍率 */
      spawnWeights: (x: number, z: number) => m.spawnWeights(x, z),
      /** NOPPERA-1: 回りこみの 段。回りこまない 妖怪は null */
      circle: (id: number) => m.circleInfo(id),
      /** MOMEN-1: 空を 飛ぶ 段・ねらい・地面の 影。飛ばない 妖怪は null */
      soar: (id: number) => m.soarInfo(id),
      /** MOMEN-1 PR 2: 仲良し・友だち */
      momen: (id: number) => m.momenBond(id),
      momenFriend: (who: 1 | 2) => m.momenFriend(who),
      /** MOMEN-1 PR 3: 乗って いる ようす（写し）・ゲージ・読みこみ */
      ride: (who: 1 | 2) => {
        const r = m.momenRide(who);
        return r ? { ...r, hold: { ...r.hold } } : null;
      },
      momenGauge: (who: 1 | 2) => m.momenGauge(who),
      setMomenGauge: (who: 1 | 2, n: number) => m.setMomenGauge(who, n),
      restoreMomen: (data: unknown) => m.restoreMomen(data),
      /** MOMEN-1: まきつき落としの ようす（写し）。つかまって いなければ null */
      grab: () => {
        const g = m.grabInfo();
        return g ? { ...g, hold: { ...g.hold } } : null;
      },
      /** TAKO-1: すみの けむり（中心・半径・はいてからの 秒）と 画面の 暗さ */
      ink: () => m.inkInfo(),
      /** 線にふれる妖怪（テスト用） */
      raycast: (origin: Vec3, dir: Vec3, max: number) => m.raycast(origin, dir, max),
    },
  };
}
