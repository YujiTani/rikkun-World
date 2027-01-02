// #529: 心を もつ 妖怪（content の mind・strikes）の 動画。わざの 一覧と、4 つの 性格の 見くらべ、いたずらっこ 1 体の 大写し（mp4 ＋ GIF ＋ コマの 一覧 png）
//   node scripts/shot-yokai-mind.mjs --out <フォルダ> [--kind karakasa] [--part waza,seikaku,itazura]
//     [--feint spin]                                                            … itazura の フェイントと 本物に 使う わざ
//     [--strikes "stomp:ふみつけ:2.3,bigJump:だいジャンプ:5.5,spin:かさまわし:1.9"]   … わざの 名前:画面の 名前:はじめの 距離（ブロック）
//     [--part feint]                                                            … フェイントを わざごとに ならべた 一覧（png）だけ
//     [--mp4-only]                                                              … GIF と コマの 一覧を 作らない
//     [--koma <フォルダ>]                                                       … コマの 一覧だけ べつの 所に 書く
//     [--seconds 12]                                                            … 性格の 動画の 長さ
//     [--skips 6,7,4,8]                                                         … 性格ごとに、何体目の 子を うつすか（1 体ごとに くじが ちがう）
//     [--part seikaku --scan 12]                                                … 撮らずに、0〜11 体目の 行動の 記録だけ 出す（よい 子を えらぶ）
//   開発サーバー（http://localhost:5173。BASE で かえられる）が 動いて いること:
//   VITE_START_MENU=off VITE_MICRO_DEFAULT=off VITE_FRAME_CLOCK=count VITE_RING_DEFAULT=small npx vite --port 5173 --strictPort
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values: arg } = parseArgs({
  options: {
    out: { type: 'string' },
    kind: { type: 'string', default: 'karakasa' },
    part: { type: 'string', default: 'waza,seikaku,itazura' },
    feint: { type: 'string', default: 'spin' },
    strikes: { type: 'string', default: 'stomp:ふみつけ:2.3,bigJump:だいジャンプ:5.5,spin:かさまわし:1.9' },
    seconds: { type: 'string', default: '12' },
    skips: { type: 'string', default: '6,7,4,8' },
    'mp4-only': { type: 'boolean', default: false },
    koma: { type: 'string' },
    scan: { type: 'string', default: '0' },
  },
});
if (!arg.out) throw new Error('--out が いる');
const OUT = arg.out;
const KOMA = arg.koma ?? (arg['mp4-only'] ? null : OUT);
const BASE = process.env.BASE ?? 'http://localhost:5173';
const FPS = 20;
const STEPS = 60 / FPS; // 1 コマの ステップ数
const TEMPERS = [['bold', 'つよき'], ['trickster', 'いたずらっこ'], ['timid', 'おくびょう'], ['fickle', 'きまぐれ']];
/** 舞台の まん中 */
const X = 0.5, Z = 200.5;
/** ひるの 明るい 時刻（1 日の はじめからの ステップ） */
const NOON = 6000;
/** プレイヤーの 目線（度）。体だけ 妖怪へ 向けて、目は 南の 上を 見る */
const LOOK_UP = 75;
mkdirSync(OUT, { recursive: true });
if (KOMA) mkdirSync(KOMA, { recursive: true });

// Playwright の 版に 合う ブラウザが ない 所では CHROMIUM で 場所を わたす（例 CHROMIUM=/opt/pw-browsers/chromium）
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** ゲームを ひらいて、草の 平らな 舞台を 作る。足の 高さを 返す */
async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`${BASE}/?nosave=1&char=boy`);
  await page.waitForFunction(() => window.__rikkun?.ready === true, null, { timeout: 120_000 });
  await page.waitForFunction(() => { window.__rikkun.step(1); return window.__rikkun.player.doll().sprite.loaded === true; }, null, { timeout: 120_000 });
  const feet = await page.evaluate(([x, z, noon]) => {
    const h = window.__rikkun;
    h.pause(); h.achievements.mute(true); h.lock.simulate(true); h.input.releaseAll(); h.suspendRender(true);
    h.settings.set('yokaiAutoSpawn', false); h.settings.set('yokaiWander', false); h.settings.set('actionHint', false); // ねらいの 黄色い ふちどりを 出さない
   
    h.yokai.clear(); h.time.set(noon);
    // 舞台の 地面が 読みこまれるまで 上で 待つ
    for (let i = 0; i < 40 && h.world.groundHeight(Math.floor(x), Math.floor(z)) < 0; i++) { h.player.set({ position: { x, y: 200, z }, velocity: { x: 0, y: 0, z: 0 } }); h.step(30); }
    const g = h.world.groundHeight(Math.floor(x), Math.floor(z));
    h.player.set({ position: { x, y: g + 3, z }, velocity: { x: 0, y: 0, z: 0 }, yaw: 90, pitch: 0 });
    h.step(60);
    const fx = Math.floor(x), fz = Math.floor(z);
    h.world.fill(fx - 26, g - 3, fz - 26, fx + 26, g, fz + 22, 'grass');
    h.world.fill(fx - 26, g + 1, fz - 26, fx + 26, g + 20, fz + 22, 'air');
    h.step(120);
    h.animals?.clear?.();
    return g + 1;
  }, [X, Z, NOON]);
  await page.addStyleTag({ content: '#hud{display:none !important} #shotLabel{position:fixed;left:3%;top:4%;z-index:99;font:900 34px/1.25 "IPAGothic",sans-serif;color:#fff;-webkit-text-stroke:7px #3a2418;paint-order:stroke fill}' });
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'shotLabel'; document.body.append(d); });
  return { page, feet };
}

/** 場面の はじめ: プレイヤーと 妖怪を 置く。返すのは 妖怪の id */
const setup = ({ page, feet }, o) => page.evaluate(({ o, x, z, feet, noon }) => {
  const h = window.__rikkun;
  h.input.releaseAll(); h.yokai.clear(); h.time.set(noon); h.combat.setHp(20);
  h.player.set({ position: { x: x - o.d / 2, y: feet, z }, velocity: { x: 0, y: 0, z: 0 }, yaw: 180, pitch: o.pitch, facing: 90 });
  h.step(90); // 前の 場面の むてき・ダウンを おわらせる
  h.player.set({ position: { x: x - o.d / 2, y: feet, z }, velocity: { x: 0, y: 0, z: 0 }, yaw: 180, pitch: o.pitch, facing: 90 });
  // id が かわると 1 体の 乱数も かわる（よい 場面を えらぶ）
  for (let i = 0; i < o.skip; i++) { h.yokai.spawn(o.kind, x + 20, feet, z, { ai: false }); h.yokai.clear(); }
  const id = h.yokai.spawn(o.kind, x + o.d / 2, feet, z, { yawDeg: 270 });
  if (o.safe) { h.settings.set('hurtInvincibleTicks', 1e6); h.combat.damage(1); } // 4 つとも 同じ 動きに するため、当たっても とばされない
  if (o.temper) h.yokaiMind.forceTemper(id, o.temper);
  document.getElementById('shotLabel').textContent = o.label;
  return id;
}, { o: { pitch: LOOK_UP, ...o }, x: X, z: Z, feet, noon: NOON });

const camera = ({ page, feet }, c) => page.evaluate(({ c, x, z, feet }) => window.__rikkun.camera.fixed({ x: x + c[0], y: feet + c[1], z: z + c[2], tx: x + c[3], ty: feet + c[4], tz: z + c[5] }), { c, x: X, z: Z, feet });

/** 1 コマ 進めて 撮る */
async function frame(stage, dir, n, input, count = STEPS) {
  await stage.page.evaluate(({ steps, input }) => {
    const h = window.__rikkun;
    h.suspendRender(true);
    h.input.releaseAll();
    if (input) {
      if (input.facing !== undefined) h.player.set({ facing: input.facing });
      for (const a of input.press ?? []) h.input.press(a);
    }
    h.step(steps);
    h.suspendRender(false);
  }, { steps: count, input });
  await stage.page.screenshot({ path: join(dir, `f${String(n).padStart(4, '0')}.png`) });
}

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
/** mp4・GIF・コマの 一覧を 書く */
function encode(name, inputs, filter, sheetWidth) {
  const mp4 = join(OUT, `${name}.mp4`);
  ffmpeg(...inputs, '-filter_complex', filter, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4);
  if (!arg['mp4-only']) ffmpeg('-i', mp4, '-filter_complex', `fps=${FPS},scale=720:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, join(OUT, `${name}.gif`));
  if (KOMA) ffmpeg('-i', mp4, '-vf', `fps=4,scale=${sheetWidth}:-2,tile=6x8`, '-frames:v', '1', join(KOMA, `${name}-koma.png`));
  console.log('かいた', mp4);
}

/** わざごとの カメラ（目の 場所・見る 点。舞台の まん中から）と、おそい 版で 見せる 所（わざの 始まりからの ステップ）・ふつうの 版の おわり。to・move = その ステップの 間に カメラを よせる */
const SHOTS = {
  stomp: { cam: [-0.9, 2.7, 3.7, -0.5, 0.85, 0], slow: [6, 66], end: 84 },
  bigJump: { cam: [-1.2, 2.6, 6.6, -0.2, 2, 0], to: [-2, 3.1, 3.7, -1.5, 0.6, 0], move: [62, 86], slow: [42, 146], end: 168 },
  spin: { cam: [0.1, 3, 3.9, 0.6, 0.55, 0], slow: [14, 72], end: 96 },
};
/** おそい 版の 速さ（ふつう = 1）・撮る コマ数（1 ステップ 1 コマ） */
const SLOW = 0.35;
const FULL_FPS = 60;
/** わざの 始まりの 前に 止めて 見せる コマ */
const LEAD = 12;

/** わざごとに、ふつうの 速さ 1 回 → おそい 版 1 回。1 ステップずつ 撮って、同じ コマを 2 回 つかう */
async function waza() {
  const stage = await open(960, 540);
  const dir = mkdtempSync(join(tmpdir(), 'waza-'));
  // 「おそく」の 札
  const tag = join(dir, 'slow.png');
  const card = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await card.setContent(`<body style="margin:0;background:transparent"><div style="position:fixed;right:3%;top:4%;font:900 30px 'IPAGothic',sans-serif;color:#ffe98a;-webkit-text-stroke:7px #3a2418;paint-order:stroke fill">おそく ×${SLOW}</div>`);
  await card.screenshot({ path: tag, omitBackground: true });
  await card.close();
  const inputs = [];
  const parts = [];
  for (const [name, label, d] of arg.strikes.split(',').map((s) => s.split(':'))) {
    const shot = SHOTS[name] ?? SHOTS.spin;
    const sub = join(dir, name);
    mkdirSync(sub);
    await camera(stage, shot.cam);
    // わざの 始まりまでは 撮らずに 進める（歩く ところは 見せない）。近づきすぎて 使えなく なったら、べつの 子で やりなおす
    let ready = false;
    for (let skip = 0; skip < 12 && !ready; skip++) {
      const id = await setup(stage, { kind: arg.kind, temper: 'bold', skip, label, d: Number(d) });
      ready = await stage.page.evaluate(({ id, name }) => {
        const h = window.__rikkun;
        for (let i = 0; i < 240; i++) {
          if (h.yokaiMind.info(id).strike === null) h.yokaiMind.forceStrike(id, name);
          if (h.yokai.list().find((e) => e.id === id).state === 'attack') return true;
          h.player.set({ facing: 90 });
          h.step(1);
        }
        return false;
      }, { id, name });
    }
    if (!ready) throw new Error(`${name} が 始まらない`);
    for (let n = 0; n < shot.end; n++) {
      if (shot.to && n >= shot.move[0] && n <= shot.move[1]) {
        const u = (n - shot.move[0]) / (shot.move[1] - shot.move[0]);
        await camera(stage, shot.cam.map((v, i) => v + (shot.to[i] - v) * u * u * (3 - 2 * u)));
      }
      await frame(stage, sub, n, { facing: 90 }, 1);
    }
    inputs.push('-framerate', String(FULL_FPS), '-i', join(sub, 'f%04d.png'));
    parts.push(shot);
  }
  const tagAt = parts.length;
  const filters = parts.flatMap(({ slow }, i) => [
    `[${i}:v]split[n${i}][s${i}]`,
    `[n${i}]tpad=start_mode=clone:start=${LEAD},setsar=1[a${i}]`,
    `[s${i}]trim=start_frame=${slow[0]}:end_frame=${slow[1]},setpts=(PTS-STARTPTS)/${SLOW},fps=${FULL_FPS}[q${i}]`,
    `[q${i}][t${i}]overlay,setsar=1[b${i}]`,
  ]);
  const tags = `[${tagAt}:v]split=${parts.length}${parts.map((_, i) => `[t${i}]`).join('')}`;
  const all = `${parts.map((_, i) => `[a${i}][b${i}]`).join('')}concat=n=${parts.length * 2}:v=1[v]`;
  await stage.page.close();
  encode('1-waza', [...inputs, '-i', tag], [tags, ...filters, all].join(';'), 320);
  // 当たりの 前後を 1 ステップずつ ならべた 一覧
  if (KOMA) for (const [name] of arg.strikes.split(',').map((s) => s.split(':'))) ffmpeg('-start_number', String((SHOTS[name] ?? SHOTS.spin).slow[0]), '-i', join(dir, name, 'f%04d.png'), '-vf', "select='not(mod(n,2))',scale=480:-2,tile=5x10", '-frames:v', '1', join(KOMA, `waza-${name}.png`));
  rmSync(dir, { recursive: true });
}

/** プレイヤーの 台本（4 つの 性格で 同じ）。[終わる 秒, 体の 向き, 押す]。目は いつも 南なので、東へ 歩く = moveLeft・西へ = moveRight */
const SCRIPT = [
  [2.5, 90, []],
  [3.0, undefined, ['moveLeft']],
  [5.5, 90, []],
  [6.3, undefined, ['moveRight']],
  [7.9, 270, []], // 背中を 向けて 立つ
  [9.8, 90, []], // ふりむく
  [10.3, undefined, ['moveLeft']],
  [99, 90, []],
];

/** 撮る 前に 1 回 とおして、2 人の 通った 所（舞台の まん中から）と 行動の 記録を とる */
const rehearse = (stage, id, inputs) => stage.page.evaluate(({ id, inputs, steps, x, z, feet }) => {
  const h = window.__rikkun;
  const box = { x0: 0, x1: 0, z0: 0, z1: 0, top: 0 };
  const log = inputs.map((input) => {
    h.input.releaseAll();
    if (input.facing !== undefined) h.player.set({ facing: input.facing });
    for (const a of input.press) h.input.press(a);
    h.step(steps);
    for (const p of [h.player.get().position, h.yokai.list().find((e) => e.id === id).position]) {
      box.x0 = Math.min(box.x0, p.x - x); box.x1 = Math.max(box.x1, p.x - x);
      box.z0 = Math.min(box.z0, p.z - z); box.z1 = Math.max(box.z1, p.z - z);
      box.top = Math.max(box.top, p.y - feet);
    }
    const i = h.yokaiMind.info(id);
    return i.strike ? i.strike[0].toUpperCase() : i.frozen ? '#' : i.trembling ? '~' : { attack: '!', watch: '.', approach: '>', flee: '<' }[i.intent];
  }).join('');
  return { box, log };
}, { id, inputs, steps: STEPS, x: X, z: Z, feet: stage.feet });

/** 2 人の まん中を 追う カメラ。はなれたら 引き、近づいたら よる（少し おくれて ついて いく） */
async function follow(stage, id, prev) {
  const now = await stage.page.evaluate(({ id, x, z, feet }) => {
    const h = window.__rikkun;
    const p = h.player.get().position, e = h.yokai.list().find((q) => q.id === id).position;
    return { cx: (p.x + e.x) / 2 - x, cz: (p.z + e.z) / 2 - z, far: Math.max(0.85, Math.abs(p.x - e.x) / 8.5 + Math.abs(p.z - e.z) / 6, (Math.max(p.y, e.y) - feet) / 2.6) };
  }, { id, x: X, z: Z, feet: stage.feet });
  const c = prev ? Object.fromEntries(Object.entries(now).map(([k, v]) => [k, prev[k] + (v - prev[k]) * (k === 'far' && v > prev[k] ? 0.25 : 0.12)])) : now;
  await camera(stage, [c.cx - 2 * c.far, 2.7 * c.far, c.cz + 5.1 * c.far, c.cx, 0.9, c.cz]);
  return c;
}

async function seikaku() {
  const scan = Number(arg.scan);
  const skips = arg.skips.split(',').map(Number);
  const inputs = Array.from({ length: Number(arg.seconds) * FPS }, (_, n) => {
    const [, facing, press] = SCRIPT.find(([end]) => n / FPS < end);
    return { facing, press };
  });
  // 4 つを 同時に 撮る
  const dirs = [];
  await Promise.all(TEMPERS.map(async ([temper, label], t) => {
    const start = (stage, skip) => setup(stage, { kind: arg.kind, temper, label, d: 6.5, skip, safe: true });
    let stage = await open(640, 360);
    if (scan) {
      for (let skip = 0; skip < scan; skip++) console.log(temper, skip, (await rehearse(stage, await start(stage, 0), inputs)).log);
      await stage.page.close();
      return;
    }
    const { log } = await rehearse(stage, await start(stage, skips[t] ?? 0), inputs);
    console.log(temper, log);
    await stage.page.close();
    stage = await open(640, 360);
    const dir = mkdtempSync(join(tmpdir(), `${temper}-`));
    dirs[t] = dir;
    const id = await start(stage, skips[t] ?? 0);
    let cam = null;
    for (const [n, input] of inputs.entries()) {
      cam = await follow(stage, id, cam);
      await frame(stage, dir, n, input);
    }
    await stage.page.close();
  }));
  if (scan) return;
  encode('3-seikaku', dirs.flatMap((d) => ['-framerate', String(FPS), '-i', join(d, 'f%04d.png')]), '[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack[v]', 400);
  for (const d of dirs) rmSync(d, { recursive: true });
}

/** いたずらっこの 動画: 30 fps・回りこみの 長さ（コマ）・本物の 前に 待つ 長さの 上限（コマ） */
const TRICK = { steps: 2, flank: 125, max: 355 };

/**
 * いたずらっこ 1 体の 大写し: 回りこみ → フェイント 1 回 → 本物 1 回。
 * 相手の むこう側（北）を 通って 背中へ 回らせ、カメラは 相手の 前から 妖怪の 顔を 見る。
 */
async function itazura() {
  const stage = await open(960, 540);
  const dir = mkdtempSync(join(tmpdir(), 'itazura-'));
  const id = await setup(stage, { kind: arg.kind, temper: 'trickster', label: 'まわりこみ', d: 3, skip: 0, safe: true });
  await stage.page.evaluate((id) => {
    const h = window.__rikkun;
    h.yokaiMind.forceStrike(id, 'bigJump'); // 近すぎて 使えない = 撮り始める 前に 攻撃させない
    for (let i = 0; i < 40; i++) { h.player.set({ facing: 110 }); h.step(1); } // はじめの 赤い 点滅を やりすごす
  }, id);
  let cam = null;
  let attacks = 0;
  let was = false;
  let tail = -1;
  let n = 0;
  for (; n < TRICK.max && tail !== 0; n++) {
    const now = await stage.page.evaluate(({ id, flank, attacks, strike, x, z }) => {
      const h = window.__rikkun;
      const p = h.player.get().position, e = h.yokai.list().find((q) => q.id === id);
      const dx = e.position.x - p.x, dz = e.position.z - p.z, d = Math.hypot(dx, dz);
      let i = h.yokaiMind.info(id);
      // 回りこみの 間は 東南東を 見た まま（北まわりで 背中へ）。攻撃の ばんは、わざの 間だけ 妖怪の ほうを 向く
      const attacking = e.state === 'attack';
      const facing = flank ? 110 : attacking || i.feinting ? (Math.atan2(dx, -dz) * 180) / Math.PI : attacks === 0 ? 110 : null;
      if (facing !== null) h.player.set({ facing: (facing + 360) % 360 });
      if (!attacking) {
        if (flank) h.yokaiMind.forceStrike(id, d >= 3 ? 'spin' : 'bigJump');
        else if (attacks < 2) {
          // 今の 距離で 届く わざ（待ち時間を 短く する）
          h.yokaiMind.forceStrike(id, attacks === 0 && strike !== 'spin' ? strike : d <= 1.9 ? 'spin' : d < 3.9 ? 'stomp' : 'bigJump');
          h.yokaiMind.forceFeint(id, attacks === 0);
        }
      }
      i = h.yokaiMind.info(id);
      document.getElementById('shotLabel').textContent = i.feinting || (attacking && i.feint) ? 'フェイント！' : attacking ? 'ほんもの！' : flank ? 'まわりこみ' : 'いたずらっこ';
      // 目は 南なので 東 = moveLeft
      const walk = !flank && !attacking && !i.feinting && attacks < 2 && d > 2.4 && Math.abs(dx) > 0.8 ? (dx > 0 ? 'moveLeft' : 'moveRight') : null;
      return { attacking, walk, at: { mx: (p.x + e.position.x) / 2 - x, mz: (p.z + e.position.z) / 2 - z, ux: dx / (d || 1), uz: dz / (d || 1), far: Math.max(1, d / 3.4) } };
    }, { id, flank: n < TRICK.flank, attacks, strike: arg.feint, x: X, z: Z });
    if (now.attacking && !was) attacks++;
    was = now.attacking;
    if (attacks >= 2 && !now.attacking && tail < 0) tail = 8;
    if (tail > 0) tail--;
    cam = cam ? Object.fromEntries(Object.entries(now.at).map(([k, v]) => [k, cam[k] + (v - cam[k]) * 0.06])) : now.at;
    // 相手の うしろ（妖怪の 正面）へ 少し 回りこみ、横から（南）も まぜて 2 人が かさならない ように する
    const vx = -cam.ux * 0.7 + 0.5 * cam.uz, vz = -cam.uz * 0.7 - 0.5 * cam.ux + 0.7;
    const k = (3.5 * cam.far) / Math.hypot(vx, vz);
    await camera(stage, [cam.mx + vx * k, 2.3 * cam.far, cam.mz + vz * k, cam.mx + 0.3 * cam.ux, 0.8, cam.mz + 0.3 * cam.uz]);
    await frame(stage, dir, n, { press: now.walk ? [now.walk] : [] }, TRICK.steps);
  }
  await stage.page.close();
  console.log('いたずらっこの 秒', ((n * TRICK.steps) / 60).toFixed(1), '攻撃', attacks);
  encode('2-itazura', ['-framerate', String(60 / TRICK.steps), '-i', join(dir, 'f%04d.png')], '[0:v]null[v]', 320);
  rmSync(dir, { recursive: true });
}

/** わざごとの フェイントを ならべた 一覧（合図の はじめから 4 ステップおき。--koma の 所に 書く） */
async function feintSheet() {
  const stage = await open(480, 270);
  const dir = mkdtempSync(join(tmpdir(), 'feint-'));
  let n = 0;
  for (const [name, label, d] of arg.strikes.split(',').map((s) => s.split(':'))) {
    let id = -1;
    for (let skip = 0; skip < 12 && id < 0; skip++) {
      const e = await setup(stage, { kind: arg.kind, temper: 'trickster', skip, label, d: Number(d), safe: true });
      id = await stage.page.evaluate(({ id, name }) => {
        const h = window.__rikkun;
        for (let i = 0; i < 240; i++) {
          h.yokaiMind.forceStrike(id, name); h.yokaiMind.forceFeint(id, true);
          h.player.set({ facing: 90 }); h.step(1);
          if (h.yokai.list().find((e) => e.id === id).state === 'attack') return id;
        }
        return -1;
      }, { id: e, name });
    }
    const [x, z] = await stage.page.evaluate(({ id, x, z }) => { const p = window.__rikkun.yokai.list().find((e) => e.id === id).position; return [p.x - x, p.z - z]; }, { id, x: X, z: Z });
    await camera(stage, [x - 1.2, 1.9, z + 3, x - 0.3, 0.75, z]);
    for (let i = 0; i < 24; i++) await frame(stage, dir, n++, { facing: 90 }, 4);
  }
  await stage.page.close();
  ffmpeg('-i', join(dir, 'f%04d.png'), '-vf', 'scale=320:-2,tile=6x12', '-frames:v', '1', join(KOMA ?? OUT, 'feint.png'));
  rmSync(dir, { recursive: true });
}

const parts = arg.part.split(',');
if (parts.includes('feint')) await feintSheet();
if (parts.includes('waza')) await waza();
if (parts.includes('seikaku')) await seikaku();
if (parts.includes('itazura')) await itazura();
await browser.close();
