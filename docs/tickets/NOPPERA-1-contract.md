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
