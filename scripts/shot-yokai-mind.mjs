// #529: 心を もつ 妖怪（content の mind・strikes）の 動画。わざの 一覧と、4 つの 性格の 見くらべ、いたずらっこ 1 体の 大写し（GIF ＋ mp4 ＋ コマの 一覧 png）
//   node scripts/shot-yokai-mind.mjs --out <フォルダ> [--kind karakasa] [--part waza,seikaku,itazura]
//     [--feint spin]                                                            … itazura の フェイントと 本物に 使う わざ
//     [--strikes "stomp:ふみつけ:2.3,bigJump:だいジャンプ:5.5,spin:かさまわし:1.9"]   … わざの 名前:画面の 名前:はじめの 距離（ブロック）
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
    scan: { type: 'string', default: '0' },
  },
});
if (!arg.out) throw new Error('--out が いる');
const OUT = arg.out;
const BASE = process.env.BASE ?? 'http://localhost:5173';
const FPS = 20;
const STEPS = 60 / FPS; // 1 コマの ステップ数
const TEMPERS = [['bold', 'つよき'], ['trickster', 'いたずらっこ'], ['timid', 'おくびょう'], ['fickle', 'きまぐれ']];
/** 舞台の まん中 */
const X = 0.5, Z = 200.5;
/** ひるの 明るい 時刻（1 日の はじめからの ステップ） */
const NOON = 6000;
/** プレイヤーの 目線（度）。体だけ 妖怪へ 向けて、目は 南の 上を 見る（ねらいの 黄色い ふちどりを 出さない） */
const LOOK_UP = 75;
mkdirSync(OUT, { recursive: true });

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
    h.settings.set('yokaiAutoSpawn', false); h.settings.set('yokaiWander', false);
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
async function frame(stage, dir, n, input) {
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
  }, { steps: STEPS, input });
  await stage.page.screenshot({ path: join(dir, `f${String(n).padStart(4, '0')}.png`) });
}

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
/** mp4・GIF・コマの 一覧を 書く */
function encode(name, inputs, filter, sheetWidth) {
  const mp4 = join(OUT, `${name}.mp4`);
  ffmpeg(...inputs, '-filter_complex', filter, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4);
  ffmpeg('-i', mp4, '-filter_complex', `fps=${FPS},scale=720:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, join(OUT, `${name}.gif`));
  ffmpeg('-i', mp4, '-vf', `fps=4,scale=${sheetWidth}:-2,tile=6x8`, '-frames:v', '1', join(OUT, `${name}-koma.png`));
  console.log('かいた', mp4);
}

/** わざごとの カメラ（目の 場所・見る 点。舞台の まん中から）と、わざの 始まりから 見せる 秒 */
const CLOSE = { cam: [-1.8, 3.1, 4.1, 0, 0.55, 0], tail: 1.7 };
const SHOTS = { bigJump: { cam: [-3.4, 3.2, 5.7, -1.8, 1.55, 0], tail: 3.3 } };

async function waza() {
  const stage = await open(960, 540);
  const dir = mkdtempSync(join(tmpdir(), 'waza-'));
  let n = 0;
  const shoot = async (o, strike, seconds, shot) => {
    await camera(stage, shot.cam);
    const id = await setup(stage, { kind: arg.kind, temper: 'bold', skip: 0, ...o });
    let left = -1;
    for (let i = 0; i < seconds * FPS && left !== 0; i++) {
      const now = await stage.page.evaluate(({ id, strike }) => {
        const m = window.__rikkun.yokaiMind;
        if (strike && m.info(id).strike === null) m.forceStrike(id, strike);
        return m.info(id).strike;
      }, { id, strike: left < 0 ? strike : null });
      if (left > 0) left--;
      else if (strike && now === strike) left = Math.round(shot.tail * FPS);
      await frame(stage, dir, n++, { facing: 90 });
    }
  };
  // いちばん 近くで 使う わざを 待たせて、ステップだけで 近づく ところを 見せる（始まったら おわり）
  const near = arg.strikes.split(',').map((s) => s.split(':')).sort((a, b) => a[2] - b[2])[0][0];
  await shoot({ label: 'ステップ', d: 7.5 }, near, 3.4, { cam: [-2.3, 2.3, 4.8, 0.4, 0.9, 0], tail: 0 });
  for (const [name, label, d] of arg.strikes.split(',').map((s) => s.split(':'))) await shoot({ label, d: Number(d) }, name, 6, SHOTS[name] ?? CLOSE);
  await stage.page.close();
  console.log('わざの コマ', n, (n / FPS).toFixed(1), '秒');
  encode('1-waza', ['-framerate', String(FPS), '-i', join(dir, 'f%04d.png')], '[0:v]null[v]', 320);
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
  await camera(stage, [c.cx - 2 * c.far, 2.9 * c.far, c.cz + 5.2 * c.far, c.cx, 0.9, c.cz]);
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
  encode('2-seikaku', dirs.flatMap((d) => ['-framerate', String(FPS), '-i', join(d, 'f%04d.png')]), '[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack[v]', 400);
  for (const d of dirs) rmSync(d, { recursive: true });
}

/**
 * いたずらっこ 1 体の 大写し: はじめは 回りこみ（相手が 1 回 向きを かえる）→ フェイント 1 回 → 本物 1 回。
 * 回りこみの 間は、今の 距離では 使えない わざを 指定して 攻撃させない。
 */
async function itazura() {
  const stage = await open(960, 540);
  const dir = mkdtempSync(join(tmpdir(), 'itazura-'));
  const id = await setup(stage, { kind: arg.kind, temper: 'trickster', label: 'まわりこみ', d: 3, skip: 0, safe: true });
  const FLANK = 6 * FPS;
  await stage.page.evaluate((id) => {
    const h = window.__rikkun;
    h.yokaiMind.forceStrike(id, 'bigJump'); // 近すぎて 使えない = 撮り始める 前に 攻撃させない
    h.step(40); // はじめの 赤い 点滅を やりすごす
  }, id);
  let cam = null;
  let attacks = 0;
  let was = false;
  let tail = -1;
  let n = 0;
  for (; n < 30 * FPS && tail !== 0; n++) {
    const now = await stage.page.evaluate(({ id, flank, attacks, strike, turned }) => {
      const h = window.__rikkun;
      const p = h.player.get().position, e = h.yokai.list().find((q) => q.id === id).position;
      let i = h.yokaiMind.info(id);
      const dx = e.x - p.x, dz = e.z - p.z;
      const toward = (Math.atan2(dx, -dz) * 180) / Math.PI;
      // はじめは 東を 向き、とちゅうで 西へ（妖怪が 反対へ 回りこむ）。攻撃の ばんは、わざの 間だけ 妖怪の ほうを 向く
      const facing = flank ? (turned ? 270 : 90) : e.state === 'attack' || i.feinting ? toward : null;
      if (facing !== null) h.player.set({ facing: (facing + 360) % 360 });
      if (i.strike === null || e.state !== 'attack') {
        if (flank) h.yokaiMind.forceStrike(id, Math.hypot(dx, dz) >= 3 ? 'spin' : 'bigJump');
        else if (attacks < 2) {
          // 本物は 今の 距離で 届く わざ（待ち時間を 短く する）
          const d = Math.hypot(dx, dz);
          h.yokaiMind.forceStrike(id, attacks === 0 || d <= 2 ? strike : d < 4 ? 'stomp' : 'bigJump');
          h.yokaiMind.forceFeint(id, attacks === 0);
        }
      }
      i = h.yokaiMind.info(id);
      const attacking = h.yokai.list().find((q) => q.id === id).state === 'attack';
      const label = i.feinting || (attacking && i.feint) ? 'フェイント' : attacking ? 'ほんもの' : flank ? 'まわりこみ' : 'いたずらっこ';
      document.getElementById('shotLabel').textContent = label;
      // 攻撃の ばんは、わざが 届く 所まで 歩いて よる（目は 南なので 東 = moveLeft）
      h.input.releaseAll();
      const walk = !flank && !attacking && !i.feinting && attacks < 2 && Math.hypot(dx, dz) > (attacks === 0 ? 1.8 : 2.4) ? (dx > 0 ? 'moveLeft' : 'moveRight') : null;
      return { attacking, walk };
    }, { id, flank: n < FLANK, attacks, strike: arg.feint, turned: n >= FLANK / 2 });
    if (now.attacking && !was) attacks++;
    was = now.attacking;
    if (attacks >= 2 && !now.attacking && tail < 0) tail = FPS;
    if (tail > 0) tail--;
    // 上から 見おろす（前・うしろの 回りこみが わかる）
    const at = await stage.page.evaluate(({ id, x, z }) => {
      const h = window.__rikkun;
      const p = h.player.get().position, e = h.yokai.list().find((q) => q.id === id).position;
      return { cx: (p.x + e.x) / 2 - x, cz: (p.z + e.z) / 2 - z, far: Math.max(1, Math.hypot(p.x - e.x, p.z - e.z) / 4) };
    }, { id, x: X, z: Z });
    cam = cam ? { cx: cam.cx + (at.cx - cam.cx) * 0.1, cz: cam.cz + (at.cz - cam.cz) * 0.1, far: cam.far + (at.far - cam.far) * 0.1 } : at;
    await camera(stage, [cam.cx, 3.6 * cam.far, cam.cz + 4.4 * cam.far, cam.cx, 0.5, cam.cz]);
    await frame(stage, dir, n, { press: now.walk ? [now.walk] : [] });
  }
  await stage.page.close();
  console.log('いたずらっこの コマ', n, '攻撃', attacks);
  encode('3-itazura', ['-framerate', String(FPS), '-i', join(dir, 'f%04d.png')], '[0:v]null[v]', 320);
  rmSync(dir, { recursive: true });
}

const parts = arg.part.split(',');
if (parts.includes('waza')) await waza();
if (parts.includes('seikaku')) await seikaku();
if (parts.includes('itazura')) await itazura();
await browser.close();
