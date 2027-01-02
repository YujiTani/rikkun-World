/**
 * プレイヤーの戦い・体力・やられるの数値（M3 §4.5・§4.6）。ここ 1 か所にまとめる。
 * 名前は仕様の「設定の名前」と同じ（`settings.*` へはつなぎ込みで出す）。
 */
export interface CombatConfig {
  /** ふっとばし（NOPPERA-1 §4.10）: ふっとぶ 長さ（ステップ。30 = 0.5 秒） */
  knockFlyTicks: number;
  /** ふっとばす 距離（ブロック。わざが 指定しない とき） */
  knockDistance: number;
  /** 上への 初速（ブロック/秒。重力 28 で 平らな所は ちょうど knockFlyTicks） */
  knockUp: number;
  /** ダウン（ステップ。48 = 0.8 秒） */
  knockDownTicks: number;
  /** 起き上がり（ステップ。24 = 0.4 秒） */
  knockGetupTicks: number;
  /** 起きた あとの むてき（ステップ。60 = 1 秒） */
  knockInvincibleTicks: number;
  /** 着地できない まま おわる 上限（ステップ。当たってから） */
  knockAirMaxTicks: number;
  /** ふっとびで 落ちてよい 段の 深さ（段。これより 深い 所の 手前で 横を 止める） */
  knockCliffDepth: number;
  /** 「とばされにくさ」の 防具が この 倍率 以下なら ふっとばず ダウンしない（倍） */
  knockResistMul: number;
  /** 足が おそい（YUKI-1 §4.6）の 長さ（ステップ。120 = 2 秒） */
  slowTicks: number;
  /** 足が おそい ときの 歩き・走り（倍） */
  slowMoveMul: number;
  /** こおる 長さ（ステップ。60 = 1 秒） */
  freezeTicks: number;
  /** とけた あとの むてき（ステップ。60 = 1 秒） */
  thawInvincibleTicks: number;
  /** とけてから この 間は もう こおらない（ステップ。300 = 5 秒） */
  noRefreezeTicks: number;
  /** パンチが当たるまで（始めたステップを 1 として、このステップ目に当たり判定） */
  punchTicks: number;
  /** とどく距離（目から当たりの箱まで） */
  punchReach: number;
  /** パンチの強さ（妖怪の体力） */
  punchDamage: number;
  /** 押す距離（プレイヤー）。10 ステップでかけて動く */
  knockback: number;
  /** 押されるとき、少し上にはねる初速（ブロック/秒） */
  knockbackUp: number;
  /** 体力（ハート 10 こ = 20） */
  playerMaxHp: number;
  /** ダメージを受けたあとの怯み（歩く・遊びの入力がきかない）。単位はステップ（1/60 秒。24 = 0.4 秒） */
  hurtFlinchTicks: number;
  /** ダメージを受けたあとの むてき（怯みをふくむ）。単位はステップ（1/60 秒。90 = 1.5 秒） */
  /** MOMEN-1: まきつき落としの 着地の あとの むてき（ステップ） */
  grabLandInvincibleTicks: number;
  hurtInvincibleTicks: number;
  /** ダメージから回復が始まるまで待つ */
  regenDelayTicks: number;
  /** 回復のあいだ（最初の 1 は regenDelayTicks のあと、この数ステップ目） */
  regenIntervalTicks: number;
  /** 自然回復は体力がこの わりあい（最大の半分）より少ないときだけ。食べ物などは別 */
  regenMaxRatio: number;
  /** 落とす確率（えらんでいるマスは対象外） */
  dropChance: number;
  /** やられた画面 */
  respawnDelayTicks: number;
  /** 復活のあとの むてき */
  respawnInvincibleTicks: number;
  /** 落ちたアイテムが消えるまで */
  dropBagTicks: number;
  /** 拾える水平の距離（高さの差は BAG_PICKUP_HEIGHT） */
  pickupRadius: number;
  /** この高さ（マス）までの落下はダメージなし */
  safeFallHeight: number;
  /** 安全な高さを超えた 1 マスごとのダメージ（体力。1 = ハート半分） */
  fallDamagePerBlock: number;
}

/** 落下ダメージ（プレイヤー・妖怪で共通）。h = 落ち始めの y − 着地の y（マス） */
export function fallDamage(h: number, safeFallHeight: number, perBlock: number): number {
  const over = Math.floor(h + 1e-6) - safeFallHeight;
  return over > 0 ? over * perBlock : 0;
}

/** 内部の決まり（仕様書の表にある数。設定の名前は付けない） */
export const KNOCKBACK_TICKS = 10;
/** 体の箱（M1-02 §4.1） */
export const BODY_HALF = 0.3;
export const BODY_HEIGHT = 1.8;

export const COMBAT_DEFAULTS: Readonly<CombatConfig> = {
  knockFlyTicks: 30,
  knockDistance: 6,
  knockUp: 7,
  knockDownTicks: 48,
  knockGetupTicks: 24,
  knockInvincibleTicks: 60,
  knockAirMaxTicks: 180,
  knockCliffDepth: 3,
  knockResistMul: 0.5,
  slowTicks: 120,
  slowMoveMul: 0.6,
  freezeTicks: 60,
  thawInvincibleTicks: 60,
  noRefreezeTicks: 300,
  punchTicks: 30,
  punchReach: 3.5,
  punchDamage: 1,
  knockback: 1.8,
  knockbackUp: 4.5,
  playerMaxHp: 20,
  hurtFlinchTicks: 24,
  grabLandInvincibleTicks: 90,
  hurtInvincibleTicks: 90,
  regenDelayTicks: 600,
  regenIntervalTicks: 900,
  regenMaxRatio: 0.5,
  dropChance: 0.5,
  respawnDelayTicks: 120,
  respawnInvincibleTicks: 180,
  dropBagTicks: 36000,
  pickupRadius: 1.5,
  safeFallHeight: 3,
  fallDamagePerBlock: 1,
};

export function createCombatConfig(): CombatConfig {
  return { ...COMBAT_DEFAULTS };
}
