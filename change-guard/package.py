"""Build a deterministic, allowlisted offline release after node build.mjs."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
ZIP = DIST / "ai-change-guard-0.2.0.zip"
FILES = [
    "hooks.mjs", "HOOKS.md", "README.md", "action.yml", "review-pr.yml", "example.json", "demo.mjs", "install.mjs",
    "ai-change-guard/SKILL.md", "ai-change-guard/agents/openai.yaml",
    "ai-change-guard/scripts/guard.mjs", "benchmark.mjs",
]
sources = {p: ROOT / p for p in FILES}
sources["ai-change-guard/scripts/guard.mjs"] = DIST / "guard.mjs"
sources["LICENSE"] = ROOT.parent / "LICENSE"
for p in ["server.cjs", "NOTICE.txt"]:
    sources[p] = DIST / p

with ZipFile(ZIP, "w") as archive:
    for name, source in sorted(sources.items()):
        if not source.is_file() or source.resolve() != source:
            raise ValueError(name)
        info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        archive.writestr(info, source.read_bytes().replace(b"\r\n", b"\n"))
checksum = sha256(ZIP.read_bytes()).hexdigest()
(DIST / "SHA256SUMS").write_bytes(f"{checksum}  {ZIP.name}\n".encode())
print(checksum, ZIP.name)
