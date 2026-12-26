"""Build the portable kit using a fixed allowlist and compare both CLI entry points."""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import json
import subprocess
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
FILES = {name: DIST / name for name in ("checker.js", "index.html", "style.css", "cli.mjs", "NOTICE.txt")}
FILES.update({"README.md": ROOT / "README.md", "LICENSE": ROOT.parent / "LICENSE"})


def run(args, code=0):
    output = subprocess.run(["node", *args], cwd=ROOT, capture_output=True, timeout=20)
    if output.returncode != code:
        raise RuntimeError("Unexpected CLI exit code")
    return output.stdout


def main():
    archive = DIST / "launch-checker.zip"
    with ZipFile(archive, "w") as z:
        for name, source in FILES.items():
            if source.is_symlink() or not source.is_file():
                raise ValueError(name)
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, source.read_bytes())
    with TemporaryDirectory() as tmp, ZipFile(archive) as z:
        root = Path(tmp)
        for name, source in FILES.items():
            data = z.read(name)
            if data != source.read_bytes():
                raise ValueError(name)
            (root / name).write_bytes(data)
        for label, fixed in [("before", "false"), ("after", "true")]:
            code = "import {demo} from './demo.mjs'; console.log(JSON.stringify([...demo(" + fixed + ")]))"
            for name, body in json.loads(run(["--input-type=module", "-e", code])):
                path = (root / label / name).resolve()
                if not path.is_relative_to(root / label):
                    raise ValueError("Unexpected fixture path")
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_bytes(body.encode())
        for args, status in [([root / "before"], 2), ([root / "after", "--before", root / "before"], 0)]:
            canonical = run(["cli.mjs", *args], status)
            if run([root / "cli.mjs", *args], status) != canonical:
                raise RuntimeError("Bundle differs from source CLI")
        if json.loads(canonical)["verification"]["result"] != "VERIFIED":
            raise RuntimeError("Repair failed")
    print(hashlib.sha256(archive.read_bytes()).hexdigest(), archive.name)


if __name__ == "__main__":
    main()
