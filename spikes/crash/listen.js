// node spikes/crash/listen.js : renders the crash sound without speakers and measures it. It says whether the
// sound clips, how loud each hit is and how soon it is quiet; whether it is any good only ears can say.
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
import { browserPath } from '../../tools/lib/browser.js';
const js = await build({ entryPoints: [fileURLToPath(new URL('../../src/crashSound.js', import.meta.url))], bundle: true, format: 'iife', globalName: 'S', write: false });
const browser = await puppeteer.launch({ executablePath: browserPath(), headless: 'new' });
const page = await browser.newPage();
await page.evaluate(js.outputFiles[0].text + ';window.S = S;');
const rows = await page.evaluate(async () => {
  const out = [];
  for (const [name, dv, slide] of [['touch 5 km/h', 1.4, 0], ['knock', 3.5, 0], ['heavy', 7.8, 18], ['lorry', 14.8, 12]]) {
    const ctx = new OfflineAudioContext(1, 48000 * 6, 48000), s = new window.S.CrashSound(ctx, ctx.destination);
    s.hit(dv, { t: 0.5 });
    // blocked wheels after a heavy one, slowing down to nothing at 3.0 s
    for (let t = 0.6; t < 5.9; t += 0.05) s.update({ slide: Math.max(0, slide * (1 - (t - 0.6) / 2.4)) }, t);
    const d = (await ctx.startRendering()).getChannelData(0);
    const rms = (a, b) => { let q = 0; for (let i = a * 48000; i < b * 48000; i++) q += d[Math.floor(i)] ** 2; return Math.round(10 * Math.log10(q / ((b - a) * 48000) + 1e-12)); };
    let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
    out.push({ name, peak: +peak.toFixed(2), before: rms(0, 0.45), hit: rms(0.5, 0.65), 'after 0.5 s': rms(1, 1.2), 'after 1.5 s': rms(2, 2.2), '1 s after standing': rms(4, 4.3) });
  }
  return out;
});
console.table(rows);
await browser.close();
