import React from 'react';
import {Composition} from 'remotion';
import {Video} from './Video.jsx';
import timing from './data/timing.json';
import {STYLE} from './engine/style.js';

export const Root = () => (
  <Composition
    id="Video"
    component={Video}
    width={STYLE.width}
    height={STYLE.height}
    fps={STYLE.fps}
    durationInFrames={Math.max(30, Math.ceil(timing.duration * STYLE.fps))}
  />
);
