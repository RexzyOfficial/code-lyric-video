#!/usr/bin/env node
// Render engine WebGL2 di Chromium headless (SwiftShader, tanpa GPU) untuk GitHub Actions.
//
//   node scripts/render_chunk.mjs --chunk 3 --out out/chunks     # render potongan ke-3 jadi mp4 tanpa suara
//   node scripts/render_chunk.mjs --stills --out out/stills       # render beberapa gambar uji + ukur kecepatan
//
// Engine bersifat deterministik (kamera sudah dihitung di awal), jadi tiap potongan bisa dirender
// di job terpisah lalu digabung. Sebelum potongan pertama, beberapa frame pemanasan dirender dan dibuang
// supaya cache tekstur baris editor sama seperti kalau dirender berurutan.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : 'true'); };
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan.json'), 'utf8'));
const stillsMode = flag('stills') === 'true';
const outDir = path.resolve(flag('out', stillsMode ? 'out/stills' : 'out/chunks'));
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  const full = path.resolve(ROOT, '.' + (p === '/' ? '/index.html' : p));
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || !fs.statSync(full).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-device-scale-factor=1'],
});
const page = await browser.newPage({ viewport: { width: plan.width, height: plan.height }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const consoleLog = [];
page.on('console', (m) => {
  const txt = m.text();
  consoleLog.push(`[${m.type()}] ${txt}`.slice(0, 400));
  if (m.type() !== 'error') return;
  if (/favicon/i.test(txt)) return;
  problems.push(`console: ${txt}`);
});
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText || ''}`));
page.on('response', (r) => { if (r.status() >= 400 && !/favicon/i.test(r.url())) problems.push(`http ${r.status()}: ${r.url()}`); });
const diagnose = async (why) => {
  console.error(`GAGAL: ${why}`);
  try {
    const info = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const g = c.getContext('webgl2');
      return { webgl2: !!g, studio: typeof window.webContentStudio, ua: navigator.userAgent };
    });
    console.error('Info halaman: ' + JSON.stringify(info));
  } catch (e) { console.error('Info halaman tidak bisa dibaca: ' + e.message); }
  console.error('Galat halaman:\n' + (problems.join('\n') || '(tidak ada)'));
  console.error('Konsol browser:\n' + (consoleLog.slice(-40).join('\n') || '(kosong)'));
  try { await page.screenshot({ path: path.join(outDir, 'diagnosa.png') }); } catch {}
};

await page.goto(`http://127.0.0.1:${port}/?capture=1`, { waitUntil: 'load' });
try {
  await page.waitForFunction(() => window.webContentStudio && window.webContentStudio.ready, null, { timeout: 240000 });
} catch (e) {
  await diagnose('studio tidak siap dalam 240 detik (' + e.message.split('\n')[0] + ')');
  await browser.close(); server.close();
  process.exit(3);
}
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl2');
  if (!g) return null;
  const ext = g.getExtension('WEBGL_debug_renderer_info');
  return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
});
console.log(`WebGL2 renderer: ${gl}`);
if (!gl) { console.error('GAGAL: WebGL2 tidak tersedia di Chromium runner ini.'); process.exit(2); }
await page.evaluate(({ w, h }) => window.webContentStudio.reset({ width: w, height: h }), { w: plan.width, h: plan.height });
if (problems.length) { console.error('Galat saat memuat studio:\n' + problems.join('\n')); process.exit(3); }

const grab = (t) => page.evaluate((tt) => {
  window.__seek(tt);
  return document.getElementById('stage').toDataURL('image/png').split(',')[1];
}, t);
const warm = async (t0) => {
  for (const dt of [0.6, 0.3, 0.1]) await page.evaluate((tt) => window.__seek(tt), Math.max(0, t0 - dt));
};

const t0wall = Date.now();
if (stillsMode) {
  let k = 0;
  const times = [];
  for (const t of plan.stills) {
    const s = Date.now();
    await warm(t);
    const b64 = await grab(t);
    fs.writeFileSync(path.join(outDir, `still_${String(k++).padStart(2, '0')}_${t.toFixed(2)}s.png`), Buffer.from(b64, 'base64'));
    times.push((Date.now() - s) / 1000);
  }
  // 3 seek + 1 grab per gambar; sekitar 4 render, jadi bagi 4 untuk perkiraan per frame
  const perFrame = times.reduce((a, b) => a + b, 0) / times.length / 4;
  const est = perFrame * plan.chunkFrames / 60;
  const summary = [`Renderer: ${gl}`, `Perkiraan per frame: ${perFrame.toFixed(2)} detik`,
    `Perkiraan per potongan (${plan.chunkFrames} frame): ${est.toFixed(1)} menit`,
    `Jumlah potongan paralel: ${plan.chunks}`].join('\n');
  console.log(summary);
  fs.writeFileSync(path.join(outDir, 'speed.txt'), summary + '\n');
  if (problems.length) console.warn('Peringatan konsol:\n' + problems.join('\n'));
  await browser.close(); server.close();
  process.exit(0);
}

const chunk = Number(flag('chunk', '0'));
const f0 = chunk * plan.chunkFrames;
const f1 = Math.min(plan.totalFrames, f0 + plan.chunkFrames);
const outFile = path.join(outDir, `chunk_${String(chunk).padStart(3, '0')}.mp4`);
console.log(`Potongan ${chunk}/${plan.chunks}: frame ${f0}..${f1 - 1}`);

const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(plan.fps), '-i', 'pipe:0',
  '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-profile:v', 'high', '-level', '4.2',
  '-r', String(plan.fps), '-g', String(plan.fps), '-bf', '2',
  '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
const ffDone = new Promise((res, rej) => { ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg keluar dengan kode ${c}`)))); });
ff.stdin.on('error', () => {});

if (f0 > 0) await warm(f0 / plan.fps);
for (let f = f0; f < f1; f++) {
  const b64 = await grab(f / plan.fps);
  if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  if ((f - f0) % 30 === 0) {
    const el = (Date.now() - t0wall) / 1000;
    console.log(`  frame ${f - f0 + 1}/${f1 - f0}  ${(el / (f - f0 + 1)).toFixed(2)} dtk/frame`);
  }
}
ff.stdin.end();
await ffDone;
if (problems.length) console.warn('Peringatan konsol:\n' + problems.join('\n'));
console.log(`Selesai ${outFile} dalam ${((Date.now() - t0wall) / 60000).toFixed(1)} menit`);
await browser.close();
server.close();
