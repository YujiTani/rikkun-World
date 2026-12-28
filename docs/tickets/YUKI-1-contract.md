# YUKI-1: テストと 実装の 約束（PR1 = 雪じじいだけ。designer 2026-12-27）

仕様は `docs/design/YUKI-1.md` 1.3 版。PR1 の 受け入れ基準は AC1〜AC10・AC36・AC37・AC39・AC43〜AC45 の 雪じじいの 分。
まだ コードに ない 名前なので、tester は 書きながら 変えて よい（変えたら ここも 直す）。テストの あとは、developer が 変えたいとき tester に 戻す。

## id と ファイル
| 物 | 名前 |
|---|---|
| 妖怪の id | `yuki_jijii`（PR2: `yuki_onna`） |
| 値 | `src/content/yokai/yuki_jijii.ts` の `YUKI_JIJII: YokaiDef` |
| 形 | `src/yokai/models/yuki_jijii.ts`（`createYokai(id)` で 作れる） |
| わざを えらぶ・進める 係 | `src/yokai/ai/moves.ts`（名前は 目安。chase.ts には 分かれ道だけ） |
| 氷の 壁の 数 | `src/yokai/ai/iceWallTuning.ts` の `ICE_WALL_TUNING` |
| 氷の 壁の 係 | `src/yokai/ai/iceWall.ts`（名前は 目安） |

## 並び
`YOKAI_IDS`・`YOKAI_DRAW_ORDER`・`YOKAI_ORDER` は うしろに 足す（のっぺら小僧の つぎ）。`yokaiWeights` の 既定にも `yuki_jijii: 1`。
**PR1 では 自動で 出さない**: `country.base: 0`、`EVERYWHERE_SPAWN` にも 入れない（PR3 で 入れる）。

## YokaiDef の 値（`YUKI_JIJII`）
- `name: 'ゆきじじい'`・`achievement: { name: 'ゆきじじい' }`
- `basis: { target: 9, attack: 3, xp: 27, ranged: true }`
- `motion`: `hitSeconds 1.0`・`attackSeconds 3.2`・`reach 2.2`・`speed 1.2`・`cooldownSeconds 0.8`（へいきん。強さの 式だけが 使う）・`avoidsWater true`
- `ai`: `stepUp 1`・`radius 0.6`・`height 1.8`・`flies false`（目の 高さ・向きを かえる 速さ・印の 高さは 仕様に ない。形に 合わせて 決める。テストで 数を 固定しない）
- `sense: { sight: 18, giveUp: 24, shinobi: true }`
- `drops: []`（PR4 で 足す）。`dama` は PR3 で 足す。

## YokaiDef に 足す 欄
- `basis.ranged?: boolean`（書かない = false）: こわさの 式だけで ×2。**`basis.projectile` は 書かない**（書くと、今の `contact.ts` が ぜんぶの 当たりを 火の玉に する）。`yokaiBasis()` にも 出る。
- `attackCap?: { normal: number; nushi: number }`（6・8。`normal` は 二つ名なし・おやぶん・たいしょう。書かない = 今の `ATTACK_CAP`）。`yokaiStrength` が、M・二つ名・つよさを かけた あとで 見る。
- `cooldownSteps?: { min: number; max: number }`（36・60。書かない 妖怪は 今の `cooldownSeconds`）。
- `moves?`: わざの 表。時間は ステップ、距離は ブロック。書かない 妖怪は 今の 1 つの 攻撃の まま。

```ts
moves: {
  staff:    { windup: 60, active: 12, recover: 120, attack: 4, range: { min: 0, max: 2.2 }, hitStep: 60, forward: 2.4, width: 1.2 },
  snowball: { windup: 63, active: 9,  recover: 120, attack: 3, range: { min: 3, max: 10 }, hitStep: 63, aimLockStep: 42, speed: 7, distance: 10, size: 1.0, releaseHeight: 1.2, releaseForward: 0.6 },
  wall:     { windup: 30, active: 12, recover: 60, hitStep: 30 },
}
```

- `hitStep` = 攻撃を 始めてから 当たり・投げる・壁が 出る まで。`aimLockStep` = 向きが 決まる ステップ（staff は 始まりで 決まるので 書かない）。`releaseHeight`・`releaseForward` = 玉の 中心が 出る 所（足もとから 上・体の 中心から 前。二つ名の 大きさを かけない）。
- `yokaiMoveAttack(kind, move, m?, title?, level?)`（`src/yokai/stats.ts`）= わざの 攻撃力（上限 込み）。仕様 §4.7 の 杖の 表は これで 見る。3 の わざは `yokaiStrength(...).attack` と 同じ。
- `state` は、壁も ふくめて 合図〜隙の 間 ずっと `'attack'`。

## ICE_WALL_TUNING の キー
`width 3`・`height 2`・`thickness 0.4`・`forward 1.5`・`lifeSteps 360`・`meltSteps 30`（`lifeSteps` に ふくむ）・`hits 3`・`minColumns 2`・`chance 0.7`・`aimSteps 15`・`selfMinDistance 4`・`cooldownSteps 720`（出してから）・`retrySteps 120`

## 乱数（必須）
わざ・壁・「次の 攻撃まで」の 乱数は **1 体ずつ べつの 列**（seed と 妖怪の id から 作る）。出現・二つ名・ドロップの 列を 使わない。

## YokaiManagerOptions に 足す 口
- `bowAim?: (who: 1 | 2) => { origin: Vec3; dir: Vec3 } | null`: 弓を 引いて いる 人の ねらい。引いて いなければ null。口が なければ いつも null。
- `animalAt?: (x: number, y: number, z: number) => boolean`: その マスに 動物が いるか（壁の 列を 出さない）。口が なければ いつも false。

## 窓口（YokaiManager）
- `moveInfo(id): { move: 'staff' | 'snowball' | 'wall' | null; phase: 'windup' | 'active' | 'recover' | null; step: number; cool: number; who: 1 | 2 } | null`
  - `moves` の ない 妖怪・いない id は null。攻撃して いない ときは `move`・`phase` が null・`step` 0。`cool` = 次の 攻撃までの のこり。
- `attackNow(id, move?)`: `move` を 書くと その わざを 始める（距離・まち時間・きっかけを 見ない）。返す `hitInSteps` は その わざの `hitStep`。`moves` の ない 妖怪は 今の まま。
  - `moves` の ある 妖怪で `move` を 書かない とき: ふだんの えらび方と 同じ わざを、いまの 距離で えらんで すぐ 始める。雪じじいは **3 未満 = `staff`、3 以上 = `snowball`**（ふだんは 近づく 2.2〜3 も、歩かずに `staff`。10 より 遠くても `snowball`）。`wall` は えらばない。乱数も 使わない。
- `iceWalls(): IceWallView[]`
  - `{ id: number; owner: number; cells: { x: number; y: number; z: number }[]; box: { min: Vec3; max: Vec3 }; faces: 'x' | 'z'; hitsLeft: number; ageSteps: number }`
  - `cells` は 3 列なら 6 マス、2 列なら 4 マス。`faces` = 向いて いる じく。消えた 壁は 入らない。
- `iceWallRay(origin, dir, max): { id: number; distance: number } | null`: 線が 当たる いちばん 近い 壁。
- `iceWallAt(x, y, z): boolean`: その マスに 壁が あるか（ブロックを 置けない・プレイヤーが 通れない の 両方が ここを 読む）。
- `hitIceWall(id, by): 'crack' | 'broken' | null`
  - `by: 'hand' | 'pickaxe' | 'arrow' | 'pierce' | 'legend' | 'reflect'`。`hand`（すで・刀・ほかの 道具）・`arrow`・`pierce`（黒龍）は 1 回と 数え、`pickaxe`・`legend`・`reflect` は 1 回で われる。もう ない 壁は null。

## 雪玉
- 今の 火の玉と 同じ 列に 入れる。`FireballView` に `shot: 'fire' | 'snow'` を 足す。**杖・壁・雪玉の どれでも `shot: 'fire'` は 0 こ**（AC2）。
- `fireballs()`（数）は 雪玉も 数える。はね返す・ドームで 消える は 今の 口の まま（`reflectFireball`・`onDomeErase`）。
- 出来事 `fireball`・`fireballEnd` に `shot?: 'fire' | 'snow'` を 足す（省略 = 火の玉）。
- 当たったときの `combat.damage` の `by` は `'yuki_jijii'`（今は `'chochin'` と 決めうち）、4 つ目は 今と 同じ `'ball'`。パリィに 聞く `by` は `'fireball'`。

## 出来事（YokaiEvent）に 足す 物
`iceWall`（`{ tick; id; owner; position }`。壁が 出た）・`iceWallHit`（`{ tick; id; hitsLeft; position }`）・`iceWallEnd`（`{ tick; id; why: 'melt' | 'broken'; position }`）。音と かけらの 合図。

## window.__rikkun.yokai（`src/yokai/hook.ts`）
- `move(id)` = `moveInfo`、`attackNow(id, move?)`、`iceWalls()`、`hitIceWall(id, by)`。
- 出す ときは 今の `spawn('yuki_jijii', x, y, z, { ai, title, m })`。

## 形（AC36・37）
`createYokai('yuki_jijii')`: 三角形・描画が ふつう・おやぶん 900・20、たいしょう 956・28、ヌシ 1,004・32 以下。数え方は `noppera_tsurutsuru.test.ts` の `stats` と 同じ。わざの ふえは 雪玉 300・6、杖 230・4、壁 160・4 以下で、おわると ＋0。

## テストの 準備で 直す・気を つける 所
- すでの 回数 24・やられるまで 7 回（杖 5 回）は、`yuki_jijii` だけの 例外（仕様 §4.1）。ほかの 妖怪の きまりは ゆるめない。
- `content/yokai/registry.test.ts`: `basis` に `ranged` が 増える。「どこかの 国で 重み > 0」は、PR1 の 間 `yuki_jijii` だけ 外す（PR3 で「どこの国でも」の 割合を 見る 形に 直す）。
- 出現の 列は 変わらない（自動で 出さない）。今の 出現の fixture は 作りなおさない。
- 実績の ようかいダマの 表（`dama/achieveDama.ts`。タコはちまきと 同じ 段）・メダルの 絵・`content/__snapshots__/` の 写し（`content.json` のほか `ids`・`order`・`tuning`・`drops`・`settings`）は、開発で いっしょに 直す。
- のっぺら小僧 PR① の 実装（72272ff）は 取りこみ ずみ（2026-12-27）。

## 壁の 上・実装で 決めた こと（PO 決定・実装レビュー後）
- 氷の 壁の 上には、高い 所や 高い ジャンプで 乗れる（それで よい）。壁が とける・われると 落ちる。
- わざの 表 `moves` の 各 わざは ある 物だけ 書く。氷の 壁を 出すのは `moves.wall` の ある 妖怪だけ。
- `hasIceWall(): boolean`: 壁が 1 まい も ない ときに 線の 計算を とばす 窓口。
- 壁の 音は 専用の 音が できるまで、たたいた = かたい物の 音（`clink`）・われた = こわれる 音（`break`）。からぶりの 音は 出さない。

## テストが おいて いる 前提（tester が 足した）
- 壁の きっかけ（弓の ねらい 15 ステップ・体力が へった）は、「次の 攻撃まで」を 数えて いる 間も 見て、えらべる（攻撃中・よろけ中は 見ない）。
- 雪玉と 氷の 壁の 見た目は `YokaiManager.group` に 入れる（AC37 の ふえは ここで 数える）。消えたら 三角形・描画は 元と 同じ。
- 形だけの `attack()`（`createYokai`）は 杖: 60 ステップ目に 当たり、当たりの 箱は はば 1.2・前 2.4。杖こみの 背は 2.48、見本の アニメは 3.2 秒。
- 雪玉は **水平**に 飛ぶ（1.3 版で 決めた。`dir.y` = 0、中心の 高さは 足もと ＋1.2 の まま。はね返した 玉は 3D で よい）。とどく 距離の テストで ねらう 先を 3 ブロック 高く 置いて いるのは、水平でも そのまま 通る。
- 刀・すで・弓・ためわざ・ブロック置き・歩きから 壁への つなぎ方は 開発が きめる（`iceWallRay`・`iceWallAt`・`hitIceWall` を 使う）。E2E は `e2e/yuki1.spec.ts`。道具の へり方（AC45。つるはし 2・刀 1）も この 通しで 見る。数は 設定 `toolWear` の `hit` と 同じ（新しい 数を 作らない）。
- ためわざは、雷神剣で 壁の 手まえ 0.5 の 床を ねらって 打つと、当たる 広さに 入った 壁が 1 回で われる（E2E で 見る）。
- 見本ページ（`e2e/preview.spec.ts` AC3）は 7 体目に `ゆきじじい` が ならぶ。
- 歩きが 止まる 所は、壁の マス（`cells` の はし）でも 板（`box`）でも よい（E2E は どちらでも 通る）。

## PR2 の 約束（ゆきおんな・足が おそい・こおる。テストの 準備で 足した）
- id `yuki_onna`（`MOVE_YOKAI_IDS`・並びは `yuki_jijii` の うしろ）。値 `content/yokai/yuki_onna.ts` の `YUKI_ONNA`、形 `models/yuki_onna.ts`。**自動では 出さない**。
- 値: `name 'ゆきおんな'`・`basis { target: 6, attack: 3, xp: 18, ranged: true }`・`motion { hitSeconds 0.9, attackSeconds 3.9, reach 5, speed 1.6, cooldownSeconds 0.8, avoidsWater true }`・`ai { stepUp 1, radius 0.35, height 1.5, flies false }`・`sense { 18, 24, true }`・`drops []`・`country.base 0`・`cooldownSteps 36〜60`・`attackCap 6・8`。

```ts
moves: {
  breath: { windup: 54, active: 60, recover: 120, attack: 3, range: { min: 0, max: 5 }, hitStep: 55, length: 5, halfAngleDeg: 20, extendSteps: 18 },
  icicle: { windup: 66, active: 18, recover: 120, attack: 3, range: { min: 0, max: 10 }, hitStep: 76, shadowStep: 6, fallSteps: [76, 80, 84], radius: 0.6, spread: 2, headroom: 4 },
  freeze: { windup: 94, active: 38, recover: 120, attack: 3, range: { min: 0, max: 3 }, hitStep: 94, radius: 3, maxDy: 2, againSteps: 480 },
}
```

- `moveInfo().move` に `breath`・`icicle`・`freeze`。`attackNow(id, move)` は 距離・空き・まち時間を 見ない。
- `icicleShadows(): { owner: number; x: number; y: number; z: number; radius: number }[]`（`y` = 床の 上の 足の 高さ）。6 ステップ目から 落ちるまで。
- 足・氷は `PlayerCombat.damage` の **6 つ目** `effect?: 'slow' | 'freeze'`（5 つ目 knock は undefined）。2P は `partner.hurt` の 6 つ目。息 = slow、輪 = freeze。パリィは `by: 'attack'`（成功 = ダメージも effect も なし・よろけない。おしい = 半分の ダメージで effect は つく）。
- `CombatConfig` に `slowTicks 120`・`slowMoveMul 0.6`・`freezeTicks 60`・`thawInvincibleTicks 60`・`noRefreezeTicks 300`。
- `PlayerCombatImpl`: `frozen(): boolean`、`chill(): { slow: number; frozen: number; noFreeze: number }`（のこり ステップ）、`moveMul(): number`（おそい 0.6・ほか 1）。こおって いる 間は `blocksInput()` が true。
- `noMoveInputFor(who, combat)` は `combat.frozen?.()` が true なら 1P・2P とも true。`combat/knockStop.ts` に `chillMulOf(combat: { moveMul?(): number }): number`（`moveMul` が なければ 1）を 足し、`game/step.ts`（`controller.motion.speedMul = …`）と `game/wire/duoPlay.ts`（`m.speedMul = …`）の 式で かける（`combat/chill2P.test.ts` が 2 つの 式の 中に `chillMulOf(` が あるかも 見る）。2P の effect は `createP2Partner` の `hurt`（6 つ目）→ `P2Life.damage` → `PlayerCombatImpl.damage` へ わたす。
- `window.__rikkun.combat.state()` に `chill`（上の 形）と `iceShown: boolean`（体の 氷の 見た目が 出て いる）。
- 見本の `createYokai('yuki_onna').attack()` は 息: 3.9 秒。当たりは 箱では ない（`yokai.test.ts` の 箱と 段階の 確かめから 外した）。背は 1.6。
- テストに ない 所（開発で いっしょに）: 霜と「おそい」の アイコンの 画面ごとの 出し分け（AC19 の 後半・AC42）は UI 検査（`e2e/ui-gate.spec.ts` に 場面を 足す）。

## PR3 の 約束（ペア・出方の くじ・ようかいダマ・実績。テストの 準備で 足した）
- `EVERYWHERE_SPAWN.yuki = { from: 0.1, to: 0.2, pair: 8, onna: 1, jijii: 1 }`（使う ときに 読む。テストが 書きかえる）。`weights` には 入れない。くじの 数 r は `chance` 未満 → のっぺら、つぎに `yuki` の はば、つぎに `bands`。
- **本の 出現の 乱数の 列**は、ペアでも もとの 1 体と 同じ 数だけ 使う。2 人目・8・1・1・場所の ためしは 雪だけの 別の 列。
- ペアは 同じ ステップで 雪じじい → 雪女の 順に 出す（`list()`・二つ名の くじも この 順）。
- `spawnPair(jijii: Vec3, onna: Vec3, opts?: { aiJijii?: boolean; aiOnna?: boolean; title?: YokaiTitle }): { jijii: number; onna: number }`（距離・空き・明るさは 見ない。省くと ai は true）。`window.__rikkun.yokai.spawnPair` も。
- `placeIceWall(owner: number, protect: Vec3, toward: Vec3): boolean`: テスト用。`protect` の 1.5 前に `toward` の 方へ 壁を 出す（AC20）。出せなければ false。
- `window.__rikkun.yokai.damage(id, amount, from)`（E2E 用。`YokaiManager.damage`）。
- `YokaiManagerOptions.onPairDefeat?: (info: { hit1: boolean; hit2: boolean }) => void`: 同じ ペアの 2 人目が たおされた とき 1 回（2 人の どちらも だれかが 1 回以上 当てて いる。`hit1`・`hit2` は 2 体の 合わせ）。`game/wire/creatures.ts` で 実績へ。
- 実績: series `yuki.pair`・id `yuki.pair.1`・stat `yukiPair`・goal 1・名前に「ゆきの ふたり」。`ACHIEVE_DAMA` にも 入れる。
- `YUKI_JIJII`・`YUKI_ONNA` に `dama: { min: 3, max: 7 }`。
- かばうは 雪じじいの ペアの 相手だけ（1 人ずつ 出た 2 体は ペアで ない）。

## 後の PR で 足す 所
- PR4: `drops`、ヌシの わざ `bigball`、プレイヤーの 杖の 壁（矢と 体を 通す）。
