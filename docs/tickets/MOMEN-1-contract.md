# MOMEN-1: テストと 実装の 約束（PR 1 = 夜の強敵。designer 2026-12-27）

テストは この名前で 書く。変えたいときは tester に 戻す。仕様は `docs/design/MOMEN-1.md`（§4.1〜§4.3・§4.11）。書き方と 前からある 名前は `NOPPERA-1-contract.md` と 同じ。

PR 1 の 基準: AC1〜AC12・AC14〜AC16・AC46・AC49・AC52・AC53・AC79〜AC83 の うち、PR 1 の 分（夜だけ。ヌシも ふつうの 突進だけ。朝は 今と同じに 帰る）。

## 先に いる 物
- **のっぺら小僧 PR 1 の 実装**（`src/yokai/everywhere.ts`・`dama`・`circles`）は **実装ずみ**（PR #514）。
- 「攻撃力の 上限」と「速さの 倍率 1」の 名前は、下の `attackCap`・`titleSpeedFixed` で **確定**（PO 2026-12-27）。のっぺら小僧 PR 3 も 同じ 名前を 使う（先に 入った 方が 作り、2 つ 作らない）。

## id と ファイル
| 物 | 名前 |
|---|---|
| 妖怪の id | `ittan_momen`（名前 `いったんもめん`） |
| 値 | `src/content/yokai/ittan_momen.ts` の `ITTAN_MOMEN: YokaiDef` |
| 形 | `src/yokai/models/ittan_momen.ts`（`createYokai(id)` で 作れる。PR 1 は 夜の 顔だけ） |
| どこの国でも の 表 | `src/yokai/everywhere.ts` の `EVERYWHERE_SPAWN` に `bands` を 足す（下） |
| 飛ぶ動きの 数 | `src/yokai/ai/soarTuning.ts` の `SOAR_TUNING` |
| 飛ぶ動きの 係 | `src/yokai/ai/soar.ts`（名前は 目安） |
| テストの 共通の 準備 | `src/yokai/ai/momenTestKit.ts`（世界の 高さは 48 以上。`nopperaTestKit.ts` の 32 では 高い 所が せまい） |
| 通し（AC16） | `e2e/momen1.spec.ts` |

## 並び
`YOKAI_IDS`・`YOKAI_DRAW_ORDER`・`YOKAI_ORDER` は うしろに 足す。`yokaiWeights` の 既定は 1。

## YokaiDef に 書く 値
- `basis`: `{ target: 4, attack: 4, xp: 12, fromFar: true, outOfReach: true }`。`fromFar`・`outOfReach` は **新しい 欄**（書かない = なし。どちらも こわさ ×2。倍率は `FEAR_RULES.fromFar`・`FEAR_RULES.outOfReach`）。体力は 式から 16 に なる（手で 書かない）。`projectile` は 書かない。
- `motion`: `hitSeconds 1.9`・`attackSeconds 6`・`cooldownSeconds 1`・`reach 10`・`speed 5`・`avoidsWater false`
  - 強さの 式が 読む 数（長い 合図・長い あいだ）。本当の 動きの 時間は `SOAR_TUNING` と 道のりで 決まる（いちばん短い 1 周が 361 ＋ 60 = 421 ステップ = 約 7.0 秒）。
- `ai`: `stepUp 0`・`radius 0.5`・`height 1.0`・`flies true`。`eyeHeight`・`turnDegPerSec`・`marksHeight` は アートと 開発が 決める（テストは 登録表から 読む）。`y` は 体の いちばん下。
- `sense`: `{ sight: 24, giveUp: 32, shinobi: true }`。高さの 差は `SOAR_TUNING`（ほかの 妖怪の `sightDy` 6 は 変えない）。
- `drops`: `[{ item: 'cloth', chance: 0.7, max: 3 }]`（PR 4 で マントの 行を 足す）。`dama`: `{ min: 3, max: 7 }`
- `country.base: 0`。`achievement.name`: `いったんもめん`
- `traits`: `soars: true`（**新しい 印**。書かない = false。`yokaiTraits()` にも 出る。高い 所を 飛ぶ 係が 動かす）、`contactMul: 0`（体当たりは いつも なし）、`glowColors`（夜の 布と 目の 色。値は アート）
- `titleSpeedFixed: true`（**新しい 欄**。二つ名の 速さの 倍率を 1 に。`yokaiStrength().speedMul` は 1、`yokaiStats().speed` は 5）
- `attackCap: { normal: 6, nushi: 8 }`（**新しい 欄**。M・二つ名・つよさを ぜんぶ かけた あとで 見る。書かない 妖怪は 今の `ATTACK_CAP` 16）
- `colors`・`head` は アート（テストは 登録表から 読む）

## EVERYWHERE_SPAWN に 足す 物
```ts
/** くじの 数 r（0 以上 1 未満）が from 以上 to 未満 なら その 種類 */
bands: { ittan_momen: { from: 0.2, to: 0.25 } }
```
- くじの 数 r は 1 回だけ 引く。**先に `r < chance`（のっぺら小僧）を 見て、そのあと `bands`**。`bands` では 乱数を もう引かない。だから のっぺら小僧の 当たる 回は 変わらない。0.10 以上 0.20 未満は 雪の 2 人の 分（まだ 何も 書かない）。
- テストが 一時的に 書きかえる（`chance = 0`・`from: 0, to: 1` で いつも 一反木綿）。使う 時に 読む。
- もとの 妖怪を 出す（引き直さない）とき: `yokaiWeights.ittan_momen` が 0・よるで ない・空が 見えない・もう 1 体 いる・体が 入らない。
- 出る 高さ: その場所の 床 ＋ 4 と、プレイヤーの 足 ＋ 12 の 高い方（仕様 §4.2）。よこの 場所・向き・二つ名は、くじの ない 時と 同じ。
- 当たった 回も、出現の 乱数の 列は くじの ない 時と 同じ 数だけ 使う（つぎの 妖怪が ずれない）。動きに 使う 乱数も 別の 列。

## SOAR_TUNING の キー（飛ぶ動きの 調整表）
| キー | 値 | 中身 |
|---|---|---|
| `circleHeight` | 12 | プレイヤーの 足からの 高さ（ブロック） |
| `circleRadius`・`circleSlack` | 8・2 | まわる 輪の 半径と ゆるみ（よこ 6〜10） |
| `minGroundGap` | 4 | まわる とき、真下の ブロックとの あき |
| `climbMax` | 4 | 山を よける とき、`circleHeight` より 上がって よい 高さ（足から 16 まで）。たりなければ 反対まわり |
| `noticeDy`・`chaseDy` | 16・24 | 気づく・追って いる 間の 高さの 差（まで。体の いちばん下 と プレイヤーの 足）。`chaseDy` を こえたら、よこの `giveUp` 32 を こえた 時と 同じ 忘れ方 |
| `circleMinSteps` | 60 | 気づいた あと・上がった あと、合図まで まわる ステップ（これ以上） |
| `windupSteps`・`aimLockStep` | 60・30 | 合図の 長さと、向きが 決まって 影が 出る ステップ |
| `diveSpeed` | 14 | 突進の 速さ（ブロック/秒） |
| `aimHeight` | 0.9 | ねらう むねの 高さ（足から） |
| `hitMargin` | 0.4 | 当たりの 半分の はば ＝ 体の 半分（0.5。ヌシ 0.75）＋ これ |
| `overshootSteps`・`overshootDistance` | 12・2 | 行きすぎ（ステップ・ブロック） |
| `lowHeight` | 0.5 | 行きすぎ・隙・よろけの 高さ（地面・水面から） |
| `recoverSteps`・`recoverSway` | 120・0.5 | 隙の 長さと、よこの ゆれ（±） |
| `riseSpeed` | 6 | 上がる 速さ（ブロック/秒） |
| `giveUpSteps` | 600 | 攻撃を 始められない まま これだけ たつと 去る（`leave` の `why` は `'forget'`）。数え方は 下 |

体の 大きさ（二つ名）で 変わるのは 体の 半分だけ。`hitMargin`・高さ・時間は 変わらない。

**`giveUpSteps` の 数え方**（仕様 §4.3）
- 0 から 数え始める 時: 出た・追う人が いなくなった・気づいた・攻撃（または よろけ）が おわった。攻撃と よろけの 間は 数えない。
- `idle` の 間も、`circle`・`rise` の 間も 数える。手で 出した 子も 同じ。
- **例外: ヌシ（`title` が `'nushi'`）は `giveUpSteps` では 去らない**（`why` が `'forget'` の `leave` は 出ない）。まわりつづけ、攻撃できる ように なれば 攻撃する。朝は 今の 決まりどおり 去る（`'dawn'`）。
- 追う人が いなくなる のは、よこ 32・高さの 差 24 を こえた 時と、ねらえなく なった 時だけ。**屋根などで 見えない だけでは いなくならない**（`loseSightSteps` は 使わず、`circle` の まま まわる）。
- 忘れた あとは 今の 忘れ方（`state` は `'search'` → 休む）。`phase` は `idle`。

## 当たりの 箱（PR 1。見本 6 版に 合わせた 版 2026-12-28）
- プレイヤーの 刀・すで・矢（`raycast`・`raycastAll`・`aimBoxes`・はね返した 火の玉）を 受ける 箱は 3 個 = 体の 箱（はば 1.0・高さ 1.0）＋ `soarTuning.ts` の `SOAR_HURT_BOXES`（大きな 顔の 布〔はば 約 1.85〕と 胴の 2 個）。手と 細い しっぽは 当たらない。二つ名の 体の 大きさが かかる。
- 体の 箱だけを 使う 物は 変えない: ぶつかる・ブロックを 置けない 範囲（`occupies`）。一反木綿が プレイヤーに 当てる 範囲・影の 大きさ・AC7（いっぱいに 引いた 矢だけが とどく）も 変えない。
- 形: 1 枚の 曲がる 面（`models/ittan_momenCloth.ts`。「妖怪は 箱で 作る」の 例外、オーナー OK 2026-12-28）。三角形 244・描画 4 回（おもて・うら・手の 2 色）。

## 窓口
- `YokaiManager.soarInfo(id): SoarInfo | null`（`soars` で ない 妖怪・いない id は null）
```ts
type SoarPhase = 'idle' | 'circle' | 'windup' | 'dive' | 'overshoot' | 'fall' | 'recover' | 'rise';
interface SoarInfo {
  phase: SoarPhase;
  /** その 段の 何ステップ目か（段に 入った ステップが 0） */
  step: number;
  /** ねらって いる 人。合図から 隙の おわりまで 変わらない */
  who: 1 | 2;
  /** 決まった ねらい（むね）。合図の 30 ステップ目から 行きすぎの おわりまで。ほかは null */
  aim: { x: number; y: number; z: number } | null;
  /** 地面の 影。aim と 同じ 間だけ。中心・向き（度）・長さ・はば = 当たる 所と 同じ */
  shadow: { x: number; z: number; yawDeg: number; length: number; width: number } | null;
}
```
  - `idle` = 気づく 前と、忘れた あと。`fall` = 壁・屋根で 止まった、または パリィされて、真下の 0.5 まで 落ちる 間。壁の あとは `fall` → `recover`、パリィの あとは よろけ（今の `stagger(id)`）→ `rise`。
  - 影の はば: ふつう 1.8、ヌシ 2.3。
- 今ある `state` との 組: `windup`〜`recover` は `'attack'`、`circle`・`rise` は `'chase'`。
- `window.__rikkun.yokai.soar(id)` = `soarInfo(id)` と 同じ（`src/yokai/hook.ts`）。
- 今ある 物を そのまま 使う: `spawn('ittan_momen', x, y, z, { title, m, ai })`（`y` は 体の いちばん下。高さは 直さない）・`list`・`events`・`setHp`・`stagger`・`raycast`。
- 出来事 `spawn` の `position.y` は、出た 空の 高さ（体の いちばん下。床の 高さでは ない）。
- 地面の 影は `YokaiManager.group` に 描く（AC46 の 数に 入る）。
- `attackNow(id)`: その場で 合図を 始める。`hitInSteps` = 60 ＋ 今の 場所からの 道のりの ステップ。線が 通らなければ null。

## PR 1 の テストで 気をつける 所
- AC10（20,000 回）は、毎回 `clear()` して「ほかに いない」に する。前と 後の くらべは、`yokaiWeights.ittan_momen` を 0 と 1 に して 同じ シードで 見る。
- AC46（夜）: ふつう 三角形 252・描画 21 以下、おやぶん 300・25 以下、たいしょう 356・33 以下、ヌシ 404・37 以下（頭の印・ひとだま 込み。`setNickMarks` の あとで 数える）。影・星・ハートは 足して ＋100・＋6 以下。
- AC79・AC80・AC83: プレイヤーの 頭の 上に 小さい 屋根（5×5・足から 3 の 高さ。3×3 だと よこ 10 から 線が 通る）を 置くと、攻撃が 始まらず 600 ステップ まわりつづける（輪 1 周は 約 603 ステップ）。まわる 向きは 決まって いない ので、山は 出る 所の **両がわ**に 置く。
- `SOAR_TUNING` の 表を くらべる 今の テストに `climbMax: 4` を 足す。

## いっしょに 直す 今の テスト（tester）
- `content/yokai/registry.test.ts`: 表に 1 種、`traits` の `none` に `soars: false`、並び 2 つ、体力 16・攻撃力 4。「どこかで 出る」は `EVERYWHERE_SPAWN.bands` も 見る。
- `ai/nopperaSpawn.test.ts`: AC20 の 列（`noppera-before.json`。**作りなおさない**）を くらべる 所は、`yokaiWeights.ittan_momen = 0` に する。
- `strength.test.ts` の 種類の 表、`variants.test.ts`・`yokai.test.ts` の 種類の 数。安全のきまりの 例外は 仕様 §4.1 の 3 つだけ。

## 開発で いっしょに 直す（テストが 落ちて 教える）
実績の ようかいダマの 表（`dama/achieveDama.ts`）・メダルの 絵・`content/__snapshots__/content.json`（`npx vitest run -u src/content` で 更新して 差分を 読む）。

## 後の PR で 足す 名前（まだ 決めない）
PR 2 昼・仲良し、PR 3 乗る・ゲージ（`SOAR_TUNING` とは 別の 表）、PR 4 ヌシの わざ・マント、PR 5 まきつき。その PR の 前に、ここへ 節を 足す。

## 段階 1: 昼の一反木綿は おとなしい（不具合直し。tester 2027-01-02）

決定は `docs/decisions/2027-01-02-ittan-momen-day.md`、仕様は §4.2。仲良し・ハート・追従・保存・乗る は 作らない。

### 名前
- `ai/soarTuning.ts` に `MOMEN_DAY` を 足す（`SOAR_TUNING` とは 別の 表。使う 時に 読む。テストが 一時的に 書きかえる）。

| キー | 値 | 中身 |
|---|---|---|
| `intervalSteps` | 600 | 昼の くじの 間かく |
| `chance` | 0.01 | 1 回の 当たる 確率 |
| `minDist`・`maxDist` | 12・28 | プレイヤーから よこの 出る 場所 |
| `height`・`bob` | 3・0.5 | 地面からの 高さと ゆれ（±） |
| `speed` | 1.5 | ふわふわの 速さ |
| `fleeDistance` | 5 | たたかれたら はなれる きょり |
| `changeSteps` | 180 | 夕方に 上がる・朝に 降りる 長さ |
| `lonelyRange`・`lonelySteps` | 24・18,000 | この きょりに だれもいないまま これだけで いなくなる |

### ふるまい（テストが 見る こと）
- 昼の 子 = 時刻が `day`（朝の `dawn` も 同じ 姿）の 二つ名なしの 一反木綿。手で 出した 子・たこで 呼んだ 子・自動で 出た 子の どれも 同じ。
- `state` は `'attack'` に ならない。`soarInfo().phase` は `windup`〜`recover` に ならない。`attackNow` は `null`（夕方も 同じ）。
- `damage()` は 0 を 返し、体力は へらず、`fleeDistance` だけ よこに はなれる（180 ステップ以内。`knock` の 大きさに よらない）。たおれない・落とし物なし。
- `aimBoxes()`（引数なし = 弓の 自動ねらい）に 昼の 子を 入れない。`aimBoxes('melee')`（すで・刀の 当て助け）には 入れる（PO OK 2027-01-02）。`raycast` は 今のまま（たたける・矢が 当たる）。
- `yokaiWander = false` の ときは、ふわふわの 移動を 止める（高さは 合わせる）。
- 昼の 子は `giveUpSteps` の `leave` も、`yokaiForgetSteps` の `leave` も 出ない。`lonelySteps` で いなくなる（手で 出した 子も）。64 より 遠いと 消える のは 今のまま。
- 夕方: `changeSteps` で 高さ 12。攻撃しない。夕方の 間は `giveUpSteps` を 数えない。夜に なれば 今の 夜の 動き。顔は 昼のまま（#522）。
- 朝: 二つ名なしは 帰らない。`changeSteps` で 高さ 3、体力は 最大、`leave`・`defeat`・`drop` なし。合図〜隙の とちゅうは、隙が おわってから。たこで 呼んだ 子も 同じ。二つ名は 今と同じに 帰る。

### 昼の くじ（今の コードと ちがう 所）
- 今は 陸の 妖怪の 出る 間かく（300・地下 480）の 中で、夜の はば `bands`（5%）を 使って 引き、数の 上限に 空きが ないと 引かない。出る 高さは 夜と 同じ（足 ＋ 12）。
- これからは: **自分の タイマー**（`intervalSteps`）と **自分の 確率**（`chance`。`bands` は 見ない）。`yokaiSpawnInterval` と 数の 上限に よらない。乱数は 今の `dayMomenRng`（夜の 列を ずらさない）。
- 昼の 子は 数の 上限（地上 3・世界 5）に 数えない。`yokaiAutoSpawn = false`・`yokaiWeights.ittan_momen = 0`・地下の 人・`noSpawnAt`・`canSpawnAt`・屋根・水 では 出ない。`light` の 明るさは 見ない（今は たいまつの 光で 外れる）。
- 高さは 床 ＋ `height`。二つ名は つけない。世界に 1 体まで（今の `skyAt` と 同じ 数え方）。

### たこの 呼び出し
- `spawnFromKite` は、一反木綿が いれば（`dying`・`leaving` を のぞく）`false`。
- `duo/p2Gadgets.ts`: たこを おろす（もう 1 回・持ちかえ・`clear()`）と 待ち時間を 取り消す。あげ直すと 30 秒から。1P・2P は 同じ 部品。

### テスト
- `ai/momenDay.test.ts`（新）・`duo/p2Gadgets.test.ts` の「たこで 一反木綿を 呼ぶ」・`e2e/momen1.spec.ts` の 昼の 1 本。

### 夕方の ダメージ（PO 決定 2027-01-02）
- 夕方（上がる とちゅうも、上がりきった あとも）は 昼と 同じ: `damage()` は 0、体力は へらない、大きな ダメージでも たおれない・落とし物なし、`fleeDistance` はなれる、`aimBoxes()` に 入れない。顔は 昼のまま。
- 夕方の 子は まわらない（上がる だけ）。`yokaiWander = false` の ときは よこに 動かない。

## PR 5: まきつき落とし（仕様 §4.12・1.9 版。tester 2027-01-02）

テスト: `src/yokai/ai/momenGrab.test.ts`、通し（AC66）`e2e/momen5.spec.ts`。

- `soarTuning.ts` に `GRAB_TUNING`（テストが `chance` を一時的に書きかえるので `as const` にしない。使う時に読む）:
  `chance 0.4・windupSteps 90・downSteps 60・aimLockStep 60・speed 7・reach 1.5・flashSteps 18・overshootSteps 17・overshootDistance 2・missRecoverSteps 150・wrapSteps 27・liftSteps 120・liftHeight 8・topSteps 30・mashCount 4・mashGapSteps 6・cooldownSteps 1200・headroom 10・releaseSearch 8`
- `ai/grab.ts`（純粋な関数）:
  - `nextMove(prev: 'dive' | 'grab' | null, r: number): 'dive' | 'grab'`（null と grab の次は dive。dive の次は `r < chance` で grab）
  - `grabDamage(height: number, hp: number, noFallHurt: boolean): number`（4 未満 0・6 未満 1・8 未満 2・8 以上 3。`hp - 1` をこえない。noFallHurt は 0）
- `SoarInfo` に足す: `move: 'dive' | 'grab'`（`phase` が `idle` のときは `'dive'`）、`blueFlash: boolean`（まきつきの合図の step 0〜17 だけ true）、`shadow.kind: 'band' | 'dots'`。
- `phase` に `'hold'` を足す（つかまえてから、はなすまで。`state` は `'attack'`）。まきつきは `windup`（90）→ `dive` → `hold` → `rise`（はなしたステップ）。よけられたら `dive` → `overshoot`（17）→ `recover`（150）→ `rise`。壁・屋根は今の `fall` → `recover`（150）。`hold` のあとに `recover`・`fall` は無い。
- `attackNow(id, 'grab')`（`YokaiMoveName` に `'grab'`）: まきつきの合図を始める。始められない（頭の上の空き 10 未満・はなす所が無い・水の中・`grabAllowed` が false・20 秒以内）なら null。`attackNow(id)` は今のまま突進。
- `YokaiManagerOptions.grabAllowed?: (who: 1 | 2) => boolean`（画面を開いている・ロープなど。自然の抽選でも、false なら突進）。
- むてき（`combat.invincibleTicks() > 0`）の人はすりぬける。パリィの窓口はまきつきの結果に影響しない（よろけない）。
- `YokaiManager.grabInfo(): GrabInfo | null`
```ts
interface GrabInfo {
  id: number;
  who: 1 | 2;
  stage: 'wrap' | 'lift' | 'top' | 'fall' | 'land';
  step: number; // その stage の何ステップ目か（入ったステップが 0）
  hold: { x: number; y: number; z: number }; // このステップの プレイヤーの足の場所（つなぎ込みが そのまま置く）
  presses: number;
  releaseHeight: number | null; // はなした時の足の高さ（つかまった地面から）。はなす前は null
}
```
  - `land` は 1 ステップだけ（hold は床の上）。このステップで `grabLand(表の いたみ, 'ittan_momen')` を 1 回だけ呼ぶ（0 でも呼ぶ。むてきが つくため）。表の いたみは 高さだけで決める（M・二つ名・つよさを かけない）。つぎのステップから null。`combat.damage` は呼ばない。
  - はなしたあと 90 ステップ以内に `land`。
- `YokaiManager.grabPress(who: 1 | 2): void`（ジャンプか たたく を押した瞬間に 1 回。`wrap`・`lift`・`top` の つかまった人の分だけ数える。前に数えた押しから 6 ステップ未満は数えない）
- `damage(..., who)` が つかまっていない人の当たりなら、そのステップではなす（`stage` が `fall`）。
- `window.__rikkun.yokai.grab()` = `grabInfo()`。
- 画面: れんだの絵 `[data-testid="momen-mash"]`（中に丸 `[data-testid="momen-mash-dot"]` 4 つ。押した分は `data-on="1"`）。`wrap`・`lift`・`top` の間だけ出る。
- つなぎ込み: つかまっている間と着地のあと 90 ステップは むてき。着地のあと 30 ステップは ジャンプ・たたく・ほる・右クリックが出ない。カメラの距離は 30 ステップで 6、着地して 30 ステップで 4。
- **プレイヤーがわの窓口**（マネージャが 自分で呼ぶ。1P は `opts.combat`、2P は `YokaiPartner` に 同じ名前で足す）:
  - `setGrabbed(on: boolean): void` — つかまえた時に true。`grabLand` の直前（と、取りやめた時）に false。
  - `grabLand(amount: number, by: YokaiKind): number` — 着地。実際に へった数を返す。
- `PlayerCombatImpl`（本物。テストは これを使う）:
  - `setGrabbed(true)` の間は `damage()`・熱・`debugDamage` を 受けない（false を返す）。落下の 高さは 数えない（着地で 落下ダメージが 二重にならない）。
  - `grabLand`: `deps.noFall()` が true（天使の弓・街の中・もめんの マントは ここに重ねる）か、あしが `ninja_tabi` なら 0。ほかは `min(amount, hp - 1)`。防具の `cut` は 通さない。むてきの間でも 通る。そのあと（0 でも）むてき 90 ステップ。
- 2P: 2P が つかまったら `grabInfo().who` は 2、`hold` は 2P の足の場所。1P には 何もしない（道の上に いても すりぬける）。つかまった本人（`damage` の `who`）の当たりでは ほどけない。
- **自然の抽選**も `attackNow(id, 'grab')` と 同じ条件（空き・はなす所・水・`grabAllowed`・20 秒）を見る。だめなら 突進。
- まきついた顔は つかまった人の カメラを向く（まきつく間に回る）。窓口 `viewYawDeg?(): number`（度。`PlayerCombatImpl` と `YokaiPartner` に同じ名前。無ければ飛んできた向きのまま）。
- カメラのひき: 1P は `CameraRig.pull = { extra, weight }`（肩の点からの距離に `extra` を足す。`distanceToPivot` が 4 → 6）、2P は `camFx.extra`。
- つかまっている間は `PlayerCombatImpl.blocksInput()` が true（引いていた弓・ためわざは出さずにやめる）。`createGrabControl().step(i, out?)` の `out` を渡すとそこへ書く（本番は使い回す）。
- `ai/grabControls.ts`（つなぎ込みの 純粋な部品。1P・2P で 1 つずつ作る。本番の入力・カメラは これを通す）:
```ts
createGrabControl(): {
  step(i: {
    stage: 'wrap' | 'lift' | 'top' | 'fall' | 'land' | null; // この人が つかまっていれば その stage
    jump: boolean; primary: boolean; secondary: boolean;     // Action の「押している」（キーも パッドも 同じ）
    screenOpen: boolean;                                     // もちものなどの画面
  }): {
    press: boolean;        // true の ステップに grabPress(who)。wrap・lift・top で jump か primary を 押した瞬間だけ（同じステップに両方でも 1 回）。screenOpen なら false
    jump: boolean; primary: boolean; secondary: boolean;     // ゲームに わたす値
    cameraExtra: number;   // カメラの距離に足す 0〜2。つかまって 30 ステップで 2、着地して（null に なって）30 ステップで 0
  };
}
```
  - わたす値は、つかまっている間と、`null` に なってから 30 ステップは 全部 false（`primary` は ほる・たたく、`secondary` は 右クリック）。30 ステップの あとも、おしっぱなしの ボタンは いったん はなすまで false。
- ヌシの「おりかえし急降下」と まきつきの 組み合わせ（おりかえしの番は変わらない）は、おりかえしを作る **PR 4** で テストを足す。PR 5 の ヌシは ふつうの突進の番だけ。

## PR 2: たこで 仲良し・ついてくる・保存・実績 1 つ（tester 2027-01-02）

基準: AC11（友だちを 数えない）・AC20〜AC28・AC42（友だちの 分）・AC46（友だち）・AC51（仲良し）・AC70・AC72。乗る・ゲージ・2 人乗りは 作らない。

テスト: `ai/momenFriend.test.ts`・`save/momenSave.test.ts`・`achievements/momen.test.ts`・`ui/momenHint.test.ts`・`models/ittan_momen.test.ts`（友だちの 形）・通し（AC26）`e2e/momen2.spec.ts`。

### 置き場と 数
- `YokaiManager.ts` は 797 行（上限 800）。中身は 新しい ファイル（`ai/momenFriend.ts` など）に 置き、マネージャは つなぐだけ。
- `YokaiConfig.momenFriendSteps: 1800`（進みの 合計。ハートは 1/3・2/3・全部。テストと `settings.set` が 短くする）。
- `ai/soarTuning.ts` に `MOMEN_FRIEND`（名前は 目安。テストは 値の ふるまいを 見る）: はんい 12・へらない 300・そのあと 4 ステップに 1・まわる 半径 3・ついてくる うしろ 3／高さ 1.5／速さ 8・ワープ よこ 24／高さ 16／道が ふさがる 120・休む 前 2／高さ 0.5／左右 30 度・固定まで 15／6 ブロック／30 度・とける 60 度で 60 ステップ。

### 窓口
- `YokaiManagerOptions` に 足す:
  - `kiteOf?: (who: 1 | 2) => Vec3 | null`（その 人の たこの 場所。上げて いなければ null）
  - `onMomenFriend?: (who: 1 | 2) => void`（仲良しに なった ステップに 1 回。読みこみでは 呼ばない）
- 見て いる 向きは 今の `viewYawDeg()`（`PlayerCombatImpl`・`YokaiPartner`。度。0 = 北・90 = 東）。無ければ 固定しない。
- `YokaiManager`:
  - `momenBond(id): { progress, hearts: 0|1|2|3, stage: 0|1|2|3, friendOf: 1|2|null, pinned: boolean, heartsShown: boolean } | null`（一反木綿で なければ null。`stage` 0 = よろこんで いない）
  - `momenFriend(who): number | null`（その 人の 友だちの 今の id。出て いなければ null）
  - `hasMomenFriend(who): boolean`（2P が いなくても true の まま）
  - `serializeMomen(): { p1: Vec3 | null; p2: Vec3 | null } | null`（null・p が null = 友だちなし。場所は 友だちの 足もと）
  - `restoreMomen(data: unknown): void`（読めない 中身は 友だちなし。今いる 友だちは いったん 消して 入れかえる。次の ステップに 出る。遠ければ そばへ）
  - `spawnFromKite(position, yawDeg, who = 1)`: 友だちの いる 人は false。友だちは「1 体まで」に 数えない。
- `window.__rikkun.yokai.momen(id)` = `momenBond`、`yokai.momenFriend(who)`。
- 友だち: `damage` は 0（押されも はなれも しない）・`pull` で 動かない・`aimBoxes`（bow・melee）・`raycast`・`raycastAll`・`occupies` に 入れない・妖怪の 数に 数えない。`yokaiWander` が false でも ついてくる・よろこぶ 動きは する。`lonelySteps`・64 ブロックでは 消えない。
- 2P の 友だち: `partner()` が null の 間は 出さない（`targetable` false は 消さない）。
- `IttanMomen.setFriend(on: boolean)`: 水色の リボン。友だちは いつも 昼の 顔。

### セーブ・実績・画面
- `SaveDeps.momen?: SaveExtra` → `meta.momen`（`SAVE_VERSION` は 上げない）。`game/wire/save.ts` で つなぐ。
- 実績 `momen.friend.1`（stat `momenFriend`・名前「いったんもめんと なかよし」・5 ダマ）。`AchievementSystem.feedMomenFriend()`。つなぎ込みは `withWho(who, …)`。メダルの 絵も 足す。
- ハート: `[data-testid="momen-hearts"]` の 中に `[data-testid="momen-heart"]` 3 つ（ついた 分は `data-on="1"`）。昼の 子の 頭の 上、`heartsShown` の 間。2 人プレイは それぞれの 半分。
- `ui/momenHint.ts`: `momenKiteHint({ dist: number | null, night, flying, hasFriend, kite: 'hand' | 'hotbar' | 'none' }): { bubble, button, slot }`（AC72。`dist` は 昼の 子までの よこ）。本番の 表示も これを 通す。

### テストの 決め（仕様に 書いて いない 所。PO が 変えて よい）
- 友だちの いる 人が たこを あげても 呼ばない。
- 実績は 今の しくみ（世界で 1 回。帯は なった 人の 半分）。仕様 §4.11 の「人ごとに 1 回」とは 違う。

## PR 3: 乗る・飛ぶ・降りる・ゲージ・2 人乗り・実績 1 つ（tester 2027-01-02）

基準: AC29〜AC45・AC47・AC48・AC51（さんぽ）・AC71・AC73・AC76・AC77・AC86〜AC93。AC49・AC74（UI 検査）・AC53・AC54・AC78（オーナー・perf）は ここの テストに ない。AC34 の「作る列が 1.2 倍以下」も perf で 見る。

テスト: `ai/momenRide.test.ts`（乗る・飛ぶ・2 人）・`ai/momenRideLand.test.ts`（降りる・ゲージ・はんい・保存）・`ai/momenRideParts.test.ts`（純粋な 部品）・`ai/momenRideKit.ts`（共通の 準備）・`ui/momenRideHint.test.ts`・`achievements/momen.test.ts`・`models/ittan_momenRide.test.ts`・通し `e2e/momen3.spec.ts`。

### 置き場
- `YokaiManager.ts`（800 行 近い）には つなぎだけ。中身は `ai/momenRide.ts`。`game/wire/duoPlay.ts` は 800 行なので **先に 分ける**。つなぎ込みは `game/wire/momenRide.ts`（1P・2P 同じ 部品）。
- 数: `ai/rideTuning.ts` の `RIDE_TUNING`（テストが 書きかえるので `as const` に しない。使う時に 読む）。

| キー | 値 | | キー | 値 |
|---|---|---|---|---|
| `forwardSpeed`・`slowSpeed` | 7・3 | | `directHeight`・`descendSpeed` | 3・4 |
| `backSpeed`・`upSpeed`・`downSpeed` | 2・4・4 | | `landCooldownSteps` | 30 |
| `turnDegPerSec`・`easeSteps` | 90・30 | | `searchRange`・`searchEverySteps` | 48・30 |
| `speedSlew` | 4（ブロック/秒 を 1 秒で） | | `threatRange`・`threatDy` | 10・6 |
| `aheadEverySteps` | 10 | | `seaGiveUpSteps` | 3600 |
| `ceiling`・`ceilingSample`・`worldTopGap` | 24・16・8 | | `drain`・`charge`・`kiteCharge` | 1・3・9 |
| `ceilingDropSpeed`・`floorGap` | 3・0.5 | | `boardRange`・`camDistance`・`camSteps` | 4・7・30 |
| `bodyWidth`・`bodyHeight` | 1.2・2.4 | | `hintSteps`・`hintRides` | 300・3 |

- `YokaiConfig` に 足す（`settings.set` で E2E が 短くする）: `momenGaugeSteps 108000`・`momenRideMinSteps 7200`・`momenNoticeSteps 3600`。

### `YokaiManager` の 窓口
```ts
momenRideTarget(origin: Vec3, dir: Vec3, who: 1|2): number | null; // 乗る ねらい。固定中の 自分の 友だち、または 持ち主が 乗っている 友だち（はば 2.0・高さ 1.5 の 箱）
momenMount(who: 1|2, origin: Vec3, dir: Vec3): 'front' | 'back' | 'sleepy' | 'refuse' | 'wait' | 'none';
momenRideInput(who: 1|2, input: RideInput): void; // その ステップの 入力。つぎの update だけに きく（呼ばない ステップ = 手を はなした）
momenRide(who: 1|2): RideInfo | null;
momenGauge(who: 1|2): number;            // 友だちが いなければ 0
setMomenGauge(who: 1|2, n: number): void; // テスト用。0〜momenGaugeSteps に おさめる
momenSaveSpot(who: 1|2): Vec3 | null;     // 乗っている 間の セーブに 書く 足もと（見つけた 安全な所。なければ 乗った所）。乗っていなければ null

interface RideInput { forward: boolean; back: boolean; left: boolean; right: boolean; up: boolean; down: boolean;
  getOff: boolean /* 降りるを 押した 瞬間 */; yawDeg: number /* その 人の カメラの 向き（マウス・右スティック こみ） */ }
interface RideInfo {
  id: number; owner: 1|2; seat: 'front'|'back';
  stage: 'fly' | 'down' | 'auto' | 'off'; // down = 降りている とちゅう。auto = 時間切れ・乗れないはんい（入力は きかない）。off = 降りた ステップ（1 ステップだけ）
  hold: { x: number; y: number; z: number }; // この人の 足もと（布の 波を 入れない。off では 地面）。つなぎ込みが そのまま 置く
  yawDeg: number; // 布の 向き。前の 人は つなぎ込みが カメラの 向きに 書く。うしろの 人の カメラには 書かない
  speed: number;  // 前への 速さ（ブロック/秒。うしろは 負）
  gauge: number;  // 持ち主の ゲージ
}
```
- `momenMount`: `'none'` = ねらっていない・4 ブロックより 遠い・固定して いない（今の 右クリックの まま）。`'sleepy'` = ゲージが `momenRideMinSteps` 未満。`'refuse'` = `rideAllowed` が false・体（1.2×2.4）が 入らない・乗れないはんいの 中（首を ふる。右クリックは 使う）。`'wait'` = 降りて 30 ステップ以内（何も しない）。
- 向き: 0 = 北・90 = 東（カメラと 同じ）。`right` で 増える。布の 向き = 乗った ときは 友だちの 向きの まま。前・うしろ・左右の 入力が 入ってから、前の 人の `input.yawDeg` ＋ A・D の 分へ なめらかに 向く（`alignDegPerSec`）。カメラに 足す 分は `RideInfo.camTurnDeg`（A・D の 分だけ）。
- 降りる: 前の 人の `getOff` だけ。友だちの 体と 真下の 面の 差が 3 以下なら、つぎの update で `off`。3 より 高ければ `down`。`down` の 間は `up` だけが `fly` に もどす。
- 出来事（`YokaiManagerOptions`）: `onMomenMount?(who, seat)`（たこを おろす）・`onMomenNotice?(who)`（のこり 1 分。持ち主。1 回の 飛行で 1 回）・`onMomenRideStep?(who)`（持ち主。飛んでいる 1 ステップごとに 1 回。実績）・`onMomenRefuse?(who)`（自分で 降りるを 押して、降りる所が ない）。
- つなぎ込みが わたす 物（`YokaiManagerOptions`。無ければ「何も ない」）:
  - `rideAllowed?(who)`（地上・いす・だっこ・おふだ・まきつき）、`rideDown?(who)`（やられて いる）
  - `terrainHeight?(x, z)`（生成の 地形の 高さ。上の 上限。1 ステップに 9 回 まで）
  - `rideRemaining?(x, z, yawDeg): { band: number; near: number }`（まだ 絵の ない 列までの 残り距離。10 ステップに 1 回 まで）
  - `noRideZones?(): readonly { x0: number; z0: number; x1: number; z1: number }[]`（本番は 空）
  - `noLandAt?(x, y, z)`（がしゃどくろ・アスレチック）
- 乗っている 人は どの 妖怪にも ねらわれない。友だちは 乗っている 間も 体力が へらない。
- 保存: `serializeMomen()` の `p1`・`p2` に `gauge`・`noticed`・`rides` を 足す（場所の キーは 今のまま）。無い・数で ないゲージは 満タン、はんいの 外は おさめる。読みこんだ 直後は 乗っていない。乗っている 間の プレイヤーの 場所は `momenSaveSpot` を 書く（`game/wire/save.ts`）。

### 純粋な 部品
- `ai/rideControls.ts`
  - `readRideInput(actions: Pick<ActionState,'isDown'|'wasPressed'>, yawDeg): RideInput`（W/S/A/D・ジャンプ = up・`run` = down・`secondary` の `wasPressed` = getOff。`alwaysRun` は 見ない。ActionState を 止める（block）前に 読む）
  - `RIDE_BLOCKED: readonly Action[]`（乗っている 間 ゲームに わたさない。`primary`・`secondary`・`drop`・`dropStack` を ふくむ）
  - `createRideCamera(): { step(riding: boolean, base?: number): number }` = カメラの 距離に 足す 分。base（既定 4）＋ これが 30 ステップで 7、降りて 30 ステップで base
- `ai/rideSpot.ts`: `findRideSpot(world, from: Vec3, opts: { range: number; threats?: readonly Vec3[]; zones?; noLandAt? }): Vec3 | null`（§4.7 の 安全な所で `from` から よこで いちばん 近い所。足もとの 座標。threats は 足もと。48 が 妖怪の 距離だけで ぜんぶ だめなら、その 条件だけ はずして いちばん 遠い所）
- `ai/rideAhead.ts`: `rideSpeedCap(band, near): number`（near が 4 以下 → 0。band 32 以上 → 7、16 以下 → 3、間は 直線）、`remainingAhead(drawn: (x, z) => boolean, x, z, yawDeg): { band: number; near: number }`
- `ui/momenRideHint.ts`
  - `momenRideHint({ pinned, aimed, dist, gauge, minGauge, pad }): { show, strong, icon: 'ride'|'sleepy', button: 'mouse'|'l2' }`（AC73）
  - `momenFlyHint({ seat, rides /* この 乗りで 何回目 */, step /* 乗ってからの ステップ */, pad }): { items: readonly ('up'|'down'|'off')[]; device: 'key'|'pad' } | null`（前の 人の はじめの 3 回・300 ステップ）
- 実績: `momen.ride.1`（stat `momenRide`・goal 3600・名前「おそらの さんぽ」・3 ダマ）、`AchievementSystem.feedMomenRide()`（1 ステップ 分）。メダルの 絵も 足す。

### 形・絵・画面
- `IttanMomen.setRide(look: { go: number; up: number; turn: number; dip: number } | null)`（go 0〜1・up −1〜1・turn −1〜1）と `rideSeat(back: number, out: THREE.Vector3)`（首から `back` ブロック うしろの 席の 世界の 位置）。
- すわる絵: `public/models/char/{girl,boy}/sit_front.png`・`sit_back.png`（各 2048×256。256 の コマ × 8 方向。8bit RGBA）。こい 1 ドットの ふち（見本は `momen/ride/src/outline.py`）。
- 画面: ゲージ `[data-testid="momen-gauge"]`（2P は `momen-gauge-p2`。中の `[data-testid="momen-gauge-fill"]` の はばが 割合。数字は 出さない。のこり 1 分から `data-low="1"`）。操作の絵 `[data-testid="momen-fly-hint"]`。＋（`#crosshair` と 2P の 半分の ＋）は 乗っている 間 かくす。
- 窓口: `window.__rikkun.yokai.ride(who)` = `momenRide`（写し）、`yokai.momenGauge(who)`、`yokai.setMomenGauge(who, n)`、`yokai.restoreMomen(data)`。

### テストの 決め（仕様に 書いて いない 所。PO が 変えて よい）
- 「飛んでいる 間」= 乗っている 間ぜんぶ（低く 止まっていても、うしろの 人は 降りられない）。
- 実績の 時間は 持ち主の 飛行で 数える（2 人乗りでも 1 ステップに 1）。
- 操作の絵の「はじめの 3 回」は 人ごとに 数えて セーブに 入れる（`rides`）。うしろの 人には 出さない。
- 世界の はしは 今の `bodyInWall`・読みこんで いない 列（`canBe`）。

### PO の 判断（テストレビューの あと 2027-01-02）
- うしろに 乗っている 人の 友だちは、そのまま ついてくるか その場で 待つ。その人の ゲージは へらない。
- 乗っている 間は、友だちの ハート（`momen-hearts`）を 出さない（乗られている 子。降りると また 出る）。

### 足りなかった 口（レビュー 5）
- `PlayerCombatImpl.setRiding(on)`（2P は `YokaiPartner` に 同じ名前）: マネージャが 乗った ときに true、`off` の ステップ（と 途中で 取りやめた とき）に false を 呼ぶ。true の 間は 落下の 高さを 数えない・こうげきで 押されない／ふっとばない（体力は へる）。false の ときは 落下を 数えなおす。テストは `ai/momenRideBody.test.ts`（本物の `PlayerCombatImpl`）。
- 地下の 判定は 今ある `groundY` と `isUnderground`。地下に なる ほうへは 進まない。
- `findRideSpot` の `threats` は、友だちと 昼の 子 以外の 妖怪（`ai` の 有無は 問わない）。マネージャは `noLandAt`・`zones` も わたす。
- 安全な所さがしは、飛んでいる 間 30 ステップに 1 回まで（`noLandAt` が 呼ばれた ステップの 数で 見る）。

