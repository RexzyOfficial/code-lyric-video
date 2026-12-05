#!/data/data/com.termux/files/usr/bin/bash
# Pakai: bash push.sh /path/ke/lagu.mp3
set -euo pipefail
REPO="${REPO:-code-lyric-video}"
VISIBILITY="${VISIBILITY:-public}"

SONG="${1:-}"
[ -f "$SONG" ] || { echo "File lagu tidak ditemukan: '$SONG'"; echo "Contoh: bash push.sh ~/storage/downloads/lagu.mp3"; exit 1; }
SONG="$(cd "$(dirname "$SONG")" && pwd)/$(basename "$SONG")"
EXT="$(echo "${SONG##*.}" | tr 'A-Z' 'a-z')"
case "$EXT" in mp3|m4a|wav|aac|ogg|flac) ;; *) echo "Format lagu harus mp3, m4a, wav, aac, ogg, atau flac"; exit 1;; esac
gh auth status >/dev/null 2>&1 || { echo "Belum login. Jalankan: gh auth login -h github.com -p https -s workflow -w"; exit 1; }
gh auth setup-git
USER_GH="${USER_GH:-$(gh api user -q .login)}"

SRC="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

gh repo view "$USER_GH/$REPO" >/dev/null 2>&1 || gh repo create "$USER_GH/$REPO" "--$VISIBILITY"
git clone "https://github.com/$USER_GH/$REPO.git" "$WORK/repo"
cd "$WORK/repo"
git checkout -B main
# Repo dipakai ulang: isi video lama diganti dengan project baru.
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$SRC"/. .
rm -rf node_modules out
rm -f public/music.* public/clip.mp3 public/work.mp3
cp "$SONG" "public/music.$EXT"
git config user.name "$USER_GH"
git config user.email "$USER_GH@users.noreply.github.com"
git add -A
git commit --allow-empty -m "video: $(date +%Y-%m-%d_%H%M%S)"
git push -u origin main

echo
echo "Terkirim. Render jalan di: https://github.com/$USER_GH/$REPO/actions"
echo "Pantau   : gh run watch -R $USER_GH/$REPO"
echo "Download : gh run download -R $USER_GH/$REPO -n video -D ~/storage/downloads/video-$(date +%H%M%S)"
