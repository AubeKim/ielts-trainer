"""Offline recovery safeguards, using generated dummy packages only."""
from copy import copy
import io
import os
from pathlib import Path
import tempfile
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/release"))
from restore import BASE, check, restore, safe, verified
from pack import write_archive


def refuse(callback):
    try:
        callback()
    except ValueError:
        return
    raise AssertionError("Invalid input accepted")


with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR', '.')) as temp:
    root = Path(temp)
    package = root / "safe.zip"
    meta = {"commit": "a" * 40, "tree": "b" * 40}
    write_archive(package, {"题库/材料.txt": "试读".encode(), "README.md": b"demo"}, meta, BASE)
    with zipfile.ZipFile(package) as z:
        checked = verified(z)
        before = (root / "personal.txt")
        before.write_bytes(b"retain")
        refuse(lambda: restore(z, checked, root))
        check(before.read_bytes() == b"retain", "Existing data lost")
        for changed in ("content", "mode", "path", "omitted", "extra"):
            blob = io.BytesIO()
            with zipfile.ZipFile(blob, "w") as new:
                for f in z.infolist():
                    data = z.read(f)
                    f = copy(f)
                    if f.filename.endswith("README.md"):
                        if changed == "content":
                            data = b"wrong bytes"
                        if changed == "mode":
                            f.external_attr = 0o120777 << 16
                        if changed == "path":
                            f.filename = BASE + "../outside"
                        if changed == "omitted":
                            continue
                    new.writestr(f, data)
                if changed == "extra":
                    new.writestr(BASE + "extra", b"unlisted")
            with zipfile.ZipFile(blob) as bad:
                refuse(lambda: verified(bad))
    for name in ("../file", "/absolute", "ok/../file", "a//b", "a/./b", ".git/config", "C:/bad", "a\\b"):
        refuse(lambda: safe(name))
    refuse(lambda: write_archive(package, {}, meta, BASE))
    print("PASS archive with Chinese filenames, 5 damaged archives, 8 unsafe paths and 2 overwrite refusals")
