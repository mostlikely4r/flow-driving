// Look-dev: parks one car of each archetype next to you, day and night, and
// saves chase-view screenshots. Usage: node tools/lineup.js [outdir] [look=old]
// F-67: a second pass shows the other signatures (family 'tall', the EV, an
// ordinary car), so every light signature is in a picture by day and by night.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { browserPath } from './lib/browser.js';
const args = process.argv.slice(2);
const look = (args.find((a) => a.startsWith('look=')) || 'look=new').slice(5);
const out = args.find((a) => !a.startsWith('look=')) || 'shots/lineup';
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4799', '--strictPort']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
const browser = await puppeteer.launch({
  executablePath: browserPath(),
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  for (const tod of ['day', 'night']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.evaluateOnNewDocument((tod, look) => localStorage.setItem('snelweg.settings.v1', JSON.stringify({ timeOfDay: tod, trafficDensity: 1, oncomingDensity: 0, lanes: 3, look })), tod, look);
    await page.goto('http://localhost:4799/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2500);
    await page.mouse.click(640, 360);
    await sleep(1500);
    // layout: [ds, laneOffset, variant, persona]
    const place = (layout) => page.evaluate((layout) => {
      const g = window.__game, p = g.player, tr = g.traffic, v = p.v;
      for (const veh of [...tr.vehicles]) if (veh.lineup) veh.u = tr.dir * (p.s + 1400); // park old ones far ahead
      return layout.map(([ds, dl, variant, persona]) => {
        let veh = null; // try a few spots: real traffic may be in the way
        for (let k = 0; k < 8 && !veh; k++) veh = tr.insertAt(p.s - 900 - k * 60, p.lane + dl, variant === 'van' ? 'van' : 'car', variant, { v, persona });
        if (!veh) return 'fail';
        veh.lineup = true;
        veh.u = tr.dir * (p.s + ds);
        veh.v = v;
        veh.cooldown = 1e9;
        veh.limitOffset = v * 3.6 - tr.limitKmh;
        tr.applyLimit(veh);
        veh.v0 = veh.v0base;
        for (const l of tr.lanes) l.sort((a, b) => a.u - b.u);
        return `${persona || variant}@${veh.lane}`;
      });
    }, layout);
    const view = async (n) => { for (let i = 0; i < n; i++) await page.keyboard.press('KeyV'); };
    // sides: chase view, one car each side, and two more a bit ahead
    console.log(tod, await place([[3, 1, 'hatch', 'patser'], [3, -1, 'estate', 'leasebak'], [14, 1, 'hatch', 'pensioner'], [14, -1, 'sedan', 'sok']]));
    await view(2); // cockpit -> bonnet -> chase
    await sleep(600);
    await page.screenshot({ path: `${out}/${tod}-sides.png` });
    // fronts: bonnet view looking back (hold B)
    console.log(tod, await place([[-11, 1, 'hatch', 'patser'], [-11, -1, 'estate', 'leasebak'], [-24, 1, 'hatch', 'pensioner'], [-24, -1, 'sedan', 'sok']]));
    await view(2); // chase -> cockpit -> bonnet
    await page.keyboard.down('KeyB');
    await sleep(900);
    await page.screenshot({ path: `${out}/${tod}-fronts.png` });
    await page.keyboard.up('KeyB');
    await view(2); // bonnet -> chase -> cockpit
    await sleep(300);
    await page.screenshot({ path: `${out}/${tod}-mirror.png` });
    // the other signatures: family (tall), EV (one light line), an ordinary car (std or modern)
    const rest = [[3, 1, 'suv', 'family'], [3, -1, 'hatch', 'ev'], [14, 1, 'sedan', null], [14, -1, 'estate', null]];
    console.log(tod, await place(rest));
    await view(2); // cockpit -> bonnet -> chase
    await sleep(600);
    await page.screenshot({ path: `${out}/${tod}-sides2.png` });
    console.log(tod, await place(rest.map(([ds, dl, v, p]) => [-ds - 8 - (ds > 5 ? 5 : 0), dl, v, p])));
    await view(2); // chase -> cockpit -> bonnet
    await page.keyboard.down('KeyB');
    await sleep(900);
    await page.screenshot({ path: `${out}/${tod}-fronts2.png` });
    await page.keyboard.up('KeyB');
    await view(1); // bonnet -> chase
    console.log(errors.join('\n') || 'no errors');
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
