#!/usr/bin/env python3
"""Envelope kick/vokal 60 Hz + BPM + beat phase dari lagu -> assets/edit_envelopes.json.

Diadaptasi dari audio_envelopes.py milik LyricsEnrai (MIT, Enrai), dengan FPS 60 agar indeks frame cocok
dengan engine yang dirender 60 fps. Kalau gagal, engine memakai ketukan sintetis (tidak fatal).

  python scripts/envelopes.py public/clip.mp3 assets/edit_envelopes.json
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt

FPS = 60
src, dst = sys.argv[1], sys.argv[2]
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / "a.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", str(wav)], check=True)
    sr, x = wavfile.read(str(wav))
mono = x.astype(np.float32) / 32768.0
dur = len(mono) / sr
N = int(round(dur * FPS))
hop = sr / FPS


def band(sig, lo, hi):
    if lo is None:
        sos = butter(4, hi, "low", fs=sr, output="sos")
    elif hi is None:
        sos = butter(4, lo, "high", fs=sr, output="sos")
    else:
        sos = butter(4, [lo, hi], "band", fs=sr, output="sos")
    return sosfiltfilt(sos, sig)


def env(sig, win=0.03):
    w = max(2, int(sr * win))
    sq = np.concatenate([[0], np.cumsum(sig.astype(np.float64) ** 2)])
    out = np.zeros(N)
    for f in range(N):
        c = int(f * hop)
        a, b = max(0, c - w // 2), min(len(sig), c + w // 2)
        out[f] = np.sqrt((sq[b] - sq[a]) / max(1, b - a))
    return out


def norm(v, p=98):
    m = np.percentile(v, p)
    return np.clip(v / (m + 1e-9), 0, 1)


rms = env(mono)
voc = env(band(mono, 300, 3400))
on_low = np.maximum(0, np.diff(np.log(env(band(mono, None, 150), 0.02) + 1e-4), prepend=0))
on_all = np.maximum(0, np.diff(np.log(rms + 1e-4), prepend=0))
onset = norm(on_all, 99.5)
k = norm(on_low, 99.3)
kick, acc = np.zeros(N), 0.0
for i in range(N):
    acc = max(k[i], acc * 0.88)
    kick[i] = acc

bpm, phase = 120.0, 0.0
try:
    o = onset - onset.mean()
    ac = np.correlate(o, o, "full")[N - 1:]
    lags = np.arange(N)
    bpms = 60 * FPS / np.maximum(lags, 1)
    mask = (bpms > 60) & (bpms < 160)
    best = lags[mask][np.argmax(ac[mask])]
    bpm = 60 * FPS / best
    beat = FPS * 60 / bpm
    scores = [sum(onset[min(N - 1, int(round(p + j * beat)))] for j in range(int((N - 1 - p) / beat))) for p in np.arange(0, beat, 1)]
    phase = float(np.argmax(scores)) / FPS
except Exception as exc:  # lagu terlalu pendek, dsb.
    print("BPM gagal, pakai 120:", exc)

r = lambda a: [round(float(v), 4) for v in a]
out = dict(fps=FPS, duration=round(dur, 3), totalFrames=N, bpm=round(float(bpm), 2), beatPhase=round(phase, 4),
           kick_120hz=r(kick), vocal_120hz=r(norm(voc)), rms=r(norm(rms)))
json.dump(out, open(dst, "w"), separators=(",", ":"))
print("bpm", out["bpm"], "phase", out["beatPhase"], "frames", N)
