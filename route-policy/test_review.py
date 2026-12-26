"""Exercise the complete review with disposable Git revisions and the public HTML example."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from review import evaluate, load_gate, revision

ROOT = Path(__file__).resolve().parent
gate = load_gate(ROOT / "gate.py")
wheel = Path(sys.argv[1]).resolve()


def commit(folder):
    for args in [["init", "-q"], ["add", "site"], ["-c", "user.name=Test", "-c",
                  "user.email=test@example.invalid", "commit", "-qm", "Site revision"]]:
        subprocess.run(["git", "-C", str(folder), *args], check=True)


with tempfile.TemporaryDirectory() as folder:
    work = Path(folder)
    base, candidate = work / "baseline", work / "candidate"
    for target in (base, candidate):
        shutil.copytree(ROOT.parent / "html/snapshot", target / "site")
        commit(target)
    config = {
        "GITHUB_REPOSITORY": "example/docs", "IMPLEMENTATION": "a" * 40,
        "POLICY_PATH": "site/manifest.json", "EXPORT_PATH": "site",
        "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_OUTPUT": str(work / "outputs"),
        "GITHUB_STEP_SUMMARY": str(work / "summary"),
    }

    def run(label, expected, approval="", **options):
        temp = work / label
        temp.mkdir()
        code = evaluate(gate, wheel, work, temp, dict(config, APPROVAL_DIGEST=approval, **options))
        report = json.loads((temp / "route-review/receipt.json").read_text())
        assert report["outcome"] == expected, report
        assert code == {"CLEAR": 0, "BLOCK": 2, "EXPORTED": 0, "REFUSED": 2}[expected]
        assert (temp / "route-review/approved-policy.json").exists() == (expected == "EXPORTED")
        return report["digest"]

    run("unchanged", "CLEAR")
    extra = candidate / "site/pages/archive.html"
    extra.write_text('<html lang="en"><head><title>Archive</title><meta name="robots" content="noindex">'
                     '<link rel="canonical" href="https://example.invalid/archive/"></head></html>')
    policy = candidate / "site/manifest.json"
    manifest = json.loads(policy.read_text())
    url = "https://example.invalid/archive/"
    manifest["pages"].append(dict(url=url, canonical=url, indexable=False,
                                  language="en", file="pages/archive.html", alternates={}))
    policy.write_text(json.dumps(manifest, indent=2) + "\n")
    commit(candidate)
    digest = run("proposal", "BLOCK", GITHUB_EVENT_NAME="pull_request")
    run("pr-cannot-export", "REFUSED", digest, GITHUB_EVENT_NAME="pull_request")
    run("manual-review", "EXPORTED", digest)
    assert (work / "manual-review/route-review/approved-policy.json").read_bytes() == policy.read_bytes()
    run("different-repository", "REFUSED", digest, GITHUB_REPOSITORY="example/different")
    run("different-workflow", "REFUSED", digest, IMPLEMENTATION="b" * 40)
    extra.write_text(extra.read_text().replace("Archive", "Edited archive"))
    commit(candidate)
    run("stale-candidate", "REFUSED", digest)
    extra.write_text(extra.read_text().replace("noindex", "index"))
    commit(candidate)
    invalid = run("bad-preview", "BLOCK")
    run("bad-cannot-export", "REFUSED", invalid)
    shutil.rmtree(candidate / "site")
    shutil.copytree(base / "site", candidate / "site")
    commit(candidate)
    assert revision(candidate) != revision(base)
    run("restored", "CLEAR")
print("10 review checks passed")
