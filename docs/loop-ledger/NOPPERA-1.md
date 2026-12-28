# NOPPERA-1 指摘台帳

レビュー係・テスト係・計測係が指摘ごとに 1 行追記する。
「グループ」は PO が付ける（同じ・似た指摘には同じグループ名。例: G1）。
同じグループが **直したはずなのに 2 回再発（3 回目の出現）** したら停止。1 機能あたり全ループ合計 10 周で停止。

| 周 | ループ | 指摘した係 | 指摘（どこ・なに） | 原因の見立て | グループ | 状態 |
|---|---|---|---|---|---|---|
| 1 | design | design-reviewer | 【軽微】§4.4・AC12: かぜきりは 6 以内ならどの近さでも合図を始め、約 2 より近いと横歩きではよけにくい（後ろは可）。ダッシュの当たりの前後の長さ、ヌシの 1.5 倍がはばにかかるかが書いていない。AC12 は「30 ステップ目から横へ歩く。距離 3・5」の形にし、近いときの下限も決める | よける側の計算の不足 | | 対応（1.3 版） |
| 1 | design | design-reviewer | 【軽微】AC11: 今の押しあい（`mover.separate`）はプレイヤーが重なると隙の妖怪を押し、たたくとのけぞる。「よこの動き 0」は「自分では歩かない（押される分を除く）」にする | 今のしくみとの突き合わせ | | 対応（1.3 版） |
| 1 | design | design-reviewer | 【軽微】§4.3・AC8: 見えている相手（柱の上）は「さがす」の次のステップでまた気づく（今の `chase.ts`）。10 秒の数え始め、反対まわり 1 回の数え直しの時も書く | 今のしくみとの突き合わせ | | 対応（1.3 版） |
| 1 | design | design-reviewer | 【軽微】§4.5: 大わらじのヌシは輪の半径が投げる距離（3〜6）なので、投げる条件を見る時（次の攻撃まで が終わった時か、まわりおえた時か）と、ふつうの攻撃になった回の順番の進み方を書く。2P で投げたわらじがだれに当たるかも書く | 書き足し | | 対応（1.3 版） |
| 1 | design | design-reviewer | 【軽微】§4.6: 2 人プレイのねらい直しは「隙のあと」と「ア〜ウは変えない」で、エとアの扱いがあいまい。「隙が終わったステップで 1 回」などにする | 書き足し | | 対応（1.3 版。PO の決定で、今ある妖怪と同じねらい方にした） |
| 1 | design | design-reviewer | 【軽微】§3: `docs/art/CRITERIA.md` のものさし表と、`docs/art/MOTION.md` 1 章（区間とコマ数・キャンセルのコマ・決めポーズの絵）がない。見本 v2 のあとで足す | 見本 v2 待ち | | 対応（1.4 版 §3.1・§3.4） |
| 1 | design | design-reviewer | 【軽微】決定ファイルにない数に【決定】がある（はやてわらじ 5・10・15%、ヌシはかならず、合図の秒、攻撃力、6:2:2）。OK をもらった範囲を決定ファイルに足すか、印を直す | 記録の不足 | | 対応（1.3 版） |
| 1 | test | code-reviewer | 【重大】nopperaSpawn.test.ts AC21「入らない場所」: 夜で groundY がなく天井の上に出るので、正しい実装でも落ちる | テストの場面の作り | | 対応（地下・ひるの条件にし、高さを戻すと出ることも確かめる） |
| 1 | test | code-reviewer | 【軽微】e2e/noppera1.spec.ts AC29: メダルの確認がいつも通る | 確かめる物がゆるい | | 対応（defeat.noppera_tsurutsuru.1 が倒す前は未解除・後は解除） |
| 1 | test | code-reviewer | 【軽微】AC28: 色ちがい段階 2・3 の色と、はちまき・かんむりの確認が足りない | テストの抜け | | 対応（noppera.test.ts に追加） |
| 1 | test | code-reviewer | 【軽微】AC32・33: 印とひとだま込みの おやぶん・たいしょう・ヌシの上限がない | テストの抜け | | 対応（300/25・356/33・404/37 を追加） |
| 1 | test | code-reviewer | 【軽微】AC32・33: 攻撃中の描画の増えが仕様 §3.2 の同時 +9 と違う。ループが回ったかを見ていない | 仕様の更新・確かめ不足 | | 対応（+9・回ったコマ数を確認） |
| 1 | test | code-reviewer | 【軽微】AC14: stepUntil が -1（起きない）でも通る | 確かめる物がゆるい | | 対応（0 より大きいことを追加） |
| 1 | test | code-reviewer | 【軽微】約束: 1.8 が motion.reach・circle.attackRange・strike.forward の 3 か所。回りこみの乱数の決まりが弱い | 約束の書き方 | | 対応（motion.reach の 1 か所。出現の列を使わないを必須に） |
| 1 | dev | code-reviewer | 【軽微】`src/content/CLAUDE.md` の妖怪の足し方が未更新（手順 3 の `createYokai` の switch は `yokai/models/make.ts` に移った。`everywhere.ts`・`traits.circles`・`circle`・`dama` がない） | 手引きの直し忘れ | | 対応（手引きに YOKAI_MODELS・everywhere・回りこみ・dama を追加） |
| 1 | dev | code-reviewer | 【軽微】`yokai/ai/body.ts` の回りこむ妖怪の当たり箱が種類によらない決め打ち。PR3 の大わらじに型エラーなしで小さい箱がつく（#304） | まとめて早く返した | | 対応（circle.hitBox と CIRCLING_YOKAI_IDS。traits.test.ts を追加。二つ名の体の大きさもかかるようになった） |
| 1 | dev | code-reviewer | 【軽微】`circleTuning.ts` の `leaveMaxSteps` が仕様書 §4.3 にない。約束の文書のキー一覧に足した 4 つがない | 書き足し忘れ | | 一部対応（約束の文書は対応。仕様書 §4.3 は designer の担当で未対応） |
| 1 | dev | code-reviewer | 【軽微】`models/noppera_tsurutsuru.ts` の `swipe` と `nopperaBase.ts` の `sit` が毎フレーム `kf` の配列を作る。`HEIGHT` 1.08 が登録表と 2 か所 | 見本の写し | | 対応（kf の表を定数に。HEIGHT は ai.height を読む。テクスチャは使い回し） |
| 1 | test | code-reviewer | 【重大】PR2: AC26「弓を引くあいだは 0.575・1P・2P で同じ」が 2P で 確かめられて いない。`game/wire/duoPlay.ts` の 2P の 歩く倍率に 弓の 倍率が なく、テストは 数の かけ算だけで 緑に なる | 今の コードとの 突き合わせ | | 対応（約束 PR2 に 2P の弓の speedMul・jumpLocked を追加。duo/p2BowMotion.test.ts。実装は開発で） |
| 1 | test | code-reviewer | 【軽微】PR2: 2P の 足の 装備の 渡し（duoPlay が null を 渡しても 緑）と、1P の step.ts が 「大きい ほう」を 使うかは ユニットで 落ちない | つなぎ込みの テストが ない | | 対応（p2BowMotion.test.ts が duoPlay の足の装備の渡しと step.ts の moveMulOf をソースで確認） |
| 1 | test | code-reviewer | 【軽微】PR2: 約束は 更新する 写しを content.json だけと 書くが、snapshotExtra（ドロップ・並び順・初期値・id の 一覧）も かわる | 書き足し | | 対応（約束に drops・order・settings・ids を追加） |
| 1 | dev | code-reviewer | 【軽微】PR2: 2P の 刀の motion（斬る 間は 歩けない・跳べない。`bladeMoveMul` は ぜんぶ 0）は 2P の 遊びが かわるが、約束 PR2 は 弓だけ。約束（と PR の 説明）に 書く | 約束の 書き足し | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】PR2: `src/content/CLAUDE.md` の 小物の 一覧（7 個）に はやてわらじ が ない。`DropRow.nushiSure` の 説明が ない | 手引きの 書き足し忘れ | | 未対応 |
| 1 | test | code-reviewer | 【軽微】PR3: AC14 の 後半「隙・合図の あいだに たたいても わざの 長さは 変わらない」を かぜきり・大わらじで 見て いない | 基準の 抜け | | 対応（nopperaDash.test.ts に 追加） |
| 1 | test | code-reviewer | 【軽微】PR3: AC39 の「よろけの あいだは 1 の まま」を 見て いない | 基準の 抜け | | 対応（models/noppera3.test.ts に 追加） |
| 1 | test | code-reviewer | 【軽微】PR3: ころがる 長さの 上限が 1.2（基準は 1 ブロック 以内）。`nopperaDash.test.ts` の `expect(hits).toBeGreaterThanOrEqual(0)` は 空振り | 確かめが ゆるい | | 一部対応（AC11 の 空振りの expect を 直した。ころがる 長さの 上限 1.2 は 期待を 変えない ため そのまま） |
| 1 | test | code-reviewer | 【軽微】PR3: AC32・33 の §3.2「出ている あいだだけ」の 表（ひっかきの光 ＋72・＋3 など）でなく 合計の ＋144・＋9 だけ 見る。`models/noppera3.test.ts` の stats は InstancedMesh の 数を 数えない | 基準の 抜け | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】PR3: `ai/dash.ts` の `dashSpan` が 呼ぶ たびに 新しい 物を 返す（`separate`・`attackTick`・`dashTick` で かぜきりの 攻撃中は 毎ステップ）。種類ごとに 1 回 作って 使い回す | 毎ステップの 生成（CODE-RULES） | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】PR3: `src/content/CLAUDE.md` の 回りこむ 妖怪の 節に `attackRangeMin` と、dash の わざは `ai/dash.ts`・`circle.ts`・`contact.ts`・`mover.ts` が 読むことが ない。`contact.ts` は dash 以外を 無言で ふりおろし扱い（PR4 で kind を 足すと 型で 落ちない） | 手引き・取りこぼし | | 未対応 |
| 1 | design | code-reviewer | 【軽微】1.6 版: AC44 の「4 段より深いがけ」は §4.10・約束の「下 3 段に足場がない」（4 段の落差でも止まる）と 1 段ずれる。「3 段より深い」にそろえる | 境界の言い方 | | 対応（1.6.1 版 AC44） |
| 1 | design | code-reviewer | 【軽微】1.6 版: §4.4「2・3 回目は D が 5 以上」は保証できない（とびのきは 18 ステップで約 1.56 まで。妖怪の後ろの壁・段差、近づく子では 4.5 より近くなり、走ってもよけられない）。「保証しない場面」に足すか決まりを書く | 計算の前提 | | 対応（1.6.1 版 §4.4） |
| 1 | design | code-reviewer | 【軽微】1.6 版: 羽織（ダウンしない）の動きが 30 ステップのふっとびか 今の 10 ステップの押しかが ない（距離 1.8 だけ） | 場合分けの抜け | | 対応（1.6.1 版 §4.10・AC45。今の 10 ステップの押し） |
| 1 | design | code-reviewer | 【軽微】1.6 版: 約束の「じっさいの長さ」は common.ts と spawner.ts だけ。`nopperaBase.ts` の立ち上がり・`restAt`（ひとだま・星）も回数と当たりで変わる。形へ渡す窓口を書く | 今のコードとの食い違い | | 対応（約束 PR3b のつなぎ目） |
| 1 | design | code-reviewer | 【軽微】1.6 版: §2 の 5「2 秒以上動けない」は、当てたあとの 1 秒と合わない | 記述の食い違い | | 対応（1.6.1 版 §2） |
| 1 | design | code-reviewer | 【軽微】1.6 版: AC がない（始める距離の上限 8・ダッシュ中に倒れたら連続をやめる・壁で止まっても連続はつづく）。走る合図・間のかまえの絵と「しゃきん」の音が §7 の待ち・作る物にない | 基準の抜け | | 対応（1.6.1 版 AC49・AC50・§3・§4.10・§7） |
| 1 | test | code-reviewer | 【重大】PR3b: 2P は `duoPlay.ts` で `noMoveInput` を立てていない（今の怯みでも歩ける）。AC46 の 2P テストは 1P と同じ回し方を自前で書いているので、2P がダウン中に歩けても緑。2P のつなぎの入力止め（小さい関数にして 1P・2P で使う等）を確かめる | 空振り（つなぎ） | | 対応（knockStop.noMoveInputFor を 約束に。2P の 歩きと つなぎを テスト） |
| 1 | test | code-reviewer | 【重大】PR3b: AC45 の 乗り物・ロープ・体が浮く・運ばれる は、スタブの `noKnockdown` と、ソースに 文字列があるか だけ。`() => false` でも緑。条件を純関数にして 1 つずつ確かめる | 空振り | | 対応（noKnockdownOf を 約束に。条件を 1 つずつ） |
| 1 | test | code-reviewer | 【軽微】PR3b: AC12「距離 2 から始めると 7 以上はなれるまで合図しない」のテストが消えた（AC49 は遠くから近づくだけ） | 抜け（消した） | | 対応（テストを もどした） |
| 1 | test | code-reviewer | 【軽微】PR3b: AC43 の「たたく が起きても出ない」、AC45 の 弓・ため・ハンマーの取り消しと矢、いす・ふとん・だっこ・たこ、水に落ちる、空中ジャンプ不可 を見ていない | 基準の抜け | | 対応（knockback.test・knockStop.test に 追加） |
| 1 | test | code-reviewer | 【軽微】PR3b: AC46 の「当たっていない人は変わらない」は、別の世界の つながっていない p1 を見ていて必ず緑。ころがる長さは 1.2 まで（基準 1 以内）、歩ける時は 105 まで（基準 102±2） | 空振り・甘い | | 対応（同じ 世界の 相手・ころがる 1.05・歩ける 104 まで） |
| 1 | dev | code-reviewer | 【軽微】PR3b: 本物の `controller.set` は `onGround=false` にするので、ふっとびの 30 ステップ目が `fall` になる（31 で `down`）。`knockPose` の `fall` は `lie=0` で、寝かけた絵が 1 コマ立った高さに跳ねる。テストの `set` は `Object.assign` で出ない | 本物と テストの 違い | | 対応（`fall` も `lie=1`。30 ステップ目の `fall` はテストの `set` でも浮動小数の誤差で出る。本物の `set` のテストを追加） |
| 1 | dev | code-reviewer | 【軽微】PR3b: ダウン中に 2P が抜けると `knockFx2` が呼ばれなくなり、星が次の参加まで残る（`game/wire/duo.ts`） | 後片付け | | 対応（抜けるときに `KnockFx.reset()` と `setKnock(null)`） |
| 1 | dev | code-reviewer | 【軽微】PR3b: 仕様 §4.10・§7 の 新しい絵（3 形）と音は無く、今の絵を回して今ある音を使う。仮のままでよいか PR の説明に書いてオーナーに見せる | 仕様とのずれ | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】PR3b: `combat.knockState()` が 1P・2P で毎ステップ新しい物を返す（`step.ts`・`duo.ts`） | 毎ステップの生成 | | 未対応 |
