"""Exercise each installed command against a synthetic repair."""
from pathlib import Path
import json
import runpy
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
WHEEL = Path(sys.argv[1]).resolve()
make_baseline = runpy.run_path(str(HERE.parent / "route-policy/test_agent.py"))["make_baseline"]


class InstallTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def install(self, name, *options, expected=0):
        result = subprocess.run([sys.executable, "-I", "-B", str(HERE / "install.py"), name,
                                 str(self.root), *options], capture_output=True, timeout=8)
        self.assertEqual(result.returncode, expected, result.stderr)
        return result.stdout

    def test_conflict(self):
        path = self.root / ".cursor/rules/web-growth-guard.mdc"
        path.parent.mkdir(parents=True)
        path.write_text("local")
        self.install("cursor", expected=2)
        self.assertFalse((self.root / ".wgg-review").exists())
        self.assertEqual(path.read_text(), "local")

    def test_link(self):
        (self.root / ".agents").symlink_to(self.root)
        self.install("codex", expected=2)
        self.assertFalse((self.root / "skills").exists())

    def test_dry_run(self):
        self.install("claude", "--dry-run")
        self.assertFalse(list(self.root.iterdir()))

    def test_shared_install(self):
        for name in ("codex", "claude", "cursor"):
            self.install(name)
            self.assertNotIn(b"Added", self.install(name))

    def exercise(self, name, rel):
        self.install(name)
        instructions = (self.root / rel).read_text()
        commands = [line for line in instructions.splitlines() if line.startswith("python3 ")]
        self.assertEqual(len(commands), 2)
        for folder in ("base", "before", "fixed"):
            make_baseline(self.root / folder)
        page = self.root / "before/pages/en.html"
        page.write_text(page.read_text().replace("</head>", '<meta name="robots" content="noindex"></head>'))
        variables = {"$WGG_WHEEL": str(WHEEL), "$BASE": "base", "$POLICY": "base/manifest.json",
                     "$BEFORE": "before", "$FIXED": "fixed"}
        reports = []
        import shlex
        for command, expected in zip(commands, (2, 0)):
            args = [variables.get(word, word) for word in shlex.split(command)[1:]]
            run = subprocess.run([sys.executable, *args], cwd=self.root, timeout=8, capture_output=True)
            self.assertEqual(run.returncode, expected, run.stdout)
            reports.append(json.loads(run.stdout))
        first, last = reports
        self.assertEqual(first["findings"][0]["code"], "NOINDEX")
        self.assertEqual(last["verification"]["result"], "VERIFIED")
        self.assertEqual(last["verification"]["resolved"], [first["findings"][0]["id"]])
        self.assertEqual(last["verification"]["before_digest"], first["snapshot_digest"])

    def test_codex(self):
        self.exercise("codex", ".agents/skills/web-growth-guard/SKILL.md")
        self.assertTrue((self.root / ".agents/skills/web-growth-guard/agents/openai.yaml").is_file())

    def test_claude(self):
        self.exercise("claude", ".claude/skills/web-growth-guard/SKILL.md")

    def test_cursor(self):
        self.exercise("cursor", ".cursor/rules/web-growth-guard.mdc")


if __name__ == "__main__":
    unittest.main(verbosity=2)
