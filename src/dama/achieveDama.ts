/**
 * 実績の ようかいダマの 段の 表（TOWN-1 1.7 §2.4 の 1・§4.1。決定 docs/decisions/2026-12-26-dama-by-difficulty.md）。
 * むずかしさ 9 段（少ない 順）。`dama` は その 段の 実績 1 こで もらう 数（こ）。メダルの 色とは 関係ない。
 * **実績を 足したら、ここの どれかの 段に id を 足す**（足し忘れ・二重・古い id は achieveDama.test.ts で 落ちる）。
 * 何も import しない 葉。
 */
export const ACHIEVE_DAMA: readonly { readonly dama: number; readonly ids: readonly string[] }[] = [
  // 1 段目: はじめての 1 回・10 こ こわす など、あそんで いれば すぐ とれる 実績
  {
    dama: 1,
    ids: [
      'break.grass.1', 'break.grass.10', 'break.dirt.1', 'break.dirt.10', 'break.stone.1', 'break.stone.10', 'break.sand.1',
      'break.sand.10', 'break.log.1', 'break.log.10', 'break.leaves.1', 'break.leaves.10', 'break.coal_ore.1', 'break.all.100',
      'place.all.1', 'place.all.10', 'place.dirt.1', 'place.stone.1', 'place.log.1', 'place.sand.1', 'place.grass.1', 'place.leaves.1',
      'place.kawara.1', 'place.brick.1', 'place.furnace.1', 'place.torch.1', 'place.tansu.1', 'craft.wood_pickaxe.1', 'craft.bokuto.1',
      'craft.ya.1', 'craft.torch.1', 'craft.waraji.1', 'craft.kuwa.1', 'craft.all.10', 'bake.iron_ingot.1', 'bake.all.10',
      'bake.iron_ingot.10', 'obtain.paper.1', 'obtain.oil.1', 'obtain.all.100', 'store.first.1', 'defeat.all.1', 'defeat.karakasa.1',
      'defeat.chochin.1', 'defeat.low.1', 'defeat.with.bokuto.1', 'guard.all.1', 'wear.kabuto.1', 'wear.yoroi.1', 'wear.kote.1',
      'wear.suneate.1', 'death.all.1', 'death.all.5', 'death.all.20', 'arrow.shot.1', 'mine.kabitaPan.1', 'level.2', 'level.3',
      'play.time.18000', 'play.time.54000', 'night.first.1', 'morning.1', 'morning.3', 'walk.100', 'walk.1000', 'jump.100', 'jump.1000',
      'full.1', 'drop.first.1', 'tool.broken.1', 'visit.mountain.1', 'visit.forest.1', 'visit.meadow.1', 'visit.flat.1', 'visit.spring.1',
      'visit.pond.1', 'visit.river.1', 'visit.country.harappa.1', 'farm.till.1', 'farm.plant.1', 'farm.harvest.1', 'eat.all.1',
      'find.wild.1', 'find.grass.1', 'farm.water.1', 'farm.pet.1', 'farm.bucket.1', 'animal.feed.1', 'animal.pet.1', 'animal.bug.1',
      'animal.carry.1',
    ],
  },
  // 2 段目: 100 こ こわす・道具や ぼうぐを はじめて つくる・はじめて 妖怪や やさいに 会う 実績
  {
    dama: 2,
    ids: [
      'break.grass.100', 'break.dirt.100', 'break.stone.100', 'break.sand.100', 'break.log.100', 'break.leaves.100', 'break.iron_ore.1',
      'place.all.100', 'craft.stone_pickaxe.1', 'craft.furnace.1', 'craft.kabuto.1', 'craft.yoroi.1', 'craft.kote.1', 'craft.suneate.1',
      'craft.lantern.1', 'craft.kite.1', 'craft.futon.1', 'craft.omamori.1', 'craft.tansu.1', 'craft.watering_can.1', 'craft.bucket.1',
      'craft.mushi_ami.1', 'craft.chalk.1', 'craft.shikkui.1', 'bake.kawara.1', 'bake.brick.1', 'bake.haniwa.1', 'bake.ishibai.1',
      'obtain.string.1', 'obtain.cloth.1', 'obtain.clay.1', 'obtain.bag.1', 'defeat.nurikabe.1', 'defeat.rokurokubi.1',
      'defeat.tako_hachimaki.1', 'defeat.noppera_tsurutsuru.1', 'defeat.noppera_kazekiri.1', 'defeat.noppera_oowaraji.1', 'defeat.ittan_momen.1', 'defeat.yuki_jijii.1', 'defeat.yuki_onna.1', 'defeat.with.hand.1', 'defeat.with.pickaxe.1', 'defeat.with.katana.1', 'defeat.with.naginata.1',
      'defeat.with.yumi.1', 'legend.kinds.1', 'level.5', 'play.time.108000', 'armor.broken.1', 'visit.sea.1', 'harvest.onion.1',
      'harvest.tomato.1', 'harvest.pumpkin.1', 'harvest.eggplant.1', 'farm.wet.1', 'find.yokai.1', 'farm.sprinkler.1', 'farm.petHarvest.1',
      'animal.friend.1', 'animal.egg.1', 'animal.eatEgg.1', 'animal.eatMeat.1', 'animal.coop.1', 'animal.hatch.1', 'animal.grow.1',
    ],
  },
  // 3 段目: 10 回 くりかえす・新しい 国に 行く など、少し つづけて とれる 実績
  {
    dama: 3,
    ids: [
      'break.coal_ore.10', 'break.iron_ore.10', 'break.sekkaiseki.1', 'break.hotaruishi.1', 'break.all.500', 'place.kawara.10',
      'place.brick.10', 'place.torch.10', 'place.torch.50', 'craft.iron_pickaxe.1', 'craft.katana.1', 'craft.naginata.1', 'craft.yumi.1',
      'craft.long_watering_can.1', 'craft.all.50', 'bake.all.50', 'obtain.all.1000', 'store.full.1', 'defeat.all.10', 'defeat.karakasa.10',
      'defeat.chochin.10', 'defeat.rokurokubi.10', 'defeat.tako_hachimaki.10', 'defeat.noppera_tsurutsuru.10', 'defeat.noppera_kazekiri.10', 'defeat.noppera_oowaraji.10', 'defeat.ittan_momen.10', 'defeat.yuki_jijii.10', 'defeat.yuki_onna.10', 'yuki.pair.1', 'momen.ride.1', 'blade.combo3.1', 'defeat.chain.1', 'guard.all.10',
      'arrow.shot.100', 'arrow.hit.10', 'mine.chest.1', 'walk.5000', 'tool.broken.10', 'visit.country.mori.1', 'visit.country.ookina.1',
      'visit.country.hana.1', 'visit.country.sunahama.1', 'visit.country.susuki.1', 'visit.country.take.1', 'farm.till.10',
      'farm.plant.10', 'farm.harvest.10', 'eat.all.10', 'find.oldfarm.1', 'find.wild.10', 'farm.water.10', 'farm.pet.10',
      'animal.friend.5', 'animal.feed.10', 'animal.pet.10', 'animal.egg.10', 'animal.bug.10', 'animal.carry.10',
    ],
  },
  // 4 段目: 何十回も くりかえす・どうくつや 国を 見つける・そろえて とる 実績
  {
    dama: 5,
    ids: [
      'break.coal_ore.50', 'break.kin_ore.1', 'break.all.1000', 'place.all.500', 'craft.sprinkler.1', 'craft.nukunuku.1', 'craft.toriya.1',
      'craft.all.100', 'craft.pickaxes.3', 'craft.ya.100', 'bake.iron_ingot.50', 'obtain.crystal.1', 'obtain.all.10000', 'defeat.all.50',
      'defeat.nurikabe.10', 'defeat.low.5', 'defeat.with.crystal_katana.1', 'wear.all.1', 'legend.kinds.2', 'mine.cave.hiroi.1',
      'mine.area.camp.1', 'mine.yakata.found.1', 'level.10', 'play.time.216000', 'morning.7', 'walk.20000', 'visit.peak.1',
      'visit.country.kappa.1', 'visit.country.iwayama.1', 'visit.country.tengu.1', 'visit.country.momiji.1', 'visit.country.yuki.1',
      'farm.ishibai.1', 'eat.all.100', 'find.oldfarmSeed.1', 'farm.pet.100', 'animal.pet.100', 'animal.home.1', 'animal.hatch.5',
      'animal.grow.5', 'animal.goldenEgg.1', 'obtain.harapan_mimizu.1', 'momen.friend.1',
    ],
  },
  // 5 段目: 100 回 単位の くりかえし・深い どうくつや かくし場所を 見つける 実績
  {
    dama: 10,
    ids: [
      'break.iron_ore.50', 'place.all.1000', 'place.kawara.100', 'place.brick.100', 'craft.crystal_katana.1', 'bake.all.100',
      'gold.first.1', 'obtain.diamond.1', 'defeat.karakasa.50', 'defeat.chochin.50', 'mine.cave.shonyudo.1', 'mine.cave.chiteiko.1',
      'mine.cave.hotaru.1', 'mine.cave.suisho.1', 'mine.area.kakushi.1', 'mine.area.mukashi.1', 'level.15', 'farm.till.100',
      'farm.plant.100', 'farm.harvest.100', 'find.wildKinds.4', 'farm.water.100', 'animal.feed.50', 'animal.egg.50', 'animal.bug.50',
    ],
  },
  // 6 段目: 500 回 単位の くりかえし・レベル 20・しゅるいを そろえる など、長く あそんで とる 実績
  {
    dama: 20,
    ids: [
      'craft.all.500', 'craft.weapons.5', 'craft.armors.4', 'rarity.star5.1', 'defeat.nurikabe.50', 'defeat.rokurokubi.50',
      'defeat.tako_hachimaki.50', 'defeat.noppera_tsurutsuru.50', 'defeat.noppera_kazekiri.50', 'defeat.noppera_oowaraji.50', 'defeat.ittan_momen.50', 'defeat.yuki_jijii.50', 'defeat.yuki_onna.50', 'defeat.low.20', 'guard.all.100', 'legend.kinds.3', 'legend.kinds.4', 'legend.kinds.5', 'legend.kinds.6',
      'legend.kinds.7', 'mine.bottom.1', 'mine.area.meiro.1', 'level.20', 'play.time.648000', 'morning.30', 'tool.wearAll.1000',
      'visit.all.9', 'harvest.kinds.4', 'find.all.4', 'animal.machoKO.1', 'animal.goldenEgg.5', 'animal.macho.1',
    ],
  },
  // 7 段目: めずらしい 武器や そうびを はじめて 手に いれる 実績
  {
    dama: 30,
    ids: [
      'get.raijin_ken.1', 'get.fujin_ken.1', 'get.niji.1', 'get.kokuryu.1', 'get.yatagarasu.1', 'get.tenshi_yumi.1', 'get.daichi_hammer.1',
      'get.gnome_axe.1', 'ninja.first.1', 'samurai.first.1',
    ],
  },
  // 8 段目: とても 大きな 目標（5000 こ こわす・がしゃどくろ・レベル 30 など）
  {
    dama: 50,
    ids: [
      'break.all.5000', 'craft.everything.28', 'gold.all.8', 'defeat.all.100', 'mine.yakata.won.1', 'defeat.gashadokuro.1', 'level.30',
    ],
  },
  // 9 段目: いちばん むずかしい 目標（妖怪 500・レベル 50・10 じかん・ぜんぶ そろえる）
  {
    dama: 100,
    ids: [
      'defeat.all.500', 'legend.kinds.8', 'ninja.all.4', 'samurai.all.4', 'level.50', 'play.time.2160000', 'visit.countries.12',
    ],
  },
];

/** id → 数（こ）。読みこみ時に 1 回だけ 作る */
const BY_ID: ReadonlyMap<string, number> = new Map(ACHIEVE_DAMA.flatMap((t) => t.ids.map((id) => [id, t.dama] as const)));

/** その 実績で もらう ようかいダマの 数（こ）。表に ない id は ゲームを 止めず いちばん 下の 段の 数 */
export function damaForAchievement(id: string): number {
  return BY_ID.get(id) ?? ACHIEVE_DAMA[0]!.dama;
}
