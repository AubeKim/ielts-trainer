#!/usr/bin/env bash
# Content authoring, OCR cache replay and optional synthesis. App runtime needs no Python.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
envdir=../../work/venv
mkdir -p ../../work
if ! test -x "$envdir/bin/python"; then
 if command -v uv >/dev/null; then
  uv venv --python "$(command -v python3)" "$envdir"
 else
  python3 -m venv "$envdir"
 fi
fi
py="$envdir/bin/python"
opts=(-r scripts/python-requirements.txt -r scripts/sound/requirements.txt)
if "$py" -c 'import sys,platform; sys.exit(0 if sys.platform=="linux" and platform.machine()=="x86_64" and sys.version_info[:2]==(3,12) else 1)'; then
 opts=(-r scripts/cloud/requirements-linux-py312.lock)
fi
if command -v uv >/dev/null; then
 uv pip install --python "$py" "${opts[@]}"
 uv pip check --python "$py"
else
 "$py" -m pip install "${opts[@]}"
 "$py" -m pip check
fi
"$py" - <<'PY'
import pymupdf, PIL, numpy, imageio_ffmpeg, onnxruntime, kokoro_onnx, num2words, pywhispercpp
print("PyMuPDF", pymupdf.__version__, "Pillow", PIL.__version__, "NumPy", numpy.__version__, "FFmpeg", imageio_ffmpeg.get_ffmpeg_version(), "ONNX", onnxruntime.__version__)
assert num2words.num2words(42)=="forty-two"
PY
