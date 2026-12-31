// F-48: draws src/farMap.json as a picture, for people: the land's heights, the roads by how steep they are, the
// guideway, hubs, stops, buildings. North (along the motorway) is up. Needs Edge or Chrome.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { makeLand } from '../../src/farLand.js';
import { MapLine, unpack } from '../../src/farMap.js';
import { browserPath } from './browser.js';

function png(w, h, rgb) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8 + data.length + 4); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + data.length); return o; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}

const TINT = [[-10, [196, 214, 170]], [20, [178, 204, 148]], [80, [150, 184, 122]], [140, [190, 180, 128]], [190, [206, 180, 140]], [280, [196, 158, 130]], [380, [240, 232, 224]]];
const tint = (h) => { let i = 1; while (i < TINT.length - 1 && h > TINT[i][0]) i++; const [a, p] = TINT[i - 1], [b, q] = TINT[i], t = Math.min(1, Math.max(0, (h - a) / (b - a))); return p.map((v, k) => v + (q[k] - v) * t); };

export async function drawMap(map, file, size = 1600) {
  const land = makeLand({ salt: map.salt, rare: map.rare, valley: map.motorways[0].pts }), m = (2 * map.half) / size, hs = new Float32Array((size + 1) ** 2);
  for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) hs[i + (size + 1) * j] = land(map.half - i * m, map.half - j * m);
  const rgb = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const h = hs[i + (size + 1) * j], dx = (hs[i + 1 + (size + 1) * j] - h) / m, dz = (hs[i + (size + 1) * (j + 1)] - h) / m;
    const light = Math.min(1.25, Math.max(0.55, 1 + 1.6 * (dx + dz))), line = Math.floor(h / 40) !== Math.floor((h + dx * m) / 40) || Math.floor(h / 40) !== Math.floor((h + dz * m) / 40) ? 0.88 : 1;
    tint(h).forEach((v, k) => (rgb[(i + size * j) * 3 + k] = Math.min(255, v * light * line)));
  }
  const X = (x) => ((map.half - x) / m).toFixed(1), Z = (z) => ((map.half - z) / m).toFixed(1), out = [];
  const path = (pts, style) => out.push(`<polyline points="${pts.map(([x, z]) => `${X(x)},${Z(z)}`).join(' ')}" fill="none" stroke-linejoin="round" ${style}/>`);
  path(map.motorways[0].pts, 'stroke="#274b8f" stroke-width="7"');
  path(map.motorways[0].pts, 'stroke="#fff" stroke-width="1.2"');
  const steep = (g) => (g < 0.04 ? '#ffffff' : g < 0.06 ? '#ffe36e' : g < 0.081 ? '#ff9a3c' : '#e0322b');
  for (const l of map.links) {
    const q = new MapLine(unpack(l.p)), pts = [];
    for (let s = 0; s <= q.L; s += 20) pts.push([...Object.values(q.toWorld(s, 0, {})).slice(0, 2), Math.abs(q.gradeAt(s))]);
    path(pts, `stroke="#333" stroke-width="${l.cls === 'N-80' ? 4.6 : 3.4}"`);
    for (let i = 0, a = 0; i < pts.length; i++) if (i === pts.length - 1 || steep(pts[i][2]) !== steep(pts[a][2])) { path(pts.slice(a, i + 1), `stroke="${steep(pts[a][2])}" stroke-width="${l.cls === 'N-80' ? 2.8 : 1.8}"`); a = i; }
    if (l.terrace) { const p = q.toWorld((l.terrace[0] + l.terrace[1]) / 2, 0, {}); out.push(`<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="6" fill="#2f8f4e" stroke="#fff"/>`); }
  }
  for (const t of map.guideway.tracks) { const q = new MapLine(unpack(t.p)), pts = []; for (let s = 0; s <= q.L; s += 40) { const p = q.toWorld(s, 0, {}); pts.push([p.x, p.z]); } path(pts, 'stroke="#fff" stroke-width="5"'); path(pts, 'stroke="#7a2fc4" stroke-width="3"'); }
  const plain = (p, style) => path(unpack(p).map(([x, , z]) => [x, z]), style);
  for (const g of map.gates || []) { plain(g.arm.p, 'stroke="#333" stroke-width="3.4"'); plain(g.arm.p, 'stroke="#fff" stroke-width="1.8"'); plain(g.off.p, 'stroke="#7a2fc4" stroke-width="1.6"'); plain(g.on.p, 'stroke="#d14fb0" stroke-width="1.6"'); }
  for (const h of map.hubs) out.push(`<circle cx="${X(h.x)}" cy="${Z(h.z)}" r="${h.type === 'ring' ? 4 : 5}" fill="${h.type === 'ring' ? '#274b8f' : '#fff'}" stroke="#222" stroke-width="1.5"/>`);
  for (const s of map.stops) out.push(`<rect x="${X(s.x) - 5}" y="${Z(s.z) - 5}" width="10" height="10" fill="#fff" stroke="#7a2fc4" stroke-width="2.5"/>`);
  const SHAPE = { box: 'M-7,-4H7V4H-7Z', pyramid: 'M0,-8L8,6H-8Z', halfcone: 'M-8,5A8,10 0 0 1 8,5Z', cylinder: 'M-3,-8H3V7H-3Z' };
  for (const s of map.sites) out.push(`<path d="${SHAPE[s.kind]}" transform="translate(${X(s.x)},${Z(s.z)})" fill="${s.road ? '#111' : '#777'}" stroke="#fff"/>`);
  for (const [x, z] of map.rare) out.push(`<text x="${X(x)}" y="${Z(z)}" text-anchor="middle" font-weight="700" stroke="#fff" stroke-width="3" paint-order="stroke">▲ ${Math.round(land(x, z))} m</text>`);
  const key = [['#ffffff', 'under 4%'], ['#ffe36e', '4 to 6%'], ['#ff9a3c', '6 to 8%'], ['#e0322b', 'pass, to 12%'], ['#7a2fc4', 'guideway'], ['#274b8f', 'motorway']];
  const legend = `<g transform="translate(-216,14)"><rect width="196" height="262" rx="6" fill="#fffd"/>${key.map(([c, t], i) => `<rect x="12" y="${14 + i * 24}" width="30" height="7" fill="${c}" stroke="#333"/><text x="52" y="${22 + i * 24}">${t}</text>`).join('')}<circle cx="27" cy="166" r="6" fill="#2f8f4e"/><text x="52" y="171">terrace hill</text><rect x="22" y="185" width="10" height="10" fill="#fff" stroke="#7a2fc4" stroke-width="2.5"/><text x="52" y="195">guideway stop</text><path d="M0,-8L8,6H-8Z" transform="translate(27,214)" fill="#111"/><text x="52" y="219">large building</text><path d="M12,240h${5000 / m}m0,-5v10M12,235v10" stroke="#222" stroke-width="2"/><text x="${22 + 5000 / m > 150 ? 100 : 22 + 5000 / m}" y="256">5 km</text></g>`;
  const html = `<body style="margin:0"><svg width="${size + 230}" height="${size}" viewBox="-230 0 ${size + 230} ${size}" style="background:#f3f1ea" font-family="sans-serif" font-size="14" xmlns="http://www.w3.org/2000/svg"><image width="${size}" height="${size}" href="data:image/png;base64,${png(size, size, rgb).toString('base64')}"/>${out.join('')}${legend}</svg></body>`;
  const browser = await puppeteer.launch({ executablePath: browserPath(), headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: size + 230, height: size });
    await page.setContent(html, { waitUntil: 'load' });
    writeFileSync(file, await page.screenshot({ type: 'png' }));
  } finally {
    await browser.close();
  }
}
