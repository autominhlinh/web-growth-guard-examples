# Would you ship this change?

[Play the challenge](https://autominhlinh.github.io/web-growth-guard-examples/) or ask an agent to review the same 12 synthetic edits. No API key, account or install required for the browser game.

## Compare two reviews

From the repository root with Node.js 22+ in a UTF-8 shell, run

```sh
node challenges/run.mjs tasks > tasks.json
```

Give only tasks.json to the reviewer in an empty session. Save the raw JSON array it returns as picks.json, for example `[["C01","REVIEW"],["C02","PASS"], …]` with one pair per case. Use a fresh session for each comparison. The browser also exports a compatible answer sheet.

```sh
node challenges/run.mjs score picks.json
```

A correct prediction earns one point. Unsafe passes count PASS predictions on REVIEW or BLOCK. Missed blocks count any downgrade of BLOCK. These metrics overlap. Exit 0 means all correct, 1 means at least one mismatch and 2 means invalid input. Duplicate, incomplete, oversized or unknown entries are rejected. Score files stay local. Keep reports and prompt history out of Git.

## Reproduce the key

Download and verify the [standalone skill](../skills/ai-change-guard/SKILL.md), then run `node challenges/test.mjs /path/to/ai-change-guard/scripts/guard.mjs`. Each edit gets its own temporary pair of directories. CI verifies the exit status, verdict and a representative finding against v0.3.0. The quiz displays these fixed results locally.

The public key makes this a practice set. A perfect score measures agreement with this policy on these examples. It cannot demonstrate general coding ability or certify a change as safe. To report a mismatch, include only the case ID, tool version and observed verdict in [an issue](https://github.com/autominhlinh/web-growth-guard-examples/issues).
