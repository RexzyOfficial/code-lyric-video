import {STYLE as S} from './style.js';
import {colorize, lastIdentifierRange} from './syntax.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (p) => {
  const x = clamp(p);
  return x * x * (3 - 2 * x);
};
const norm = (w) => String(w).toLowerCase().replace(/[^0-9a-z]/g, '');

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
      kata: tm.kata || null,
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

  // Waktu muncul tiap huruf. Baris dianggap mulai saat huruf pertamanya muncul.
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    l.ct = buildCharTimes(l, i);
    l.start = l.ct[0];
  }
  for (let i = 2; i < lines.length; i++) {
    // urutan baris harus tetap maju
    const gap = lines[i].start - lines[i - 1].start;
    if (gap < 0.15) shiftLine(lines[i], 0.15 - gap);
  }
  for (let i = 1; i < lines.length - 1; i++) {
    // huruf terakhir baris ini tidak boleh menabrak baris berikutnya
    const l = lines[i];
    const limit = lines[i + 1].start - 0.05;
    const last = l.ct[l.ct.length - 1];
    if (last > limit && limit > l.ct[0] + 0.1) {
      const f = (limit - l.ct[0]) / (last - l.ct[0]);
      l.ct = l.ct.map((x) => l.ct[0] + (x - l.ct[0]) * f);
    }
  }
  return lines;
}

function shiftLine(l, d) {
  l.ct = l.ct.map((x) => x + d);
  l.start = l.ct[0];
}

/** Lama mengetik satu baris (detik) bila tidak ada waktu per kata: mengikuti durasi lirik. */
export function typeDur(line) {
  const len = line.code.length;
  const sung = Math.max(0.01, line.end - line.start);
  return Math.min(Math.max(sung * 0.82, 0.25), Math.max(0.25, len * 0.14));
}

const LEAD = 0.12; // huruf muncul sedikit sebelum kata dinyanyikan (mata lebih lambat dari telinga)
const CLOSERS = new Set([')', ';', ',']);

/** Bobot jeda sebelum karakter ke-i: bervariasi, ragu setelah titik/kurung, sesekali berhenti. */
function charWeight(code, i, li) {
  const prev = code[i - 1];
  const c = code[i];
  let w = 0.72 + 0.56 * hash01(li * 97 + i, 1);
  if (prev === '.') w += 0.9;
  else if (prev === '(') w += 0.6;
  else if (prev === '_') w += 0.45;
  if (c === ')' || c === ';') w *= 0.65;
  if (hash01(li * 53 + i, 9) > 0.9) w += 0.8;
  return w;
}

/** Tanpa waktu per kata: sebar huruf di jendela typeDur dengan irama manusiawi. */
function fallbackTimes(line, li) {
  const n = line.code.length;
  if (n === 1) return [line.start];
  const w = [0];
  for (let i = 1; i < n; i++) w.push(charWeight(line.code, i, li));
  const total = w.reduce((a, b) => a + b, 0);
  const T = typeDur(line);
  let acc = 0;
  return w.map((x) => {
    acc += x;
    return line.start + T * (acc / total);
  });
}

/** Dengan waktu per kata: tiap kata diketik menempel ke saat kata itu dinyanyikan. */
function kataTimes(line, li) {
  const code = line.code;
  const n = code.length;
  const words = [];
  const re = /[A-Za-z0-9]+/g;
  let m;
  while ((m = re.exec(code))) words.push({s: m.index, e: m.index + m[0].length, norm: m[0].toLowerCase()});
  if (!words.length) return null;

  const kata = line.kata.map((k) => ({...k, norm: norm(k.w)}));
  let j = 0;
  let mapped = 0;
  for (const cw of words) {
    for (let k = j; k < Math.min(kata.length, j + 6); k++) {
      if (kata[k].norm === cw.norm) {
        cw.k = kata[k];
        j = k + 1;
        mapped++;
        break;
      }
    }
  }
  if (mapped === 0) return null;

  // kata yang cocok dengan suara
  let prevEnd = -1;
  words.forEach((cw, idx) => {
    if (!cw.k) return;
    const len = cw.e - cw.s;
    const per = clamp((cw.k.e - cw.k.s) * 0.9 / len, 0.035, 0.09);
    let span = (len - 1) * per;
    const prevCw = words[idx - 1];
    const sepCount = prevCw ? cw.s - prevCw.e : 0;
    let ws = cw.k.s - LEAD;
    const minWs = prevEnd + 0.03 + 0.03 * sepCount;
    if (ws < minWs) ws = minWs;
    if (ws > cw.k.s + 0.04) span *= 0.75;
    cw.ws = ws;
    cw.we = ws + span;
    prevEnd = cw.we;
  });

  // kata yang tidak cocok: bagi ruang di antara tetangganya
  for (let i = 0; i < words.length; ) {
    if (words[i].ws !== undefined) {
      i++;
      continue;
    }
    let k = i;
    while (k < words.length && words[k].ws === undefined) k++;
    let chars = 0;
    for (let q = i; q < k; q++) chars += words[q].e - words[q].s;
    const left = i > 0 ? words[i - 1].we + 0.05 : null;
    const right = k < words.length ? words[k].ws - 0.05 : null;
    let a;
    let b;
    if (left !== null && right !== null) {
      a = left;
      b = Math.max(right, a + 0.04 * chars);
    } else if (left !== null) {
      a = left;
      b = a + 0.07 * chars;
    } else {
      b = right;
      a = b - 0.07 * chars;
    }
    let t = a;
    for (let q = i; q < k; q++) {
      const len = words[q].e - words[q].s;
      const d = ((b - a) * len) / chars;
      words[q].ws = t;
      words[q].we = t + d * 0.85;
      t += d;
    }
    i = k;
  }

  const ct = new Array(n);
  // huruf di dalam kata: kecepatan berubah-ubah, huruf pertama tepat di awal jendela
  words.forEach((cw) => {
    const len = cw.e - cw.s;
    const w = [0];
    for (let c = 1; c < len; c++) w.push(charWeight(code, cw.s + c, li));
    const tot = w.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    for (let c = 0; c < len; c++) {
      acc += w[c];
      ct[cw.s + c] = cw.ws + (cw.we - cw.ws) * (len > 1 ? acc / tot : 0);
    }
  });

  // tanda baca dan pemisah: penutup menempel kata sebelumnya, pembuka menjelang kata berikutnya
  const fillGap = (from, to, tPrev, tNext) => {
    const cnt = to - from;
    if (cnt <= 0) return;
    let nClose = 0;
    if (tPrev !== null) while (nClose < cnt && CLOSERS.has(code[from + nClose])) nClose++;
    for (let q = 0; q < cnt; q++) {
      let t;
      const sp = 0.04 + 0.03 * hash01(li * 31 + from + q, 5);
      if (q < nClose) t = tPrev + sp * (q + 1);
      else if (tNext !== null) t = tNext - sp * (cnt - q);
      else t = tPrev + sp * (q + 1);
      if (code[from + q] === ';') t += 0.04;
      if (tPrev !== null) t = Math.max(t, tPrev + 0.01 * (q + 1));
      if (tNext !== null) t = Math.min(t, tNext - 0.008 * (cnt - q));
      ct[from + q] = t;
    }
  };
  fillGap(0, words[0].s, null, words[0].ws);
  for (let i = 0; i < words.length - 1; i++) fillGap(words[i].e, words[i + 1].s, words[i].we, words[i + 1].ws);
  fillGap(words[words.length - 1].e, n, words[words.length - 1].we, null);

  return ct;
}

function buildCharTimes(line, li) {
  let ct = null;
  if (line.kata && line.kata.length && !line.fixed) ct = kataTimes(line, li);
  if (!ct) ct = fallbackTimes(line, li);
  for (let i = 1; i < ct.length; i++) if (ct[i] < ct[i - 1] + 0.004) ct[i] = ct[i - 1] + 0.004;
  if (ct[0] < 0.12) {
    const d = 0.12 - ct[0];
    ct = ct.map((x) => x + d);
  }
  return ct;
}

export function typedAt(line, t) {
  if (line.fixed) return line.code.length;
  const ct = line.ct;
  let n = 0;
  while (n < ct.length && ct[n] <= t) n++;
  return n;
}

/** Waktu ketika karakter ke-n (1..len) muncul. */
export function charTime(line, n) {
  const ct = line.ct;
  return ct[Math.min(Math.max(n, 1), ct.length) - 1];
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
