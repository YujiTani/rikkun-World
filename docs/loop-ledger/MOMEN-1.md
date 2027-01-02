# MOMEN-1 指摘台帳

レビュー係・テスト係・計測係が指摘ごとに 1 行追記する。
「グループ」は PO が付ける（同じ・似た指摘には同じグループ名。例: G1）。
同じグループが **直したはずなのに 2 回再発（3 回目の出現）** したら停止。1 機能あたり全ループ合計 10 周で停止。

| 周 | ループ | 指摘した係 | 指摘（どこ・なに） | 原因の見立て | グループ | 状態 |
|---|---|---|---|---|---|---|
| 1 | design | design-reviewer | 【軽微】§4.9・AC70: 「ななめ前」が今の向きから毎ステップ決まると、向くほど友だちが逃げて固定に入らない。ななめ前の場所は止まった時に 1 回だけ、左右 30 度の中に決める。「歩いて止まる → そのまま固定 → 乗れる」の流れの基準を足す | 書き足し | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | design | design-reviewer | 【軽微】§4.12: れんだ・もう 1 人の助けでほどけたあと、一反木綿がどうなるか（隙の長さと場所）がない | 例外の抜け | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | design | design-reviewer | 【軽微】AC13・§4.12: ヌシの「ふつう → おりかえし → ふつう」は、まきつき（PR 5）が入ると 3 回目が 40% でまきつきになる。おりかえしを「突進」と数えるかを書き、AC13 はまきつきを切って見る | 仕様の中のつなぎ目 | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | design | design-reviewer | 【軽微】§4.12: ほどけたあとのすべり降ろしが「水・マグマ・がけの上」だけ。「真下が安全な所（§4.7。妖怪の距離は見ない）でなければ」にする（葉の上・アスレチック・穴）。着地のあと 30 ステップは、れんだの続きで攻撃・ほるが出ないようにする | 書き足し | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | design | design-reviewer | 【軽微】AC29: 「ダッシュより長い」は、止まった状態から測ると 7 の場合の差がほぼない（約 5.25 と 5.2）。最高の速さになってからの 60 ステップで比べる | 受け入れ基準の作り | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | design | design-reviewer | 【軽微】§4.7: 妖怪との距離は、降りる所を決める時だけ見る（降りるとちゅうに妖怪が動くたびに、さがし直さない） | 書き足し | | 1.2 版で対応（確認ずみ・周 2） |
| 1 | dev | code-reviewer | 【重大】`ai/momen.test.ts` AC8 の 1 本目は、屋根ごしで見えないので気づかず、`leave` が出ない（正しい実装でも落ちる） | 見通しの確かめ不足 | | 直した |
| 1 | dev | code-reviewer | 【重大】`ai/momen.test.ts` AC6 は毎ステップ体を重ねるので、今の押しあいで隙の子が約 9.6 流され、±0.5 の確かめで落ちる | 今のしくみとの突き合わせ | | 直した |
| 1 | dev | code-reviewer | 【軽微】当たる半分のはば（影と同じ）の内外、影が画面に描かれること、色ちがいの色が空でないことを確かめていない | 窓口の値だけを見た | | 直した |
| 1 | dev | code-reviewer | 【軽微】約束に、spawn の出来事の y は空の高さ、と書いていない（`momenSpawn.test.ts` はそこを読む） | 書き足し忘れ | | 直した |
| 1 | dev | code-reviewer | 【軽微】`ai/mover.ts` place の flies の 分岐は 体の 下 0.47 を 見ない。半端な 高さの 一反木綿を 矢や 刀で 押すと ブロックに うまり、動けなく なる（600 で 去る。ヌシは 去らない） | ちょうちん用の 当たりの 流用 | | 直した |
| 1 | dev | code-reviewer | 【軽微】`src/content/CLAUDE.md` に 空を 飛ぶ 妖怪の 足し方（SOARING_YOKAI_IDS・soars・SOAR_HURT_BOXES・bands・attackCap・titleSpeedFixed・fromFar/outOfReach）が ない | 手引きの 書き足し忘れ | | 直した |
| 1 | dev | code-reviewer | 【軽微】`ai/spawner.ts` skyAt の「世界に 1 体」は soars の 全部を 数える。PR2 で 友だちの 子を 除く | 後の PR との つなぎ目 | | PR2 で |
| 1 | dev | code-reviewer | 【軽微】6 版: 当たりの 箱は 布の かたむきに ついて いかない。上がり はじめ（顔の 上が 0.8 上）・隙（よこ 0.34 外）・まわる（0.4 よこ）で 見た目と ずれる | 箱は 固定 | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】6 版: `writeHull` は 体の 大きさで 割らない。ヌシは ふちどりが 1.5 倍 太い | 箱の ふちどりは 世界の 大きさを 見る | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】AC46 の テストの 上限は 252・21 の まま。6 版の 244・描画 4（ふちどり ＋1）を 見て いない | テストの 上限の 直し忘れ | | 未対応 |
| 1 | test | code-reviewer | 【重大】段階 1: 夕方に たたく・矢で 体力が へらない（PO 判断。昼と 同じ）を 見る テストが ない。`momenDay.test.ts` の 夕方は 攻撃しない ことだけ。約束の「決まっていない」も 直す | 基準の 抜け | | 直した |
| 1 | test | code-reviewer | 【軽微】`e2e/momen1.spec.ts` 昼: ねらいは 子の 高さ（空中）で 合わせ、パンチの 当たりは 30 ステップ後（落ちたあと）。扇の 上の はしは 足 ＋3.3 で、ゆれ ＋0.5 の 時は 空振りして 落ちる。足場を 置くか 当たりを 確かめる | テストが もろい | | 直した |
| 1 | test | code-reviewer | 【軽微】`docs/design/MOMEN-1.md` AC20 が まだ「夜の顔」（§4.2 の 1.8 版は 昼の顔のまま） | 仕様の 書きのこし | | 直した |
| 2 | dev | code-reviewer | 【重大】`src/content/items/misc.ts` の たこの 説明文を かえたが 写し（`src/content/__snapshots__/content.json`）を 直して いない。`content/snapshot.test.ts` が 赤（CI が 通らない） | 写しの 更新もれ | | 未対応 |
| 2 | dev | code-reviewer | 【軽微】`src/yokai/ai/fireballs.ts` はね返した 火の玉が 昼の 子に 当たると、体力は へらないが `applyStagger` で よろけて 落ちる（起きるのは まれ。未実行） | 昼の 子の 除外もれ | | 未対応 |
| 2 | dev | code-reviewer | 【軽微】`src/yokai/ai/entity.ts` `summonedByKite` を 消した あとに 説明の コメントだけ 残る | 消し忘れ | | 未対応 |
| 2 | dev | code-reviewer | 【重大】PR5 AC61 のテストがない。本物の PlayerCombat で、つかまり中のむてき・着地のダメージが通る（むてきで消えない・落下が二重にならない・まもりで減らない）・着地後 90 を確かめていない。約束にも作り方がない | rig の combat が代役 | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【重大】PR5 AC59・AC65 のつなぎ込み（ジャンプ/たたく/混ぜ・キーとパッド・2P・攻撃やほるが出ない・着地後 30・カメラ・画面中は数えない）がユニットにない。約束に純粋な部品がない | つなぎ込みを main 任せにした | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【重大】PR5 2 人プレイのテストがない（2P がつかまる・2P の押し・道の上のもう 1 人・本人の当たりではほどけない対照） | rig が 1P だけ | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【重大】PR5 AC62 が `attackNow` だけ。自然の抽選で始めないことを見ていない | テスト窓口だけを見た | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【重大】PR5 AC60 の M・二つ名・つよさ・足袋/マントがマネージャ経由で未確認。noFallHurt を渡す口が約束にない | 純粋な関数だけを見た | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【重大】PR5 AC63 が水と天井だけ。がけ/穴・葉・マグマ・低い高さでほどく・はなす所がない時に戻す、がない | 場面の抜け | | 直した（テストと約束。確認待ち） |
| 2 | dev | code-reviewer | 【軽微】PR5 AC55 の自然テストは捕まった回数 ≥1 を確かめない。AC62「突進はできる」を確かめていない。E2E のジャンプ抑えに対照（30 後は跳べる）がない。ヌシのおりかえしは PR 4 に回すと約束に書く | 対照の書き忘れ | | 直した（テストと約束。確認待ち） |
| 3 | dev | code-reviewer | 【軽微】PR5 再確認（2675d636）: 重大 6 件は塞がった（68 件すべて赤を確認）。指摘なし | | | 直した |
| 4 | dev | code-reviewer | 【軽微】`ui/momenMash.ts` パッドの字が「B」。このゲームの下のボタンは「×」（`ui/settings/padBadge.ts`）。割り当てを変えても「B」「スペース」のまま。`padLabel(binds,'jump')` を使う | 字を直書き | | 直した |
| 4 | dev | code-reviewer | 【軽微】毎ステップの new: `ai/grabControls.ts` の out と、`MomenMashUi.update(null)` → `dispose()` の `this.dots = []` | 使い回していない | | 直した |
| 4 | dev | code-reviewer | 【軽微】つかまる時に primary を止めると「はなした」に見え、引いていた弓・ためわざが出る可能性（`game/wire/grab.ts`。実機未確認） | block を isHeld の false にした | | 直した |
| 4 | dev | code-reviewer | 【軽微】`ai/grabber.ts` fallStep のすべり降ろしは直線で、壁・天井を通り抜けることがある（着地点は安全） | 道を見ていない | | 直さない（着地点は安全。記録のみ） |
| 4 | dev | code-reviewer | 【軽微】`viewYawDeg`・`CameraRig.pull`・2P の `camFx.extra` が約束にない | 書き足し忘れ | | 直した |
| 1 | test | code-reviewer | 【軽微】PR2 AC20: `ai/momenFriend.test.ts` の夕方の件は「上がらない」と書いてあるが高さを見ていない（夕方に 12 へ上がっても通る） | 確かめの書き忘れ | | 直した（PR 2 の 実装で テストに 足した） |
| 1 | test | code-reviewer | 【軽微】PR2 AC51: `onMomenFriend` → 実績（`feedMomenFriend`・`withWho`）のつなぎ込みを見るテストがない。`e2e/momen2.spec.ts` に実績の 1 行を足す | ユニットは両側を別々に見ている | | 直した（PR 2 の 実装で テストに 足した） |
| 1 | test | code-reviewer | 【軽微】PR2 AC24・AC72: 2P の本物のつなぎ（`kiteOf(2)`、`duoPlay.ts` の `spawnFromKite` に who=2）と、手がかりの本番表示を見るテストがない | テストは偽の kiteOf と純関数だけ | | 直した（PR 2 の 実装で テストに 足した） |
| 1 | test | code-reviewer | 【軽微】PR2 AC24: 「1P が先に上げ、2P のほうが長い → 2P」がない（先に上げた人にする実装でも通る） | 場合分けの抜け | | 直した（PR 2 の 実装で テストに 足した） |
| 1 | dev | code-reviewer | 【重大】PR2 27033efb: 友だちを `yokai.list()` で当たりを取る所で除いていない。`tools/blade/BladeSystem.ts` の突きは 1 体だけなので前で待つ友だちが吸って敵に当たらない。けさ・`legend/WaveSystem.ts`・`LegendSystem.ts`（雷・ドーム）・`gnomeSweep.ts` も友だちに当たりの演出と摩耗。`PlayerController.nearYokai` は踏み込みが友だちで止まる | `friend` の印を一部の場所だけで見た | 除き忘れ | 直した（各所で friend を飛ばす。突き・けさ・切り上げの後ろの敵のユニット 3 件） |
| 1 | dev | code-reviewer | 【軽微】PR2: 毎ステップの new（`game/step.ts` の momenHud1 の引数と closure、`momenHud.ts` の 2P、`presenter.infoOf` の spread）と `momenMarks.ts` の毎回の offsetWidth | 使い回していない | | 直した |
| 2 | dev | code-reviewer | 【軽微】PR2 再確認（49f92c8a・ecef978a）: 重大（友だちに当たる）は塞がった。毎ステップの new の軽微も直った。ハートは毎フレームの new なし・2P にも出る。新しい指摘なし | | | 直した |
| 5 | dev | code-reviewer | 【重大】PR3 テスト: `momenRideParts.test.ts` の 'oak_leaves' は無いブロック id（葉は 'leaves'）。正しい実装が落ちる／葉を確かめていない | id の書きまちがい | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 5 | dev | code-reviewer | 【重大】PR3 テスト: AC38「ぜんぶ妖怪の近くなら一番遠い所」は (95.5,48.5) が 10 以上離れていて逃げ道の分岐を通らない。マネージャが threats・noLandAt を渡すことも未確認（降下中の妖怪の確認が空振り。前から居る妖怪の対照がない） | 数の確かめ不足・対照なし | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 5 | dev | code-reviewer | 【重大】PR3 テスト: 落下ダメージ 0（AC37・41・88・89）と AC36（ダメージ 4・降ろされない・押されない）がどこにもない。ユニットの combat は代役、E2E は体力を見ない | 本物の PlayerCombat を使っていない | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 5 | dev | code-reviewer | 【重大】PR3 テスト: AC33 の葉・滝・世界のはし・地下の入口、AC48 の「30 ステップに 1 回まで」がない（地下の判定の口が約束にない） | 基準の抜け | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 5 | dev | code-reviewer | 【重大】PR3 テスト: AC89 うしろの人がやられた、2P が前（操縦）、後ろの人の友だちのゲージが減らない（PO 判断。約束は「決めていない」のまま）、時間切れで 2 人とも降りる、がない | 2 人の場面の抜け | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 5 | dev | code-reviewer | 【軽微】PR3 テスト: 乗っている間ハートを出さない、AC93 の 1 人 3 サイズ、AC92 の 2P の＋、カメラ 7 のつなぎ込み（AC44）、AC35 の E2E（primary でブロックが変わらないことを見ていない）、AC87 の E2E（布の向きを前と比べていない）、AC77 の回数の上限がゆるい | | | 直した（tester 2027-01-02。実装後に赤→緑を確かめる） |
| 6 | dev | code-reviewer | 【軽微】PR3 テスト再確認（334501ef）: 重大 5 件は塞がった（ユニット 4 ファイル 95 件すべて赤）。残り: 昼の一反木綿を妖怪の距離に数えない確認がない | | | 直した（残りも 足した: momenRideLand.test「昼の一反木綿は数えない」。外すと赤を確認 2027-01-02） |
| 1 | dev | code-reviewer | 【重大】PR3 b53f9d64: 1P が乗っている間、2P が落とし物をひろえない（`combat/PlayerCombat.ts:500` の `drops.update(!isDead && !riding)` は `DropField` で 2P の分も止める） | ひろえるかが 2 人で 1 つの引数 | 2P の抜け | 直した（`DropField.update` を 本人と 2P の 2 つの 引数に。乗って いる 人だけ ひろえない。combat/ridingPickup.test 赤→緑 2027-01-02） |
| 1 | dev | code-reviewer | 【軽微】PR3: `grabAllowed`（`game/wire/grab.ts:128`）が乗っている人を除かない。乗る前に始まった急降下のまきつきがつかめる | 乗っている状態の除き忘れ | | 直した（`grabAllowedFor` が 乗って いる 人を 除く。grabRiding.test 赤→緑 2027-01-02） |
| 1 | dev | code-reviewer | 【軽微】PR3: 飛んだ距離が「あるいた」実績に入る（`AchievementSystem.sampleBody`） | 乗っている状態の除き忘れ | | 直した（乗って いる 間と 降りる ぴょん は あるいた・ジャンプに 数えない。ridingWalk.test 赤→緑 2027-01-02） |
| 1 | dev | code-reviewer | 【軽微】PR3: §4.6「乗っている間はにわとりはワープしてこない」の対応がない（`src/animals` に変更なし。実機未確認） | 仕様の表の抜け | | 直した（乗って いる 人の にわとりは ワープせず その場で 待つ。ついてくる 時間も へらさない。animals/riding.test 赤→緑 2027-01-02） |
| 1 | dev | code-reviewer | 【軽微】PR3: 毎ステップの new（`momenFlight`・`momenFlyHint`・`momenRideHint`・`aimed` の closure・`rider.preload`/`show` の URL 文字列） | 使い回していない | | 直した（入れ物と 文字列を 使い回す 2027-01-02） |
| 1 | dev | developer | 【軽微】PR3: 降りる とき、後ろの 木の 葉で カメラが 体の 1.1 ブロックまで 寄り、画面が いっぱいに なる（撮り直しで 見つけた） | 葉の 手前へ 寄せる だけで、乗り降りの 見せ方を 見て いない | | 直した（乗り降りの 間は 3.5 より 近づけず、上から 見る。camera/liftView.test 2027-01-02） |
| 1 | dev | developer | 【軽微】PR3: すわる 絵（`boy/sit_*.png`）で `char/charFiles.test.ts` が 赤（前の 確認は src/char を 回して いなかった） | 確認の はんいの 抜け | | 直した（うごきの 絵で ない ので 数えない 2027-01-02） |
| 2 | dev | code-reviewer | 【軽微】PR3 再確認（12353b09）: 重大 1 件と軽微 4 件は直った（35 ファイル 327 件・check:ratchet 緑）。残り: `keepDistance` はコメントが「乗り降りの間だけ」だが、`step.ts` では乗っている間ずっと効く（どちらかに合わせる） | コメントと実装のずれ | 表記 | 未対応 |
| 2 | dev | owner(yuzu) | 【軽微】PR3: 乗ろうとすると 一反木綿が くるっと 後ろを 向くのが 違和感（向きは プレイヤーが 自分で 合わせる） | 見本の 動きを そのまま 入れた | | 直した（乗る時は 向きを 変えない。移動の 入力が 入ってから カメラの 向きへ。momenRideTurn.test 赤→緑 2027-01-03） |
