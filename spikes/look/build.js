// node spikes/look/build.js [out.html] : bundles the look test into one self-contained page.
import { build } from 'esbuild';
import fs from 'node:fs';
const dir = new URL('.', import.meta.url), out = process.argv[2] || 'spikes/look/look.html';
const r = await build({ entryPoints: [new URL('main.js', dir).pathname.replace(/^\/([A-Z]:)/i, '$1')], bundle: true, minify: true, format: 'esm', write: false });
const html = fs.readFileSync(new URL('template.html', dir), 'utf8');
fs.writeFileSync(out, html.replace('/*BUNDLE*/', () => r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')));
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB');
