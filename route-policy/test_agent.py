"""Run the agent interface through the same command an editor or CI uses."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
WHEEL = Path(sys.argv.pop(1)).resolve()


def make_baseline(root):
    """Keep the trusted unit-test input independent of the PR's example export."""
    (root / "pages").mkdir(parents=True)
    origin = "https://example.invalid"
    urls = {lang: f"{origin}/{lang}/" for lang in ("en", "vi")}
    alternates = "".join(
        f'<link rel="alternate" hreflang="{lang}" href="{url}">\n'
        for lang, url in urls.items()
    )
    pages = []
    for lang, url in urls.items():
        filename = f"pages/{lang}.html"
        pages.append(dict(url=url, file=filename, indexable=True, canonical=url,
                          language=lang, alternates=urls))
        (root / filename).write_text(
            f'<!doctype html><html lang="{lang}"><head>\n'
            f'<title>Example directory ({lang})</title>\n'
            '<meta name="description" content="A synthetic community directory.">\n'
            '<meta property="og:title" content="Example directory">\n'
            '<meta property="og:description" content="Synthetic directory">\n'
            f'<meta property="og:image" content="{origin}/preview.png">\n'
            f'<link rel="canonical" href="{url}">\n{alternates}'
            '</head><body><h1>Synthetic directory</h1></body></html>\n',
            encoding="utf-8",
        )
    (root / "manifest.json").write_text(
        json.dumps(dict(origin=origin, pages=pages, sitemap="sitemap.xml")), encoding="utf-8"
    )
    entries = "".join(f"<url><loc>{url}</loc></url>" for url in urls.values())
    (root / "sitemap.xml").write_text(
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{entries}</urlset>',
        encoding="utf-8",
    )


class ReviewTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.base = self.root / "baseline"
        self.project = self.root / "project"
        self.current = self.project / "dist"
        self.before = self.root / "before"
        make_baseline(self.base)
        for path in (self.before, self.current):
            shutil.copytree(self.base, path)
        self.policy = self.base / "manifest.json"
        self.package = self.project / "package.json"
        self.package.write_text('{"dependencies":{"astro":"1"}}')
        self.page = self.current / "pages/en.html"

    def run_agent(self, status, *options):
        command = [sys.executable, "-I", "-B", str(HERE / "agent.py"), "--wheel", str(WHEEL),
                   "--base", str(self.base), "--policy", str(self.policy),
                   "--project", str(self.project), *map(str, options)]
        run = subprocess.run(command, text=True, capture_output=True, timeout=8)
        self.assertEqual(run.returncode, status, run.stderr + run.stdout)
        self.assertNotIn(str(self.root), run.stdout)
        self.assertEqual(run.stderr, "")
        report = json.loads(run.stdout)
        self.assertEqual(report["format"], "wgg-agent/v1")
        return report

    def break_indexing(self, root):
        path = root / "pages/en.html"
        source = path.read_text()
        path.write_text(source.replace("</head>", '<meta name="robots" content="noindex"></head>'))

    def test_astro_autodetect(self):
        self.assertEqual(self.run_agent(0)["framework"], "astro")

    def test_nextjs_out_with_generated_assets(self):
        self.package.write_text('{"devDependencies":{"next":"1"}}')
        self.current.rename(self.project / "out")
        for root in (self.base, self.project / "out"):
            (root / "_next/static").mkdir(parents=True)
            (root / "_not-found").mkdir()
            (root / "_not-found/index.html").write_text('<head><meta name="robots" content="noindex"></head>')
        data = self.run_agent(0)
        self.assertEqual((data["framework"], data["generated_error_pages"]), ("nextjs", 1))
        (self.project / "out/_not-found/index.html").write_text("<head></head>")
        self.assertEqual(self.run_agent(2)["findings"][0]["code"], "REQUIRED_NOINDEX_MISSING")

    def test_wordpress_layout(self):
        self.package.unlink()
        for name in ("wp-content", "wp-includes"):
            (self.project / name).mkdir()
        self.current.rename(self.project / "wgg-export")
        self.assertEqual(self.run_agent(0)["framework"], "wordpress")

    def test_laravel_layout(self):
        self.package.unlink()
        (self.project / "composer.json").write_text('{"require":{"laravel/framework":"1"}}')
        target = self.project / "storage/app/wgg-export"
        target.parent.mkdir(parents=True)
        self.current.rename(target)
        self.assertEqual(self.run_agent(0)["framework"], "laravel")

    def test_ambiguous_requires_selection(self):
        self.package.write_text('{"dependencies":{"next":"1","astro":"1"}}')
        self.run_agent(1)
        self.assertEqual(self.run_agent(0, "--framework", "astro")["framework"], "astro")

    def test_report_redaction_and_lines(self):
        self.break_indexing(self.current)
        redacted = self.run_agent(2)
        for text in ["/en/", "pages/en.html", "example.invalid", "Synthetic directory"]:
            self.assertNotIn(text, json.dumps(redacted))
        detail = self.run_agent(2, "--show-paths")
        item, = detail["findings"]
        self.assertEqual(item["id"], redacted["findings"][0]["id"])
        self.assertEqual((item["code"], item["file"]), ("NOINDEX", "pages/en.html"))
        self.assertIn("noindex", self.page.read_text().splitlines()[item["lines"][0] - 1])

    def test_fix(self):
        self.break_indexing(self.before)
        result = self.run_agent(0, "--before", self.before)
        self.assertEqual(result["verification"]["result"], "VERIFIED")
        self.assertEqual(result["verification"]["resolved"], [result["before_findings"][0]["id"]])

    def test_unresolved(self):
        self.break_indexing(self.before)
        self.break_indexing(self.current)
        self.assertEqual(self.run_agent(2, "--before", self.before)["verification"]["result"], "UNRESOLVED")

    def test_no_prior_failure(self):
        result = self.run_agent(0, "--before", self.before)
        self.assertEqual(result["verification"]["result"], "NO_PRIOR_FINDINGS")

    def test_regression_after_fix(self):
        self.break_indexing(self.before)
        self.page.write_text(self.page.read_text().replace('rel="canonical"', 'rel="other"'))
        result = self.run_agent(2, "--before", self.before)
        self.assertEqual(result["verification"]["result"], "REGRESSION")
        self.assertEqual(result["findings"][0]["code"], "CANONICAL_MISMATCH")
        self.assertEqual(len(result["verification"]["resolved"]), 1)

    def test_new_warning(self):
        self.break_indexing(self.before)
        self.page.write_text(self.page.read_text().replace('name="description"', 'name="other"'))
        self.assertEqual(self.run_agent(3, "--before", self.before)["verification"]["result"], "REGRESSION")

    def test_missing_page_cannot_prove_a_fix(self):
        self.break_indexing(self.before)
        self.page.unlink()
        result = self.run_agent(2, "--before", self.before)["verification"]
        self.assertEqual(result["resolved"], [])
        self.assertEqual(len(result["unverified"]), 1)

    def test_extra_html_blocked(self):
        (self.current / "extra.html").write_text("extra")
        self.assertEqual(self.run_agent(2)["findings"][0]["code"], "UNREVIEWED_HTML_ROUTE")

    def test_symlink_is_rejected(self):
        (self.current / "outside").symlink_to(self.base)
        self.run_agent(1)

    def test_nested_candidate_policy_is_rejected(self):
        self.run_agent(1, "--policy", self.current / "manifest.json")

    def test_overlapping_exports_are_rejected(self):
        self.run_agent(1, "--before", self.current)

    def test_wrong_wheel_is_rejected(self):
        self.run_agent(1, "--wheel", self.policy)

    def test_inert_tags_do_not_supply_line_numbers(self):
        self.page.write_text(self.page.read_text().replace("<head>", '<head><template><meta name="robots" content="noindex"></template>'))
        self.break_indexing(self.current)
        self.assertEqual(len(self.run_agent(2)["findings"][0]["lines"]), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
