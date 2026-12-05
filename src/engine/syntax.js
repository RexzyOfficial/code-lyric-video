import {COLORS as C} from './style.js';

const KEYWORDS = new Set([
  'fn', 'let', 'mut', 'if', 'else', 'match', 'loop', 'for', 'while', 'in', 'return',
  'impl', 'pub', 'struct', 'enum', 'use', 'mod', 'as', 'move', 'async', 'await',
  'where', 'const', 'static', 'true', 'false', 'self', 'break', 'continue',
]);

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}
const pick = (list, word) => list[hash(word) % list.length];

/**
 * Mengembalikan array [{ch, color}] satu entri per karakter.
 * Warna ditentukan oleh peran kata, jadi kata yang sama selalu berwarna sama.
 */
export function colorize(code) {
  const out = [];
  const push = (text, color) => {
    for (const ch of text) out.push({ch, color});
  };
  let i = 0;
  let depth = 0;
  let afterDot = false;
  let expectFn = false;
  let expectType = false;
  let atStart = true; // belum ada token berarti di baris ini (selain spasi)

  while (i < code.length) {
    const c = code[i];

    if (/\s/.test(c)) {
      push(c, null);
      i++;
      continue;
    }
    if (code.startsWith('//', i)) {
      push(code.slice(i), C.comment);
      break;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < code.length && code[j] !== '"') j++;
      j = Math.min(j + 1, code.length);
      push(code.slice(i, j), C.string);
      i = j;
      afterDot = false;
      atStart = false;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < code.length && /[0-9._]/.test(code[j])) j++;
      push(code.slice(i, j), C.number);
      i = j;
      afterDot = false;
      atStart = false;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < code.length && /[A-Za-z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const isCall = code[j] === '(';
      let color;
      if (KEYWORDS.has(word)) {
        color = C.keyword;
        if (word === 'fn') expectFn = true;
      } else if (expectFn) {
        color = C.fnName;
        expectFn = false;
      } else if (expectType || /^[A-Z]/.test(word)) {
        color = C.type;
        expectType = false;
      } else if (afterDot) {
        color = isCall ? pick(C.methods, word) : C.property;
      } else if (atStart && !isCall) {
        color = C.root;
      } else if (isCall) {
        color = pick(C.methods, word);
      } else {
        color = pick(C.args, word);
      }
      push(word, color);
      i = j;
      afterDot = false;
      atStart = false;
      continue;
    }
    if (code.startsWith('->', i)) {
      push('->', C.arrow);
      i += 2;
      expectType = true;
      atStart = false;
      continue;
    }
    if (c === '.') {
      push('.', C.dot);
      afterDot = true;
      i++;
      atStart = false;
      continue;
    }
    if (c === '(' || c === '[') {
      push(c, C.parens[depth % C.parens.length]);
      depth++;
      i++;
      afterDot = false;
      atStart = false;
      continue;
    }
    if (c === ')' || c === ']') {
      depth = Math.max(0, depth - 1);
      push(c, C.parens[depth % C.parens.length]);
      i++;
      afterDot = false;
      atStart = false;
      continue;
    }
    push(c, C.punct);
    i++;
    afterDot = false;
    atStart = false;
  }
  return out;
}

/** Cari rentang [s, e) kata terakhir bergaya identifier di sebuah baris kode. */
export function lastIdentifierRange(code) {
  let last = null;
  const re = /[A-Za-z_][A-Za-z0-9_]*/g;
  let m;
  while ((m = re.exec(code))) last = {s: m.index, e: m.index + m[0].length};
  return last;
}
