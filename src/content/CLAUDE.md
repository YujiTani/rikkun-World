# アイテム・妖怪の足し方（1 画面の手引き）

ルール #304「1 つのデータは 1 か所」。設計は `docs/design/ITEM-REGISTRY.md`（アイテム）・`docs/design/YOKAI-REGISTRY.md`（妖怪）。足し方が変わる PR は、この手引きも同じ PR で直す。

## アイテム

**ぜんぶ 登録表に 入っている**（`src/content/items/`）。シリーズ: 金・忍者・侍・伝説の武器（`legend.ts` = 雷神剣・風神剣・虹。LEGEND-4 の 新しい 5 つは `legend4.ts`。数は `legend4Tuning.ts` の `LEGEND4_TUNING` 1 か所）・ふつうの道具／武器／防具 17 個（`tools.ts`・`weapons.ts`・`armor.ts`。ふで = TAKO-1。2D の 絵は `ui/itemArtTako.ts`）・畑 14 個（`farm.ts`。じょうろの水の数は `can` 部品）・ざいりょう 9 個（`materials.ts`。すみ = TAKO-1）・小物 8 個（`misc.ts`。ちょうちん・たこ・ふとん・おまもり・やぶれた おまもり・わらじ・はにわ。働きの数 = 光・半径・高さ・時間・持てる数は `gadgetTuning.ts` の 1 つの表 `GADGET_TUNING`。ちょうちん・ふとん・はにわは 置けるブロックでもある = `BLOCK_TYPES` にも入っていて、`placeBlock` で つながる）・生き物 8 個（`live.ts`。たべた ときの 回復量は `food` 部品）・家づくりの道具 2 個（`house.ts`。みずもり・どうづき。建築士さんが はじめて 話した ときに くれる 物で、作れない ので レシピは なし。`wear: 'permanent'`〔こわれない〕。id は `ids.ts` の `HOUSE_TOOL_IDS`、働きは HOUSE-1C〔#340〕で 入る）・置けるブロック 22 個（`blocks.ts`）。`ITEM_DEFS` は `Record<ItemDefId, ItemDef>`（全件を型で強制）。`ItemDefId` は `ItemId` から「アイテムにならないブロック」（`types.ts` の `BLOCK_ONLY_IDS`。みず・そこいし・作物・小屋の部品など）を除いたもの。窓口の表・関数（`ITEM_TYPES`・`itemRarity`・`itemCategory`・`ITEM_INFO`・`TOOL_DEFAULTS`・`toolDurability`・`CRAFT_RECIPES` …）は登録表だけから作る。古い表は無い。

**置けるブロックのアイテムは `blocks.ts`。ブロックとしての性質（固さ・見た目・id の番号）は `BLOCK_TYPES`（`world/blocks/blockTypes.ts`）と `DIG_DEFAULTS`（`dig/config.ts`。ほる固さ・道具・ブロックのレア度）に残る。** アイテムの名前の出どころが BLOCK_TYPES の物と、レア度の出どころが DIG_DEFAULTS の物は、`blocks.ts` からそこを読む（2 か所に書かない）。ブロック id の型は `contracts.ts` の `BlockId`。

アイテム 1 つを足すとき（足し忘れは型エラーかテストが落とす）:

1. `content/items/ids.ts` — id を書くのはここ 1 回（シリーズの配列に足す）。置けるブロックなら `BlockId`（`contracts.ts`）に足し、持ち物に入らないブロックなら `types.ts` の `BLOCK_ONLY_IDS` に足す（新しい `BlockId` は、`ItemDef` を書くか `BLOCK_ONLY_IDS` に足すかを型エラーが決めさせる）。
2. `content/items/<シリーズ>.ts` — 名前・**ずかんの 読み物の 文 `zukan`（必須。本の「どんな もの」に 出る。できる ことを 楽しく・内部の 数は 書かない。漢字は 小 1・小 2 の 漢字だけ ＋ ［漢字｜よみ］。足し忘れは 型エラー、漢字の きまりは `ui/book/zukan.test.ts` が 落とす）**・重ね数・レア度・分類・説明・耐久・レシピ・部品（`blade`／`bow`／`tool`／`armor`）を 1 行に。戦闘の数は日本語の単位つきコメントで。`satisfies Record<…Id, ItemDef>` なので書き忘れは型エラー（置けるブロックでもある物は `Partial<Record<BlockId, ItemDef>>` だが、抜けは `ITEM_DEFS` の型が捕まえる）。新しいシリーズのファイルなら `registry.ts` の `ITEM_DEFS` に 1 行（`Record<ItemDefId, …>` なので入れ忘れも型エラー）。作り方（レシピ）・妖怪のドロップ・ほる の どれでも 手に入らない 物（建築士さんが くれる 道具 など）は、任意の 項目 `source`（ずかんの「てにいれかた」の 文。ひらがな・漢字は ルビ記法）を 1 行 書く（`craft/info/build.ts` の `sourceText` が 最初に 使う。書かないと レシピ・ドロップ・ほる から 自動で 文が できる。`house.ts` が 例）。
3. 並び: 持ち物の順は `inventory/items.ts` の `ITEM_TYPES`、作業台のカードの順は `craft/recipes.ts`、色分けの順は `ui/itemCategory.ts`（`registry.test.ts`・`itemCategory.test.ts` が全アイテムが 1 回ずつ入っているか確かめる。順番は画面の順なので変えない）。
4. 絵: `ui/itemArt<シリーズ>.ts`（`Record<…Id>` なので書き忘れは型エラー）。手に持つ形がある物だけ `camera/held<シリーズ>.ts`。2D の絵が無くて石の絵に落ちると `registry.test.ts` が落とす。

**新しい レジェンダリー武器を 足す（LEGEND-4。黒龍 = PR1 が 見本）**: `ids.ts` の `LEGEND4_IDS`（名前が `ゆみ` で おわらない 弓は `LEGEND4_BOW_IDS` にも）→ `legend4Tuning.ts` に キーを 1 つ（単位つきコメント）→ `legend4.ts` に 1 レコード（`legend` 部品が あると ヌシの 表・宝箱・ずかんの 図鑑帳〔LegendBook〕に 自動で 入る。ためわざの ない 物は `charge: null`）→ `achievements/defs.ts` の `LEGEND_NAMES` → 2D の 古い 絵 `ui/itemArtL4.ts`・32 マスの 絵 `art/ICON-32/legend4.py` を `build.py` に 登録 → `pack.py`・手に 持つ 形 `camera/heldL4.ts`。ゆみの まっすぐ・つらぬく は `bow.straightRange`（設定 `bowStraightByItem`）。

**家具のアイテムを足す（HOUSE-1B。`houseEditor.ts`）**: 登録表の外に、エディターの表が 2 つ ある。足し忘れは型で落ちる。
1. `ids.ts` の `HOUSE_FURNITURE_IDS` に id を足す → `houseEditor.ts` の `HOUSE_FURNITURE`（`satisfies Record<HouseFurnitureId, ItemDef>`）に名前・説明を 1 件。並びは `ITEM_TYPES`・色分けとも登録表から自動（`inventory/items.ts`・`ui/itemCategory.ts` は触らない）。
2. 2D の絵: `ui/itemArtHouseEditor.ts`（`Record<HouseFurnitureId, …>`）。
3. エディターに出す: `house/editor/furniture.ts` の `FURN_ORDER`（画面の並び = ボタンの並び。1 行の数は 自動で `⌈しゅるい ÷ 2⌉`）と `FURNITURE`（方眼の大きさ・材料の数。`Record<FurnKind, …>`）→ 見本の 3D の形は `world/blocks/furnitureArt.ts` の箱の表（これも `Record`。世界の ブロックも 同じ 表を 読む）。材料の id と外装の式は `house/editor/model.ts` の関数を 共有する（別の所に書かない）。
4. 置ける ブロックに する 家具（HOUSE-1C PR-1〔#340〕。ずかん・持ち物は 上と 同じ）: `world/blocks/houseBlocks.ts`（何も import しない 葉）の `FURN_LEN`（マスの 数）と `FURN_NAME` に 1 件 → 向き 4 つ × マスごとの id が 自動で できる（`FURN_BLOCK_IDS`。id は しゅるい ＋ `_2`・`_3`〔2 つ目 以降〕＋ `_w`・`_n`・`_e`〔向き 1〜3〕。`blockTypes.ts` の `BLOCK_TYPES` の さいごに `NEW_FURN_BLOCK_IDS` が 並ぶので 古い セーブの 番号は かわらない）。持ち物に 入るのは 向き 0 の 1 つ目（`houseEditor.ts` の `placeBlock`）、ほかの id は `BLOCK_ONLY_IDS`（`FURN_VARIANT_IDS`）。`dig/config.ts` の `forHouse` の 表に ほる 固さ・レア度を 1 件。見た目: 平らな 箱は `houseTextures.ts` の `FLAT_ART`、箱の 組み合わせは `furnitureArt.ts` の 箱の 表 → 面は `furnitureQuads.ts` が 作り、世界〔`render/houseProp.ts`〕と 見本〔`house/preview/mesh.ts`〕が 同じ 面を 読む。置き方（プレイヤーの ほうを 向く・全部の マスが あいて いる ときだけ）・ほり方（どの マスでも 全部 消えて もとの アイテム 1 こ）は `houseBlocks.ts` の `furnPlaceCells`・`furnSiblings`・`houseDropOf` を 通る（`dig/digPlace.ts`・`digBreak.ts`）。id を 文字で 比べず `isFurnKind(id, K_TANSU)` の ように 読む。
   右クリックの はたらき（HOUSE-1D #341。すわる・はいる・よむ）: `world/blocks/furnUse.ts` の `FURN_USE`（`Record<FurnBlockKind, …>`。足し忘れは 型エラー）が 右の 案内・実行・座る 係〔`house/seat.ts`。数は `SEAT_TUNING`〕の 1 か所の 出どころ。あかりは `world/light/opacity.ts` の `ANDON_INDEX`〔光る 家具を ふやす ときは ここ〕。
5. 家の ブロック（ゆか・かべ・やね・しょうじ・戸）: `houseBlocks.ts` の `HOUSE_BLOCK_IDS`（戸の 上・あけた 戸の 3 つは `HOUSE_DOOR_PART_IDS`）→ `content/items/houseBlocks.ts` の `HOUSE_BLOCKS`。絵の 色と 12 まいは `world/blocks/houseArt.ts`（1 か所）。建った 家の 形は `house/shape.ts`（`houseShape`。形の 式は `house/editor/model.ts`）、戸で おぼえる 記録は `house/book.ts`。

**家の しゅるいの アイテム（HOUSE-2B #364。`houseLooks.ts`）**: 屋根・かべ・窓・戸・かざり・あかりの 形ごと（むら・おしろ・こうざん）42 個。置く・作るのは 2C なので、いまは ほると 手に 入るだけ。
1. id は `ids.ts` の `HOUSE_LOOK_ITEM_IDS`（`<ばしょ>_<しゅるい>`。**ことば 単体〔roof・light など〕は ids.ts に 書かない** = eslint の id 一覧が ids.ts の 引用符つきの 文字を ぜんぶ id と 数える）。名前は `house/recipes/kinds.ts`（`kindName`・`LIGHT_NAME`）から、文は `houseLooks.ts` の `TEXT`（ばしょごと 1 件。キーは 引用符つき）。
2. 世界の ブロックは 形ごとに 1 つ（`world/blocks/houseLookBlocks.ts` の `lk_*` 20 個。3 つの 案は 同じ id）。案・まわりは 家の 記録〔`house/book.ts` の `cellOf`〕から 位置で 引く。形は `world/render/houseLookPieces.ts`（見本〔`house/preview/mesh.ts`〕も 同じ 形を 読む）、数は 三角形〔`house/shape.ts` の `houseTriangles`〕の 上限 3,000 以下。ほった 物は `dig/dugItems.ts` の `dugItemAt`（位置から 案を 見る）。
3. エディターの ボタンの 絵は アートの 32×32（`ui/houseEditor/kindIcons32.data.ts`）。持ち物の 32×32 は `art/icons32/<id>.png` → `python3 art/ICON-32/pack.py`。

**レシピの まきもの（HOUSE-2A #364・3.3 版。`mine.ts` の `recipe_scroll`。ほかの 鉱物の 物〔チョーク・いしばい・かびた パン〕と 同じ シリーズ）**: 坑道の いちばん 下の へやで 1 まい。手に もって 右クリック（種類 `'read'`。`dig/rightClick.ts`・実行は DigSystem の `m4.scroll`）で 1 まい へって 家の レシピを 1 つ おぼえる（おぼえる 係は `house/recipes/keeper.ts`）。床の ブロック `makimono` を ほると `dugFrom` で この アイテム。宝箱の くじには 入れない（`world/gen/mineChest.ts` の `EXCLUDED` に 理由つき。入れると 今までの 宝箱の 当たり方が かわる）。

**`plan` を持つアイテム（せっけいず = `HOUSE_PLAN_IDS`）**: 1 まいずつ ちがう中身 = 番号 `ItemStack.plan`（`contracts/items.ts`）だけを 持ち物のマスに持ち、中身（形・名前）は 保存の `house`（`HouseState`）に番号でひもづく。`maxStack: 1`（重ならない）。**マスをコピー・保存する所は `plan` を落とさないこと**: `tools/durability.ts` の `copyStack`・`readPlan`（`plan` が付けられるのは その id だけ）、`Inventory.addInto`／`add(…, { plan })`、`StorageSystem`（たんす）、`DropField`（`DropSave.plan`。落とす・拾う）。新しく「マスを作り直す」所を足したら、`plan` を引き継ぐ短いテストを 1 本（例 `inventory/plan.test.ts`・`storage/storage.test.ts`・`drops/DropField.test.ts`）。ツールチップの名前は `inventory/planName.ts`（`wireHouse` が番号から引く口をつなぐ）。`plan` を持つ アイテムを 増やすときは `ids.ts` の `HOUSE_PLAN_IDS` に足す（`readPlan` の対象は そこから 自動）。

**まだ 登録表の 外に 手で 書く 所**（登録表が出どころでない物）:

| 何 | 場所 |
|---|---|
| ヌシのドロップ | `contracts.ts` の `nushiDrops`（伝説の武器の強さ・ためわざは `content/items/legend.ts` の `legend` 部品。`LEGENDARY_DEFAULTS` はそこから作る） |
| 実績の名前 | `achievements/defs.ts`（レジェンダリーを 足す PR は `LEGEND_NAMES` に 1 行。`get.<id>.1` と `legend.kinds` の 段が 自動で ふえる） |
| 忍者・侍の装備の部位 | `craft/config.ts` の `NINJA_GEAR`・`SAMURAI_GEAR`（部位は登録表の `armor.slot` とそろう。`registry.test.ts` が確かめる） |
| たいまつの足した作り方 | `craft/recipes.ts` の `TORCH_COAL`・`TORCH_LOG`（カードは元の `torch` の 1 枚のまま） |

**国だけの物の 小さな 板（VOX-I-4a #187。きのこ・ひまわり・かいがら・たけのこ）**: ブロック id は `contracts/world.ts` の `BlockId`（うしろに足す）→ `blockTypes.ts` の `BLOCK_TYPES` と `CROSS_IDS`（十字の板）→ `world/blocks/countryPlants.ts` の `COUNTRY_PLANT_IDS`（地面の高さに数えない・たいらにする・家の場所・坑道の 表が ここを 読む）→ 絵は `voxI4aTiles.ts` ＋ `textures.ts`（タイル名・面の表）→ ほる 固さ・レア度・ほると 1 こ（`dig/config.ts` の 4 表 ＋ `FARM_BREAK_DROP`）→ アイテムは `content/items/blocks.ts` の `VOX_I`（説明の 行が なければ `noInfoOk.ts`）と `ui/itemCategory.ts`。ひまわりの 上の 段 `himawari_top` は アイテムに ならない（`types.ts` の `BLOCK_ONLY_IDS`）。2 段の 置き方・こわし方は `world/blocks/himawari.ts`（`dig/digPlace.ts`・`digBreak.ts`）。世界に 置く 場所は `world/gen/countryFeatures.ts`（`FEATURE_TUNE` の 表 ＋ 国ごとの 関数 `BUILDERS`）と `countryFeatureBlocks.ts`。

**黙って落ちる所の守りは、型で守れない id のために 3 か所だけ残してある**（`drops/rarity.ts` の `?? 'common'`、`ui/itemCategory.ts` の `?? 'material'`、`ui/itemIcon.ts` の石の絵）。アイテムにならないブロック（みず など）と、セーブや外から来た知らない id を受ける所。アイテムの id がここに落ちないことはテストが確かめる。

（落とし物の行 `DropRow` の `nushiSure: true` は、ヌシが必ず落とす。はやてわらじが見本）

## 妖怪（登録表。`src/content/yokai/`。設計は `docs/design/YOKAI-REGISTRY.md`）

妖怪 1 種を足すとき、まず 触るのは この 4 か所（名前・強さ・動き・AI・感知・ドロップ・色ちがい・頭の印・国の土台・実績の名前は ぜんぶ `<kind>.ts` 1 つ）:

1. `content/yokai/ids.ts` — 種類を 書くのは ここ 1 回。`YokaiKind`（contracts.ts）・`YokaiId`・`YokaiKindId` は ここからの 別名。
2. `content/yokai/<kind>.ts` — 値を 1 種 1 ファイルで（`YokaiDef`。戦闘の数は 単位つきコメントで）→ `content/yokai/registry.ts` の `YOKAI_DEFS` に 1 行（`Record<YokaiKind, …>` なので 書き忘れは 型エラー）。古い表（`YOKAI_NAME`・`YOKAI_STATS`・`KIND_AI`・`SENSE.kinds`・`YOKAI_DROPS`・`YOKAI_VARIANT_COLORS`・`HEADS`・`BASE`）は ここから 作る ので 触らない。
3. 形: `yokai/models/<kind>.ts`（箱の組み合わせ、シルエットで分かる形）→ `yokai/models/make.ts` の `YOKAI_MODELS` に 1 行（`Record<YokaiKind, …>` なので 書き忘れは 型エラー。`createYokai` と 出現の 係は ここを 読む）。当たりの 箱は `yokai/ai/body.ts` の `boxesOf` の switch（`never` で 書き忘れは 型エラー。回りこむ 妖怪は 下の `circle.hitBox`）。
4. メダルの絵: `ui/medalArt.ts` の `build()`（switch が 型エラーで 教える）。

**追いかけ方（#529。まっすぐ 来る 妖怪 = 泳ぐ・飛ぶ・回りこむ いがいは かならず）**: `<kind>.ts` の `approach`（型は `types.ts` の `YokaiApproach`。`hold` = 止まる 距離、`retreat` = 下がる、`attack` = 攻撃を 始める 条件。単位は ブロック）。動かすのは `yokai/ai/approach.ts` の 1 つの 関数（近すぎたら 下がる → 攻撃 → 近づく）で、種類ごとの `switch` は 書かない。書き忘れは `yokai/ai/approach.test.ts` が 落とす。`moves` を 持つ 妖怪は `attack` を 書かない。ふるまいが 1 ステップでも 変わると `yokai/ai/approachGolden.test.ts` が 落ちる（わざと 変える ときだけ `-u`。新しい 妖怪は その 一覧にも 足す）。

**どこの国でも 同じ わりあいで 出す 妖怪（NOPPERA-1）**: 国の表には 出さず（`<kind>.ts` の `country: { base: 0 }`）、`yokai/everywhere.ts` の `EVERYWHERE_SPAWN.weights` に 重みを 1 件（`chance` は この 表の 妖怪 ぜんぶの 合計の 確率）。

**回りこむ 妖怪（NOPPERA-1。のっぺら小僧の なかま）**: id は `content/yokai/ids.ts` の `CIRCLING_YOKAI_IDS` に 書く（`YOKAI_IDS` には そこから 入る。型が せばまるので ai/ の switch に case は いらない）。`<kind>.ts` に `traits.circles: true` と `circle`（`strike` = 攻撃の わざ、`hitBox` = 体の 当たりの 箱。ブロック）を 書く。3 つの そろいは `yokai/traits.test.ts` が 確かめる。攻撃を 始める 距離と 当たる 前の 長さは `motion.reach` の 1 か所。まわり方の 数は `yokai/ai/circleTuning.ts`（3 種 共通）。新しい わざは `types.ts` の `YokaiCircle.strike` に しゅるいを 足す。形の 土台は `yokai/models/nopperaBase.ts`。

**空を 飛ぶ 妖怪（MOMEN-1。一反木綿の なかま）**: 上の 4 か所に 足して、
1. id は `content/yokai/ids.ts` の `SOARING_YOKAI_IDS` に 書く（`YOKAI_IDS` には そこから 入る。型が せばまるので `boxesOf` の switch に case は いらない）。`<kind>.ts` に `traits.soars: true`（`content/yokai/registry.test.ts` の `traits` の 表にも 1 行）。体当たりを しないなら `traits.contactMul: 0`。動きは `yokai/ai/soar.ts`・飛び方は `soarFlight.ts`、数は `yokai/ai/soarTuning.ts` の `SOAR_TUNING`。
2. 当たりの 箱: ぶつかる・置けない 範囲は `ai` の `radius`・`height`。見た目が 長い ときは、プレイヤーの 攻撃を 受ける 箱を `soarTuning.ts` の `SOAR_HURT_BOXES` に 足す（`satisfies Record<…>` なので 書き忘れは 型エラー）。
3. 形の model は `setSoar(phase, step, pitch, turn)` を 持つ（`soar.ts` が 毎ステップ 呼ぶ。見本は `yokai/models/ittan_momen.ts`）。
4. 出し方: 国の表に 出さない（`country: { base: 0 }`）なら `yokai/everywhere.ts` の `EVERYWHERE_SPAWN.bands` に くじの 数の 帯 `{ from, to }` を 1 件（ほかの 帯・`chance` と 重ねない。空の 下・夜などの 出る 条件は `yokai/ai/spawner.ts` の `skyAt`）。
5. 強さの 欄（`<kind>.ts`。書かない = なし）: `basis.fromFar`・`basis.outOfReach`（遠くから 来る・手が とどかない。こわさ ×2 ずつ。倍率は `yokai/stats.ts` の `FEAR_RULES`）、`attackCap: { normal, nushi }`（倍率を ぜんぶ かけた あとの 攻撃力の 上限）、`titleSpeedFixed: true`（二つ名でも 速さを かえない）。

**心を 持つ 妖怪（#529 段階 1。からかさ = 見本。性格 4 つ・わざの くじ・ステップ）**: まっすぐ 来る 妖怪は `<kind>.ts` に 表を 書くと 使える（型は `mindTypes.ts`。id で 分ける 所は ない）。
1. `mind`（様子見の 距離 `keep`・だるまさんが ころんだ `freeze`〔書かない = しない〕）＋ `cooldownSteps`（次の 攻撃まで）＋ `strikes`（わざの 名前 → 距離・重み・合図・当たり・全体・攻撃力の 倍率・当たる 形・ふっとばし・体の 移動 `leap`・フェイントで やめる `feintStep`。はじめの 1 つが ふつうの 攻撃）。`approach` は `hold` だけ 書き、`attack`・`retreat` は 書かない。`motion` の `hitSeconds`・`attackSeconds`・`reach` は はじめの わざから 読む。
2. ステップで 動く なら `steps`（書かない = ふつうに 歩く）。
3. 形（`yokai/models/<kind>.ts`）は 要る 物だけ: `setStrike(name, def)`（わざの 長さ。`attackSeconds`・`hitAt` を ここで かえる）・`setLanding(at)`（跳ぶ わざの 影）・`setMind(view)`（しぐさ・固まる・ふるえる・ステップ）。わざ → 動きの 表は `satisfies Record<keyof typeof <KIND>_STRIKES, …>`。ためる・つぶす・余韻の 計算は `yokai/models/poseKit.ts`、見本は `karakasaPose.ts`。
4. 性格の わりあい・倍率・回りこみ・フェイントの わりあい・くじの 点は 妖怪 共通（`yokai/ai/mindTuning.ts` の 1 か所）。くじは `mind.ts`、わざは `strikes.ts`（当たり・パリィは `contact.ts` の 今までの 道）、ステップは `steps.ts`。
5. エフェクト: わざに `fx: [{ at: 'cue' | 'hit' | ステップ, fx: 名前, steps?: 長さ, atLanding?: true（跳ぶ 先の 地面に 出す） }]` を 書く（名前は `mindTypes.ts` の `StrikeFxName`、数は `fx/yokaiStrikeFxTable.ts`。ひび・星の ドット絵は `fx/yokaiStrikeFxAtlas.ts`。当たる 形が `circle` なら 輪・ひび・風の 大きさは その 半径）。
6. ためす: `__rikkun.yokaiMind.forceTemper(id, 'bold')`・`forceStrike(id, 'spin')`・`forceFeint(id, true)`・`info(id)`。動画は `scripts/shot-yokai-mind.mjs`。

**わざの 表を 持つ 妖怪（YUKI-1。ゆきじじい = 見本。杖・雪玉・氷の 壁）**: 上の 4 か所に 加えて、次を 書く。
1. `<kind>.ts` の `moves`（`staff`・`snowball`・`wall` の 3 つ とも。区間と 当たりの 数は ステップ、距離は ブロック。型は `types.ts` の `YokaiMoves`）。いっしょに `attackCap`（攻撃力の 上限）・`cooldownSteps`（次の 攻撃まで）・`basis.ranged`（こわさの 式で とびどうぐ 扱い。当たりは 火の玉に ならない）も 要れば 書く。`moves` が あると `ai/moves.ts` が わざ えらび・向き・壁の きっかけを 受け持つ（id で 分ける 所は ない）。
2. id は `content/yokai/ids.ts` の `MOVE_YOKAI_IDS` に 書く（`YOKAI_IDS` には そこから 入る。型が せばまるので ai/ の switch に case は いらない。近づいて わざを 始める 動きは `ai/approach.ts`（距離は `approach`）、体の 当たりは `ai` の `radius`・`height`）。
3. 形（`yokai/models/<kind>.ts`）は `setMove(name)` を 上書きして、次の `attack()` の 動きを わざごとに 分ける。箱で ない 面の 形は `registerPart` で 登録する（白く 光る・ふちどりは `yokai/focusShell.ts`）。手本は `yuki_jijii.ts`・`yuki_jijiiShape.ts`・`yuki_jijiiPose.ts`。
4. 氷の 壁の 数（大きさ・寿命・たたく 回数・きっかけ）は `yokai/ai/iceWallTuning.ts` の 1 か所（種類ごとでは なく 共通）。壁に 当たる 道具を 足す ときは `combat/iceWallStrike.ts` を 通す。
5. 3 つと ちがう わざを 持たせる ときは、`types.ts` の `YokaiMoves`・`ai/moves.ts` の `YokaiMoveName` と その switch（`never` で 書き忘れは 型エラー）を 広げる。

**ようかいダマの こ数を かえる**: `<kind>.ts` の `dama: { min, max }`（二つ名なしの とき。書かない = `dama/damaTuning.ts` の `DAMA.normal`）。

**およぐ 妖怪（TAKO-1。タコはちまき）**: `traits.swims` の 印と `swim`（およぐ・すみ・ぺちん・けむり・画面の 暗さの 数。ぜんぶ `<kind>.ts` 1 か所）を 書く。動きは `yokai/ai/swim.ts`・水の 見方は `yokai/ai/swimTerrain.ts`、水の 列の わき方の 上限は `yokai/ai/config.ts` の `takoHachimakiMax`（陸の くじには 入らない = `countryPick.ts`）。すなはまで 多めに するのは `countryTable.ts` の `emphasis(...)` に 種類を 足す。

**手で足す所（乱数の 結果が 変わる ので 自動に しない）**: 国の 出やすさ `world/gen/countryTable.ts` の `emphasis()` を 強める 国、抽選の順 `yokai/countryPick.ts` の `YOKAI_DRAW_ORDER`（うしろに 足す）、見本の並び `yokai/index.ts` の `YOKAI_ORDER`、全体の 倍率 `yokai/ai/config.ts` の `yokaiWeights`（書かないと 1 倍）。足し忘れは `content/yokai/registry.test.ts`（全種類が 並びに 1 回ずつ・どこかの国で 重み > 0）が 落とす。音は共通（`fx/combatSounds.ts`）なので足さない。

## 文字のきまり

- 名前の漢字はルビ記法 `［忍｜しの］びの ［足袋｜たび］`（画面で `withRuby()`）。コードで作る文字は `ui/text.ts` の `ruby()`。漢字のない名前はかなだけ。

## たしかめ

- `npm run check:fast`（型＋ユニット）。`content/completeness.test.ts` が説明の書き忘れ・妖怪の型ずれを落とす（説明を持たなくてよい 9 個の許可リストは `content/items/noInfoOk.ts` の 1 か所）。
- 値の写し `content/__snapshots__/content.json` が変わる。わざと変えたときだけ `npx vitest run src/content -u` で更新し、差分を読んでからコミット（意図しない差分が出たら書きまちがい）。
- `npm run check:ratchet`: `item === 'new_id'`・`case 'kind':` のような id の直書きを足すと数が増えて落ちる。部品（`blade` など）や表で分ける。
- 件数を数えるテスト（例 `drops/rarity7.test.ts`・`ui/itemCategory.test.ts` の全アイテム数）は 1 ふやす。
