import {STYLE as S} from './style.js';
import {colorize, lastIdentifierRange} from './syntax.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (p) => {
  const x = clamp(p);
  return x * x * (3 - 2 * x);
};
/** Angka acak deterministik 0..1 (sama di setiap frame, jadi render paralel tetap konsisten). */
function hash01(a, b) {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Respons langkah pegas (0 -> 1): halus di awal, sedikit melewati target, lalu tenang. */
export function springStep(tau, omega = 12, zeta = 0.75) {
  if (tau <= 0) return 0;
  if (zeta >= 1) {
    const e = Math.exp(-omega * tau);
    return 1 - e * (1 + omega * tau);
  }
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const e = Math.exp(-zeta * omega * tau);
  return 1 - e * (Math.cos(wd * tau) + ((zeta * omega) / wd) * Math.sin(wd * tau));
}

/** Sentakan pegas: naik halus ke puncak 1, lalu mereda dengan sedikit goyang balik. */
function springKick(tau, omega = 7, zeta = 0.5) {
  if (tau <= 0) return 0;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const raw = (x) => Math.exp(-zeta * omega * x) * Math.sin(wd * x);
  const tp = Math.atan(wd / (zeta * omega)) / wd;
  return raw(tau) / raw(tp);
}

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

/** Waktu ketika karakter ke-n (1..len) muncul. */
export function charTime(line, n) {
  return line.start + (typeDur(line) * (n - 1)) / line.code.length;
}

export function typedAt(line, t) {
  const len = line.code.length;
  if (line.fixed) return len;
  if (t < line.start) return 0;
  const p = (t - line.start) / typeDur(line);
  return Math.min(len, Math.floor(p * len) + 1);
}

export function activeAt(lines, t) {
  let a = 1;
  for (let j = 1; j < lines.length; j++) if (t >= lines[j].start) a = j;
  return a;
}

/**
 * Posisi scroll (indeks baris desimal yang berada di tengah layar).
 * Tiap baris baru menggeser satu langkah lewat pegas; gerak yang saling tumpang tindih
 * dijumlahkan, jadi baris yang cepat beruntun tetap mengalir tanpa patah.
 */
export function scrollAt(lines, t) {
  let a = 1;
  for (let j = 2; j < lines.length; j++) a += springStep(t - (lines[j].start - 0.22), 12.5, 0.72);
  return a;
}

export function cursorXAt(lines, t) {
  const l = lines[activeAt(lines, t)];
  return S.codeLeft + (l.prefix + typedAt(l, t)) * S.charW;
}

/**
 * Geser horizontal dunia supaya kursor tetap di focusX.
 * Memakai rata-rata berbobot gauss di sekitar waktu sedikit ke depan (0.2 dtk), jadi geseran halus
 * (tanpa patahan) dan kamera sudah kembali ke kiri saat baris baru mulai diketik.
 */
export function offsetAt(lines, t) {
  const target = (tau) => Math.max(0, cursorXAt(lines, Math.max(0, tau)) + 30 - S.focusX * S.width);
  // Sampel jauh lebih rapat dari satu frame, supaya kecepatan geser tidak berkedut per frame.
  let sum = 0;
  let wsum = 0;
  for (let k = -80; k <= 80; k++) {
    const w = Math.exp(-0.5 * (k / 27.5) ** 2);
    sum += w * target(t + 0.2 + k * 0.004);
    wsum += w;
  }
  return sum / wsum;
}

/** Sudut kamera 3D + zoom. Melayang organik, ditambah sentakan pegas tiap baris baru. */
export function cameraAt(lines, t, duration) {
  // Tiga gelombang berfrekuensi tak sebanding per sumbu: pola ulangnya hampir tak terlihat.
  let rx = 3 + 4.2 * Math.sin(t * 0.37 + 1.3) + 1.8 * Math.sin(t * 0.91 + 0.2) + 0.7 * Math.sin(t * 1.73 + 2.4);
  let ry = 6.5 * Math.sin(t * 0.5 + 0.4) + 2.6 * Math.sin(t * 1.13 + 1.9) + 1.0 * Math.sin(t * 2.07 + 0.7);
  let rz = -4 + 1.8 * Math.sin(t * 0.29 + 0.8) + 0.9 * Math.sin(t * 0.83 + 2.2) + 0.4 * Math.sin(t * 1.61 + 0.1);
  let zoom = 1 + 0.06 * (duration ? t / duration : 0);

  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    const tau = t - l.start;
    if (tau < 0 || tau > 4) continue;
    const dir = l.miring === 'kiri' ? -1 : l.miring === 'kanan' ? 1 : j % 2 ? 1 : -1;
    const k = springKick(tau) * (0.8 + 0.35 * hash01(j, 3));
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

  // Zoom klimaks: masuk dan keluar lewat pegas, bukan kurva kaku.
  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    if (!l.zoom || l.zoom === 1) continue;
    const next = lines[j + 1] ? lines[j + 1].start : l.start + 3;
    zoom += (l.zoom - 1) * (springStep(t - (l.start - 0.2), 8, 0.85) - springStep(t - (next - 0.1), 8, 0.85));
  }
  return {rx, ry, rz, zoom};
}

/** Opacity dan blur untuk baris yang berjarak d (dalam jumlah baris) dari baris aktif. */
export function fadeFor(d) {
  if (d <= 0) return {opacity: 1, blur: 0};
  return {opacity: clamp(1 - 0.27 * d), blur: Math.min(d * 3.4, 10)};
}
