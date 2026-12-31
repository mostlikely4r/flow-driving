// Records a video clip, for judging motion without playing.
// Usage: node tools/clip.js <scenario|drive> [seconds=25] [view=chase|bonnet|cockpit] [overlay=off|ar-rel|ar-abs|dev|map] [out=shots/clip.mp4]
//   drive       free play (seed 7) instead of a scenario
//   --reel=<name>  for a play item with `- demo: <name>`: writes runs/reel/<name>.mp4 and its note to the main
//               checkout, where vibeview finds it (20 to 40 s is a good length)
//   --tod=day|grey|dusk|night, --rain, --density=<n>, --at=<metres>  the light, the weather, the traffic, where it starts
//   --skies with drive: every hour and weather one after the other, 4 s each (F-48 far skies; --at=9300 is in the far land)
//   --nroad=<m> with the scenario nroad: start that far along the N-road, at 80 (nobody steers: stop before the ring)
//   --far with --nroad: the N-road of the far land, past the tunnel (F-48)
//   --guide with drive: start on the arm to the far land's guideway gatehouse (F-89)
//   --high=<link>:<m> with drive: the high land's road number <link>, <m> along it, at 70 (F-48; -<m> drives it the other way)
//   --turn with --nroad: turn round in the road with the arrow keys, traffic and all (F-72)
// overlay 'map' shows the lane map with the time-space diagram instead.
// Builds the working tree in a temp folder first, so it never shows an old dist/. A page error fails
// it, and the old video stays. Needs Edge or Chrome, and ffmpeg on PATH (puppeteer's screencast uses it).
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, preview } from 'vite';
import { browserPath } from './lib/browser.js';
import { SCENARIOS } from '../src/scenarios.js';
import { turnKeys } from './lib/turn.js';
import { roadAt } from '../src/futureRoad.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [name = 'elephant', secs = '25', view = 'chase', overlay = 'off', outArg] = args.filter((a) => !a.startsWith('--'));
const quit = (msg) => { console.error(msg); process.exit(2); };
const unknown = Object.keys(flags).find((k) => !['reel', 'tod', 'rain', 'density', 'at', 'nroad', 'turn', 'far', 'guide', 'skies', 'high'].includes(k));
if (unknown) quit(`unknown flag --${unknown}`);
if (name !== 'drive' && !SCENARIOS[name]) quit(`no scenario "${name}": drive, ${Object.keys(SCENARIOS).join(', ')}`);
if (!(+secs > 0)) quit('seconds must be a number');
if (flags.reel && !/^[\w-]+$/.test(flags.reel)) quit('--reel=<name>: letters, digits, - and _');
if (flags.tod && !['day', 'grey', 'dusk', 'night'].includes(flags.tod)) quit('--tod is day, grey, dusk or night');
if (flags.at && name !== 'drive') quit('--at is for drive: a scenario has its own place');
if (flags.nroad && (name !== 'nroad' || !(+flags.nroad > 0))) quit('--nroad=<metres> goes with the scenario nroad');

if (flags.far && !flags.nroad) quit('--far goes with --nroad=<metres>');
if (flags.turn && !flags.nroad) quit('--turn goes with --nroad=<metres>');
if (flags.skies && name !== 'drive') quit('--skies goes with drive');
if (flags.high && (name !== 'drive' || !/^\d+:-?\d+$/.test(flags.high))) quit('--high=<link>:<metres> goes with drive');
if (flags.guide && name !== 'drive') quit('--guide goes with drive');

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const out = flags.reel ? join(dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir')), 'runs', 'reel', `${flags.reel}.mp4`) : outArg ?? `shots/${name.replace(/:/g, '-')}.mp4`;
// The commit it shows; none when the game's own files have changes on top of it.
const clean = !git('status', '--porcelain', '--', 'src', 'index.html', 'public', 'package.json');
const stamp = { commit: clean ? git('rev-parse', 'HEAD') : null, commitDate: clean ? git('log', '-1', '--format=%cI') : null };
mkdirSync(dirname(out), { recursive: true });

const temp = mkdtempSync(join(tmpdir(), 'flow-clip-'));
const webm = join(temp, 'clip.webm'), part = out.replace(/\.mp4$/, '.part.mp4');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let server, browser, seconds;
try {
  await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
  server = await preview({ logLevel: 'error', build: { outDir: join(temp, 'dist') }, preview: { port: 4799, host: '127.0.0.1' } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await puppeteer.launch({
    executablePath: browserPath(),
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const settings = {
    ...(overlay === 'map' ? { overlay: 'off', laneMap: 2, laneMapSpan: 1000 } : { overlay }),
    adaptiveCruise: true, // so your car follows instead of rear-ending
    ...((name === 'drive' || flags.far) && !flags.high && !flags.guide && { seed: 7 }),
    ...(flags.tod && { timeOfDay: flags.tod }),
    ...(flags.rain && { rain: true }),
    ...(flags.density && { trafficDensity: +flags.density }),
  };
  await page.evaluateOnNewDocument((s) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(s)), settings);
  await page.goto(`${url}?dev${flags.high ? '&tunnel=far' : flags.guide ? '&guide=1' : flags.far ? '&tunnel=exit' : name === 'drive' ? '' : `&scenario=${encodeURIComponent(name)}`}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__game, { timeout: 30000 });
  await sleep(2000);
  await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
  await page.mouse.click(640, 360); // start (restarts the scenario)
  await sleep(300);
  if (flags.at) await page.evaluate((s) => window.__game.teleport(s), +flags.at);
  if (flags.nroad) await page.evaluate((s) => { const g = window.__game; g.nroad({ s }); g.player.cc.set = 80; }, +flags.nroad);
  if (flags.high) {
    const [link, s] = flags.high.split(':').map(Number);
    await page.evaluate(({ link, s }) => { const g = window.__game; g.nroad({ link, s: Math.abs(s), dir: s < 0 ? -1 : 1, kmh: 70 }); g.player.cc.set = 70; }, { link, s });
    await sleep(3000); // (all of the land round it)
  }
  // nobody has a foot on the pedal: cruise at the limit, in the lane it starts in
  if (name === 'drive' && !flags.guide && !flags.high) await page.evaluate((kmh) => { const { player } = window.__game; player.placeInLane(player.lane, kmh); }, ['dusk', 'night'].includes(flags.tod) ? 120 : 100);
  const presses = { cockpit: 0, bonnet: 1, chase: 2 }[view] ?? 2;
  for (let i = 0; i < presses; i++) await page.keyboard.press('KeyV');
  if (name === 'drive') await sleep(1500);
  const rec = await page.screencast({ path: webm });
  if (flags.turn) await page.evaluate(driveTurn, turnKeys.toString());
  if (flags.skies) await page.evaluate(() => {
    const all = ['day', 'dusk', 'grey', 'night'].flatMap((m) => [[m, false], [m, true]]).filter(([m, rain]) => !(m === 'grey' && rain));
    const next = () => { if (all.length) window.__game.sky(...all.shift()); };
    window.__game.env.farSky.bow = 1;
    next();
    setInterval(next, 4000);
  });
  const t0 = Date.now();
  await sleep(+secs * 1000);
  seconds = (Date.now() - t0) / 1000;
  await rec.stop();
  if (errors.length) throw new Error(`the page threw: ${errors[0]}`);
  // puppeteer-core 23 collects 30 frames a second and writes them as 25: put the real speed back
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-itsscale', String(25 / 30), '-i', webm, '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', part]);
  // vibeview may be sending the old one to a phone
  for (let i = 0; ; i++) { try { renameSync(part, out); break; } catch (e) { if (i > 20) throw e; await sleep(150); } }
  if (flags.reel) writeFileSync(out.replace(/mp4$/, 'json'), JSON.stringify({ ...stamp, date: new Date().toISOString(), seconds: +seconds.toFixed(1) }, null, 2) + '\n');
  console.log('saved', out, flags.reel && !clean ? '(from uncommitted changes: record it again once committed)' : '');
} catch (e) {
  console.error(`clip failed: ${e.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  rmSync(part, { force: true });
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

/** In the page: hold the real arrow keys the way turnround.js does. */
function driveTurn(source) {
  const turnKeys = new Function(`return ${source.replace('export ', '')}`)();
  const { player: p, sim } = window.__game;
  const E = sim.net.at, dir = p.dir, way = {}, held = {};
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const goal = E.line.sample(p.s).h + (dir > 0 ? Math.PI : 0);
  const CODES = { throttle: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
  p.cc.on = false;
  const near = (m) => {
    let hit = false;
    sim.net.eachCar((car, poseAt) => {
      const q = poseAt(0);
      const x = q.x - p.x - Math.sin(p.yaw) * m, z = q.z - p.z - Math.cos(p.yaw) * m;
      if (Math.hypot(x, z) < car.len / 2 + 1.5) hit = true;
    });
    return hit;
  };
  setInterval(() => {
    let free = true;
    for (const v of sim.net.live.get(E).tr[-p.dir].vehicles) {
      const d = -p.dir * p.s - v.u;
      if (d > -8 && d / Math.max(5, v.v) < 5) free = false;
    }
    const wAt = p.s - dir * Math.min(26, 8 + p.v * 0.7);
    const w = E.line.toWorld(wAt, -dir * roadAt(E, wAt).lane0, {});
    const a = wrap(Math.atan2(w.x - p.x, w.z - p.z) - p.yaw);
    const want = (-2 * Math.sin(a)) / Math.max(8, p.v), tol = 0.5 / Math.max(25, p.v * p.v);
    const keys = turnKeys(way, p, {
      left: wrap(goal - p.yaw), half: E.C.half, h: E.line.sample(p.s).h, go: free, front: near(3), back: near(-3),
      steer: want > tol && p.kappa < want - tol ? 1 : want < -tol && p.kappa > want + tol ? -1 : 0,
    });
    for (const k of Object.keys(CODES)) {
      if (!!held[k] === keys[k]) continue;
      held[k] = keys[k];
      window.dispatchEvent(new KeyboardEvent(keys[k] ? 'keydown' : 'keyup', { code: CODES[k] }));
    }
  }, 16);
}
