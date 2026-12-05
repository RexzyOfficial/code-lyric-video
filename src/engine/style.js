// Semua angka style Code Lyric Motion ada di sini.
// Diukur dari video referensi (576x1024, diskalakan ke 1080x1920).
export const STYLE = {
  width: 1080,
  height: 1920,
  fps: 60,
  intro: 6.0, // detik adegan terminal (Claude Code) sebelum masuk ke editor; 0 = tanpa intro

  fontSize: 80, // JetBrains Mono, lebar karakter = 0.6 x fontSize
  charW: 48,
  lineH: 156, // jarak antar baris
  indentSpaces: 4,

  codeLeft: 200, // x awal teks kode (di dunia, sebelum kamera bergeser)
  gutterX: 36, // x nomor baris
  activeY: 0.5, // baris aktif di tengah tinggi layar
  focusX: 0.62, // kursor ditahan di 62% lebar layar

  perspective: 1600,
};

export const COLORS = {
  bg: '#000000',
  keyword: '#ff6188', // fn, let, if ...
  fnName: '#ffd866', // nama fungsi di baris fn
  type: '#78dce8', // tipe: Light, Result ...
  root: '#ff9d6b', // objek awal rantai: god
  property: '#ff6b6b', // properti setelah titik: .darkest_moments
  string: '#78dce8',
  number: '#ab9df2',
  comment: '#5b6578',
  dot: '#5a8fd6',
  punct: '#ffd866', // ; , { }
  arrow: '#9aa4c7',
  parens: ['#ffd866', '#c792ea', '#78dce8', '#a9dc76'], // pelangi per kedalaman
  methods: ['#5ab0ff', '#c792ea', '#5ab0ff', '#a9dc76'], // dipilih dari hash nama
  args: ['#a9dc76', '#ffd866', '#ff9d6b', '#78dce8'],
  lineNo: '#5b6578',
  lineNoActive: '#c9d4ea',
  gutterOk: '#4ade80',
  gutterErr: '#ff4d6d',
  cursor: '#ffffff',
  cursorErr: '#ff4d6d',
  squiggle: '#ff4d6d',
  box: 'rgba(80,170,90,0.40)',
};
