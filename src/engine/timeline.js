import {STYLE as S} from './style.js';
import {colorize, lastIdentifierRange} from './syntax.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (p) => {
  const x = clamp(p);
  return x * x * (3 - 2 * x);
};
const easeOut = (p) => 1 - Math.pow(1 - clamp(p), 3);

/** Susun daftar baris dunia: [0] = baris fn, [1..n] = lirik, [n+1] = kurung penutup. */
export function buildLines(lyrics, timing) {
  const lines = [];
  lines.push({code: `fn ${lyrics.fn}() -> ${lyrics.hasil} {`, indent: 0, fixed: true});
  lyrics.baris.forEach((b, i) => {
    const tm = timing.baris[i];
    lines.push({
      code: b.kode,
      indent: b.indent ?? 1,
      start: tm.start,
      end: tm.end,
      galat: b.galat,
      popup: b.popup,
      peringatan: b.peringatan,
      kursor: b.kursor,
      zoom: b.zoom,
      miring: b.miring,
    });
  });
  lines.push({code: '}', indent: 0, start: timing.penutup, end: timing.penutup + 0.2});

  lines.forEach((l) => {
    l.chars = colorize(l.code);
    l.prefix = l.indent * S.indentSpaces;
    if (l.galat && l.galat.token) {
      const s = l.code.indexOf(l.galat.token);
      l.errRange = s >= 0 ? {s, e: s + l.galat.token.length} : null;
    }
    if (l.popup) {
      let r = null;
      if (l.popup.token) {
        const s = l.code.indexOf(l.popup.token);
        if (s >= 0) r = {s, e: s + l.popup.token.length};
      }
      l.popupRange = r || lastIdentifierRange(l.code);
    }
  });
  return lines;
}

/** Lama mengetik satu baris (detik): mengikuti durasi lirik, tapi tidak terlalu lambat/cepat. */
export function typeDur(line) {
  const len = line.code.length;
  const sung = Math.max(0.01, line.end - line.start);
  return Math.min(Math.max(sung * 0.82, 0.25), Math.max(0.25, len * 0.14));
}

export function typedAt(line, t) {
  const len = line.code.length;
  if (line.fixed) return len;
  if (t < line.start) return 0;
  const p = (t - line.start) / typeDur(line);
  return Math.min(len, Math.floor(p * len) + 1);
}

/** Waktu ketika karakter ke-n (1..len) muncul. */
export function charTime(line, n) {
  return line.start + (typeDur(line) * (n - 1)) / line.code.length;
}

export function activeAt(lines, t) {
  let a = 1;
  for (let j = 1; j < lines.length; j++) if (t >= lines[j].start) a = j;
  return a;
}

/** Posisi scroll (indeks baris desimal yang berada di tengah layar). */
export function scrollAt(lines, t) {
  let a = 1;
  for (let j = 2; j < lines.length; j++) {
    const p = clamp((t - (lines[j].start - 0.3)) / 0.45);
    if (p > 0) a = Math.max(a, j - 1 + easeOut(p));
  }
  return a;
}

export function cursorXAt(lines, t) {
  const l = lines[activeAt(lines, t)];
  return S.codeLeft + (l.prefix + typedAt(l, t)) * S.charW;
}

/**
 * Geser horizontal dunia supaya kursor tetap di focusX.
 * Memakai sampel sedikit ke depan (look-ahead 0.3 dtk) agar kamera sudah kembali ke kiri
 * tepat saat baris baru mulai diketik, jadi awal baris selalu terlihat.
 */
export function offsetAt(lines, t) {
  const target = (tau) => Math.max(0, cursorXAt(lines, Math.max(0, tau)) + 30 - S.focusX * S.width);
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += target(t + 0.3 - k * 0.04);
  return sum / 8;
}

const kickShape = (tau) => (tau <= 0 ? 0 : (1 - Math.exp(-tau * 14)) * Math.exp(-tau * 1.8));

/** Sudut kamera 3D + zoom. Gerak dasar pelan, ditambah sentakan kecil tiap baris baru. */
export function cameraAt(lines, t, duration) {
  let rx = 6 * Math.sin(t * 0.37 + 1.3) + 3;
  let ry = 9 * Math.sin(t * 0.5 + 0.4);
  let rz = -4 + 2.5 * Math.sin(t * 0.29 + 0.8);
  let zoom = 1 + 0.06 * (duration ? t / duration : 0);

  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    if (t < l.start || t > l.start + 3.5) continue;
    const tau = t - l.start;
    const dir = l.miring === 'kiri' ? -1 : l.miring === 'kanan' ? 1 : j % 2 ? 1 : -1;
    const k = kickShape(tau);
    if (l.miring === 'datar') {
      // menarik sudut ke netral: kurangi gerak dasar sesaat
      const w = smooth(tau / 0.4) * (1 - smooth((tau - 1.5) / 1));
      ry *= 1 - 0.8 * w;
      rz = rz * (1 - 0.8 * w);
      rx *= 1 - 0.8 * w;
    } else {
      ry += dir * 9 * k;
      rz += -dir * 3 * k;
      rx += 2.5 * k;
    }
  }

  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    if (!l.zoom || l.zoom === 1) continue;
    const next = lines[j + 1] ? lines[j + 1].start : l.start + 3;
    const win = smooth((t - (l.start - 0.2)) / 0.5) * (1 - smooth((t - (next - 0.1)) / 0.5));
    zoom += (l.zoom - 1) * win;
  }
  return {rx, ry, rz, zoom};
}

/** Opacity dan blur untuk baris yang berjarak d (dalam jumlah baris) dari baris aktif. */
export function fadeFor(d) {
  if (d <= 0) return {opacity: 1, blur: 0};
  return {opacity: clamp(1 - 0.27 * d), blur: Math.min(d * 3.4, 10)};
}
