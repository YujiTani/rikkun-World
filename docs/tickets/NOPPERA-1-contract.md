# NOPPERA-1: テストと 実装の 約束（PR1。tester 2026-12-27）

テストは この名前で 書いてある。変えたいときは tester に 戻す。

## id と ファイル
| 物 | 名前 |
|---|---|
| 妖怪の id | `noppera_tsurutsuru`（PR3: `noppera_kazekiri`・`noppera_oowaraji`） |
| 値 | `src/content/yokai/noppera_tsurutsuru.ts` の `NOPPERA_TSURUTSURU: YokaiDef` |
| 形 | `src/yokai/models/noppera_tsurutsuru.ts`（`createYokai(id)` で 作れる） |
| どこの国でも の 表 | `src/yokai/everywhere.ts` の `EVERYWHERE_SPAWN = { chance: 0.1, weights: { noppera_tsurutsuru: 6 } }`（テストが `chance` を 一時的に 書きかえる ので、定数は 書きかえられる 物にして、使う時に 読む） |
| 回りこみの 数 | `src/yokai/ai/circleTuning.ts` の `CIRCLE_TUNING` |
| 回りこみの 係 | `src/yokai/ai/circle.ts`（名前は 目安。chase.ts には 分かれ道だけ） |

## 並び
`YOKAI_IDS`・`YOKAI_DRAW_ORDER`・`YOKAI_ORDER` は うしろに 足す。`yokaiWeights` の 既定にも `noppera_tsurutsuru: 1`（書いていない 種類は 1 倍）。

## YokaiDef に 足す 欄
- `traits.circles: boolean`（書かない = false。`yokaiTraits()` にも 出る）
- `circle?: { strike: { kind: 'swipe'; width: number /* 1.6 */ }; hitBox: { halfWidth: number /* 0.4 */; height: number /* 1.1 */ } }`（`hitBox` = 体の 当たりの 箱。二つ名の 体の 大きさも かかる）
- 回りこむ 妖怪の 一覧は `content/yokai/ids.ts` の `CIRCLING_YOKAI_IDS`（`traits.circles`・`circle` との そろいは `yokai/traits.test.ts`）
  - 攻撃を 始める 距離 1.8 と 当たる 前の 長さ 1.8 は **`motion.reach` の 1 か所**。係も 形（当たりの 箱）も そこから 読む（`circle` に `attackRange`・`forward` を 作らない）。
  - PR3: `strike.kind: 'dash'`（`halfWidth`・`halfDepth`・`distance`・`turnLockStep`）、`attackRangeMin`（かぜきり 3）を 足す。
  - PR4: `nushi?: { kind: 'double' | 'dashTwice' | 'throwWaraji'; recoverSeconds; attackSeconds }` を 足す。
- `dama?: { min: number; max: number }`（3・7。書かない 妖怪は `DAMA.normal`。二つ名は 今の 表）。`DamaService.fromYokai` が `kind` を 見る。
- `motion`: `hitSeconds 0.6`・`attackSeconds 2.8`（合図 ＋ 動き ＋ 隙。`state` は この間ずっと 'attack'）・`cooldownSeconds 1.5`・`speed 4.4`・`reach 1.8`
- `ai.height: 1.08`（仕様 1.4 版）
- `basis`: `{ target: 1, attack: 2, xp: 3 }`。`country.base: 0`（`emphasis()` で 負の 重みに しない）
- `drops`: `[{ item: 'waraji', chance: 1, max: 1 }]`（PR2 で はやてわらじの 行を 足す）

## CIRCLE_TUNING の キー
`approachAngleDeg 20`・`enterDistance 6`・`ringRadius 5`・`ringSlack 1`・`leaveDistance 8`・`sweepMinDeg 90`・`sweepMaxDeg 180`・`orbitMaxSteps 240`・`pounceMaxSteps 120`・`blockedSteps 15`・`straightSteps 180`・`giveUpSteps 600`・`ignoreSteps 180`・`reachDy 2.5`・`blockedRate 0.5`（進んだ 長さ ÷ 進む はずの 長さ）・`ringPullPerSec 3`・`ringPullRate 0.5`・`leaveMaxSteps 120`

## 窓口
- `YokaiManager.circleInfo(id): { phase: 'approach' | 'circle' | 'pounce' | 'leave' | 'straight'; who: 1 | 2; swept: number } | null`
  - `circles` でない 妖怪・いない id は null。攻撃中も null に しない（`who` を 読む）。
  - `swept` = 今の 「まわる」で まわった 角度（度・0 以上）。ねらう 人が かわっても 0 に もどさない。
- `window.__rikkun.yokai.circle(id)` = 上と 同じ（`src/yokai/hook.ts`）。

## くじの 約束（AC20）
- くじは 妖怪の 乱数と **べつの 列**。外れた 回は 出る 場所・向き・二つ名・種類が 今と 同じ。
- 回りこみの 右・左・角度の 乱数は、**出現の 乱数の 列を 使わない（必須）**。
- `src/yokai/ai/__fixtures__/noppera-before.json` は 実装の 前の コードで とった 出現の 列。**作りなおさない**。

## 開発で いっしょに 直す（テストが 落ちて 教える）
実績の ようかいダマの 表（`dama/achieveDama.ts`。タコはちまきと 同じ 段）・メダルの 絵・`content/__snapshots__/content.json`（`npx vitest run -u src/content` で 更新して 差分を 読む）。

## 後の PR で テストを 足す・直す 所
- PR2: `content/yokai/registry.test.ts` の drops に はやてわらじ。
- PR3: `ai/nopperaSpawn.test.ts` の 重み（2・2 が 足される）と 割合は「3 種の 合計が 10%」に 直す。「入らない 場所」は 大わらじの はばで 確かめる。

---

# PR2: はやてわらじ（tester 2026-12-27。仕様 §4.7・§4.8、AC24〜AC28・AC30）

## id と 欄
| 物 | 名前 |
|---|---|
| アイテムの id | `hayate_waraji`。`content/items/ids.ts` の `GADGET_IDS` の **`waraji` の すぐ あと**（持ち物の 順・色分け `ui/itemCategory.ts` の home も わらじの すぐ あと） |
| 値 | `content/items/misc.ts`。名前 `はやてわらじ`・`maxStack: 1`・`rarity: 'rare'`・`category: 'home'`・`wear: 'permanent'`・`armor` は わらじと 同じ・**recipe なし**・`info.use` = 「はくと はやく はしれて、ジャンプ が すこし たかく なる（あし）」・`zukan`（倍率の 数字は 書かない） |
| 数 | `gadgetTuning.ts` の `GADGET_TUNING.hayate_waraji.moveMul = 1.15`（倍）。ジャンプは `GADGET_TUNING.waraji.jumpHeight` を 読む（数を 2 つ 作らない） |
| id の 定数 | `GADGET_ID.hayateWaraji` |
| 落とし物 | `content/yokai/noppera_tsurutsuru.ts` の drops に `{ item: 'hayate_waraji', chance: 0.05, max: 1, nushiSure: true }`（わらじの 行の あと） |
| `DropRow`（`content/yokai/types.ts`） | `nushiSure?: boolean` を 足す = ヌシを プレイヤーが たおし、表を ひいた 回（4 回）で その行が 1 つも 出なかったら 1 こ 足す。`yokai/ai/defeat.ts` は この 欄を 読む（id を 直書きしない） |
| 宝箱 | `world/gen/mineChest.ts` の `EXCLUDED` に 理由つきで 足す（理由に「のっぺら小僧が 落とす物」。入れると 今までの 宝箱の 当たり方が かわる）。たからばこも 同じ `rollChest` |

## 窓口（速さ）
- `legend/defs.ts` に `moveMulOf(settings, held: ItemId | null, legs: ItemId | null): number` = 手に 持つ 物の `legendMoveMulOf` と、足の 装備の 倍率の **大きい ほう**（かけない）。
- `duo/p2Legend.ts` の `p2SpeedMul(parryMul, legendMul, settings, held, legs, bowMul)`。**`legs` と `bowMul` は 省けない**（2P の 渡し忘れを 型で 落とす）。`duoPlay.ts` は `p2.armor.equipped('legs')` と 2P の 弓の `l.tools.bow().motion().speedMul` を 渡す。
- **2P の 弓（PO 決定。1P と 2P は 同じ）**: `duoPlay.ts` も 弓の `speedMul` と `jumpLocked` を 掛ける（1P の `step.ts` と 同じ）。`p2Legend.ts` に `p2JumpLocked(parry, legend, hammer, bow): boolean`（4 つの どれかが true。4 つとも 省けない）を 足し、`duoPlay.ts` の `m.jumpLocked` は これを 使う。
- **2P の 刀（実装で 足した PO 決定）**: 2P も 刀の `blade.motion()` を 掛ける（刀を ふる 間は 歩けず とべない。1P と 同じ）。2P の 遊びが 変わるので PR の 説明に 書く。
- 1P の `game/step.ts` は `legendMoveMulOf` の 所を `moveMulOf(w2, held, armor.equipped('legs'))` に する。弓・パリィ・わざの 倍率とは 今までどおり かけ算。
- アイコン: `ui/buffSources.ts`・`buffIconsModel.ts` で、足の 装備でも speed を 出す。同じ `speed` は 1 つ。手の 物の 倍率の ほうが 大きければ `item` は 手の 物、足だけなら `hayate_waraji`。`buffsOf(held, legs, src)` と `createBuffSources(w2, baseJump)` の 呼び方は テストが 使う ので かえない（`BuffSources` の 中の 形は 自由）。

## 絵（アート）
`art/icons32/hayate_waraji.png`（32×32）→ `python3 art/ICON-32/pack.py`、16×16 の 絵 `ui/itemArtM4.ts`（わらじと ちがう 絵）、手に 持つ 形 `camera/heldTools.ts`。

## テスト
`content/items/hayateWaraji.test.ts`（登録・絵・宝箱）・`player/hayateWaraji.test.ts`（速さ・2P）・`ui/hayateBuffs.test.ts`（アイコン）・`yokai/ai/nopperaHayate.test.ts`（落とし方）・`duo/p2BowMotion.test.ts`（2P の 弓・つなぎ込み）・`e2e/noppera1.spec.ts` の AC30。
開発で いっしょに 直す（更新する 写し。`npx vitest run -u src/content` で 更新して 差分を 読む。テストが 落ちて 教える）: `content/__snapshots__/content.json` と、`snapshotExtra` 側の `drops.json`・`order.json`・`settings.json`・`ids.json`。

---

# PR3: かぜきり小僧・大わらじ小僧（tester 2026-12-27。AC1〜3・7・10〜14・19・23〜25・28・32・33・37・39）

## id と ファイル
- `noppera_kazekiri`・`noppera_oowaraji` を `CIRCLING_YOKAI_IDS` の つるつるの あとに。値 `content/yokai/<id>.ts`、形 `yokai/models/<id>.ts`。
- `YOKAI_DRAW_ORDER` は いちばん うしろ（`ittan_momen` の あと）に かぜきり → 大わらじ。
- `YOKAI_ORDER` は **`ids.ts` と 同じ 順**（つるつる → かぜきり → 大わらじ → 一反木綿。`e2e/preview.spec.ts` が くらべる）。
- **ダッシュと ころがる あいだは、妖怪を プレイヤーから 押し出さない**（`ai/mover.ts` の `pushFromPlayer`。そのままだと すりぬけず、6.5 ブロックに とどかない）。
- `EVERYWHERE_SPAWN.weights` に かぜきり 2・大わらじ 2（`chance` 0.1 は かえない。`bands` も かえない）。

## 値
| | かぜきり | 大わらじ |
|---|---|---|
| basis（target・attack・xp） | 2.5・4・8 | 2・2・6 |
| motion（hit・attack・reach・speed・cooldown） | 0.8・3.9・**6**・5.2・0.5 | 0.8・3.5・2.2・4.0・1.0 |
| ai（radius・height） | 0.4・1.8 | 0.55・1.6 |
| drops の はやてわらじ（nushiSure） | 0.10 | 0.15 |
| ほか | `titleSpeedFixed: true`・`attackCap: { normal: 6, nushi: 8 }` | |

- `circle.strike`（かぜきり）: `{ kind: 'dash', halfWidth: 0.8, halfDepth: 0.5, distance: 6.5, dashSteps: 39, rollDistance: 1, rollSteps: 27, turnLockStep: 24, nushiTurnLockStep: 18 }`。`circle.attackRangeMin: 3`。攻撃を 始める 距離の 上限は `motion.reach`（6）。
- `titleSpeedFixed`・`attackCap` の 欄と `stats.ts` の 扱いは もう ある（一反木綿）。

## コマ（attackTick）
- かぜきり: 1〜47 合図（動かない。24 コマ目まで〔ヌシ 18〕プレイヤーの ほうを 向く）→ 48〜86 ダッシュ → 87〜113 ころがる → 114〜234 隙。
- 大わらじ: 48 コマ目に 当たる → 61〜210 隙。
- ダッシュは プレイヤーを すりぬけ、当たりは 1 回の ダッシュで 1 回。壁・2 段・水・4 段の 落差の 手前で 止まる（わざの 長さは 同じ）。

## 形（model）の 窓口
- 3 種とも 今の 形の きまり: `hitCount` が `hitSeconds` で 1 ふえ、`lastHitBox` は かぜきり = はば 1.6・前後 1.0（ダッシュの 体の 当たり）、大わらじ = はば 1.6・前 2.2。ダッシュで 進むのは 係（ai）。
- **AC39**: たいしょう・ヌシの ひとだま（`nickInfo().glow` の 子の `userData.mat`）は、隙に 入って 12 コマで `opacity` 0.35、攻撃が おわって 12 コマで 1。`alphaTest` は `opacity` より 小さく（今の 0.5 のままだと 消える）。のっぺら小僧 3 種だけ。

## テスト
`content/yokai/noppera3.test.ts`・`yokai/ai/nopperaDash.test.ts`・`yokai/models/noppera3.test.ts`、`ai/nopperaSpawn.test.ts`・`ai/nopperaHayate.test.ts` の 足し。E2E は なし（仕様の E2E は AC29・AC30 だけ）。
開発で いっしょに 直す（テストが 落ちて 教える）: 実績の ようかいダマの 表・メダルの 絵・`content/__snapshots__/` の 写し（`npx vitest run -u src/content`）。

---

# PR3b: かぜきりの ダッシュ作り直し ＋ プレイヤー共通の ふっとばし（designer 2026-12-28。仕様 1.6 版 §4.4・§4.10、AC10〜12・14・40〜50）

**上の PR3 の かぜきりの 値（motion・`circle.strike`・`attackRangeMin`・コマ・`lastHitBox`）は、この節で 置きかえる。** 名前は 案。tester が テストを 書く ときに 決めて、ここを 直す。

## 数の 置き場（1 か所ずつ。ほかに 書かない）
| 数 | 置き場 |
|---|---|
| ダッシュ | `content/yokai/noppera_kazekiri.ts` の `motion`・`circle` |
| ふっとばし | `src/combat/config.ts`（怯み・むてきと 同じ 表） |

- `motion`: `hitSeconds 0.35`・`attackSeconds 2.1`（1 回目で 当てた とき。**強さの 式に 使う 長さ**）・`cooldownSeconds 0.5`・`reach 8`・`speed 5.2`。`circle.attackRangeMin 7`。
- `attackSeconds` を「攻撃の おわり」として 読む 所（形の `common.ts`、朝に 帰る 計算の `spawner.ts`）は、その 攻撃の **じっさいの 長さ**（126〜423 ステップ）を 読むように する。朝の 計算は いちばん 長い 423。
- `circle.strike`（kind `'dash'`）: ダッシュ 45 ステップ・9 ブロック、回数 1〜3、間 30（うち とびのき 18・5 ブロックまで）、曲がり 30 度/秒、当たり 左右 1.2・前後 1.0（プレイヤーの 中心まで。体の 大きさ・ゆとりを 足さない）、ころがる 27・1 ブロック、隙 180、当てた あと 60、ふっとばす 距離 6。`turnLockStep`・`nushiTurnLockStep` は なくす。
- ふっとばし: ふっとび 30 ステップ・距離 6 ブロック・上への 初速 7.0・ダウン 48・起き上がり 24・起きた あとの むてき 60・着地できない ときの 上限 180・がけと みなす 深さ 3 段・ダウンしない「とばされにくさ」0.5 以下。

## つなぎ目
- ダメージを わたす 口に「ふっとばし（向き・距離は 省ける）」を 足す。**1P と 2P が 同じ 部品**（`PlayerCombatImpl`）を 通り、2P の 道（`duo/p2Life.ts`）でも 落とさない。妖怪の id は 見ない。
- 今の「怯み中」を 見ている 所（ほる・ハンマー・下駄・足音・いす・ふとん・たこ・2P）は、ふっとび〜起き上がりも 同じく 止まる。レジェンダリーの ためだけは、怯みでは 消えず ふっとばしでは 消える。
- テスト用の 窓口に、今の 区間（なし・ふっとび・落ちる・ダウン・起き上がり）と のこりステップを 出す。妖怪側は、今 何回目の ダッシュか・全部で 何回かを 出す。
- **形（model）へ 渡す 窓口**: 係（ai）が 毎ステップ、今の 区間（合図・ダッシュ・間・ころがる・隙・当てた あと）、その 区間の 何ステップ目か、何回目の ダッシュか、この 攻撃の おわりの ステップを 渡す。形は `attackSeconds` や 決まった `restAt` から 計算しない（回数と 当たりで 126〜423 に 変わる ため）。`nopperaBase.ts` の 立ち上がり（`riseT`）・`restAt`（ひとだまを うすくする・星）は これを 読む。ひとだまを うすくし 星を 出すのは 隙 180 だけで、当てた あとの 60 では しない。つるつる・大わらじは 今の まま。
- 羽織（0.5 倍 以下）は ふっとばしの 区間に 入らず、今の 押し（`KNOCKBACK_TICKS` 10）と 怯み・むてきを 使う。距離だけ 6 × 0.3 = 1.8。
- 回数の 乱数は、出現の 乱数の 列を 使わない。

## 直す テスト
`yokai/ai/nopperaDash.test.ts` の かぜきりの AC10・11・12・14（大わらじは そのまま）、`content/yokai/noppera3.test.ts`・`yokai/models/noppera3.test.ts`・`yokai/yokai.test.ts` の かぜきりの 行、`content/__snapshots__/`。「歩けば よけられる」の 期待は「歩くと 当たる」に 変わる（オーナーの 指示）。E2E は AC47 の 1 本。

## PR3b の 窓口の 名前（tester 確定。テストは これを 読む）

**ふっとばし（`PlayerCombatImpl`）**
- `damage(amount, by, from, kind, knock?)`。`knock = { dir?: {x, z}; distance?: number }`。渡さなければ 今の 怯み（24・1.8・むてき 90）。`{}` は 相手から 遠い方へ 6。
- `knockState(): { phase: 'none'|'fly'|'fall'|'down'|'getup'; left: number }`、`knockedDown(): boolean`。
- ふっとび〜起き上がりの あいだは `flinching()`・`blocksInput()`・`knockedDown()` が true、`flinchTicks() > 0`。テストは `controller.update → combat.update` の 順で 回す。
- **共通の 純関数は `src/combat/knockStop.ts`**（1P・2P の つなぎで 同じ 物を 使う）:
  - `noMoveInputFor(who: 1|2, combat: { flinchTicks(); knockedDown() }): boolean` = 1P は `flinchTicks() > 0`（今の まま）、2P は `knockedDown()` だけ（今の 怯みで 2P が 歩ける のは 変えない）。`game/step.ts` は `noMoveInput = noMoveInputFor(1, combat)`、`game/wire/duoPlay.ts` は `m.noMoveInput = noMoveInputFor(2, l.combat)`。
  - `noKnockdownOf({ riding, onRope, hoverY, carried }): boolean`（`hoverY !== null` = ういて いる）。`wire/combat.ts`・`duoPlay.ts` が `CombatDeps.noKnockdown` に 渡す。`onRope` は `controller.onRope()`、`hoverY` は `motion.hoverY`、`carried` は ガシャドクロの 体に 乗って いる（`gashaBig.ts` の isRider）。`riding` は 一反木綿に 乗る 機能が 入るまで `false`。
  - `createKnockdownWatch({ knocked(), dropCarried(), lowerKite() }): { step() }` = ふっとんだ ステップに 1 回、だっこを そっと おろし、たこを おろす。`game/step.ts`・`duoPlay.ts` が 毎ステップ 呼ぶ。
- `CombatDeps.noKnockdown?: () => boolean`（中身は 上の `noKnockdownOf`）。true なら ダメージと 怯み・むてき 90 だけで、位置は 変えない（`holdStill` と 同じ）。
- `PunchGate.knockedDown?()`。`dig/digInput.ts` の レジェンダリーの ためは、怯みでは 続き、`knockedDown()` なら `active=false`。
- 2P: `YokaiPartner.hurt(amount, kind, from, damageKind?, knock?)`、`currentTarget` も `knock` を そのまま 渡す。`P2Life.damage` の yokai の `HitSource` に `knock?`。
- テスト窓口 `__rikkun.combat.knock()` = `knockState()`（`combat/hook.ts`）。

**かぜきり（妖怪の 側）**
- `YokaiManager.dashInfo(id): { part: 'cue'|'dash'|'gap'|'roll'|'recover'|'stop'; step; dash; total; end } | null`。`step` は 区間の 中で 1 から、`dash` は 何回目（合図は 1）、`end` は 攻撃の おわりの `attackTick`。攻撃を 始めた つぎの ステップまでに null で なくなる。攻撃中で ないと null。
- 形: `NopperaKazekiri.setDash(info | null)`（上と 同じ 形）を 毎ステップ `update` の 前に 呼ぶ。呼ばない 単体の model は `attackSeconds`（2.1 秒）・当たり 0.35 秒。
- 回数: `yokai/ai/dash.ts` の `dashCount(rng, strike): 1|2|3`（rng は `createRng` の 関数。出現の 乱数と 別）。
- `circle.strike` の 項目名: `halfWidth`・`halfDepth`（プレイヤーの 中心まで）・`distance`・`dashSteps`・`countMax`・`gapSteps`・`hopSteps`・`hopDistance`・`curveDegPerSec`・`rollDistance`・`rollSteps`・`recoverSteps`・`hitStopSteps`・`knockbackDistance`。
- 当てた ときの `damage` は `knock = { dir: ダッシュの 向き, distance: 6 }`。おしい パリィは `knock` を 渡さない。

**デザインへの 確認（軽微）**: AC40 の「妖怪から 見て 真横」は、**妖怪の 向きに 直角**（§4.4 の 計算の u）と して テストした。「目と 目を むすぶ 線に 直角（円を えがいて 走る）」と 読むと、D = 5 前後の 2 回目で 横の ずれが 約 1.16 に なり 当たる（試しの 実装で 確認）。

