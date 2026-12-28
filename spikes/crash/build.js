// node spikes/crash/build.js [out.html] : bundles the crash test into one self-contained page.
import { build } from 'esbuild';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const out = process.argv[2] || here('crash.html');
const r = await build({ entryPoints: [here('main.js')], bundle: true, minify: true, format: 'esm', write: false, define: { 'import.meta.env': 'undefined' } });
const html = fs.readFileSync(here('template.html'), 'utf8');
fs.writeFileSync(out, html.replace('/*BUNDLE*/', () => r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')));
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB');
