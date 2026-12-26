"""Review a static export against the approved route policy and a base build."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

WHEEL_SHA256 = "80e35e91f5384c3608a4af547522d39d057e7d58403dc2824963c5a19ed32043"
EXIT_CODES = {"CLEAR": 0, "REVIEW": 3, "BLOCK": 2, "ERROR": 1}
NEXT_ACTION = {
    "NOINDEX": "Remove the restrictive robots directive if this route should stay indexed.",
    "REQUIRED_NOINDEX_MISSING": "Restore the general robots noindex directive.",
    "CANONICAL_MISMATCH": "Compare the generated canonical URL with the approved locale URL.",
    "HREFLANG_EXPECTED_MISMATCH": "Check the generated alternate URLs for each declared language.",
    "HREFLANG_RECIPROCITY": "Restore reciprocal alternate links on the affected locale routes.",
    "HTML_UNVERIFIABLE": "Confirm the expected route is still generated as a readable HTML file.",
    "UNREVIEWED_HTML_ROUTE": "Review the new route separately before updating the approved policy.",
}


def read_policy(path):
    with path.open("rb") as source:
        raw = source.read(1_048_577)
    if len(raw) > 1_048_576:
        raise ValueError("Policy exceeds 1 MiB")
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def load_engine(wheel):
    if not sys.platform.startswith("linux") or sys.version_info < (3, 11):
        raise RuntimeError("Use Linux with Python 3.11 or newer")
    with wheel.open("rb") as source:
        data = source.read(1_048_577)
    if hashlib.sha256(data).hexdigest() != WHEEL_SHA256:
        raise ValueError("Engine wheel checksum mismatch")
    sys.path.insert(0, str(wheel))


def check_export(root, manifest):
    from web_growth_guard.core import Head, Snapshot, audit_snapshot, robots_tokens
    from web_growth_guard.manifest import _html_paths

    snapshot = Snapshot(root)
    report = audit_snapshot(snapshot, manifest)
    for page in manifest["pages"]:
        if page["indexable"] or page["url"] not in report["pages"]:
            continue
        head = Head(snapshot.read(page["file"]).decode("utf-8-sig"))
        if not robots_tokens(head.meta.get("robots", [])) & {"noindex", "none"}:
            report["findings"].append({
                "url": page["url"],
                "code": "REQUIRED_NOINDEX_MISSING",
                "severity": "error",
                "detail": "Route policy requires a restrictive general robots directive",
            })

    declared = {page["file"] for page in manifest["pages"]}
    extra = sorted(set(_html_paths(snapshot.root)) - declared)
    return report, extra


def summarize_findings(rows, extra):
    findings = {
        (urlsplit(row["url"]).path or "/", row["code"], row["severity"])
        for row in rows
    }
    return [
        {"location": path, "code": code, "severity": severity}
        for path, code, severity in sorted(findings)
    ] + [
        {"location": path, "code": "UNREVIEWED_HTML_ROUTE", "severity": "error"}
        for path in extra
    ]


def proposed_changes(approved, proposed):
    before = {row["url"]: row for row in approved["pages"]}
    after = {row["url"]: row for row in proposed["pages"]}
    edits = []
    for url in sorted(before.keys() | after.keys()):
        if url not in before:
            edits.append({"route": url, "change": "ADD", "after": after[url]})
        elif url not in after:
            edits.append({"route": url, "change": "REMOVE", "before": before[url]})
        else:
            fields = {
                field: {"before": value, "after": after[url][field]}
                for field, value in before[url].items() if value != after[url][field]
            }
            if fields:
                edits.append({"route": url, "change": "UPDATE", "fields": fields})
    return {
        "routes": edits,
        "sitemap": (None if approved["sitemap"] == proposed["sitemap"] else
                    {"before": approved["sitemap"], "after": proposed["sitemap"]}),
    }


def get_manifest(raw):
    from web_growth_guard.core import validate_manifest

    manifest = validate_manifest(raw)
    if len({row["file"] for row in manifest["pages"]}) != len(manifest["pages"]):
        raise ValueError("Map each declared route to a distinct HTML file")
    return manifest


def review_proposal(path, manifest, candidate_root):
    try:
        raw, checksum = read_policy(path)
        proposed = get_manifest(raw)
        if proposed["origin"] != manifest["origin"]:
            return {"status": "INVALID", "code": "PROPOSED_ORIGIN_CHANGED"}
    except (OSError, ValueError):
        return {"status": "INVALID", "code": "PROPOSED_POLICY_INVALID"}

    if proposed == manifest:
        return {"status": "UNCHANGED", "sha256": checksum}

    candidate, extra = check_export(candidate_root, proposed)
    findings = summarize_findings(candidate["findings"], extra)
    return {
        "status": "PROPOSED",
        "sha256": checksum,
        "changes": proposed_changes(manifest, proposed),
        "candidate": {
            "result": "VIOLATIONS" if any(row["severity"] == "error" for row in findings) else "MATCHES",
            "pages_expected": candidate["pages_expected"],
            "pages_verified": candidate["pages_verified"],
            "findings": findings,
        },
    }


def evaluate(wheel, policy, baseline_root, candidate_root, proposed_path=None):
    load_engine(wheel)
    from web_growth_guard.core import compare

    policy = policy.resolve(strict=True)
    baseline_root = baseline_root.resolve(strict=True)
    candidate_root = candidate_root.resolve(strict=True)
    if (policy.is_relative_to(baseline_root) or policy.is_relative_to(candidate_root)
            or baseline_root.is_relative_to(candidate_root)
            or candidate_root.is_relative_to(baseline_root)):
        raise ValueError("Provide separate policy, base export and candidate export paths")

    raw, policy_hash = read_policy(policy)
    manifest = get_manifest(raw)
    baseline, base_extra = check_export(baseline_root, manifest)
    if base_extra or any(finding["severity"] == "error" for finding in baseline["findings"]):
        raise ValueError("Base export does not meet the approved route policy")

    candidate, extra = check_export(candidate_root, manifest)
    comparison = compare(baseline, candidate)
    findings = summarize_findings(comparison["added"] + comparison["current_errors"], extra)
    decision = "BLOCK" if extra else comparison["decision"]
    proposal = review_proposal(proposed_path, manifest, candidate_root) if proposed_path else None
    if proposal and proposal["status"] == "INVALID":
        decision = "BLOCK"
    elif proposal and proposal["status"] == "PROPOSED" and decision == "CLEAR":
        decision = "REVIEW"
    report = {
        "format": "wgg-static-release-gate/v2",
        "decision": decision,
        "approved_decision": "BLOCK" if extra else comparison["decision"],
        "policy_sha256": policy_hash,
        "engine_version": "0.7.1",
        "pages_expected": candidate["pages_expected"],
        "pages_verified": candidate["pages_verified"],
        "coverage": {"unreviewed_html": len(extra)},
        "findings": findings,
    }
    if proposal:
        report["proposal"] = proposal
    return report


def render_summary(report):
    result = report["decision"]
    lines = [f"## Static release gate — {result}", ""]
    if result == "ERROR":
        return "\n".join(lines + ["Check the base export, policy, and pinned wheel.\n"])
    lines.extend([
        f"Verified routes: **{report['pages_verified']}/{report['pages_expected']}**",
        "",
    ])
    if report["findings"]:
        lines.extend(["| Route or export file | Finding | Suggested check |", "| --- | --- | --- |"])
    for row in report["findings"]:
        path = row["location"]
        safe = path if re.fullmatch(r"/?[A-Za-z0-9_./%-]{0,180}", path) else "(see JSON report)"
        code = row["code"]
        hint = NEXT_ACTION.get(code, "Review the rule on the affected route.")
        lines.append(f"| `{safe}` | `{code}` | {hint} |")
    if len(lines) > 4:
        lines.append("")
    proposal = report.get("proposal")
    if proposal and proposal["status"] != "UNCHANGED":
        lines.extend(["", "### Policy proposal"])
        if proposal["status"] == "INVALID":
            lines.append("The proposed policy is invalid. See the JSON report for the reason.")
        else:
            lines.append("The approved policy remains in force. The proposed policy is advisory.")
            lines.append("")
            lines.append("| Route | Change | Updated fields |")
            lines.append("| --- | --- | --- |")
            changes = proposal["changes"]
            for row in changes["routes"]:
                path = urlsplit(row["route"]).path or "/"
                safe = path if re.fullmatch(r"/?[A-Za-z0-9_./%-]{0,180}", path) else "(see JSON report)"
                fields = ", ".join(sorted(row.get("fields", {}))) or "—"
                lines.append(f"| `{safe}` | {row['change']} | {fields} |")
            if not changes["routes"]:
                lines.append("| — | — | — |")
            if changes["sitemap"] is not None:
                lines.extend(["", "The sitemap path changes. See the JSON report."])
            result = proposal["candidate"]["result"]
            lines.extend(["", f"Candidate under proposed policy: **{result}**."])
        lines.append("")
    lines.append("Scope: exported HTML and sitemap under the reviewed static route policy.")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wheel", required=True, type=Path)
    parser.add_argument("--policy", required=True, type=Path)
    parser.add_argument("--proposed", type=Path)
    parser.add_argument("--base", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--json", required=True, type=Path)
    args = parser.parse_args()

    try:
        report = evaluate(args.wheel, args.policy, args.base, args.candidate, args.proposed)
    except (OSError, RuntimeError, ValueError) as error:
        report = {"format": "wgg-static-release-gate/v2", "decision": "ERROR"}
        print(f"Gate configuration or input error ({type(error).__name__}).", file=sys.stderr)

    args.json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    summary = render_summary(report)
    print(summary, end="")
    if summary_path := os.getenv("GITHUB_STEP_SUMMARY"):
        with open(summary_path, "a", encoding="utf-8") as stream:
            stream.write(summary)
    return EXIT_CODES[report["decision"]]


if __name__ == "__main__":
    sys.exit(main())
