"""Compare two committed exports and optionally export a reviewed policy."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

# Pinned adapter from the public Astro pilot at 34eb1c5.
GATE_SHA256 = "12b1a39b01939b7699da342bc05939bb6192b0f6081eb484b2968f61538cad07"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load_gate(path):
    if sha(path.read_bytes()) != GATE_SHA256:
        raise ValueError("Unexpected gate digest")
    spec = importlib.util.spec_from_file_location("gate", path)
    gate = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gate)
    return gate


def checked(root, relative):
    current = root
    for part in relative.split("/"):
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}", part):
            raise ValueError("Expected a relative checkout path")
        current = current / part
        if current.is_symlink():
            raise ValueError("Symlink in checkout path")
    return current


def revision(root):
    return subprocess.check_output(
        ["git", "-C", str(root), "rev-parse", "--verify", "HEAD"], text=True
    ).strip()


def evaluate(gate, wheel, work, temp, env):
    base = work / "baseline"
    candidate = work / "candidate"
    approved = checked(base, env["POLICY_PATH"])
    proposal = checked(candidate, env["POLICY_PATH"])
    baseline_export = checked(base, env["EXPORT_PATH"])
    candidate_export = checked(candidate, env["EXPORT_PATH"])
    if not approved.is_file() or not proposal.is_file():
        raise ValueError("Missing policy")
    _, approved_digest = gate.read_policy(approved)
    frozen = temp / "approved.json"
    frozen.write_bytes(approved.read_bytes())
    report = gate.evaluate(wheel, frozen, baseline_export, candidate_export, proposal)
    binding = {
        "repository": env["GITHUB_REPOSITORY"],
        "base": revision(base),
        "candidate": revision(candidate),
        "implementation": env["IMPLEMENTATION"],
        "gate_sha256": GATE_SHA256,
        "policy": env["POLICY_PATH"],
        "export": env["EXPORT_PATH"],
        "approved_sha256": approved_digest,
        "proposed_sha256": report["proposal"].get("sha256"),
        "report_sha256": sha(json.dumps(report, sort_keys=True).encode()),
    }
    digest = sha(json.dumps(binding, sort_keys=True).encode())
    receipt = {"inputs": binding, "digest": digest, "report": report}
    output = temp / "route-review"
    output.mkdir()
    requested = env.get("APPROVAL_DIGEST", "")
    decision = report["decision"]
    if requested:
        advisory = report["proposal"].get("candidate", {})
        if (env["GITHUB_EVENT_NAME"] == "workflow_dispatch" and requested == digest
                and advisory.get("result") == "MATCHES"
                and advisory["pages_expected"] == advisory["pages_verified"]
                and not advisory["findings"]):
            data = proposal.read_bytes()
            if sha(data) != binding["proposed_sha256"]:
                raise ValueError("Proposal changed during review")
            (output / "approved-policy.json").write_bytes(data)
            decision = "EXPORTED"
        else:
            decision = "REFUSED"
    receipt["outcome"] = decision
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    summary = gate.render_summary(report)
    summary += f"\nReview digest `{digest}`\n\nWorkflow outcome **{decision}**\n"
    with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
        stream.write(summary)
    with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as stream:
        stream.write(f"decision={decision}\ndigest={digest}\n")
    print(f"Route policy {decision} · {digest}")
    return {"EXPORTED": 0, "REFUSED": 2, **gate.EXIT_CODES}[decision]


if __name__ == "__main__":
    try:
        module = load_gate(Path(__file__).with_name("gate.py"))
        temp_dir = Path(os.environ["RUNNER_TEMP"])
        status = evaluate(module, temp_dir / "engine.whl", Path.cwd(), temp_dir, os.environ)
    except (ValueError, TypeError, OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Review failed ({type(error).__name__}). Check inputs and export layout.", file=sys.stderr)
        status = 1
    sys.exit(status)
