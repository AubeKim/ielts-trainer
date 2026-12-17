"""Verify an IELTS personal recovery archive and optionally recover a fresh Git workspace.
Use Python 3.11 or later. No network, destructive updates, or credentials required.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import zipfile
from pathlib import Path, PurePosixPath

BASE = "IELTS-Backup/"
META = BASE + "MANIFEST.json"
GIT = "backups/IELTS-Cloud.bundle"
PROJECT = "outputs/IELTS-Trainer/"
MEDIA = "outputs/精听朗读/剑桥18-21-原文合成朗读-仅供练习.zip"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with open(path, "rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def safe(name):
    parts = PurePosixPath(name).parts
    check(parts and name == "/".join(parts) and not name.startswith("/"), name)
    check(all(p not in ("..", ".") and p.casefold() != ".git" and ":" not in p and
              p.rstrip(" .") == p and "\\" not in p for p in parts), name)
    check(not any(ord(c) < 32 for c in name), "Unexpected control character in filename")
    return name


def verified(z, prefix=BASE):
    manifest = prefix + "MANIFEST.json"
    files = z.infolist()
    check(len(files) <= 5000 and sum(f.file_size for f in files) < 3 * 1024**3, "Archive size")
    check(len({safe(f.filename).casefold() for f in files}) == len(files), "Duplicate paths")
    check(all(f.filename.startswith(prefix) and stat.S_ISREG(f.external_attr >> 16)
              for f in files), "Expected regular files only")
    check(z.getinfo(manifest).file_size < 2_000_000, "Manifest too large")
    meta = json.loads(z.read(manifest))
    check(meta["format"] == 1 and set(z.namelist()) == {manifest, *[prefix + p for p in meta["files"]]},
          "Unexpected or missing files")
    check(re.fullmatch("[0-9a-f]{40}", meta["commit"]) and re.fullmatch("[0-9a-f]{40}", meta["tree"]),
          "Invalid Git identifiers")
    for name, digest in meta["files"].items():
        with z.open(prefix + safe(name)) as src:
            check(hashlib.file_digest(src, "sha256").hexdigest() == digest, "Checksum mismatch " + name)
    print("校验通过", len(meta["files"]), "个文件", meta["commit"], flush=True)
    return meta


def copy_item(z, name, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    with z.open(name) as src, open(dest, "xb") as out:
        shutil.copyfileobj(src, out, 1024 * 1024)
    if z.getinfo(name).external_attr >> 16 & 0o111:
        dest.chmod(0o700)


def run_git(root, *args):
    return subprocess.check_output(["git", "-c", "protocol.allow=never", "-c", "protocol.file.allow=always",
                                    "-c", "core.hooksPath=" + os.devnull, "-c", "core.autocrlf=false", *args], cwd=root,
                                   text=True).strip()


def restore(z, meta, dest):
    check(not dest.exists() and not dest.is_symlink(), "请选择一个尚不存在的新目录")
    check(shutil.which("git"), "完整恢复需要 Git")
    dest.mkdir(parents=True, mode=0o700, exist_ok=False)
    copy_item(z, BASE + GIT, dest / GIT)
    project = dest / PROJECT
    project.parent.mkdir()
    run_git(dest, "clone", "--quiet", "--branch", "main", str(dest / GIT), str(project))
    check(run_git(project, "rev-parse", "HEAD") == meta["commit"] and
          run_git(project, "rev-parse", "HEAD^{tree}") == meta["tree"], "Git tree mismatch")
    run_git(project, "bundle", "verify", str(dest / GIT))
    run_git(project, "fsck", "--full", "--no-dangling")
    for name, code in meta["files"].items():
        f = dest / name
        if name.startswith(PROJECT) and not name.startswith(PROJECT + "dist/"):
            check(f.is_file() and not f.is_symlink() and sha(f) == code, "Git file mismatch " + name)
        elif name != GIT:
            copy_item(z, BASE + name, f)
    for day in range(1, 43):
        f = f"{day:02d}.mp3"
        shutil.copyfile(project / "public/daily" / f, dest / "work/daily/audio" / f)
    with zipfile.ZipFile(dest / MEDIA) as audio:
        for book in range(18, 22):
            for test in range(1, 5):
                for part in range(1, 5):
                    item = f"C{book}-T{test}/n{part}.mp3"
                    f = dest / "work/narrate" / item
                    check(audio.getinfo("audio/" + item).file_size < 32 * 1024**2, item)
                    copy_item(audio, "audio/" + item, f)
                    check(json.loads(f.with_suffix(".json").read_bytes())["hash"] == sha(f), item)
    check(not run_git(project, "status", "--porcelain"), "Restored source differs from Git")
    print("恢复完成", project)
    print("可在该目录执行 node scripts/serve.mjs --local-only")
    print("Git 的 origin 指向本地 bundle。本工具不会连接或改写远端仓库。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="IELTS-Private-Backup.zip")
    parser.add_argument("--sha256", help="交付清单中的 SHA-256")
    parser.add_argument("--to", type=Path, help="指定尚不存在的目录执行恢复。不指定则只读校验")
    parser.add_argument("--models", type=Path, help="可选的 IELTS-Local-Models.zip")
    opt = parser.parse_args()
    if opt.sha256:
        check(sha(opt.archive) == opt.sha256.lower(), "备份外部摘要不符")
    with zipfile.ZipFile(opt.archive) as z:
        meta = verified(z)
        if opt.to:
            restore(z, meta, opt.to.absolute())
    if opt.models:
        with zipfile.ZipFile(opt.models) as models:
            data = verified(models, "IELTS-Models/")
            expected = {"work/sound/" + f for f in ("kokoro-v1.0.onnx", "voices-v1.0.bin", "ggml-base.en.bin")}
            check(set(data["files"]) == expected, "模型包目录不符")
            if opt.to:
                for name in data["files"]:
                    copy_item(models, "IELTS-Models/" + name, opt.to.absolute() / name)
                print("已恢复离线制作模型。")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError, zipfile.BadZipFile) as exc:
        sys.exit("校验或恢复中止，未覆盖旧目录。 " + str(exc))
