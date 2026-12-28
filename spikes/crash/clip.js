// node spikes/crash/clip.js [name=crash] : films three of the set crashes, in real time, as the clip of the play item:
// runs/reel/<name>.mp4 and its note in the main checkout (as tools/clip.js --reel does). Build the page first; needs ffmpeg.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPath } from '../../tools/lib/browser.js';
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const out = join(dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir')), 'runs', 'reel', `${process.argv[2] || 'crash'}.mp4`);
const part = out.replace(/\.mp4$/, '.part.mp4'), webm = part.replace(/mp4$/, 'webm');
const clean = !git('status', '--porcelain', '--', 'spikes/crash', 'src');
mkdirSync(dirname(out), { recursive: true });
const browser = await puppeteer.launch({ executablePath: browserPath(), headless: 'new', args: ['--allow-file-access-from-files', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } });
try {
  const page = await browser.newPage(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let bad = null;
  page.on('pageerror', (e) => { bad = e; });
  await page.goto(pathToFileURL(here('crash.html')).href);
  await page.waitForFunction(() => document.getElementById('c').dataset.ready, { timeout: 25000 });
  await page.addStyleTag({ content: 'footer{display:none!important}' });
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await page.click('#over');
  const rec = await page.screencast({ path: webm });
  const t0 = Date.now();
  for (const [key, view, secs] of [['Digit1', 'seat', 12], ['Digit2', 'behind', 9], ['Digit3', 'verge', 8]]) {
    await page.evaluate((v) => [...document.querySelectorAll('#views button')].find((b) => b.dataset.v === v).click(), view);
    await page.keyboard.press(key);
    await wait(secs * 1000);
  }
  const seconds = (Date.now() - t0) / 1000;
  await rec.stop();
  if (bad) throw bad;
  // (puppeteer collects 30 frames a second and writes them as 25)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-itsscale', String(25 / 30), '-i', webm, '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', part]);
  renameSync(part, out);
  writeFileSync(out.replace(/mp4$/, 'json'), JSON.stringify({ commit: clean ? git('rev-parse', 'HEAD') : null, commitDate: clean ? git('log', '-1', '--format=%cI') : null, date: new Date().toISOString(), seconds: +seconds.toFixed(1) }, null, 2) + '\n');
  console.log('saved', out, clean ? '' : '(uncommitted: record it again once committed)');
} finally {
  await browser.close();
  rmSync(webm, { force: true });
  rmSync(part, { force: true });
}
