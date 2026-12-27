#!/bin/bash
# AKM KI-Clips: richtet die lokale KI-Engine ein (ComfyUI + Wan 2.1 Text-zu-Video 1,3B).
# Gedacht für Macs mit Apple Silicon (M1–M4), läuft dort über Metal auf den Grafikkernen.
# Alles landet in einem Ordner (Standard: ~/AKM-KI). Zum Entfernen einfach diesen Ordner löschen.
# Mehrfach ausführen ist ok: Fertige Schritte werden übersprungen, abgebrochene Downloads fortgesetzt.
set -euo pipefail

BASE="${AKM_KI_DIR:-$HOME/AKM-KI}"
COMFY_TAG="v0.47.3"
PYVER="3.12"
HF="https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files"
# Ziel-Ordner | Dateiname | Größe in Bytes (zur Kontrolle) | Pfad bei Hugging Face
MODELS=(
  "diffusion_models|wan2.1_t2v_1.3B_fp16.safetensors|2838303560|diffusion_models/wan2.1_t2v_1.3B_fp16.safetensors"
  "text_encoders|umt5_xxl_int8_convrot.safetensors|5690749617|text_encoders/umt5_xxl_int8_convrot.safetensors"
  "vae|wan_2.1_vae.safetensors|253815318|vae/wan_2.1_vae.safetensors"
)

say() { echo "AKM› $*"; }
step() { echo; echo "AKM› ── $* ──"; }
fail() { echo "AKM› FEHLER: $*" >&2; exit 1; }

step "Prüfe den Rechner"
OS="$(uname -s)"; ARCH="$(uname -m)"
if [ "$OS" = "Darwin" ]; then
  [ "$ARCH" = "arm64" ] || fail "Dieser Mac hat keinen Apple-Silicon-Chip (M1–M4). Die KI-Engine braucht die Apple-Grafik."
  RAM_GB=$(( $(sysctl -n hw.memsize) / 1073741824 ))
elif [ "${AKM_KI_ALLOW_ANY:-0}" = "1" ]; then
  RAM_GB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1048576 ))
else
  fail "Diese Einrichtung ist für Macs mit Apple Silicon gedacht."
fi
say "System: $OS $ARCH, Arbeitsspeicher: ${RAM_GB} GB"
[ "$RAM_GB" -ge 15 ] || say "Hinweis: Unter 16 GB wird es eng. Bitte nur kurze Clips in Entwurfsqualität erzeugen."
mkdir -p "$BASE"
FREE_GB=$(( $(df -Pk "$BASE" | awk 'NR==2 {print $4}') / 1048576 ))
say "Freier Speicherplatz: ${FREE_GB} GB (benötigt: ca. 13 GB)"
[ "$FREE_GB" -ge 13 ] || [ -f "$BASE/.models-ok" ] || fail "Zu wenig freier Speicherplatz. Bitte mindestens 13 GB freimachen."
command -v curl >/dev/null || fail "curl fehlt."
command -v tar >/dev/null || fail "tar fehlt."

step "1/4 · Python-Werkzeug (uv)"
UV="$BASE/bin/uv"
if [ ! -x "$UV" ]; then
  mkdir -p "$BASE/bin"
  case "$OS-$ARCH" in
    Darwin-arm64) UVT="aarch64-apple-darwin" ;;
    Linux-x86_64) UVT="x86_64-unknown-linux-gnu" ;;
    Linux-aarch64) UVT="aarch64-unknown-linux-gnu" ;;
    *) fail "Kein uv für $OS $ARCH." ;;
  esac
  # Direkt von der offiziellen GitHub-Release-Seite, ohne fremdes Installationsskript.
  curl -fsSL --retry 5 "https://github.com/astral-sh/uv/releases/latest/download/uv-$UVT.tar.gz" \
    | tar -xz -C "$BASE/bin" --strip-components 1 || fail "uv konnte nicht geladen werden. Bitte Internetverbindung prüfen."
fi
[ -x "$UV" ] || fail "uv konnte nicht installiert werden."
say "uv bereit: $("$UV" --version)"

step "2/4 · ComfyUI $COMFY_TAG (KI-Engine)"
if [ ! -f "$BASE/ComfyUI/.akm-$COMFY_TAG" ]; then
  rm -rf "$BASE/ComfyUI.neu"; mkdir -p "$BASE/ComfyUI.neu"
  curl -fsSL --retry 5 "https://github.com/comfyanonymous/ComfyUI/archive/refs/tags/$COMFY_TAG.tar.gz" \
    | tar -xz -C "$BASE/ComfyUI.neu" --strip-components 1 || fail "ComfyUI konnte nicht geladen werden. Bitte Internetverbindung prüfen."
  rm -rf "$BASE/ComfyUI"; mv "$BASE/ComfyUI.neu" "$BASE/ComfyUI"
  touch "$BASE/ComfyUI/.akm-$COMFY_TAG"
fi
say "ComfyUI bereit."

step "3/4 · Python-Umgebung mit PyTorch (Metal)"
export UV_PYTHON_INSTALL_DIR="$BASE/python"
export UV_CACHE_DIR="$BASE/.uv-cache"
if [ ! -x "$BASE/venv/bin/python" ]; then
  "$UV" venv --python "$PYVER" "$BASE/venv"
fi
PY="$BASE/venv/bin/python"
"$UV" pip install --python "$PY" torch torchvision torchaudio
"$UV" pip install --python "$PY" -r "$BASE/ComfyUI/requirements.txt"
"$PY" - <<'EOF'
import torch
mps = getattr(torch.backends, "mps", None)
ok = bool(mps and mps.is_available())
print("AKM› PyTorch", torch.__version__, "· Metal (Apple-Grafik):", "aktiv" if ok else "nicht verfügbar")
EOF
rm -rf "$BASE/.uv-cache"

step "4/4 · Modell Wan 2.1 (ca. 8,8 GB Download)"
mkdir -p "$BASE/data/models"
for entry in "${MODELS[@]}"; do
  IFS='|' read -r dir name size path <<<"$entry"
  dest="$BASE/data/models/$dir/$name"; mkdir -p "$BASE/data/models/$dir"
  if [ -f "$dest" ]; then say "$name ist schon da."; continue; fi
  say "Lade $name …"
  curl -fL --retry 10 --retry-delay 5 -C - --progress-bar -o "$dest.part" "$HF/$path"
  have=$(wc -c <"$dest.part" | tr -d ' ')
  # Grobe Kontrolle: Die Datei muss mindestens 98 % der erwarteten Größe haben.
  [ "$have" -ge $(( size / 100 * 98 )) ] || fail "$name ist unvollständig ($have Bytes). Bitte Einrichtung erneut starten, der Download wird fortgesetzt."
  mv "$dest.part" "$dest"
done
touch "$BASE/.models-ok"

echo "$COMFY_TAG" > "$BASE/.ready"
step "Fertig"
say "Die KI-Engine ist eingerichtet: $BASE"
say "Speicher freigeben: In AKM Studio auf „Engine beenden“ klicken. Komplett entfernen: Ordner $BASE löschen."
