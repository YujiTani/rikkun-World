# LOCK-1: がめんを こてい（画面とタブを固定する設定）

| 項目 | 内容 |
|---|---|
| マイルストーン | — |
| 状態 | テスト準備中 |
| 周回数（全ループ合計） | 0 / 10 |

## 目的（オーナーの言葉で）
Mac のブラウザで遊んでいるとき、オプションで ON にしたら別のタブに切り替わったり、別画面に移動したりしなくなる、画面とタブを固定する機能。Esc などで解除でき、ON/OFF のショートカットがほしい。Esc の長押しは 3 秒（yuzu 2026-12-26）。

## 仕様（yuzu OK 2026-12-26、決定 `docs/decisions/2026-12-26-screen-lock.md`）
1. 設定の「画面（がめん）」タブのいちばん上に「がめんを こてい」の ON/OFF の行を足す。説明（data-help）: 「ONに すると ぜんがめんに なって、ほかの タブに うつりにくく なるよ。Esc を 3びょう ながおしすると とけるよ」。行は **新しいファイル** `src/ui/settings/screenLockRow.ts` に作り、`settingsPanel.ts` からは差しこむだけ（`graphicsPanel.ts` は PR #505 が大きく変えているのでさわらない）。
2. ショートカット **Ctrl+Shift+F**（`e.code === 'KeyF'` かつ ctrl と shift）で ON/OFF。設定画面が開いていなくても効く。文字入力欄では効かない。
3. ON のあいだ:
   - `document.documentElement.requestFullscreen()` で全画面にし、`navigator.keyboard?.lock()` でキーを受け取る（ない・失敗したときは何もしない。エラーを出さない）。
   - `beforeunload` で「とじますか？」の確認を出す（`e.preventDefault()` と `returnValue = ''`）。
   - 全画面がブラウザ側でとけた（Chrome の Esc 2 秒長押しなど）ときも、固定は ON のまま。次のクリック（click。capture で受ける）の処理が全部終わったあと（`setTimeout(…, 0)`）でもう一度全画面と keyboard lock をかける（その時点で ON かつ全画面でないときだけ）。pointerdown や同じ処理の中で呼ぶと、全画面がユーザー操作の権利を使いきり、「あそぼう」のマウスの固定（requestPointerLock）が落ちて遊びが始まらないため。
   - ゲーム自身の読みこみ直し（タイトルにもどる・セーブの読みこみ）では確認を出さない。
4. 解除: **Esc を 3 秒（3000 ms）押しつづけた**ら OFF（全画面をぬける・keyboard.unlock・beforeunload を外す）。押している間は画面の上に小さな案内「Esc を おしつづけると こていが とけるよ」を出す（data-testid="screen-lock-hint"）。3 秒より前にはなしたら何もしない。短い Esc は今までどおりメニューを閉じる（Action の closeMenu はそのまま）。keydown のくりかえし（e.repeat）で時間をのばしなおさない。
5. OFF のあいだ: 何もしない（全画面・keyboard lock・beforeunload をかけない）。
6. ON/OFF は localStorage（キー `rikkun.screenLock`、'1' / '0'）に保存。開いたときに ON なら、最初のクリックで全画面に入る（入り方は 3 と同じ。そのクリックが「あそぼう」なら、遊びも始まる。ブラウザのきまりで、操作なしでは全画面にできないため）。
7. 状態が変わったら、設定の行の表示もいっしょに変わる（ショートカットで変えたときも）。
8. 数（3000 ms、キー）は 1 か所の表（`src/input/screenLock/config.ts` など）に単位つきの日本語コメントで書く。
9. テストのために `window.__rikkun` から状態を読めるようにする（例: `__rikkun.screenLock.isOn()`）。
10. 固定中だと遊んでいる画面で分かるアイコン（data-testid="screen-lock-badge"。yuzu の追加の希望 2026-12-26。**見た目は yuzu の OK 待ち**）:
   - OFF のときは隠す。固定中で全画面（data-state="locked"）はとじた南京錠だけ。ON だが全画面がとけている（data-state="waiting"）は、あいた南京錠と「クリックで ぜんがめん」。
   - 南京錠はコードで描くドット絵。下地と重なりは時計と同じ。クリックは下へ通す（pointer-events: none）。aria-label「がめん こてい中」。
   - 場所: 1 人は左上（はしから時計と同じすき間）。2 人は画面に 1 つだけ、まん中の距離メーターのすぐ下（左上には 1P の時計とようかいダマがあるため）。
   - 時計が隠れる画面（もちもの・家のメニュー・きょうりょくメニュー）ではいっしょに隠れる。

## 受け入れ基準
- AC1 設定の「画面」タブに「がめんを こてい」の行があり、押すと ON/OFF がかわる。
- AC2 Ctrl+Shift+F で ON/OFF がかわる。設定の行の表示も同じになる。
- AC3 ON にすると全画面を求める（requestFullscreen が呼ばれる）。OFF にすると全画面をぬける。
- AC4 ON のとき Esc を 3 秒押しつづけると OFF になる。2.9 秒ではなしたら ON のまま。
- AC5 ON のとき Esc を短く押すと、開いているメニューは今までどおり閉じ、固定は ON のまま。
- AC6 ON のあいだだけ beforeunload で確認を出す。
- AC7 ON/OFF は再読みこみ後も残る。
- AC8 ブラウザ側で全画面がとけても固定は ON のまま、次のクリックで全画面をもう一度求める。
- AC9 固定中のアイコン: OFF で隠れる。ON で全画面は locked（絵だけ）、全画面がとけると waiting（あいた錠と「クリックで ぜんがめん」）、クリックでもどると locked、OFF で消える（ユニット `src/ui/screenLockBadge.test.ts`、E2E `e2e/lock1.spec.ts`）。
- AC10 固定中でも「あそぼう」1 回で遊びが始まる（マウスが固定され、案内画面が消える。全画面もできれば入る）: 設定の行で ON にしたあと／遊んでいる最中に ON → Esc でメニュー／読みこみ直しのあと／全画面がとけたあと／全画面がことわられるブラウザ。E2E は全画面・ポインターロックを本物で確かめる。

## 関連
- 指摘台帳: `docs/loop-ledger/LOCK-1.md`
- 止められない物: Cmd+Tab・トラックパッドのスワイプ・Mission Control・Cmd+Q（Mac の設定でオフにする案を yuzu に伝えた）。Cmd+W などが keyboard lock で取れるかは Mac 実機で確かめる。

## 経過（PO が追記）
| 日付 | ループ | 結果 | メモ |
|---|---|---|---|
| 2026-12-26 | 仕様 | yuzu OK | Esc 長押しは 3 秒 |
| 2026-12-26 | dev | 修正 | オーナー報告: 固定 ON で全画面がとけていると「あそぼう」で始まらない。pointerdown の requestFullscreen が操作の権利を使いきっていた。click のあとに回して直した（AC10） |
