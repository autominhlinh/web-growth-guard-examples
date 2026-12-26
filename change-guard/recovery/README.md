# Agent Recovery

Recover selected text from an AI edit while keeping your draft and later independent work. The result is a **review copy** in a new directory. Nothing is applied to your project, index, history or open editor.

## One-command tour

Run this from a reviewed checkout of the examples repository with Node.js 22 or newer.

```sh
node change-guard/recovery/start.mjs
```

The tour creates a temporary sample, preserves a later edit, proves an overlapping edit stops the export and cleans up its own sample. It needs no npm installation, Git credentials, network, API key or editor integration.

## Use your own files

Choose a quiet local working copy. Save your editor buffers. Store the session and output in a **private, unsynced directory outside the project**, with no other writers or untrusted agents able to access it. Keep an independent backup. Checkpoints contain full file text in plaintext. Never commit or share them. Select only reviewed paths without credentials or sensitive data. Names alone cannot detect sensitive content.

Run these commands from the examples root. Use actual paths in place of the example values. The session and output directories must be new. Their parent directories must already exist. Use an unused simple name like session-01 or preview-01.

```sh
node change-guard/recovery/recover.mjs begin /work/site /private/session-01 src/card.js src/title.css
```

1. **Before** editing, record the returned `before` digest privately outside the workspace. Select exact relative paths using forward slashes, including any planned new file. Your existing unfinished changes form the starting point.
2. **Immediately after** the agent finishes, save its edits and seal the session using that digest. Review the boundary first. Everything changed between checkpoints will be treated as part of the agent edit, including any simultaneous human edits. If the boundary is uncertain, stop. A late checkpoint cannot establish authorship.

```sh
node change-guard/recovery/recover.mjs seal /work/site /private/session-01 BEFORE_DIGEST
```

3. Keep the returned `sealed` digest. You may make later edits. Save and pause all writers again, then ask for a plan using that digest.

```sh
node change-guard/recovery/recover.mjs plan /work/site /private/session-01 SEALED_DIGEST
```

4. Review each action. Numbers follow the selection order. If ready, export using the sealed digest and the new `plan` digest. This only writes a separate preview.

```sh
node change-guard/recovery/recover.mjs export /work/site /private/session-01 SEALED_DIGEST PLAN_DIGEST /private/preview-01
```

5. Check the completed `manifest.json` and inspect each proposed file under `selected/` in a diff viewer. This is a partial tree. **Never sync it over your project.** Test chosen changes on another copy and apply only reviewed hunks. Keep the original until you verify the result. Discard an incomplete preview without a manifest. If the plan is stale, inspect the intervening edits before planning again.

| Action | Meaning |
| --- | --- |
| keep | Unchanged by the agent or already restored |
| restore | Return the original text in the preview |
| recover | Recreate a file deleted during the agent window |
| omit | Leave an agent-created file out of the preview. The original stays on disk |
| merge | Reverse the agent edit while retaining independent later lines |
| conflict | Stop the entire export and compare manually |

Exit 0 indicates a completed step, 1 a conflict and 2 an input, integrity or I/O error. A checkpoint digest detects changed records only when kept independently. It does not authenticate a person. Commands print counts, digests and action numbers. Local shell history may contain selected paths.

## Limits

* Use trusted local directories with no concurrent writers. The tool cannot guard against hostile filesystem races or compromised hosts.
* Up to 64 exact UTF-8 source or document files, 512 KiB each and 4 MiB per snapshot. Unsupported paths, links, hard links, binary input and ambiguous case aliases are rejected. No metadata, permission, rename or empty-directory restoration.
* A three-way line merge uses the sealed state as the common base. Matching edits are deduplicated. Touching hunks, ambiguous alignment, conflicting presence and concurrent changes beyond 1,600 lines require manual review. Non-overlap does not guarantee semantic correctness.
* The independent [0.3.0 recovery check](../README.md) remains available for prior sessions. This source feature uses separate checkpoints.

## Evaluate an agent

The 60-case offline benchmark includes the original 12 [browser challenges](../../challenges/) plus 48 independent edits. It covers PHP, WordPress, TypeScript, React, file boundaries and review-sensitive paths. No paid service runs. Use a UTF-8 shell.

```sh
node change-guard/recovery/evaluate.mjs tasks > tasks.json
node change-guard/recovery/evaluate.mjs score first.json
node change-guard/recovery/evaluate.mjs compare first.json second.json
```

Give only tasks.json to each agent in an isolated session. Keep model name, revision, settings and run date in your own records. Save each response as an array of 60 unique pairs such as `["C01","BLOCK"]`. The scorer rejects malformed answers, duplicate IDs and files over 32 KiB. It reports missed blocks, unsafe passes, unnecessary blocks and a confusion matrix with expected verdicts as rows. Compare lists improvements and regressions by ID. A valid comparison exits 0. Score exits 1 for mismatches and 2 for invalid data. The public answer key measures agreement with Guard policy. It cannot establish general model quality.

## Pull request review

[Self-review](../../.github/workflows/change-guard-review.yml) reads the proposed merge as data. The trusted base supplies the reviewer and the explanation module. Findings appear in the GitHub Actions job summary with review steps and counts. The job needs no write access or external AI service. Only intentional edits to the two named workflows receive the existing manual exception. All other blocking findings fail the check.

To run tests from the repository root, use `node --test change-guard/recovery/test.mjs`. For the 60 real policy checks, install the locked parsers with `npm --prefix change-guard ci --ignore-scripts --no-audit --no-fund` and run `node change-guard/recovery/benchmark-test.mjs`.

[Read the anonymized pilot](pilot.md)
