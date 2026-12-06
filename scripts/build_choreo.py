#!/usr/bin/env python3
"""lyrics.json + timing.json (+ assets/edit_envelopes.json) -> choreography.js, plan.json, matrix.json

Dipakai di GitHub Actions setelah sync.py dan envelopes.py. Engine WebGL2 (engine.js) hanya membaca choreography.js.
Sutradara kamera di sini otomatis: pengguna cukup mengisi lyrics.json.
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FPS = 60
W, H = 1080, 1920

PALETTE = {
    "kw": "#c678dd", "fn": "#61afef", "obj": "#e06c75", "strGold": "#e5c07b", "strGreen": "#98c379",
    "teal": "#56b6c2", "orange": "#d19a66", "danger": "#ff5370", "white": "#e6edf3", "punct": "#8b949e",
    "brGold": "#e5c07b", "brViolet": "#c678dd", "brCyan": "#56b6c2", "comment": "#5c6370",
    "backing": "#f472b6", "gutter": "#2f3644", "gutterAct": "#7d8590",
}

LANGS = {
    "RS": dict(icon="RS", label="Rust", col="#dea584", ext="rs", pkg="Cargo.toml", close=True),
    "TS": dict(icon="TS", label="TypeScript", col="#3178c6", ext="ts", pkg="package.json", close=True),
    "JS": dict(icon="JS", label="JavaScript", col="#e5c07b", ext="js", pkg="package.json", close=True),
    "GO": dict(icon="GO", label="Go", col="#56b6c2", ext="go", pkg="go.mod", close=True),
    "PY": dict(icon="PY", label="Python", col="#61afef", ext="py", pkg="pyproject.toml", close=False),
}

KW = {"if", "else", "in", "for", "as", "use", "move", "loop", "match", "const", "let", "break", "self", "true",
      "false", "return", "while", "mut", "pub", "async", "await", "where", "impl", "struct", "enum", "continue",
      "ref", "dyn", "static", "type", "mod", "unsafe", "fn"}
BR = ["brGold", "brViolet", "brCyan"]
ARG = ["strGold", "orange", "strGreen", "white"]


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def lerp(a, b, u):
    return a + (b - a) * u


def lyric_of(b):
    return b.get("lirik") or re.sub(r"[_\W]+", " ", b["kode"]).strip()


def header_tokens(lang, fn, hasil):
    if lang == "RS":
        return [("fn ", "kw"), (fn, "fn"), ("(", "brGold"), (")", "brGold"), (" -> ", "punct"), (hasil, "teal"), (" ", "white"), ("{", "brViolet")]
    if lang == "TS":
        return [("export ", "kw"), ("function ", "kw"), (fn, "fn"), ("(", "brGold"), (")", "brGold"), (": ", "punct"), (hasil, "teal"), (" ", "white"), ("{", "brViolet")]
    if lang == "JS":
        return [("function ", "kw"), (fn, "fn"), ("(", "brGold"), (")", "brGold"), (" ", "white"), ("{", "brViolet")]
    if lang == "GO":
        return [("func ", "kw"), (fn, "fn"), ("(", "brGold"), (")", "brGold"), (" ", "white"), (hasil, "teal"), (" ", "white"), ("{", "brViolet")]
    return [("def ", "kw"), (fn, "fn"), ("(", "brGold"), (")", "brGold"), (" -> ", "punct"), (hasil, "teal"), (":", "punct")]


def tokenize(code):
    """Pecah satu baris kode jadi [(teks, kelas_warna, indeks_awal)]."""
    toks, i, depth, n = [], 0, 0, len(code)
    while i < n:
        c = code[i]
        if c == " ":
            j = i
            while j < n and code[j] == " ":
                j += 1
            toks.append((code[i:j], "white", i)); i = j; continue
        if c == '"':
            j = code.find('"', i + 1)
            j = n - 1 if j < 0 else j
            toks.append((code[i:j + 1], "strGreen", i)); i = j + 1; continue
        if c == "(":
            toks.append((c, BR[depth % 3], i)); depth += 1; i += 1; continue
        if c == ")":
            depth = max(0, depth - 1)
            toks.append((c, BR[depth % 3], i)); i += 1; continue
        if c in "{}":
            toks.append((c, "brViolet", i)); i += 1; continue
        if re.match(r"\w", c):
            j = i
            while j < n and re.match(r"\w", code[j]):
                j += 1
            word = code[i:j]
            prev = next((code[k] for k in range(i - 1, -1, -1) if code[k] != " "), "")
            nxt = next((code[k] for k in range(j, n) if code[k] != " "), "")
            if word.lower() in KW:
                cls = "kw"
            elif prev == ".":
                cls = "fn" if nxt == "(" else "teal"
            elif depth > 0:
                cls = ARG[sum(map(ord, word)) % len(ARG)]
            elif nxt == "(":
                cls = "fn"
            else:
                cls = "obj" if (prev in ("", ";", "}") or nxt == ".") else "white"
            toks.append((word, cls, i)); i = j; continue
        toks.append((c, "punct", i)); i += 1
    return toks


def distribute(tokens, t0, t1, snap_index=None):
    """tokens = [(teks, kelas, awal)]. Bagi waktu ketik per huruf. Kembalikan daftar dict token engine."""
    total = max(1, sum(len(t[0]) for t in tokens))
    out, cum = [], 0
    for k, (text, cls, start) in enumerate(tokens):
        a = t0 + (t1 - t0) * cum / total
        cum += len(text)
        b = t0 + (t1 - t0) * cum / total
        b = max(b, a + 0.012)
        d = {"text": text, "color": cls, "t0": round(a, 3), "t1": round(b, 3), "_start": start}
        out.append(d)
    return out


def esc_text(s, n):
    s = str(s)
    return s if len(s) <= n else s[: n - 1] + "…"


def main():
    lyrics = json.loads((ROOT / "src/data/lyrics.json").read_text(encoding="utf-8"))
    timing = json.loads((ROOT / "src/data/timing.json").read_text(encoding="utf-8"))
    rows = lyrics["baris"]
    spans = timing["baris"]
    duration = float(timing["duration"])
    penutup = float(timing["penutup"])
    lang_key = str(lyrics.get("kode_bahasa", "RS")).upper()
    lang = LANGS.get(lang_key, LANGS["RS"])
    gaya = lyrics.get("gaya", {}) or {}
    bold = clamp(float(gaya.get("kamera_berani", 1.0)), 0.6, 1.8)
    pull = clamp(float(gaya.get("jarak", 1.0)), 0.7, 1.5)
    ending_dark = lyrics.get("akhir") == "gelap"

    env_path = ROOT / "assets/edit_envelopes.json"
    bpm, phase = 120.0, 0.0
    if env_path.exists():
        try:
            e = json.loads(env_path.read_text())
            bpm, phase = float(e.get("bpm", 120)), float(e.get("beatPhase", 0))
        except Exception:
            pass

    brand = str(lyrics.get("merek") or lyrics.get("judul", "lyric")).replace("-", " ").replace("_", " ").upper()[:18]
    slug = re.sub(r"[^a-z0-9]+", "_", str(lyrics.get("judul", "lyric")).lower()).strip("_") or "lyric"
    file_name = lyrics["file"]
    brand_tab = (lyrics.get("file_lain") or [f"{slug}.{lang['ext']}"])[0]
    fn_name, hasil = lyrics["fn"], lyrics["hasil"]

    # ---------- baris kode + waktu ----------
    lines, events = [], []  # events: dict(kind, t, ...)
    first_start = spans[0]["start"]
    head_end = clamp(first_start - 0.12, 0.30, 0.70)
    head_toks = [(t, c, 0) for t, c in header_tokens(lang_key, fn_name, hasil)]
    htoks = distribute(head_toks, 0.10, head_end)
    lines.append({"num": "01", "indent": 0, "tokens": htoks, "_start": 0.10})

    row_no = 1
    shots_meta = []  # (start, end, kind, line_index_in_lines)
    last_error_t = None
    warn_times, err_times = [], []
    n = len(rows)
    for i, b in enumerate(rows):
        s, e = spans[i]["start"], spans[i]["end"]
        nxt = spans[i + 1]["start"] if i + 1 < n else penutup
        if i > 0 and s - spans[i - 1]["end"] > 1.6:  # jeda bait -> baris kosong
            row_no += 1
            lines.append({"num": f"{row_no:02d}", "indent": 0, "blank": True, "tokens": []})
        row_no += 1
        code = b["kode"].strip()
        level = int(b.get("indent", 1))
        indent_cols = 2 * level if level else 2
        toks = tokenize(code)
        nch = max(1, len(code))
        typ = max(0.25, min(0.82 * (e - s), 0.14 * nch))
        typ = max(0.2, min(typ, nxt - s - 0.04))

        line = {"num": f"{row_no:02d}", "indent": indent_cols, "reflection": True, "cursorColor": "#61afef"}
        info = {"i": i, "s": s, "e": e, "zoom": b.get("zoom"), "galat": bool(b.get("galat")),
                "popup": bool(b.get("popup")), "miring": b.get("miring"), "indent": level}
        tk_out = None
        popup = b.get("popup")
        if popup:
            # token sasaran: bagian kata yang dipilih popup (bawaan: kata terakhir)
            want = popup.get("token") or (re.findall(r"\w+", code) or [code])[-1]
            pos = code.rfind(want)
            tidx = next((k for k, t in enumerate(toks) if t[2] <= pos < t[2] + len(t[0])), len(toks) - 1)
            pre, tgt, suf = toks[:tidx], [toks[tidx]], toks[tidx + 1:]
            avail = max(0.9, nxt - s - 0.05)
            fixed = 0.04 + 0.26 + 0.18 + 0.30
            scale = min(1.0, avail / (fixed + 0.5)) if avail < fixed + 0.5 else 1.0
            open_gap, sel, acc, tgt_d = 0.04 * scale, 0.26 * scale, 0.18 * scale, 0.30 * scale
            rem = max(0.3, avail - (open_gap + sel + acc + tgt_d))
            pc = sum(len(t[0]) for t in pre)
            sc = sum(len(t[0]) for t in suf)
            share = rem * (pc + sc) / max(1, nch) if (pc + sc) else 0.0
            pre_d = share * pc / max(1, pc + sc)
            suf_d = share - pre_d
            t_open = s + max(pre_d, 0.05) + open_gap
            t_sel, t_acc = t_open + sel, t_open + sel + acc
            parts = []
            if pre:
                parts += distribute(pre, s, s + max(pre_d, 0.05))
            tg = distribute(tgt, t_acc, t_acc + tgt_d)
            tg[0]["snapIn"] = True
            tg[0]["hero"] = 1.1
            parts += tg
            if suf:
                parts += distribute(suf, t_acc + tgt_d, t_acc + tgt_d + max(suf_d, 0.08))
            tk_out = parts
            items = list(popup["pilihan"])
            chosen = items.pop(popup.get("pilih", 0))
            items.insert(0, chosen)
            ac_items = []
            for k, it in enumerate(items[:3]):
                info_t = it.get("info", "")
                col = "#e5c07b" if k == 0 else ("#ff5370" if "deprecated" in info_t else "#61afef")
                ac_items.append({"kind": "m" if k == 0 else "f", "label": it["teks"], "sig": esc_text(info_t, 20) or "()", "color": col})
            line["autocomplete"] = {"tOpen": round(t_open, 3), "tSelect": round(t_sel, 3), "tAccept": round(t_acc, 3),
                                    "anchorChar": int(min(24, pc)), "items": ac_items}
            info["e"] = max(e, t_acc + tgt_d)
        else:
            tk_out = distribute(toks, s, s + typ)

        # penekanan kata (hero)
        words = [t for t in tk_out if re.match(r"\w", t["text"][:1] or " ") and t["color"] not in ("kw",)]
        if b.get("zoom") and words:
            words[-1]["hero"] = 1.3
        if b.get("galat"):
            gt = b["galat"]["token"]
            k0 = code.find(gt)
            for t in tk_out:
                if t["_start"] <= k0 < t["_start"] + len(t["text"]):
                    t["hero"] = max(t.get("hero", 0), 1.0)
        if i == n - 1 and words:
            words[-1]["hero"] = max(words[-1].get("hero", 0), 1.2)

        # galat -> squiggle (+ badge bila ada pesan)
        if b.get("galat"):
            gt = b["galat"]["token"]
            k0 = code.find(gt)
            end_char = k0 + len(gt)
            t_end = s + typ
            for t in tk_out:
                if t["_start"] + len(t["text"]) >= end_char:
                    t_end = t["t1"]
                    break
            line["cursorColor"] = "#ff5370"
            line["squiggle"] = {"tStart": round(t_end, 3), "startChar": k0, "endChar": end_char, "color": "#ff5370"}
            err_times.append(round(t_end, 3))
            info["err_t"] = t_end
            if b["galat"].get("pesan") and not b.get("peringatan"):
                line["badge"] = {"tStart": round(t_end + 0.12, 3), "text": esc_text(b["galat"]["pesan"], 26), "color": "#ff5370"}
        if b.get("peringatan"):
            t_w = tk_out[-1]["t1"] + 0.10
            line["badge"] = {"tStart": round(t_w, 3), "text": esc_text(b["peringatan"], 26), "color": "#e5c07b"}
            warn_times.append((round(t_w, 3), esc_text(re.sub(r"^warning:\s*", "", b["peringatan"]), 34)))

        for t in tk_out:
            t.pop("_start", None)
        line["tokens"] = tk_out
        line["_i"] = i
        lines.append(line)
        shots_meta.append(info)

    # baris penutup
    row_no += 1
    if lang["close"]:
        lines.append({"num": f"{row_no:02d}", "indent": 0,
                      "tokens": [{"text": "}", "color": "brViolet", "t0": round(penutup, 3), "t1": round(penutup + 0.25, 3)}]})

    # ---------- kamera ----------
    d_read = lerp(320, 238, clamp((bold - 1) / 0.7, 0, 1) if bold > 1 else 0) * pull
    amp = lerp(0.34, 0.50, clamp((bold - 1) / 0.7, 0, 1)) if bold > 1 else lerp(0.26, 0.34, clamp((bold - 0.6) / 0.4, 0, 1))
    shots = []

    def shot(t, dist, yaw, pitch, roll, fov, track, px, py, curve, keep=False):
        shots.append(dict(t=round(t, 3), dist=round(dist), yaw=round(yaw, 3), pitch=round(pitch, 3), roll=round(roll, 3),
                          fov=round(fov, 1), trackX=round(track, 2), panBiasX=px, panBiasY=py, curve=curve, _keep=keep))

    shot(0.0, 790 * min(pull, 1.2), 0.52, -0.22, 0.14, 46, 0.25, -24, 22, "snapOut", True)
    side = -1
    mid_i = None
    if duration > 22 and n >= 6:
        target = duration * 0.5
        mid_i = min(range(1, n - 1), key=lambda k: abs(spans[k]["start"] - target))
    flyover_t = None
    for k, m in enumerate(shots_meta):
        s = m["s"]
        gap = s - spans[k - 1]["end"] if k else 9.0
        new_phrase = k == 0 or gap > 0.7 or m["indent"] == 0
        side = -side
        if m["miring"] == "kiri":
            yaw_s = -amp
        elif m["miring"] == "kanan":
            yaw_s = amp
        elif m["miring"] == "datar":
            yaw_s = 0.06
        else:
            yaw_s = side * amp
        pitch = -0.10 * side * 0.8
        roll = clamp(yaw_s * 0.30, -0.15, 0.15)
        t = max(0.45, s - 0.12)
        if k == mid_i and not m["zoom"] and not m["galat"] and not m["popup"]:
            tw = max(0.45, s - 0.75)
            shot(tw, 640 * pull, 0.25, 0.26, 0.05, 44, 0.40, 0, 0, "snapOut", True)
            flyover_t = tw
        if m["zoom"] or m["galat"]:
            shot(t, 345 * pull, yaw_s, pitch, roll, 35, 0.90, -6 if yaw_s > 0 else 6, 0, "zolly", True)
            t2 = max(t + 0.40, s + (m["e"] - s) * 0.75)
            shot(t2, 226 * min(pull, 1.1), yaw_s * 0.8, 0.10, -roll, 49, 0.96, 10, 0, "float")
        elif m["popup"]:
            shot(t, 420 * pull, yaw_s * 0.8, pitch, roll, 40, 0.90, 0, 0, "whip" if new_phrase else "float", True)
        else:
            shot(t, d_read, yaw_s, pitch, roll, 38, 0.92, 10 * side, 0, "whip" if new_phrase else "float")

    t_out = min(penutup + 0.10, duration - 0.45)
    shot(t_out, 820, -0.30, 0.22, -0.09, 46, 0.25, -8, -12, "float", True)
    shot(duration, 840, -0.34, 0.24, -0.10, 46, 0.25, -8, -12, "float", True)

    shots.sort(key=lambda x: x["t"])
    clean = []
    for sh in shots:
        if clean and sh["t"] - clean[-1]["t"] < 0.30:
            if sh["_keep"] and not clean[-1]["_keep"]:
                clean[-1] = sh
            elif sh["_keep"] and clean[-1]["_keep"] and sh["t"] > clean[-1]["t"]:
                sh["t"] = round(clean[-1]["t"] + 0.30, 3); clean.append(sh)
            continue
        clean.append(sh)
    # tidak ada celah > 2.2 detik tanpa gerak
    filled = []
    for sh in clean:
        if filled and sh["t"] - filled[-1]["t"] > 2.2:
            p = filled[-1]
            mid = dict(p); mid["t"] = round((p["t"] + sh["t"]) / 2, 3); mid["yaw"] = round(-p["yaw"] * 0.8, 3)
            mid["roll"] = round(-p["roll"] * 0.8, 3); mid["curve"] = "float"; mid["_keep"] = False
            filled.append(mid)
        filled.append(sh)
    for sh in filled:
        sh.pop("_keep", None)
    clean = filled
    # jaga monoton naik
    for k in range(1, len(clean)):
        if clean[k]["t"] <= clean[k - 1]["t"]:
            clean[k]["t"] = round(clean[k - 1]["t"] + 0.05, 3)

    # ---------- impact, glitch, rack focus ----------
    impacts = [{"t": 0.25, "s": 0.85}]
    for m in shots_meta:
        if m["zoom"]:
            impacts.append({"t": round(m["s"], 3), "s": 1.2})
        if m["galat"]:
            impacts.append({"t": round(m["err_t"], 3), "s": 1.15})
    impacts.append({"t": round(penutup, 3), "s": 1.25})
    impacts.sort(key=lambda x: x["t"])
    dedup = []
    for im in impacts:
        if dedup and im["t"] - dedup[-1]["t"] < 0.4:
            continue
        dedup.append(im)
    glitches = [{"t0": round(t - 0.02, 3), "t1": round(t + 0.20, 3), "strength": 0.9} for t in err_times]
    racks = [{"t0": 0.0, "t1": 0.48, "shift": 56.0, "mode": "intro"}]
    if flyover_t is not None:
        racks.append({"t0": round(flyover_t, 3), "t1": round(flyover_t + 0.8, 3), "shift": 70.0})
    racks.append({"t0": round(max(0.5, duration - 1.4), 3), "t1": round(duration, 3), "shift": 68.0, "mode": "outro"})

    # ---------- explorer & terminal ----------
    ext = lang["ext"]
    explorer = [
        {"indent": 1, "icon": "▾", "iconCol": "#9ca3af", "name": "src", "col": "#cbd5e1"},
        {"indent": 2, "icon": lang["icon"], "iconCol": lang["col"], "name": file_name, "col": "#f0f6fc", "active": True, "git": "M"},
        {"indent": 2, "icon": lang["icon"], "iconCol": "#56b6c2", "name": brand_tab, "col": "#9ca3af"},
    ]
    for extra in (lyrics.get("file_lain") or [])[1:3]:
        explorer.append({"indent": 2, "icon": lang["icon"], "iconCol": lang["col"], "name": extra, "col": "#8b949e"})
    explorer += [
        {"indent": 1, "icon": "{}", "iconCol": "#e5c07b", "name": lang["pkg"], "col": "#8b949e"},
        {"indent": 1, "icon": "M↓", "iconCol": "#61afef", "name": "README.md", "col": "#8b949e"},
    ]
    clear_at = 9999 if ending_dark else round(penutup + 0.15, 3)
    author_l = brand.lower().replace(" ", "_")
    logs = [{"t0": 0.15, "t1": 0.55, "prefix": f"{author_l}@dev ", "pCol": "#98c379",
             "text": esc_text(f"~/{author_l} (main*) $ run {fn_name}", 46), "col": "#d1d5db"}]
    if warn_times:
        logs.append({"t0": warn_times[0][0], "t1": warn_times[0][0] + 0.5, "prefix": "warn ", "pCol": "#e5c07b",
                     "text": warn_times[0][1], "col": "#9ca3af"})
    if err_times:
        logs.append({"t0": err_times[0], "t1": err_times[0] + 0.5, "prefix": "error ", "pCol": "#ff5370",
                     "text": "unresolved line, see editor", "col": "#e06c75"})
    if not ending_dark:
        logs.append({"t0": round(penutup + 0.1, 3), "t1": round(penutup + 0.7, 3), "prefix": "✓ ", "pCol": "#98c379",
                     "text": esc_text(f"compiled · {brand.lower()} · 0 errors", 40), "col": "#98c379"})

    meta = {
        "title": file_name, "artist": str(lyrics.get("artis", "")), "author": brand, "brandTab": brand_tab,
        "fnName": fn_name, "fileIcon": lang["icon"], "langLabel": lang["label"], "tabIconCol": lang["col"],
        "tab2IconCol": "#9d174d", "accentCol": "#61afef",
        "width": W, "height": H, "fps": FPS, "duration": round(duration, 3), "totalFrames": int(round(duration * FPS)),
        "bpm": bpm, "beatPhase": phase, "seed": 1975 + n,
        "camBold": bold, "blurAmount": float(gaya.get("blur", 1.4)), "monitorFx": float(gaya.get("monitor", 1.0)),
        "darkFx": 1.0 if ending_dark else float(gaya.get("gelap", 0.0)), "darkDesat": 0.0,
        "errorTimes": err_times, "clearErrorAt": clear_at, "gitBumpAt": 9999,
        "highlightWord": str((gaya.get("sorot") or {}).get("kata", "")),
        "highlightAt": float((gaya.get("sorot") or {}).get("t", 9999)),
        "scrollKeepRow": 4, "moodShift": [9998, 9999], "flareWindow": [9996, 9997, 9998, 9999],
    }

    for ln in lines:
        ln.pop("_start", None); ln.pop("_i", None)

    js = []
    js.append("// DIBUAT OTOMATIS oleh scripts/build_choreo.py dari src/data/lyrics.json. Jangan diedit tangan.")
    js.append(f"export const META = {json.dumps(meta, ensure_ascii=False, indent=2)};")
    js.append(f"export const PALETTE = {json.dumps(PALETTE, indent=2)};")
    js.append(f"export const EXPLORER_FILES = {json.dumps(explorer, ensure_ascii=False, indent=2)};")
    js.append(f"export const TERMINAL_LOGS = {json.dumps(logs, ensure_ascii=False, indent=2)};")
    js.append(f"export const IMPACT_TIMES = {json.dumps(dedup)};")
    js.append(f"export const ERROR_GLITCH_WINDOWS = {json.dumps(glitches)};")
    js.append(f"export const RACK_FOCUS_WINDOWS = {json.dumps(racks)};")
    js.append(f"export const LINES = {json.dumps(lines, ensure_ascii=False, indent=1)};")
    js.append(f"export const CAMERA_SHOTS = {json.dumps(clean, indent=1)};")
    (ROOT / "choreography.js").write_text("\n".join(js) + "\n", encoding="utf-8")

    # ---------- rencana render ----------
    total = meta["totalFrames"]
    chunk_s = float((lyrics.get("render") or {}).get("detik_per_potongan", 5))
    chunk_frames = max(60, int(round(chunk_s * FPS)))
    chunks = min(64, max(1, math.ceil(total / chunk_frames)))
    chunk_frames = math.ceil(total / chunks)
    stills = sorted({round(min(duration - 0.05, m["s"] + 0.6 * (m["e"] - m["s"]) + 0.4), 2) for m in shots_meta})
    pick = [stills[int(k * (len(stills) - 1) / 5)] for k in range(6)] if len(stills) > 6 else stills
    pick = [0.9] + pick + [round(duration - 0.3, 2)]
    plan = {"fps": FPS, "width": W, "height": H, "duration": meta["duration"], "totalFrames": total,
            "chunks": chunks, "chunkFrames": chunk_frames, "stills": pick}
    (ROOT / "plan.json").write_text(json.dumps(plan, indent=1), encoding="utf-8")
    (ROOT / "matrix.json").write_text(json.dumps({"chunk": list(range(chunks))}), encoding="utf-8")
    print(f"choreography.js: {len(lines)} baris editor, {len(clean)} keyframe kamera, {total} frame, {chunks} potongan x {chunk_frames} frame")


if __name__ == "__main__":
    sys.exit(main())
