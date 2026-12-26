"""Create deterministic MCPB and ZIP distributions from an explicit file list."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo

DIST = Path(__file__).resolve().parents[1] / "dist"
ROOT = DIST / "portable"
BASE = "web-growth-guard-agent-tools"
VERSION = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
if VERSION != "0.1.0":
    raise ValueError("Review the release version")
FILES = ["LICENSE", "NOTICE.txt", "START.md", "cli.mjs", "configure.cjs", "demo.mjs", "manifest.json", "server.cjs"]
if sorted(p.name for p in ROOT.iterdir()) != FILES:
    raise ValueError("Unexpected distribution files")
for suffix in ("mcpb", "zip"):
    path = DIST / f"{BASE}-{VERSION}.{suffix}"
    with ZipFile(path, "w") as archive:
        for filename in FILES:
            source = ROOT / filename
            if source.is_symlink() or not source.is_file():
                raise ValueError(filename)
            info = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, source.read_bytes())
    with ZipFile(path) as archive:
        if archive.testzip() or archive.namelist() != FILES:
            raise ValueError("Archive verification failed")
    print(hashlib.sha256(path.read_bytes()).hexdigest(), path.name)
