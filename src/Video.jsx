import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadMono} from '@remotion/google-fonts/JetBrainsMono';
import {loadFont as loadSans} from '@remotion/google-fonts/Inter';
import lyrics from './data/lyrics.json';
import timing from './data/timing.json';
import {STYLE as S, COLORS as C} from './engine/style.js';
import {
  buildLines, activeAt, scrollAt, offsetAt, cameraAt, typedAt, charTime, fadeFor,
} from './engine/timeline.js';
import {Line} from './components/Line.jsx';
import {Header, ActiveBand} from './components/Chrome.jsx';
import {Popup, Bubble} from './components/Popup.jsx';
import {Intro} from './components/Intro.jsx';
import {introSeconds} from './engine/intro.js';

const mono = loadMono('normal', {weights: ['400', '700'], subsets: ['latin']}).fontFamily;
const sans = loadSans('normal', {weights: ['400', '600'], subsets: ['latin']}).fontFamily;

const LINES = buildLines(lyrics, timing);
const INTRO = introSeconds(lyrics);

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (p) => {
  const x = clamp(p);
  return x * x * (3 - 2 * x);
};

export const Video = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const tv = frame / fps; // waktu video (termasuk adegan terminal di awal)
  const t = tv - INTRO; // waktu adegan editor (0 = saat lagu mulai)
  const duration = timing.duration;

  const intro = INTRO > 0 && tv < INTRO + 0.6
    ? <Intro t={tv} lyrics={lyrics} mono={mono} sans={sans} len={INTRO} />
    : null;
  const audio = timing.audio ? (
    <Sequence from={Math.round(INTRO * fps)} layout="none">
      <Audio src={staticFile(timing.audio)} />
    </Sequence>
  ) : null;
  if (t < 0) {
    return (
      <AbsoluteFill style={{background: C.bg, overflow: 'hidden'}}>
        {audio}
        {intro}
      </AbsoluteFill>
    );
  }

  const a = scrollAt(LINES, t);
  const act = activeAt(LINES, t);
  const L = LINES[act];
  const n = typedAt(L, t);
  const ox = offsetAt(LINES, t);
  const cam = cameraAt(LINES, t, duration);
  const yOf = (k) => S.activeY * S.height + (k - a) * S.lineH;
  const yAct = S.activeY * S.height;

  // --- keadaan baris aktif ---
  const doneT = charTime(L, L.code.length);
  const idle = t < L.start || t > doneT + 0.5;
  const errHit = L.errRange && n >= L.errRange.e;
  const cursorRed = L.kursor === 'merah' ? true : L.kursor === 'putih' ? false : !!errHit;

  let popupP = 0;
  let boxRange = null;
  if (L.popup && L.popupRange && t >= L.start) {
    const tIn = charTime(L, Math.min(L.code.length, L.popupRange.s + 2));
    const tOut = charTime(L, L.popupRange.e) + 0.55;
    popupP = smooth((t - tIn) / 0.16) * (1 - smooth((t - (tOut - 0.16)) / 0.16));
    if (popupP > 0) boxRange = L.popupRange;
  }

  const bubbleText = L.peringatan || (L.galat && L.galat.pesan) || null;
  const bubbleP = bubbleText && t >= doneT ? smooth((t - doneT) / 0.2) : 0;

  // --- fade masuk/keluar ---
  const fade = Math.min(smooth(t / 0.5), 1 - smooth((t - (duration - 1.2)) / 1.2));

  const popupLeftScreen = L.popupRange
    ? clamp(S.codeLeft + (L.prefix + L.popupRange.s) * S.charW - ox, 40, S.width - 760 - 40)
    : 0;

  return (
    <AbsoluteFill style={{background: C.bg, overflow: 'hidden'}}>
      {audio}
      <AbsoluteFill style={{opacity: fade, overflow: 'hidden'}}>

      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 70% 30% at ${S.focusX * 100}% ${S.activeY * 100}%, rgba(40,80,130,0.22), rgba(0,0,0,0) 70%)`,
        }}
      />

      <div
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: `${S.focusX * S.width}px ${S.activeY * S.height}px`,
          transform: `perspective(${S.perspective}px) rotateX(${cam.rx}deg) rotateY(${cam.ry}deg) rotateZ(${cam.rz}deg) scale(${cam.zoom})`,
        }}
      >
        <div style={{position: 'absolute', inset: 0, transform: `translateX(${-ox}px)`}}>
          <ActiveBand y={yAct} red={cursorRed} />

          <Header
            y0={yOf(0)}
            file={lyrics.file}
            fileLain={lyrics.file_lain}
            fn={lyrics.fn}
            mono={mono}
            sans={sans}
            opacity={clamp(1 - (a - 1 - 1.6) * 0.45)}
          />

          {LINES.map((line, k) => {
            const d = a - k;
            const nk = k === act ? n : typedAt(line, t);
            if (nk <= 0 && k !== act) return null;
            const {opacity, blur} = fadeFor(d);
            if (opacity < 0.02) return null;
            return (
              <Line
                key={k}
                line={line}
                n={nk}
                y={yOf(k)}
                opacity={opacity}
                blur={blur}
                font={mono}
                numberText={String(k + 1).padStart(2, '0')}
                numberActive={Math.abs(a - k) < 0.5}
                errRange={line.errRange}
                boxRange={k === act ? boxRange : null}
                cursor={k === act}
                cursorRed={cursorRed}
                idle={idle}
                t={t}
              />
            );
          })}

          {/* refleksi baris aktif */}
          <Line
            line={L}
            n={n}
            y={yAct}
            reflect
            reflectOpacity={0.24 * (1 - popupP)}
            font={mono}
            errRange={L.errRange}
            boxRange={boxRange}
            cursor
            cursorRed={cursorRed}
            idle={idle}
            t={t}
          />

          {popupP > 0 ? (
            <Popup
              items={L.popup.pilihan}
              selected={L.popup.pilih ?? 0}
              left={popupLeftScreen + ox}
              top={yAct + S.lineH * 0.58}
              progress={popupP}
              sans={sans}
            />
          ) : null}

          {bubbleP > 0 ? (
            <Bubble
              text={bubbleText}
              left={S.codeLeft + (L.prefix + L.code.length) * S.charW + 70}
              y={yAct}
              red={!L.peringatan}
              progress={bubbleP}
              mono={mono}
            />
          ) : null}
        </div>
      </div>

      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse 85% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%)',
          pointerEvents: 'none',
        }}
      />
      </AbsoluteFill>
      {intro}
    </AbsoluteFill>
  );
};
