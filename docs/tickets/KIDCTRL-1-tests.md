# KIDCTRL-1: テストで 決めた 名前（実装の 係へ）

テストは 実装より 先に 書いた（赤）。名前・置き場所は ここに 合わせて 作る。期待は かえない（かえたい ときは tester へ 差し戻す）。

## 新しい ファイル

| 置き場所 | 中身 |
|---|---|
| `src/input/kidControls.ts` | `interface KidControls { alwaysRun, digNoRepress, autoJump, invertX, invertY: boolean; mouseSpeed: number; bowFirstPerson: boolean }` / `KID_CONTROLS_DEFAULTS`（mouseSpeed = `PLAYER_DEFAULTS.mouseSensitivity`）/ `KID_CONTROLS_KEY = 'rikkun.controls.v1'`（1P・2P を 1 つの JSON に）/ `MOUSE_SPEED = { min, max, step }`（max は 0.12 の 約 2.5 倍、0.12 が はばの 25〜75% の 所）/ `class KidControlsStore(storage: Storage \| null)` の `get(who)`（**同じ 物を 返し、set で 中身が かわる**）・`set(who, partial)` / `mouseLookScale(c) = c.mouseSpeed / 既定` |
| `src/input/keyboardOwner.ts` | `class KeyboardRouter(p1: ActionState, p2: ActionState, owner: () => 1 \| 2)`（`press`・`release`・`releaseAll`。はなすのは 押した 方。releaseAll は キーで 押した 物だけ）/ `ownedLook(mouse, owner, who)`（持ち主で なければ 0 を 返し、ためた 分を 使わない。`push` は マウスへ そのまま） |

## 今の 物に 足す 口

| 場所 | 足す 口 |
|---|---|
| `bindKeyboardAndMouse`（`actions.ts`） | 2 つ目の 型を `Pick<ActionState, 'press' \| 'release' \| 'releaseAll'>` に（`KeyboardRouter` を わたす。ホイールも） |
| `CombinedLook` | 3 つ目の 引数 `scaleA: () => number = () => 1`（マウスだけに かける） |
| `PlayerController` | `controls: Readonly<KidControls>`（既定 `KID_CONTROLS_DEFAULTS`）。はしる・じどう ジャンプ（`cfg.autoJump && controls.autoJump`）・はんてんは ここ（2P の 体にも） |
| `DigSystemImpl` | `controls: Pick<KidControls, 'digNoRepress'>`（既定 false。2P の ほる 係にも） |
| `CameraRig` | `controls: Pick<KidControls, 'bowFirstPerson'>`（既定 false）。引いて いる 間は カメラと `aimOrigin` が 目、人形・板は かくす |
| `p2CameraPose`（`duo/p2Pose.ts`） | 8 つ目の 引数 `firstPerson = false` |
| `padChoice.ts` | パッドの えらび（`p1`・`p2`）は 番号か null の まま。キーボードの 持ち主は 別の 値 `PlayerSide`（1 \| 2。`KEYBOARD_SIDE_KEY = 'rikkun.duo.keyboard.v1'`、なし・こわれた → 1）。`readKeyboardSide`・`writeKeyboardSide`・`decideKeyboard(choice, who, connected)`（当てられない ときは `refused: true`、choice は そのまま）・`keyboardOwner(side, joined): 1 \| 2`（joined かつ side が 2 の ときだけ 2） |
| `DuoPadRouter` | `keyboardSide()`・`setKeyboardSide(side)` / `keyboardOwner()` / 2P が キーボードの あいだに パッドが 全部 ぬけたら 持ち主を 1P に もどして 保存 / 2P が キーボードの ときは 2P の パッドを さがさない（`padIndex(2)` null・`padLost` false） / `reader1`・`reader2` の みる はやさは 別々に 保存 |
| `PadPicker` | `start(who, 'keyboard')`（＋ なしで すぐ 決まる）/ `keyboard(who): { chosen: boolean }`（chosen = キーボードの 持ち主の 値が その 人。`PadPickerHost.keyboardSide`・`setKeyboardSide`。1P の 行は パッドと いっしょに 光って よい） / `PadPickerHost.join?(): void`（2P を 決めた とき・もう 決まって いる 2P の 物を おした とき）/ notice `'needPad'` |
| `UI_HELP`（`helpText.ts`） | `tabMove`・`kidWho`・`kidAlwaysRun`・`kidDigNoRepress`・`kidAutoJump`・`kidInvertX`・`kidInvertY`・`kidMouseSpeed`・`kidBowFirstPerson`・`useKeyboard`・`useNeedPad`。`useRowP1`・`useRowP2`（どちらも「キーボード」に ふれる。「いつも 1P」は 言わない）。`use-note` の ふだんの 文も 直す |
| `window.__rikkun` | `controls.get(who)`・`controls.set(who, partial)`（型は `testHook.ts` に `controls?` で 足した。つないだら 必須に して `TestHookGroups` にも）/ `gamepad.settings(who?)` |

## 画面の 目印（data-testid）

- タブ `tab-move` / 中身 `panel-move`。カメラは 今の `tab-camera` / `panel-camera`。
- 1P/2P の 切りかえ `kid-who-1`・`kid-who-2`（`aria-pressed`。うごき・カメラの 両方で 見える）。
- スイッチ `kid-alwaysRun`・`kid-digNoRepress`・`kid-autoJump`（うごき）、`kid-invertX`・`kid-invertY`・`kid-bowFirstPerson`（カメラ）。ボタンで `role="switch"`・`aria-checked`・`data-menu-item`。
- つまみ `mouse-speed`（range。行は `data-slider-row`）。`look-speed` は 今の まま（えらんだ 人の 値）。
- つかう コントローラー `use-p1-kb`・`use-p2-kb`（文字に「キーボード」。`aria-pressed`）。**パッドが 0 本でも 2 つの 行と kb は 見える**（`use-none` の 文も 出た まま）。

## 決めた 動き

- せっていの 画面で 2P を 決めた ときだけ 参加する。`duo.setPadChoice`（テストの 口）と 起動の 読みこみでは 参加しない（今の E2E の まま）。
- 2P が ぬけたら、持ち主の 値が 2 の ままでも キー・マウスは 1P に もどる。
- 2P が キーボードで 2P の 画面が 開いて いる あいだは 矢印＝十字、Enter＝けってい、Esc＝とじる（`MENU_KEY_BINDINGS`・`bindKeyboardAndMouse` の `menuKeys`）。
- 2P が キーボードの あいだ、2P の 操作の 絵と 文は キーボード・マウス、1P は パッド。
- 2P の 弓の 一人称でも、**1P の 半分では 2P の 体が 見える**。1P の 弓の 一人称でも **2P の 半分では 1P の 体が 見える**（テストは 無い。区画ごとの 出し入れで 気を つける）。

## AC と テストの 対応

| AC | ユニット | E2E（`e2e/kidctrl.spec.ts`） |
|---|---|---|
| AC1 | kidControls・PlayerController.kidControls | 1 本目 |
| AC2・AC5・AC6 | PlayerController.kidControls | 1 本目 |
| AC3 | PlayerController.kidControls | — |
| AC4 | DigSystem.kidControls | 1 本目 |
| AC7 | duoPads.kidControls・reader | 2 本目 |
| AC8 | kidControls・keyboardOwner（CombinedLook） | 1・2 本目 |
| AC9 | kidControls・duoPads.kidControls・PlayerController.kidControls | 2・3 本目 |
| AC10 | helpText | 2 本目 |
| AC11 | kidControls | 2 本目 |
| BC1 | CameraRig.bowFirstPerson | 4 本目（引く 前） |
| BC2・BC3 | CameraRig.bowFirstPerson | 4 本目 |
| BC4 | p2Pose.bowFirstPerson | 5 本目 |
| CC1 | padPicker.keyboard | 6 本目 |
| CC2 | keyboardOwner・duoPads.kidControls | 6 本目 |
| CC3 | duoPads.kidControls・padPicker.keyboard | 7 本目 |
| CC4 | padPicker.keyboard | 6 本目（`duoPad.spec.ts` も 直した） |
| CC5 | 今の duo の テスト | 6 本目の おわり |

## 直した 既存の テスト

- `src/input/gamepad/reader.test.ts`: lookMax 18 → 30（決定 5）。
- `src/ui/settings/helpText.test.ts`: 「キーボードと マウスは いつも 1P」の 確認を やめた（決定 9）。
- `e2e/duoPad.spec.ts`: せっていで 2P を 決めた あとは 参加して いる（決定 10。前は「参加に ならない」）。
- 消した テストは ない。

## PO の決め（2026-12-26、テストのレビューのあと）
- キーボードの持ち主は パッドの えらび とは 別の 1 つの 値（1P か 2P）。1P の行の キーボードを 押しても 1P の パッドは 外れない（1P は キーボードと パッドの 両方で 動ける。今と 同じ）。2P の行の キーボードを 押すと キーボードだけ 2P へ 移る（パッドの えらびは そのまま）。テストが これと ちがう 期待なら 直してよい。
