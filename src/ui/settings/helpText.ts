/**
 * せってい画面の「ヘルプの帯」の文（SETTINGS-1）。カーソルを当てたとき・フォーカスしたときに 1 か所に出す。
 * 子ども向け: ひらがな・カタカナ（漢字を入れるときは ruby()）。1 か所の表にまとめる。
 */
import type { Action } from '../../input/actions';

/** 画面・タブ・ボタンの説明。data-help の値がこの名前 */
export const UI_HELP = {
  // 1 だん目
  tabSound: 'ゲームの なかで ながれる おとの おおきさを きめるよ',
  tabCamera: 'カメラの うごく スピードを きめるよ',
  tabScreen: 'ゲームの おもさや、がめんの きれいさを かえるよ。うごきが おもい ときは かるく してね',
  tabControls: 'ゲームの そうさの しかたを きめるよ',
  // KIDCTRL-1: うごき・カメラの 子ども用の 操作
  tabMove: 'はしる・ほる・ジャンプの しかたを きめるよ',
  kidWho: '1P と 2P の どちらの せっていを かえるか えらぶよ',
  kidAlwaysRun: 'ボタンを おさなくても はしるよ。はしる ボタンを おすと あるくよ',
  kidDigNoRepress: 'ブロックの ひびが いっぱいに なったら そのまま こわれるよ',
  kidAutoJump: 'かべに ぶつかると じぶんで ジャンプするよ',
  kidInvertX: 'カメラの ひだりと みぎの うごきを ぎゃくに するよ',
  kidInvertY: 'カメラの うえと したの うごきを ぎゃくに するよ',
  kidMouseSpeed: 'マウスを うごかした ときに カメラが うごく はやさを きめるよ',
  kidBowFirstPerson: 'ゆみを ひいている あいだ、じぶんの めから みて ねらうよ',
  kidBowAutoAim: 'ゆみを ひくと、ちかくの ようかいを じどうで ねらうよ',
  // 2 だん目
  tabKeys: 'キーボードと マウスを つかって あそぶ ときの そうさの しかただよ',
  tabPad: 'ゲームパッドを つかって あそべるよ。ボタンは じぶんの すきに かえられるよ',
  tabUse: '1P と 2P が つかう コントローラーを きめるよ。えらんだら その コントローラーの OPTIONS を おしてね',
  useRowP1: '1P が つかう コントローラーを えらぶよ。キーボードも えらべるよ',
  useRowP2: '2P が つかう コントローラーを えらぶよ。キーボードも えらべるよ',
  useKeyboard: 'キーボードと マウスで あそぶよ',
  useNeedPad: 'コントローラーを 1つ つないでから えらんでね',
  useDecided: 'きまったよ！',
  useSwapped: '1P と 2P を いれかえたよ',
  useTimeout: 'じかんぎれ。もういちど えらんでね',
  useNone: 'コントローラーを つないで、ボタンを おしてね。おすと ここに でてくるよ',
  useIdle: 'ボタンを おすと ひかるよ。えらんだら OPTIONS を おしてね', // ふだんの 帯。1024 幅でも 1 行に 入れる（2 行だと 帯の たかさが かわって パネルが ずれる）
  useLitHint: 'ボタンを おすと その コントローラーが ひかるよ',
  // 3 だん目
  tabField: 'ゲームの なかで あそんでいる ときの ボタンだよ。ふだを おすと ボタンを かえられるよ',
  tabMenu: 'もちもの・クラフトの がめんを ひらいている ときの ボタンだよ。ここでは かえられないよ',
  // がめん（LOCK-1）
  screenLock: 'ONに すると ぜんがめんに なって、ほかの タブに うつりにくく なるよ。Esc を 3びょう ながおしすると とけるよ',
  // がめん（GFX-1）
  gfxWeight_min: 'いちばん かるいよ。がめんは すこし あらくなるよ。うごきが おもい ときに えらんでね',
  gfxWeight_xlight: 'とても かるいよ。ちかくの こまかい ブロックも かげも なしに するよ',
  gfxWeight_light: 'かるいよ。ふだんは これで あそべるよ。かげは なしだよ',
  gfxWeight_normal: 'ふつうの おもさだよ。かげが でるよ',
  gfxWeight_fine: 'いちばん きれいだよ。ちかくの ブロックも かげも きれいに でるよ。おもく なる ことが あるよ',
  gfxMore: 'おうちの ひと むけ。かげや がめんの こまかさを ひとつずつ かえられるよ',
  gfxShadow: 'ブロックや キャラの かげを だすか きめるよ。おもい ときは オフに してね',
  gfxRes: 'がめんの こまかさだよ。かずが ちいさいほど かるく なるよ',
  gfxMicro: 'ちかくの ブロックを どこまで こまかく みせるか きめるよ。ちいさいほど かるく なるよ',
  gfxView: 'どこまで とおくを みせるかだよ。かずが ちいさいほど かるく なるよ',
  gfxPaint: 'ブロックの ぬりかたを かえるよ。かんたんに するほど かるく なるよ',
  gfxAuto: 'おもい ときは ゲームが じどうで さげるよ',
  // 音
  mute: 'チェックを いれると、ゲームの おとが ぜんぶ きえるよ',
  volMaster: 'ぜんぶの おとの おおきさを きめるよ。みぎに うごかすと おおきくなるよ',
  volBgm: 'ながれている おんがくの おおきさを きめるよ',
  volFx: 'ブロックを ほる ときなどの おとの おおきさを きめるよ',
  // カメラ・そのほか
  lookSpeed: 'みぎスティックを たおした ときに カメラが うごく はやさを きめるよ',
  lookReset: 'カメラの はやさを はじめの はやさに もどすよ',
  toCamera: 'カメラの はやさを きめる がめんに いくよ',
  resetBinds: 'ボタンを ぜんぶ はじめの ならびに もどすよ',
  diag: 'コントローラーが ちゃんと つながっているか しらべるよ',
  deadZone: 'スティックを すこし たおしても うごかない ところの おおきさを きめるよ',
  calib: 'いまの スティックの いちを まんなかとして おぼえるよ',
  cancel: 'ボタンを かえるのを やめるよ',
  back: 'ひとつ まえの がめんに もどるよ',
  close: 'せっていを とじて ゲームに もどるよ',
  // スタートメニュー
  startPlay: 'ゲームを はじめるよ',
  startBook: 'あそびかたを よむよ',
  startSettings: 'おとや カメラ、ボタンを かえる せっていの がめんを ひらくよ',
  startTitle: 'タイトルの がめんに もどるよ',
  // もちもの・クラフトの ボタン（見るだけ）
  menuDpad: 'メニューの なかで、えらぶ ものを うごかすよ',
  menuOk: 'えらんだ ものを きめるよ',
  menuBack: 'ひとつ もどるよ。メニューを とじるよ',
  menuStart: 'スタートメニューを ひらくよ',
  menuDrop: 'えらんだ ものを 1こ すてるよ',
  menuDropAll: 'えらんだ ものを ぜんぶ すてるよ',
  menuClose: 'もちものの がめんを とじるよ',
  // スティック（かえられない）
  stickL: 'ひだりスティックを たおすと、そのほうこうに あるくよ。ここは かえられないよ',
  stickR: 'みぎスティックを たおすと、カメラが うごくよ。ここは かえられないよ',
} as const;


/** そうさごとの「何ができるか」。ボタンの札を おしたときの 説明のもと */
export const ACTION_HELP = {
  jump: 'ジャンプを するよ',
  run: 'はやく はしるよ',
  toggleView: 'カメラの みえかたを きりかえるよ',
  primary: 'ブロックを ほったり、こうげきを したりするよ',
  secondary: 'ブロックを おいたり、ものを たべたりするよ',
  hotbarPrev: 'ひとつ まえの てにもつに きりかえるよ',
  hotbarNext: 'ひとつ あとの てにもつに きりかえるよ',
  toggleInventory: 'もちものと クラフトの がめんを ひらくよ',
  openStartMenu: 'スタートメニューを ひらくよ',
  openLog: 'さいきんの できごとを みるよ',
  drop: 'もっている ものを 1こ すてるよ',
  dropStack: 'もっている ものを まとめて すてるよ',
} as const satisfies Partial<Record<Action, string>>;

export const REBIND_HINT = 'おすと ボタンを かえられるよ';

export function actionHelp(action: Action): string {
  const text = (ACTION_HELP as Partial<Record<Action, string>>)[action];
  return text ? `${text}。${REBIND_HINT}` : REBIND_HINT;
}

/** data-help の値 → 文。`ui:<キー>` か `act:<そうさ>` */
export function helpFor(key: string): string {
  if (key.startsWith('act:')) return actionHelp(key.slice(4) as Action);
  const text = (UI_HELP as Record<string, string>)[key.replace(/^ui:/, '')];
  return text ?? '';
}
