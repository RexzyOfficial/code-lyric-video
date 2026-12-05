import React from 'react';
import {STYLE as S} from '../engine/style.js';
import {colorize} from '../engine/syntax.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (p) => {
  const x = clamp(p);
  return x * x * (3 - 2 * x);
};

const ORANGE = '#d97757';
const GRAY = '#8b93a7';
const TEXT = '#e6e8ee';
const GREEN = '#4ade80';

const shown = (text, t0, per, t) => (t < t0 ? 0 : Math.min(text.length, Math.floor((t - t0) / per) + 1));
const fadeIn = (t0, t, d = 0.22) => smooth((t - t0) / d);

// Semua ikon digambar dengan CSS/SVG, bukan karakter khusus, supaya tidak jadi kotak kosong
// di mesin render yang fontnya terbatas.
const Star = ({size = 36, angle = 0}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{flex: 'none', transform: `rotate(${angle}deg)`}}>
    {[0, 60, 120].map((r) => (
      <line
        key={r}
        x1="12"
        y1="2.5"
        x2="12"
        y2="21.5"
        stroke={ORANGE}
        strokeWidth="3"
        strokeLinecap="round"
        transform={`rotate(${r} 12 12)`}
      />
    ))}
  </svg>
);

const Bullet = ({color}) => (
  <span
    style={{
      display: 'inline-block', width: 20, height: 20, borderRadius: '50%', background: color,
      flex: 'none', marginRight: 22, marginTop: 14,
    }}
  />
);

const Elbow = () => (
  <span
    style={{
      display: 'inline-block', width: 20, height: 20, flex: 'none', marginRight: 16, marginLeft: 8, marginTop: 4,
      borderLeft: `3px solid ${GRAY}`, borderBottom: `3px solid ${GRAY}`,
    }}
  />
);

const Dots = () => (
  <div style={{display: 'flex', gap: 14}}>
    {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
      <div key={c} style={{width: 22, height: 22, borderRadius: 11, background: c}} />
    ))}
  </div>
);

const Row = ({children, style}) => (
  <div style={{display: 'flex', alignItems: 'flex-start', marginTop: 22, ...style}}>{children}</div>
);

const Caret = ({on}) => (
  <span
    style={{
      display: 'inline-block', width: 18, height: 36, marginLeft: 3, verticalAlign: 'text-bottom',
      background: '#fff', opacity: on ? 1 : 0,
    }}
  />
);

const CodeRow = ({no, line, indent}) => (
  <div style={{display: 'flex', fontSize: 27, lineHeight: 1.5, whiteSpace: 'pre', overflow: 'hidden'}}>
    <span style={{width: 56, flex: 'none', color: '#4b5263', textAlign: 'right', marginRight: 22}}>{no}</span>
    <span style={{paddingLeft: indent * 4 * 27 * 0.6}}>
      {colorize(line).map((c, i) => (
        <span key={i} style={{color: c.color || '#fff'}}>{c.ch}</span>
      ))}
    </span>
  </div>
);

/**
 * Adegan pembuka: jendela terminal dengan sesi Claude Code yang menulis lirik jadi kode,
 * lalu kamera masuk ke editor. t = detik sejak video mulai.
 */
export const Intro = ({t, lyrics, mono, sans, len}) => {
  const cfg = lyrics.intro && typeof lyrics.intro === 'object' ? lyrics.intro : {};
  const file = lyrics.file;
  const prompt = cfg.prompt || `turn lyrics into rust: ${file}`;
  const reply = cfg.balasan || "I'll write the lyrics as Rust code.";

  const codeLines = [
    {text: `fn ${lyrics.fn}() -> ${lyrics.hasil} {`, indent: 0},
    ...lyrics.baris.slice(0, 3).map((b) => ({text: b.kode, indent: 1})),
  ];
  const totalLines = lyrics.baris.length + 2;

  // --- jadwal (detik sejak video mulai) ---
  const T_BANNER = 0.55;
  const T_BOX = 1.0;
  const T_TYPE = 1.3;
  const per = Math.min(0.03, 1.4 / prompt.length);
  const T_ENTER = T_TYPE + prompt.length * per + 0.35;
  const T_REPLY = T_ENTER + 0.2;
  const T_TOOL = T_ENTER + 0.95;
  const T_WROTE = T_TOOL + 0.25;
  const T_CODE = T_WROTE + 0.3;
  const T_MORE = T_CODE + codeLines.length * 0.2 + 0.1;
  const T_SPIN = T_MORE + 0.25;

  // --- jendela masuk, melayang, lalu didorong masuk ke editor ---
  const inP = smooth(t / 0.5);
  const winScale = 0.92 + 0.08 * inP;
  const out = smooth((t - (len - 0.55)) / 0.8);
  const push = 1 + 0.45 * out * out;
  const rx = 3 + 2 * Math.sin(t * 0.37 + 1.3);
  const ry = 4 * Math.sin(t * 0.5 + 0.4);
  const rz = -1.5 + 0.8 * Math.sin(t * 0.29 + 0.8);
  const blink = Math.floor(t / 0.5) % 2 === 0;

  const promptShown = prompt.slice(0, shown(prompt, T_TYPE, per, t));
  const entered = t >= T_ENTER;
  const replyShown = reply.slice(0, shown(reply, T_REPLY, 0.013, t));
  const winW = 960;
  const winH = 1260;

  return (
    <div style={{position: 'absolute', inset: 0, background: '#000', opacity: 1 - out}}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse 75% 45% at 50% 50%, rgba(40,80,130,0.28), rgba(0,0,0,0) 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: (S.width - winW) / 2,
          top: (S.height - winH) / 2,
          width: winW,
          height: winH,
          opacity: inP,
          transformOrigin: '50% 55%',
          transform: `perspective(${S.perspective}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${winScale * push})`,
          background: '#0b0e14',
          border: '2px solid #262c3a',
          borderRadius: 30,
          boxShadow: '0 50px 140px rgba(0,0,0,0.85), 0 0 90px rgba(60,120,200,0.14)',
          overflow: 'hidden',
          fontFamily: mono,
          color: TEXT,
        }}
      >
        {/* bilah judul */}
        <div
          style={{
            height: 84, background: '#151a23', borderBottom: '2px solid #232836',
            display: 'flex', alignItems: 'center', padding: '0 32px',
          }}
        >
          <Dots />
          <div style={{flex: 1, textAlign: 'center', fontFamily: sans, fontSize: 28, fontWeight: 600, color: GRAY, marginRight: 100}}>
            claude · ~/{lyrics.judul || 'lyrics'}
          </div>
        </div>

        <div style={{padding: '8px 38px', fontSize: 32, lineHeight: 1.45}}>
          {/* banner Claude Code */}
          <div
            style={{
              marginTop: 26, border: `2px solid ${ORANGE}`, borderRadius: 16, padding: '22px 30px',
              opacity: fadeIn(T_BANNER, t, 0.35),
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 18, fontSize: 34, fontWeight: 700}}>
              <Star angle={t * 40} />
              <span>Welcome to Claude Code!</span>
            </div>
            <div style={{marginTop: 14, fontSize: 27, color: GRAY}}>/help for help</div>
            <div style={{marginTop: 4, fontSize: 27, color: GRAY}}>cwd: ~/{lyrics.judul || 'lyrics'}</div>
          </div>

          {/* kotak input, lalu jadi baris riwayat setelah Enter */}
          {t >= T_BOX ? (
            entered ? (
              <div
                style={{
                  marginTop: 28, padding: '12px 22px', background: '#1a1f2b', borderRadius: 10, color: TEXT,
                  fontSize: 30, wordBreak: 'break-all',
                }}
              >
                <span style={{color: GRAY}}>&gt; </span>
                {prompt}
              </div>
            ) : (
              <div
                style={{
                  marginTop: 28, border: '2px solid #4b5263', borderRadius: 16, padding: '18px 24px',
                  opacity: fadeIn(T_BOX, t), whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 30,
                }}
              >
                <span style={{color: GRAY}}>&gt; </span>
                {promptShown}
                <Caret on={blink || t < T_ENTER - 0.2} />
              </div>
            )
          ) : null}

          {/* balasan */}
          {t >= T_REPLY ? (
            <Row style={{marginTop: 30}}>
              <Bullet color={TEXT} />
              <span>{replyShown}</span>
            </Row>
          ) : null}

          {/* pemanggilan alat Write */}
          {t >= T_TOOL ? (
            <Row style={{opacity: fadeIn(T_TOOL, t)}}>
              <Bullet color={GREEN} />
              <span>
                <b>Write</b>
                <span style={{color: GRAY}}>(</span>
                {file}
                <span style={{color: GRAY}}>)</span>
              </span>
            </Row>
          ) : null}
          {t >= T_WROTE ? (
            <Row style={{marginTop: 6, color: GRAY, fontSize: 28, opacity: fadeIn(T_WROTE, t)}}>
              <Elbow />
              <span>
                Wrote {totalLines} lines to {file}
              </span>
            </Row>
          ) : null}

          {/* cuplikan kode yang ditulis */}
          {t >= T_CODE ? (
            <div style={{marginTop: 12, marginLeft: 44}}>
              {codeLines.map((c, i) => {
                const p = fadeIn(T_CODE + i * 0.2, t, 0.18);
                if (p <= 0) return null;
                return (
                  <div key={i} style={{opacity: p, transform: `translateY(${(1 - p) * 8}px)`}}>
                    <CodeRow no={i + 1} line={c.text} indent={c.indent} />
                  </div>
                );
              })}
              {t >= T_MORE ? (
                <div style={{marginTop: 6, color: GRAY, fontSize: 26, paddingLeft: 78, opacity: fadeIn(T_MORE, t)}}>
                  … +{totalLines - codeLines.length} lines
                </div>
              ) : null}
            </div>
          ) : null}

          {/* spinner */}
          {t >= T_SPIN ? (
            <Row style={{marginTop: 34, alignItems: 'center', opacity: fadeIn(T_SPIN, t)}}>
              <Star size={34} angle={t * 220} />
              <span style={{marginLeft: 20, color: ORANGE}}>Opening {file}…</span>
              <span style={{marginLeft: 16, color: GRAY, fontSize: 26}}>(esc to interrupt)</span>
            </Row>
          ) : null}
        </div>
      </div>
    </div>
  );
};
