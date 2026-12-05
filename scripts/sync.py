"""Cocokkan lirik (src/data/lyrics.json) dengan lagu -> src/data/timing.json (+ public/clip.mp3).

  python scripts/sync.py              # pakai public/music.* (di GitHub Actions)
  python scripts/sync.py --estimate   # perkiraan tanpa audio (dipakai saat merakit ZIP)

Urutan prioritas waktu tiap baris:
  1. "t" manual di lyrics.json (detik, relatif terhadap awal lagu atau awal potongan)
  2. hasil Whisper (mendengar lagu, dicocokkan ke teks "lirik")
  3. perkiraan dari panjang teks
Teks yang tampil di video SELALU dari lyrics.json; Whisper hanya dipakai untuk waktu.

Selain waktu per baris, timing.json menyimpan "kata": waktu tiap kata lirik per baris. Mesin video
memakainya supaya huruf diketik menempel ke kata yang sedang dinyanyikan. Baris dengan "t" manual
tidak punya "kata" (diketik dengan irama biasa dalam jendela waktu baris).
"""
import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEAD_IN = 0.8  # detik sebelum baris pertama saat lagu dipotong otomatis
TAIL = 1.6  # detik setelah kurung penutup


def norm(word):
    return re.sub(r"[^0-9a-z]", "", word.lower())


def lyric_of(b):
    return b.get("lirik") or re.sub(r"[_\W]+", " ", b["kode"]).strip()


def words_of(lyrics):
    words = []
    for i, b in enumerate(lyrics["baris"]):
        for tok in lyric_of(b).split():
            if norm(tok):
                words.append({"text": tok, "line": i})
    return words


def estimate(lyrics):
    """Perkiraan kasar tanpa audio: tiap baris ~0.075 dtk per huruf."""
    t, out = 0.6, []
    for b in lyrics["baris"]:
        dur = max(0.9, 0.075 * len(norm(lyric_of(b))) + 0.25)
        out.append([t, t + dur])
        t += dur + 0.4
    return out


def align(words, heard):
    """heard = [(kata, mulai, selesai)]. Isi start/end tiap kata; kembalikan rasio cocok."""
    a = [norm(w["text"]) for w in words]
    b = [norm(h[0]) for h in heard]
    matcher = difflib.SequenceMatcher(None, a, b, autojunk=False)
    matched = 0
    for i, j, n in matcher.get_matching_blocks():
        for k in range(n):
            words[i + k]["start"], words[i + k]["end"] = heard[j + k][1], heard[j + k][2]
            matched += 1
    i = 0
    while i < len(words):
        if "start" in words[i]:
            i += 1
            continue
        j = i
        while j < len(words) and "start" not in words[j]:
            j += 1
        left = words[i - 1]["end"] if i else (heard[0][1] if heard else 0.0)
        right = words[j]["start"] if j < len(words) else (heard[-1][2] if heard else left + 1)
        right = max(right, left + 0.12 * (j - i))
        total = sum(len(a[k]) + 1 for k in range(i, j))
        t = left
        for k in range(i, j):
            d = (right - left) * (len(a[k]) + 1) / total
            words[k]["start"], words[k]["end"] = t, t + d
            t += d
        i = j
    return matched / max(1, len(words))


def lines_from_words(lyrics, words):
    spans = [[None, None] for _ in lyrics["baris"]]
    for w in words:
        s = spans[w["line"]]
        s[0] = w["start"] if s[0] is None else min(s[0], w["start"])
        s[1] = w["end"] if s[1] is None else max(s[1], w["end"])
    est = estimate(lyrics)
    return [s if s[0] is not None else est[i] for i, s in enumerate(spans)]


def ffmpeg(args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def audio_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def tidy(spans, manual):
    """Pastikan urut, tidak tumpang tindih, dan tiap baris minimal 0.3 detik."""
    for i, b in enumerate(manual):
        if b is not None:
            spans[i][0] = b
    last = -1.0
    for i, s in enumerate(spans):
        s[0] = max(s[0], last + 0.25 if i else s[0])
        s[1] = max(s[1], s[0] + 0.3)
        last = s[0]
    for i in range(len(spans) - 1):
        spans[i][1] = max(spans[i][0] + 0.3, min(spans[i][1], spans[i + 1][0] - 0.05))
    return spans


def build_kata(lyrics, spans, manual, words, shift):
    """Waktu tiap kata lirik per baris: [{"w": kata, "s": mulai, "e": selesai}] atau None."""
    out = []
    for i, b in enumerate(lyrics["baris"]):
        toks = [t for t in lyric_of(b).split() if norm(t)]
        if manual[i] is not None or not toks:
            out.append(None)
            continue
        s0, e0 = spans[i]
        mine = [w for w in (words or []) if w["line"] == i]
        res = []
        if mine and all("start" in w for w in mine):
            prev = s0
            for w in mine:
                st = max(w["start"] - shift, prev, s0)
                en = max(w["end"] - shift, st + 0.05)
                res.append({"w": w["text"], "s": round(st, 3), "e": round(en, 3)})
                prev = st
        else:
            weights = [len(norm(t)) + 1 for t in toks]
            total = sum(weights)
            t0 = s0
            for tok, wt in zip(toks, weights):
                d = (e0 - s0) * wt / total
                res.append({"w": tok, "s": round(t0, 3), "e": round(t0 + d * 0.9, 3)})
                t0 += d
        out.append(res)
    return out


def main():
    lyrics = json.loads((ROOT / "src/data/lyrics.json").read_text(encoding="utf-8"))
    manual = [b.get("t") for b in lyrics["baris"]]
    cut = lyrics.get("potong")
    audio_src = None
    if "--estimate" not in sys.argv:
        found = sorted((ROOT / "public").glob("music.*"))
        if not found:
            sys.exit("GAGAL: public/music.mp3 tidak ada. Jalankan push.sh dengan file lagu.")
        audio_src = found[0]

    work = None
    words = None  # kata lirik yang sudah dicocokkan dengan suara (hanya bila Whisper dipakai dan cocok)
    if audio_src is not None:
        work = ROOT / "public" / "work.mp3"
        if cut:
            ffmpeg(["-ss", str(cut["mulai"]), "-t", str(cut["selesai"] - cut["mulai"]), "-i", str(audio_src), str(work)])
        else:
            ffmpeg(["-i", str(audio_src), str(work)])
        total_audio = audio_duration(work)

    if audio_src is None:
        spans = [list(s) for s in estimate(lyrics)]
        spans = tidy(spans, manual)
        duration = spans[-1][1] + 0.5 + TAIL
        penutup = spans[-1][1] + 0.5
        trim_start = 0.0
    else:
        if all(m is not None for m in manual):
            spans = [[m, m + 2.0] for m in manual]
            print("Semua baris punya 't' manual: Whisper dilewati.")
        else:
            from faster_whisper import WhisperModel

            aligned = False
            words = words_of(lyrics)
            model = WhisperModel("small", device="cpu", compute_type="int8")
            prompt = " ".join(lyric_of(b) for b in lyrics["baris"])[:220]
            segments, _ = model.transcribe(str(work), language=lyrics.get("bahasa", "en"),
                                           word_timestamps=True, initial_prompt=prompt,
                                           condition_on_previous_text=False)
            heard = [(w.word, w.start, w.end) for s in segments for w in (s.words or []) if norm(w.word)]
            ratio = align(words, heard) if heard else 0.0
            print(f"Kata lirik yang cocok dengan lagu: {ratio:.0%}")
            if ratio < 0.25:
                print("PERINGATAN BESAR: lirik tidak cocok dengan suara di lagu. Waktu memakai perkiraan.")
                print("Isi 't' (detik) di tiap baris lyrics.json atau pakai 'potong' agar tepat, lalu kirim ulang.")
                spans = [list(s) for s in estimate(lyrics)]
            else:
                if ratio < 0.7:
                    print("PERINGATAN: kecocokan rendah, cek waktu baris di hasil video.")
                spans = [list(s) for s in lines_from_words(lyrics, words)]
                aligned = True
            if not aligned:
                words = None
        spans = tidy(spans, manual)

        trim_start = 0.0 if cut else max(0.0, spans[0][0] - LEAD_IN)
        for s in spans:
            s[0] -= trim_start
            s[1] -= trim_start
        penutup = spans[-1][1] + 0.5
        duration = min(total_audio - trim_start, penutup + TAIL)
        duration = max(duration, penutup + 0.8)
        out_len = min(duration, total_audio - trim_start)
        fade = max(0.2, min(1.2, out_len / 3))
        ffmpeg(["-ss", f"{trim_start:.3f}", "-t", f"{out_len:.3f}", "-i", str(work),
                "-af", f"afade=t=in:d=0.3,afade=t=out:st={max(0, out_len - fade):.3f}:d={fade:.3f}",
                "-c:a", "libmp3lame", "-q:a", "2", str(ROOT / "public" / "clip.mp3")])
        work.unlink(missing_ok=True)

    kata = build_kata(lyrics, spans, manual, words, trim_start)
    timing = {
        "duration": round(duration, 3),
        "audio": "clip.mp3" if audio_src is not None else None,
        "penutup": round(penutup, 3),
        "baris": [
            {"start": round(s[0], 3), "end": round(s[1], 3), **({"kata": k} if k else {})}
            for s, k in zip(spans, kata)
        ],
    }
    (ROOT / "src/data/timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"timing.json dibuat: {timing['duration']} detik, {len(spans)} baris")


if __name__ == "__main__":
    main()
