import React from 'react';
import {STYLE as S, COLORS as C} from '../engine/style.js';

const Tab = ({name, active, dot, mono, sans}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 18,
      padding: '20px 30px',
      background: active ? 'rgba(22,34,52,0.95)' : 'rgba(14,20,30,0.85)',
      borderTop: `5px solid ${active ? '#3aa0d8' : 'transparent'}`,
      borderRadius: '4px 4px 0 0',
      marginRight: 6,
    }}
  >
    <div
      style={{
        fontFamily: mono, fontSize: 22, fontWeight: 700, color: C.root,
        background: 'rgba(255,157,107,0.16)', borderRadius: 7, padding: '6px 9px',
      }}
    >
      RS
    </div>
    <div style={{fontFamily: sans, fontSize: 38, fontWeight: 600, color: active ? '#fff' : '#7a8599'}}>
      {name}
    </div>
    {dot ? <div style={{width: 16, height: 16, borderRadius: 8, background: '#e5c07b'}} /> : null}
  </div>
);

/** Tab + breadcrumb di atas baris fn. y0 = posisi Y baris fn (indeks 0). */
export const Header = ({y0, file, fileLain, fn, mono, sans, opacity}) => (
  <>
    <div style={{position: 'absolute', left: S.gutterX, top: y0 - S.lineH * 2.45, display: 'flex', opacity}}>
      <Tab name={file} active dot mono={mono} sans={sans} />
      {(fileLain || []).slice(0, 2).map((f) => (
        <Tab key={f} name={f} mono={mono} sans={sans} />
      ))}
    </div>
    <div
      style={{
        position: 'absolute', left: S.gutterX + 12, top: y0 - S.lineH * 1.3,
        fontFamily: sans, fontSize: 34, fontWeight: 400, color: '#7a8599', opacity,
        display: 'flex', gap: 14, alignItems: 'center', whiteSpace: 'pre',
      }}
    >
      <span>src</span><span>›</span><span>{file}</span><span>›</span>
      <span style={{color: C.keyword, fontFamily: mono}}>fn</span>
      <span style={{color: C.fnName, fontFamily: mono}}>{fn}</span>
    </div>
  </>
);

/** Band terang tipis di belakang baris aktif + bar warna di gutter. */
export const ActiveBand = ({y, red}) => (
  <>
    <div
      style={{
        position: 'absolute', left: -4000, width: 9000, top: y - S.lineH / 2, height: S.lineH,
        background: 'linear-gradient(90deg, rgba(60,100,150,0) 0%, rgba(60,100,150,0.20) 30%, rgba(60,100,150,0.20) 100%)',
        borderTop: '1px solid rgba(255,255,255,0.05)',
        borderBottom: '1px solid rgba(255,255,255,0.05)',
      }}
    />
    <div
      style={{
        position: 'absolute', left: S.gutterX + 128, top: y - S.lineH * 0.4, width: 7, height: S.lineH * 0.8,
        borderRadius: 4, background: red ? C.gutterErr : C.gutterOk,
        boxShadow: `0 0 14px ${red ? 'rgba(255,77,109,0.6)' : 'rgba(74,222,128,0.5)'}`,
      }}
    />
  </>
);
