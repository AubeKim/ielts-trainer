"""Optional, explicit downloads for local audio engineering. Never used by the app."""

import argparse
import hashlib
import subprocess
import tempfile
from pathlib import Path

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
WHISPER = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/"
MODELS = {
    "voice": [
        (
            "kokoro-v1.0.onnx",
            RELEASE,
            "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a",
        ),
        (
            "voices-v1.0.bin",
            RELEASE,
            "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
        ),
    ],
    "verify": [
        (
            "ggml-base.en.bin",
            WHISPER,
            "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002",
        )
    ],
}


def digest(path):
    with open(path, "rb") as fd:
        return hashlib.file_digest(fd, "sha256").hexdigest()


def acquire(dest, kind):
    dest.mkdir(parents=True, exist_ok=True)
    for name, prefix, expected in MODELS[kind]:
        path = dest / name
        if not path.exists():
            with tempfile.TemporaryDirectory(dir=dest) as d:
                tmp = Path(d) / name
                subprocess.run(
                    [
                        "curl",
                        "-fSL",
                        "--proto",
                        "=https",
                        "--proto-redir",
                        "=https",
                        "--retry",
                        "3",
                        "--max-time",
                        "900",
                        "-o",
                        str(tmp),
                        prefix + name,
                    ],
                    check=True,
                )
                if digest(tmp) != expected:
                    raise RuntimeError("Download checksum did not match for " + name)
                if path.exists():
                    raise FileExistsError(path)
                tmp.rename(path)
        if digest(path) != expected:
            raise RuntimeError(
                "File exists with a different checksum. Choose another cache directory: "
                + str(path)
            )
        print(f"{name} SHA-256 verified.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("purpose", nargs="+", choices=["voice", "verify"])
    opt = p.parse_args()
    for purpose in opt.purpose:
        acquire(opt.cache, purpose)
