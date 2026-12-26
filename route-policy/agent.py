"""Offline agent review and fix verification for exported HTML."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import os
import stat
import tempfile
import sys
from urllib.parse import urlsplit

# Also support python -I so the caller's working directory is outside sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gate

FORMAT = "wgg-agent/v1"
PROFILES = {
    "nextjs": ("out", "Inspect route metadata, generateMetadata and inherited layout metadata."),
    "astro": ("dist", "Inspect the page frontmatter and the shared head layout."),
    "laravel": ("storage/app/wgg-export", "Inspect the named route, controller SEO fields and Blade head partial."),
    "wordpress": ("wgg-export", "Inspect the SEO plugin, visibility settings and wp_head output."),
    "static": ("", "Inspect the HTML head and the template that generated it."),
}
HINTS = {
    **gate.NEXT_ACTION,
    "GOOGLEBOT_NOINDEX": "Review the Googlebot robots directive for this page.",
    "OAI_SEARCHBOT_NOINDEX": "Review the OAI-SearchBot directive for this page.",
    "TITLE_MISSING_OR_AMBIGUOUS": "Render exactly one non-empty title in the head.",
    "DESCRIPTION_MISSING_OR_AMBIGUOUS": "Render one non-empty description meta tag.",
    "HTML_LANGUAGE_MISMATCH": "Set the document language to the reviewed locale.",
    "SITEMAP_PAGE_MISSING": "Add the expected URL to the sitemap generation step.",
    "SITEMAP_UNVERIFIABLE": "Check the declared sitemap file and its XML format.",
    "SITEMAP_NONINDEXABLE_PAGE": "Exclude the nonindexable route from the sitemap.",
    "INCOMPLETE_COVERAGE": "Restore every missing or unreadable page before comparing fixes.",
    "HREFLANG_SELF_MISSING": "Add the alternate for the current language and URL.",
    "HREFLANG_AMBIGUOUS": "Use a single valid alternate per language.",
    "HREFLANG_TARGET_UNVERIFIED": "Review alternate URLs outside the declared scope.",
    "BASE_HREF_UNSUPPORTED": "Use an export without a base href for URL comparison.",
}


def directory(path):
    path = path.absolute()
    if any(p.is_symlink() for p in (path, *path.parents)) or not path.is_dir():
        raise ValueError("Invalid directory")
    return path.resolve(strict=True)


def profiles(project):
    detected = set()
    if project is None:
        return detected
    project = directory(project)
    for name, frameworks in [("package.json", {"next": "nextjs", "astro": "astro"}),
                             ("composer.json", {"laravel/framework": "laravel"})]:
        path = project / name
        if path.is_symlink():
            raise ValueError("Invalid project manifest")
        if path.exists():
            if not stat.S_ISREG(path.stat().st_mode):
                raise ValueError("Invalid project manifest")
            manifest, _ = gate.read_policy(path)
            sections = ("dependencies", "devDependencies") if name == "package.json" else ("require",)
            for section in sections:
                detected.update(profile for key, profile in frameworks.items()
                                if key in manifest.get(section, {}))
    for prefix in ("astro", "next"):
        if any((project / f"{prefix}.config.{ext}").is_file() for ext in ("js", "ts", "mjs", "cjs")):
            detected.add("astro" if prefix == "astro" else "nextjs")
    if (project / "artisan").is_file() and (project / "routes/web.php").is_file():
        detected.add("laravel")
    if (project / "wp-content").is_dir() and (project / "wp-includes").is_dir():
        detected.add("wordpress")
    return detected


def export_path(project, explicit, profile):
    if explicit:
        return directory(explicit)
    if project and profile and PROFILES[profile][0]:
        return directory(project / PROFILES[profile][0])
    raise ValueError("Select a dedicated export")


def signature(html):
    found = set()
    markers = {
        "nextjs": ('id="__next"', "/_next/static/", "self.__next_f.push("),
        "astro": ('content="astro ', "/_astro/", "<astro-island"),
        "wordpress": ("/wp-content/", "/wp-includes/", 'content="wordpress ', "wp-block-"),
    }
    for profile, values in markers.items():
        if any(marker in html.lower() for marker in values):
            found.add(profile)
    return found


def line_parser():
    from web_growth_guard.core import Head, robots_tokens

    class Locations(Head):
        def __init__(self, html):
            self.lines = {}
            super().__init__(html)

        def handle_starttag(self, tag, attrs):
            super().handle_starttag(tag, attrs)
            if self.inert or (not self.in_head and tag != "html"):
                return
            attr = dict(attrs)
            key = tag
            if tag == "link":
                rel = (attr.get("rel") or "").lower().split()
                key = ""
                if "canonical" in rel:
                    key = "canonical"
                elif "alternate" in rel and attr.get("hreflang"):
                    key = "alternate"
            if tag == "meta":
                key = (attr.get("name") or attr.get("property") or "").lower()
                if key in ("robots", "googlebot", "oai-searchbot"):
                    if not robots_tokens([attr.get("content") or ""]) & {"noindex", "none"}:
                        return
            if key:
                self.lines.setdefault(key, []).append(self.getpos()[0])

    return Locations


def related_lines(code, parsed):
    keys = {
        "NOINDEX": "robots", "GOOGLEBOT_NOINDEX": "googlebot",
        "OAI_SEARCHBOT_NOINDEX": "oai-searchbot", "CANONICAL_MISMATCH": "canonical",
        "TITLE_MISSING_OR_AMBIGUOUS": "title", "DESCRIPTION_MISSING_OR_AMBIGUOUS": "description",
        "HTML_LANGUAGE_MISMATCH": "html", "BASE_HREF_UNSUPPORTED": "base",
    }
    key = "alternate" if code.startswith("HREFLANG_") else keys.get(code)
    return sorted(set(parsed.lines.get(key, [])))[:20]


NEXT_ERRORS = {"404.html", "404/index.html", "_not-found/index.html"}


def read_at(fd, name, remaining):
    from web_growth_guard.core import MAX_FILE

    source = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    with os.fdopen(source, "rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("Expected a single-link regular file")
        limit = min(MAX_FILE, remaining)
        data = stream.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Oversized export")
        return data


def inventory(root, dest, policy, framework):
    """Stage only audited inputs. Inspect generated error pages separately."""
    from web_growth_guard.core import Head, MAX_TOTAL, MAX_PAGES, path_parts, robots_tokens
    from web_growth_guard.manifest import MAX_DEPTH, MAX_ENTRIES

    def fail(error):
        raise error

    declared = {page["file"] for page in policy["pages"]}
    remaining = MAX_TOTAL
    errors = {}
    files = {}
    entries = 0
    for folder, dirs, names, fd in os.fwalk(root, onerror=fail, follow_symlinks=False):
        relative = Path(folder).relative_to(root)
        entries += len(dirs) + len(names)
        if entries > MAX_ENTRIES or len(relative.parts) > MAX_DEPTH:
            raise ValueError("Directory budget exceeded")
        for name in dirs:
            if not stat.S_ISDIR(os.stat(name, dir_fd=fd, follow_symlinks=False).st_mode):
                raise ValueError("Invalid export directory")
        for name in names:
            if not stat.S_ISREG(os.stat(name, dir_fd=fd, follow_symlinks=False).st_mode):
                raise ValueError("Invalid export file")
            key = (relative / name).as_posix()
            html = name.lower().endswith((".html", ".htm"))
            if not html and key != policy["sitemap"]:
                continue
            if html and not name.endswith((".html", ".htm")):
                raise ValueError("Expected lowercase HTML extension")
            data = read_at(fd, name, remaining)
            remaining -= len(data)
            files[key] = sha256(data).hexdigest()
            if framework == "nextjs" and key in NEXT_ERRORS and key not in declared:
                head = Head(data.decode("utf-8-sig"))
                tokens = robots_tokens(head.meta.get("robots", []))
                errors[key] = bool(tokens & {"noindex", "none"})
                continue
            path_parts(key)
            target = dest / key
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    if len(files) - len(errors) - int(policy["sitemap"] in files) > MAX_PAGES:
        raise ValueError("Too many pages")
    fingerprint = sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
    return errors, fingerprint


def audit(root, policy, base, profile, paths, error_pages, digest):
    from web_growth_guard.core import Snapshot, compare

    report, extra = gate.check_export(root, policy)
    diff = compare(base, report)
    issues = gate.summarize_findings(diff["added"] + diff["current_errors"], extra)
    snapshot = Snapshot(root)
    parser = line_parser()
    pages = {urlsplit(row["url"]).path or "/": row for row in policy["pages"]}
    for name, valid in error_pages.items():
        if not valid:
            issues.append({"code": "REQUIRED_NOINDEX_MISSING", "location": name, "severity": "error"})
    detected = set()
    locations = {}
    for route, page in pages.items():
        if page["url"] not in report["pages"]:
            continue
        raw = snapshot.read(page["file"])
        if sha256(raw).hexdigest() != report["pages"][page["url"]]["sha256"]:
            raise ValueError("Export changed during inspection")
        html = raw.decode("utf-8-sig")
        if not profile:
            detected.update(signature(html))
        locations[route] = parser(html)
    if not profile:
        profile = next(iter(detected)) if len(detected) == 1 else "static"
    findings = []
    for issue in issues:
        code = issue["code"]
        location = issue["location"]
        item = {
            "id": sha256((location + "\0" + code).encode()).hexdigest(),
            "code": code,
            "severity": issue["severity"],
            "action": HINTS.get(code, "Check the reviewed route policy and generated metadata."),
            "lines": [],
        }
        if paths:
            item["location"] = location
        if code.startswith("SITEMAP_"):
            filename = policy["sitemap"]
        elif code == "UNREVIEWED_HTML_ROUTE" or location in error_pages:
            filename = location
        elif code == "INCOMPLETE_COVERAGE":
            filename = None
        else:
            filename = pages.get(location, {}).get("file")
            if location in locations:
                item["lines"] = related_lines(code, locations[location])
        if paths and filename:
            item["file"] = filename
        findings.append(item)
    return {
        "framework": profile,
        "source_hint": PROFILES[profile][1],
        "decision": "BLOCK" if extra or not all(error_pages.values()) else diff["decision"],
        "pages_verified": report["pages_verified"],
        "pages_expected": report["pages_expected"],
        "snapshot_digest": digest,
        "generated_error_pages": len(error_pages),
        "findings": findings,
    }


def verify(before, current):
    old = {row["id"]: row for row in before["findings"]}
    new = {row["id"]: row for row in current["findings"]}
    resolved = sorted(old.keys() - new.keys())
    # A missing page cannot demonstrate that a finding on it was fixed.
    complete = current["pages_verified"] == current["pages_expected"]
    if new.keys() - old.keys():
        result = "REGRESSION"
    elif new:
        result = "UNRESOLVED"
    elif not old:
        result = "NO_PRIOR_FINDINGS"
    else:
        result = "VERIFIED"
    return {
        "result": result,
        "before_digest": before["snapshot_digest"],
        "resolved": resolved if complete else [],
        "unverified": [] if complete else resolved,
        "remaining": sorted(old.keys() & new.keys()),
        "introduced": sorted(new.keys() - old.keys()),
    }


def review(args):
    gate.load_engine(args.wheel)
    project = directory(args.project) if args.project else None
    framework = args.framework
    if framework == "auto":
        detected = profiles(project)
        if len(detected) > 1:
            raise ValueError("Ambiguous framework")
        framework = next(iter(detected), None)
    current = export_path(project, args.export, framework)
    base = directory(args.base)
    if not framework:
        for name, marker in [("nextjs", "_next"), ("astro", "_astro")]:
            if (base / marker).is_dir():
                framework = name
                break
    before = directory(args.before) if args.before else None
    roots = [base, current] + ([before] if before else [])
    if any(a.is_relative_to(b) for i, a in enumerate(roots) for j, b in enumerate(roots) if i != j):
        raise ValueError("Export roots must be separate")
    directory(args.policy.parent)
    if args.policy.is_symlink() or not args.policy.is_file():
        raise ValueError("Expected a regular reviewed policy")
    policy_path = args.policy.resolve(strict=True)
    if any(policy_path.is_relative_to(root) for root in roots[1:]):
        raise ValueError("Policy must come from a trusted source")
    raw, digest = gate.read_policy(policy_path)
    policy = gate.get_manifest(raw)
    with tempfile.TemporaryDirectory() as workspace:
        def prepare(root, name):
            dest = Path(workspace) / name
            dest.mkdir()
            errors, fingerprint = inventory(root, dest, policy, framework)
            return dest, errors, fingerprint

        trusted, generated, base_digest = prepare(base, "base")
        baseline, extra = gate.check_export(trusted, policy)
        if extra or not all(generated.values()) or any(row["severity"] == "error" for row in baseline["findings"]):
            raise ValueError("Baseline fails policy")
        candidate, generated, digest_now = prepare(current, "candidate")
        result = audit(candidate, policy, baseline, framework, args.show_paths, generated, digest_now)
        result.update(format=FORMAT, policy_sha256=digest, baseline_digest=base_digest,
                      mode="verify" if before else "review")
        if before:
            original, generated, digest_then = prepare(before, "before")
            prior = audit(original, policy, baseline, result["framework"], args.show_paths, generated, digest_then)
            result["before_findings"] = prior["findings"]
            result["verification"] = verify(prior, result)
        return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--wheel", type=Path, required=True)
    cli.add_argument("--base", type=Path, required=True)
    cli.add_argument("--policy", type=Path, required=True)
    cli.add_argument("--project", type=Path)
    cli.add_argument("--export", type=Path)
    cli.add_argument("--before", type=Path, help="Pre-fix export to recheck against the same policy")
    cli.add_argument("--framework", choices=["auto", *PROFILES], default="auto")
    cli.add_argument("--show-paths", action="store_true", help="Include relative route and export paths in JSON")
    args = cli.parse_args()
    try:
        result = review(args)
    except (OSError, ValueError, RuntimeError, TypeError, AttributeError, KeyError, ImportError):
        result = {"format": FORMAT, "decision": "ERROR",
                  "action": "Check Linux, wheel checksum, reviewed policy, framework and distinct export directories."}
    print(json.dumps(result, indent=2, sort_keys=True))
    return gate.EXIT_CODES[result["decision"]]


if __name__ == "__main__":
    sys.exit(main())
