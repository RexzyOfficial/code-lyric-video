import React from 'react';
import {STYLE as S, COLORS as C} from '../engine/style.js';

// Kelompokkan karakter bertetangga yang gayanya sama jadi satu <span>.
function makeRuns(chars, n, errRange, boxRange) {
  const runs = [];
  for (let i = 0; i < n && i < chars.length; i++) {
    const inErr = errRange && i >= errRange.s && i < errRange.e;
    const inBox = boxRange && i >= boxRange.s && i < boxRange.e;
    const key = `${chars[i].color}|${inErr ? 1 : 0}|${inBox ? 1 : 0}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.text += chars[i].ch;
    else runs.push({key, text: chars[i].ch, color: chars[i].color, inErr, inBox});
  }
  return runs;
}

export const Line = ({
  line, n, y, opacity, blur, font, numberText, numberActive,
  errRange, boxRange, cursor, cursorRed, reflect, reflectOpacity, idle, t,
}) => {
  const runs = makeRuns(line.chars, n, errRange, boxRange);
  const curH = S.lineH * 0.64;
  const curX = (line.prefix + n) * S.charW;
  const blink = idle ? (Math.floor(t * 2.2) % 2 === 0 ? 1 : 0.15) : 1;

  const text = (
    <div
      style={{
        position: 'absolute',
        left: S.codeLeft,
        top: reflect ? y + S.lineH / 2 : y - S.lineH / 2,
        height: S.lineH,
        display: 'flex',
        alignItems: 'center',
        whiteSpace: 'pre',
        fontFamily: font,
        fontWeight: 700,
        fontSize: S.fontSize,
        lineHeight: 1,
        color: '#fff',
        opacity: reflect ? reflectOpacity : opacity,
        filter: reflect ? 'blur(3px)' : blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none',
        transform: reflect ? 'scaleY(-1)' : 'none',
        WebkitMaskImage: reflect ? 'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)' : 'none',
        maskImage: reflect ? 'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)' : 'none',
      }}
    >
      <span>{' '.repeat(line.prefix)}</span>
      {runs.map((r, i) => (
        <span
          key={i}
          style={{
            color: r.color || '#fff',
            textDecoration: r.inErr ? `underline wavy ${C.squiggle}` : 'none',
            textDecorationThickness: r.inErr ? '5px' : undefined,
            textUnderlineOffset: r.inErr ? '14px' : undefined,
            background: r.inBox ? C.box : 'transparent',
            borderRadius: r.inBox ? 10 : 0,
            boxShadow: r.inBox ? `0 0 0 6px ${C.box}` : 'none',
          }}
        >
          {r.text}
        </span>
      ))}
      {cursor ? (
        <span
          style={{
            position: 'absolute',
            left: curX,
            top: (S.lineH - curH) / 2,
            width: 13,
            height: curH,
            borderRadius: 7,
            background: cursorRed ? C.cursorErr : C.cursor,
            opacity: blink,
            boxShadow: `0 0 24px 6px ${cursorRed ? 'rgba(255,77,109,0.55)' : 'rgba(255,255,255,0.5)'}`,
          }}
        />
      ) : null}
    </div>
  );

  if (reflect) return text;

  return (
    <>
      {text}
      {numberText ? (
        <div
          style={{
            position: 'absolute',
            left: S.gutterX,
            top: y - S.lineH / 2,
            height: S.lineH,
            width: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            fontFamily: font,
            fontSize: 46,
            fontWeight: 400,
            color: numberActive ? C.lineNoActive : C.lineNo,
            opacity,
            filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none',
          }}
        >
          {numberText}
        </div>
      ) : null}
    </>
  );
};
