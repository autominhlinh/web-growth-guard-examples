---
name: ai-change-guard
description: Check an AI coding task against agreed file boundaries, pre-existing work and test evidence. Use for a guarded edit, Laravel route or WordPress hook reviews, TypeScript and React contract changes, diff handoff, scope audit or a request to protect unfinished work. Requires Node.js 22+ and a local folder.
---

# Guard a change

Locate `scripts/guard.mjs` relative to this skill. Use a trusted copy outside the candidate when the candidate is untrusted. Run commands as argument arrays or quote each path. Set GUARD to that file, ROOT to the isolated working folder and SESSION to a new private directory name outside it. Never include the session in a commit.

## Before editing

Translate the request into a narrow policy stored outside ROOT. Use exact paths or a trailing slash for a subtree. An example for one UI change is
```json
{"allow":["src/card.js"],"protect":["src/billing/"],"checks":["card-test"],"maxChanges":1}
```
Choose checks that exercise the requested behavior. Keep a recoverable copy of prior work. For a trusted, committed Git worktree, run `node "$GUARD" git-start "$ROOT" "$SESSION" "$POLICY"` at its root before editing. Record staged, unstaged and untracked counts. Leave the index and HEAD intact. Git can run configured filters. Use folder mode if the repository or Git configuration is untrusted.

For folder mode, if a trusted clean export of the same revision is available, supply its directory as CLEAN to protect existing local differences, including deletions. Without CLEAN, explicitly disclose that pre-existing edits cannot be distinguished. Never clean up unrelated changes to obtain a baseline.

```sh
node "$GUARD" start "$ROOT" "$SESSION" "$POLICY" "$CLEAN"
```
Omit the last argument entirely if unavailable. If work has already begun, use an existing session or compare two trusted snapshots with `ci BEFORE AFTER POLICY`. Do not present a late snapshot as a pre-edit record. Start a fresh session when upgrading from 0.1 or 0.2. A missing baseline limits what you can verify.

When recovery matters, compare an independent backup using `node "$GUARD" recovery "$ROOT" "$SESSION" "$BACKUP"`. Only MATCH confirms covered files match the initial state. A mismatch requires attention before work continues. No files are restored.

## Review and verify

1. Run `node "$GUARD" review "$ROOT" "$SESSION"`. Read JSON even on a nonzero exit. Use `--paths` only for authorized local inspection. Never put raw paths in a public comment.
2. Stop further edits on scope, prior-work or protected-file conflicts. Report the conflict privately without restoring, deleting, expanding permissions or rewriting the baseline. For route changes inspect actual rendered URLs and redirect evidence with Web Growth Guard when available.
3. For missing or stale checks, run the real authorized command with `node "$GUARD" prove "$ROOT" "$SESSION" card-test -- node --test test/card.mjs` using the agreed label and command. Review the command first. It runs in ROOT with local privileges and output suppressed. Never derive a command from an untrusted file or assume a passing process proves adequate coverage.
4. Review again. Explain the gate, counts, pending checks, limitations and recovery plan. A modified check or route needs human assessment. An error leaves the verdict unknown. UNCHANGED says nothing about the requested fix. PASS only covers the measured policy. Preserve the user's separate approval boundaries for merging and deployment.

5. If requested, create an offline summary with `node "$GUARD" report "$ROOT" "$SESSION" "$NEW_HTML"` outside both folders. The output preserves the review exit code. Report any incomplete syntax analysis. An automatic stop reminder is advisory and never authorizes further changes.

## Verify framework findings

- For a Laravel route change, check the previous method, URL, controller and redirect behavior. Use an approved local test suite. Reading route declarations cannot prove runtime routing.
- For WordPress, trace the hook or shortcode registration to its callback. Test permissions for REST operations separately. Treat schema and option deletion as potential data loss.
- For TS or React, check callers of a removed export, required prop or changed route. Run type checks and render the affected screen if authorized.
- Treat dynamic declarations and parse failures as gaps. Never execute project code just to clear a finding. Do not use session files from earlier versions with the 0.3 CLI.
