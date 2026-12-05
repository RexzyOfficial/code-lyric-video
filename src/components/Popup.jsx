import React from 'react';
import {STYLE as S} from '../engine/style.js';

const ROW_H = 84;
const POP_W = 760;

/** Daftar autocomplete di bawah baris aktif. left = x dunia, top = y dunia. */
export const Popup = ({items, selected = 0, left, top, progress, sans}) => (
  <div
    style={{
      position: 'absolute', left, top: top + (1 - progress) * -16, width: POP_W,
      padding: '10px 0',
      background: 'rgba(14,22,34,0.94)',
      border: '1.5px solid rgba(255,255,255,0.09)',
      borderRadius: 18,
      boxShadow: '0 24px 60px rgba(0,0,0,0.7)',
      opacity: progress,
      fontFamily: sans,
    }}
  >
    {items.map((it, i) => {
      const on = i === selected;
      return (
        <div
          key={i}
          style={{
            height: ROW_H, margin: '0 10px', padding: '0 24px', borderRadius: 12,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            background: on ? 'rgba(52,108,160,0.55)' : 'transparent',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 20}}>
            <span style={{color: on ? '#7fc4ff' : '#5b6578', fontSize: 28}}>{on ? '▸' : '·'}</span>
            <span style={{color: on ? '#fff' : '#8a96ad', fontSize: 38, fontWeight: on ? 600 : 400}}>{it.teks}</span>
          </div>
          <span style={{color: on ? '#8fd0ff' : '#5b6578', fontSize: 31, fontWeight: 400}}>{it.info || ''}</span>
        </div>
      );
    })}
  </div>
);

/** Gelembung kecil di kanan kursor: "warning: ..." atau pesan error. */
export const Bubble = ({text, left, y, red, progress, mono}) => (
  <div
    style={{
      position: 'absolute', left: left + (1 - progress) * 24, top: y - 36, height: 72,
      padding: '0 28px', display: 'flex', alignItems: 'center', whiteSpace: 'pre',
      background: 'rgba(22,30,44,0.94)',
      border: `1.5px solid ${red ? 'rgba(255,77,109,0.45)' : 'rgba(255,255,255,0.10)'}`,
      borderRadius: 14, fontFamily: mono, fontSize: 32, fontWeight: 400,
      color: red ? '#ff8da0' : '#c8b57a', opacity: progress,
      boxShadow: '0 14px 40px rgba(0,0,0,0.6)',
    }}
  >
    {text}
  </div>
);
