"""Build a deterministic, allowlisted offline release after node build.mjs."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
ZIP = DIST / "ai-change-guard-0.6.0.zip"
FILES = [
    "recovery/protect.mjs", "recovery/coordinate.mjs", "recovery/timeline.mjs", "recovery/race.mjs",
    "recovery/parts.mjs", "recovery/history.mjs", "recovery/CLIENTS.md",
    "recovery/auto.mjs", "recovery/safety.mjs", "recovery/recover.mjs", "recovery/merge.mjs",
    "recovery/start.mjs", "recovery/QUICKSTART.md",
    "framework-test.mjs", "hooks.mjs", "HOOKS.md", "README.md", "action.yml", "review-pr.yml", "example.json", "demo.mjs", "install.mjs",
    "ai-change-guard/SKILL.md", "ai-change-guard/agents/openai.yaml",
    "ai-change-guard/scripts/guard.mjs", "benchmark.mjs",
]
sources = {p: ROOT / p for p in FILES}
sources["ai-change-guard/scripts/guard.mjs"] = DIST / "guard.mjs"
for name in ["recover.mjs", "merge.mjs", "auto.mjs", "parts.mjs", "history.mjs", "coordinate.mjs", "protect.mjs", "timeline.mjs"]:
    sources["ai-change-guard/scripts/" + name] = ROOT / "recovery" / name
sources["LICENSE"] = ROOT.parent / "LICENSE"
for p in ["server.cjs", "NOTICE.txt"]:
    sources[p] = DIST / p

def bundle(file, entries):
    with ZipFile(file, "w") as archive:
        for name, source in sorted(entries.items()):
            if not source.is_file() or source.resolve() != source:
                raise ValueError(name)
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, source.read_bytes().replace(b"\r\n", b"\n"))
    return f"{sha256(file.read_bytes()).hexdigest()}  {file.name}\n"


skill = {name: source for name, source in sources.items() if name.startswith("ai-change-guard/")}
for name in ["LICENSE", "NOTICE.txt"]:
    skill["ai-change-guard/" + name] = sources[name]
checks = bundle(ZIP, sources) + bundle(DIST / "ai-change-guard-skill-0.6.0.zip", skill)
checks += bundle(DIST / "ai-change-guard-recovery-0.6.0.mcpb", {
    "server.cjs": DIST / "server.cjs", "manifest.json": ROOT / "recovery/manifest.json",
    "LICENSE": ROOT.parent / "LICENSE", "NOTICE.txt": DIST / "NOTICE.txt",
    "CLIENTS.md": ROOT / "recovery/CLIENTS.md",
})
(DIST / "SHA256SUMS").write_bytes(checks.encode())
print(checks, end="")
