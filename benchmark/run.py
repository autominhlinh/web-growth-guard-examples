"""Run labeled, offline export comparisons with the project's actual CLI."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PROFILES = ("nextjs", "astro", "wordpress", "laravel")
DEFECTS = {
    "staging-robots": ("</head>", '<meta name="robots" content="noindex"></head>', "NOINDEX"),
    "crawler-override": ("</head>", '<meta name="googlebot" content="noindex"></head>', "GOOGLEBOT_NOINDEX"),
    "canonical-drift": ('rel="canonical" href="https://example.invalid/en/"',
                        'rel="canonical" href="https://example.invalid/vi/"', "CANONICAL_MISMATCH"),
    "locale-fallback": ('<html lang="en"', '<html lang="fr"', "HTML_LANGUAGE_MISMATCH"),
    "missing-title": ("<title>Example directory (en)</title>", "", "TITLE_MISSING_OR_AMBIGUOUS"),
    "missing-description": ('name="description"', 'name="other"', "DESCRIPTION_MISSING_OR_AMBIGUOUS"),
    "lost-alternate": ('hreflang="vi"', 'hreflang="de"', "HREFLANG_EXPECTED_MISMATCH"),
}
CONTROLS = {
    "unchanged": None,
    "copy-edit": ("Synthetic directory</h1>", "Summer directory</h1>"),
    "comment": ("</head>", '<!-- <meta name="robots" content="noindex"> --></head>'),
    "explicit-index": ("</head>", '<meta name="robots" content="index, follow"></head>'),
}


def change(path, pair):
    source = path.read_text(encoding="utf-8")
    old, new = pair[:2]
    if source.count(old) != 1:
        raise ValueError("Fixture drift in " + path.name)
    path.write_text(source.replace(old, new), encoding="utf-8")


def fixture(base, profile):
    shutil.copytree(ROOT / "benchmark/fixture", base)
    path = {"nextjs": "en/index.html", "astro": "en/index.html",
            "laravel": "en/directory.html", "wordpress": "en/directory/index.html"}[profile]
    marker = {"nextjs": '<div id="__next"></div>', "astro": '<div data-astro-cid-demo></div>',
              "laravel": '<main data-view="directory"></main>', "wordpress": '<div class="wp-block-group"></div>'}[profile]
    page = base / path
    page.parent.mkdir(parents=True)
    (base / "pages/en.html").rename(page)
    change(page, ("<body>", "<body>" + marker))
    change(base / "manifest.json", ("pages/en.html", path))
    if profile == "nextjs":
        (base / "404.html").write_text('<head><meta name="robots" content="noindex"></head>')
    return path


def measure(wheel, profile, root):
    base = root / "base"
    page = fixture(base, profile)
    rows = []

    def check(case, candidate, before=None):
        cmd = [sys.executable, "-I", "-B", str(ROOT / "route-policy/agent.py"),
               "--wheel", str(wheel), "--base", str(base), "--policy", str(base / "manifest.json"),
               "--framework", profile, "--export", str(candidate)]
        if before:
            cmd += ["--before", str(before)]
        run = subprocess.run(cmd, text=True, capture_output=True, timeout=10)
        data = json.loads(run.stdout)
        if (run.stderr or data.get("framework") != profile or data.get("format") != "wgg-agent/v1"
                or run.returncode != {"CLEAR": 0, "BLOCK": 2, "REVIEW": 3}.get(data["decision"])
                or any(term in run.stdout for term in ("example.invalid", str(root), '"file"', '"location"'))):
            raise RuntimeError("Invalid CLI result for " + case)
        return data

    def record(case, group, data, expected, ok):
        rows.append(dict(profile=profile, case=case, group=group, expected=expected,
                         decision=data["decision"], rules=sorted({x["code"] for x in data["findings"]}),
                         verification=data.get("verification", {}).get("result"), passed=ok))

    for name, pair in CONTROLS.items():
        candidate = root / name
        shutil.copytree(base, candidate)
        if pair:
            change(candidate / page, pair)
        data = check(name, candidate)
        record(name, "control", data, "CLEAR", data["decision"] == "CLEAR" and not data["findings"])

    fixed = root / "copy-edit"
    for name, mutation in DEFECTS.items():
        candidate = root / name
        shutil.copytree(base, candidate)
        change(candidate / page, mutation)
        rule = mutation[2]
        data = check(name, candidate)
        ids = sorted(item["id"] for item in data["findings"])
        hit = rule in {item["code"] for item in data["findings"]}
        record(name, "defect", data, rule, hit and data["decision"] in ("REVIEW", "BLOCK"))
        repair = check(name, fixed, candidate)
        v = repair["verification"]
        ok = (hit and v["result"] == "VERIFIED" and repair["decision"] == "CLEAR"
              and v["resolved"] == ids and not (v["remaining"] or v["introduced"] or v["unverified"])
              and v["before_digest"] == data["snapshot_digest"] and repair["pages_verified"] == 2)
        record(name, "repair", repair, "VERIFIED", ok)

    prior = root / "staging-robots"
    for name, expected in [("same-error", "UNRESOLVED"), ("new-error", "REGRESSION"),
                           ("missing-page", "REGRESSION")]:
        candidate = root / name
        shutil.copytree(root / "canonical-drift" if name == "new-error" else prior, candidate)
        if name == "missing-page":
            (candidate / page).unlink()
        result = check(name, candidate, prior)
        v = result["verification"]
        ok = v["result"] == expected and result["decision"] != "CLEAR"
        if name == "missing-page":
            ok = ok and not v["resolved"] and bool(v["unverified"])
        record(name, "negative_repair", result, expected, ok)
    return rows


def main():
    wheel = Path(sys.argv[1]).resolve()
    rows = []
    for profile in PROFILES:
        with tempfile.TemporaryDirectory() as tmp:
            rows.extend(measure(wheel, profile, Path(tmp)))
    summary = {}
    for group in ("control", "defect", "repair", "negative_repair"):
        cases = [r for r in rows if r["group"] == group]
        summary[group] = dict(total=len(cases), passed=sum(r["passed"] for r in cases))
    report = dict(format="wgg-benchmark/v1", wheel_sha256=hashlib.sha256(wheel.read_bytes()).hexdigest(),
                  summary=summary, cases=rows)
    print(json.dumps(report, indent=2, sort_keys=True))
    return int(not all(r["passed"] for r in rows))


if __name__ == "__main__":
    sys.exit(main())
