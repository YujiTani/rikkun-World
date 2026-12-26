# LOCK-1 指摘台帳

レビュー係・テスト係・計測係が指摘ごとに 1 行追記する。
「グループ」は PO が付ける（同じ・似た指摘には同じグループ名。例: G1）。
同じグループが **直したはずなのに 2 回再発（3 回目の出現）** したら停止。1 機能あたり全ループ合計 10 周で停止。

| 周 | ループ | 指摘した係 | 指摘（どこ・なに） | 原因の見立て | グループ | 状態 |
|---|---|---|---|---|---|---|
| 1 | dev | code-reviewer | 【軽微】`src/input/screenLock/screenLock.ts:149` blur で長押しを取り消す。Mac の Chrome は Esc 2 秒で全画面をぬけるので、そのとき blur が出ると 3 秒に届かない。Mac 実機で確かめる | ヘッドレスでは確かめられない | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】`src/game/wire/save.ts:273` ゲーム自身の読みこみ直しで確認を出さない配線を確かめるテストがない（部品のユニットテストだけ） | 受け入れ基準にない | | 未対応 |
| 1 | dev | code-reviewer | 【軽微】`src/game/wire/player.ts:153` ON で遊んでいる中の Esc（一時停止メニューを出してマウスをはなす）を確かめるテストがない | AC5 は設定画面だけ見ている | | 未対応 |
| 2 | dev | code-reviewer | 【軽微】`src/ui/screenLockBadge.ts:34` ON にした 直後は 全画面の 返事（fullscreenchange）が 来るまで waiting の 字が 一瞬 出る（Mac の 切りかえ中 にも 見える かもしれない） | set() が onChange を 返事より 先に 呼ぶ | | 未対応 |
| 2 | dev | code-reviewer | 【軽微】`src/ui/screenLockBadge.css:2` 1 人の 左上は F3 の 性能表示（`#perf-overlay` top/left 8px）と 重なる | 左上の F3 を 見て いない | | 未対応 |
