# AI Change Guard

## Undo part of a saved agent edit

[Try the browser simulation](https://autominhlinh.github.io/web-growth-guard-examples/recovery.html) or [connect a local client](recovery/CLIENTS.md). Select a line range from the recovery plan, preview the changes and export to a new folder. Checkpoint history helps you review age and disk usage without automatic deletion.

In a maintainer trial on two isolated copies of saved pages, we introduced a wrong canonical link alongside a useful agent change, then made later edits. Exporting just the link restored the original target while keeping the useful change and later work on both copies. Editing the same link again blocked recovery in both trials. No live sites or independent users were involved.

**Did the agent touch my unfinished work? Did the tests run against the files I have now?**

Review a local coding task with a small file policy. Keep an independent clean reference to detect edits to existing work. Check a recovery copy without writing to it. Hand a read-only verdict to another agent over MCP.

## New in 0.6.0

Run `node recovery/race.mjs` from the portable ZIP to test two competing writers. [Configure automatic capture and browse the timeline](recovery/QUICKSTART.md). Coordinated writers sharing a private local parent reserve selected files before editing. A busy file blocks the second launch. Other programs can still modify these files. Use a separate backup.

### More ways to get started

Run `node recovery/start.mjs` for a disposable recovery tour. [Capture selected text automatically around one trusted command](recovery/QUICKSTART.md), preview file differences in VS Code or opt into scoped MCP checkpoints. Private vaults contain plaintext. Keep them outside the project and away from other writers. No automatic restore or background monitoring.

Run `node recovery/safety.mjs` to verify 12 recovery decisions. Export the same exercise for another agent with `node recovery/safety.mjs tasks`. See the [scoring guide](recovery/QUICKSTART.md#evaluate-safety-decisions).

## Choose a workflow

- [Download the VS Code extension](https://github.com/autominhlinh/web-growth-guard-examples/releases/download/change-guard-v0.6.0/ai-change-guard-0.6.0.vsix). Use **Extensions → Install from VSIX** and the [review and recovery commands](https://github.com/autominhlinh/web-growth-guard-examples/blob/change-guard-v0.6.0/change-guard/editor/README.md).
- [Download the standalone Agent Skill](https://github.com/autominhlinh/web-growth-guard-examples/releases/download/change-guard-v0.6.0/ai-change-guard-skill-0.6.0.zip). Verify SHA256SUMS, inspect the archive and copy its complete ai-change-guard directory into an unused project skills location below. The standalone CLI includes the parsers. The source directory alone requires dependencies.
- For the CLI, MCP tool, demo and optional stop adapters, choose the full ZIP. Start a fresh session before editing. Older sessions require their original CLI.
- [See how we review this repository](https://github.com/autominhlinh/web-growth-guard-examples/blob/change-guard-v0.6.0/.github/workflows/change-guard-review.yml). PRs affecting Change Guard run the base revision against the proposed merge. The summary preserves the actual verdict. Unexpected automation edits or other blocks fail CI. Changes to the two guard workflows require manual inspection even when CI succeeds. This workflow runs inside the PR and is not an independent security boundary.

## Try it in 30 seconds

Use Node.js 22 or newer. The [portable ZIP for Windows, macOS and Linux](https://github.com/autominhlinh/web-growth-guard-examples/releases/download/change-guard-v0.6.0/ai-change-guard-0.6.0.zip) includes the language parsers and MCP SDK. In a source checkout, first run `npm ci --ignore-scripts` in this directory and follow the build steps below before installing the skill. From this directory or the extracted [offline ZIP](https://github.com/autominhlinh/web-growth-guard-examples/releases/tag/change-guard-v0.6.0), run

```sh
node demo.mjs my-first-review.html
```

Open the new HTML file locally or print it to PDF. Use a fresh filename or omit it for console output only. The demo creates a temporary card component setting and changes it from one column to two. A real check clears the missing evidence warning. Changing the value again makes that evidence stale. Editing an unrelated billing file adds a second blocker. Everything in the demo is fictional.

## Install one project skill

Review the files first. Choose **one** line and replace the project path. The ZIP needs no npm install.

```sh
node install.mjs codex /path/to/project
node install.mjs claude /path/to/project
node install.mjs cursor /path/to/project
```

This creates a new `ai-change-guard` directory inside the project's `.agents/skills`, `.claude/skills` or `.cursor/skills`. Existing skills are preserved. Install before capturing a baseline. In clients with skill support, try “Use ai-change-guard to change only the card layout. Preserve my local edits. Verify the card test before handing back.” See the [skill instructions](ai-change-guard/SKILL.md) for the decision process. Client discovery varies by version.

## Protect a Git worktree

Start a **new** session for this version. Keep the tool and session outside the worktree. Use a trusted, committed Git root with an approved policy such as [example.json](example.json). For example, in Bash

```sh
G=ai-change-guard/scripts/guard.mjs
node "$G" git-start ../work ../session example.json
# Make the agreed edit in ../work. Keep Git staging and commit separate.
node "$G" review ../work ../session
node "$G" report ../work ../session ../change-review.html
```

In PowerShell, use `$G = 'ai-change-guard/scripts/guard.mjs'` and the same Node commands. The standalone report omits paths, rule labels, code and Git object IDs. It retains the review exit status, refuses overwrites and has no external assets or scripts.

Git mode protects staged, unstaged and untracked work already present. A file may count in two categories. Renames protect both ends. A later change to HEAD or the index blocks handoff even when working files match. Checks are tied to both states. Git mode runs read-only Git commands without optional locks. Git may invoke locally configured filters. Only use it with trusted repositories and settings. Start before editing. Use folder mode for untrusted snapshots or repositories without a commit.

Git mode requires regular tracked files and a complete index. Conflicts, submodules, links, sparse or assume-unchanged entries and diagnostics can stop capture. Git-ignored files have no prior-edit classification from Git. The regular snapshot still checks covered files, including ignored files. Work on a quiet copy and retain a real backup.

## Optional stop reminders

Use [the project hook examples](HOOKS.md) for Codex, Claude Code or Cursor. A reminder requests one follow-up when a scoped review needs attention. A hook never stages, restores, commits, tests or deploys. The ZIP does not install hooks automatically.

## What changed in the code?

The local Acorn parser compares JavaScript function names, parameter shapes, named exports and literal HTTP calls on app, router or server. JSON checks cover paths in OpenAPI JSON and fields in common object schemas. Lost API operations, literal routes, named exports or schema fields and new required fields block review. A changed function signature needs manual review. Only digests of recognized symbols are stored. No project code is evaluated by the parser.

| Source | Examples of changes flagged |
|---|---|
| PHP and Laravel | Named functions, public controller signatures, literal Route calls, config keys, Schema drops and table column operations |
| WordPress | Hooks, shortcodes, post types, theme support, nav menus, REST registration, missing permission callback key and option writes or deletes |
| TypeScript | Named exports, parameter types, interface fields and newly required properties |
| React | Named components, destructured props, literal JSX Route paths and Link destinations |

For example, removing a literal route or a WordPress shortcode blocks handoff. A controller target change on an existing route needs review. The parser reads syntax without loading a PHP application or running TypeScript. It cannot infer all dynamic registrations, grouped route prefixes, callback behavior, type compatibility or actual authorization. Always verify live behavior separately. Changed supported inputs above 512 KiB, with parse errors or too many symbols, receive ANALYSIS_INCOMPLETE. Files outside these formats still receive path checks.

## Run a guarded edit

Keep your policy, session and trusted tools outside the project. This shell example assumes three separate copies. **clean** is the same revision without your edits. **backup** is a recoverable copy with your edits. **work** is the one you intend to change.

```sh
G=ai-change-guard/scripts/guard.mjs
set -C  # refuse to overwrite a policy file
echo '{"allow":["src/card.js"],"protect":["src/billing/"],"checks":["card"],"maxChanges":1}' > task.json
node "$G" start ../work ../session task.json ../clean
node "$G" recovery ../work ../session ../backup
# After the agreed edit, use a trusted test command available in your project.
node "$G" prove ../work ../session card -- node --test test/card.mjs
node "$G" review ../work ../session
```

Use a fresh policy file. Omit the final clean directory only if prior edits cannot be identified. The session is created once in an existing parent. Never commit it. Use `review ... --paths` privately to see path-level reasons. A backup MATCH verifies the covered files against the starting snapshot. It does not test restoration, database recovery or deployment.

| Result | Exit | Next step |
|---|---:|---|
| PASS | 0 | Review measured changes and test coverage |
| UNCHANGED | 0 | Confirm the intended work actually happened |
| BLOCK | 1 | Resolve missing evidence or ask the owner about the conflict |
| ERROR | 2 | Fix the input or coverage problem before deciding |
| REVIEW | 3 | Inspect changes to routes, tests, configuration or dependencies |

`allow` and `checks` are required. Use case-sensitive exact files or slash-terminated directories relative to the project. No globs. `protect` overrides scope. The default change budget is 25 paths. Deletions, changes to earlier edits, automation, common data and credential paths block even inside allowed folders. A rename counts as a deletion plus an addition. These are filename heuristics. For URL-level impact, use [Web Growth Guard Agent Tools](https://github.com/autominhlinh/web-growth-guard-examples/tree/main/launch-checker/agent-tools) on rendered builds and verify actual redirects separately.

## Read-only MCP by default

Use the ZIP's `server.cjs` or the locally built `dist/server.cjs` as a stdio process. Configure only a trusted project. Example client entry

```json
{"command":"node","args":["/tools/server.cjs","/projects/work","/private/session"]}
```

In this default configuration the single tool `review_change` takes no arguments. It returns aggregate counts, gate and evidence states. The client cannot select paths, start sessions or run commands. No client settings are written. [Opt into recovery](recovery/QUICKSTART.md#optional-mcp-recovery) only with a private vault and an explicit file list.

## Pull requests

Compare two disjoint export folders with `node ai-change-guard/scripts/guard.mjs ci BEFORE AFTER POLICY`. The [example policy](example.json) deliberately has no command checks. Run test jobs separately. The stateless action cannot satisfy evidence labels, so a nonempty checks list blocks. Example step for a Linux job with Node.js 22+, separate folders and a policy from the trusted base

```yaml
- uses: autominhlinh/web-growth-guard-examples/change-guard@change-guard-v0.6.0
  with:
    before: baseline
    after: candidate
    policy: baseline/guard-policy.json
```

Pin the action to its reviewed full commit SHA in production. Use read-only permissions, disable persisted checkout credentials and keep candidate code out of privileged jobs. The repository action installs the locked parser with lifecycle scripts disabled. The extracted ZIP runs offline. The action does not execute candidate scripts or publish comments.

## What the evidence means

- Work on stable, local trees you control. Avoid concurrent writers. This is a review aid. It cannot prevent writes, detect changes undone between scans, determine authorship or stop someone who can tamper with the session.
- Covered files include untracked and ignored files except entries named `.git` and `node_modules` (case insensitive). Empty directories, timestamps, ownership and ACLs are outside coverage. File bytes and executable bits count. Unsupported names, links, special files or limits fail the scan. Limits are 20,000 entries, 48 directory levels, 16 MiB per file, 256 MiB total and an 8 MiB baseline.
- Keep sessions private. They contain paths, hashes, rules and check metadata. Reports omit paths by default. There is no network client or telemetry in the scanner. Avoid sharing reports without review.
- Only `prove` runs an operator-supplied check. Use an approved executable and arguments. It inherits local permissions and environment, has no built-in timeout and suppresses output. Run untrusted code separately in isolation. Each check records the observed exit and a digest of the command and file state. The latest result per label counts. Changes to covered files during a check invalidate it. Labels are user-selected and command suitability needs human review.
- A PASS does not authorize a merge or deployment. No auto-restore, automatic upload, secret content scan or security guarantee.

A complete example is available in [the PR workflow template](https://github.com/autominhlinh/web-growth-guard-examples/blob/change-guard-v0.6.0/change-guard/review-pr.yml). Place your reviewed policy on the base branch before enabling the workflow.

## Reproduce the benchmark

`node benchmark.mjs` runs **46 deterministic synthetic cases** covering path boundaries, additions, deletions, protected edits, sensitive filenames, mode changes, stale checks and ordinary edits. Each asserts an expected verdict and, when specified, the reason. These tests measure regression behavior on known examples. They provide no field accuracy estimate.

Run `node framework-test.mjs` for 38 additional PHP, WordPress, TypeScript and React scenarios.

For the SDK integration tests and ZIP, use a repository checkout. Run the following from `change-guard` with Node.js 22 or 24 and Python 3.11+.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm --prefix ../launch-checker ci --ignore-scripts --no-audit --no-fund
npm --prefix ../launch-checker/agent-tools ci --ignore-scripts --no-audit --no-fund
node build.mjs
node --test test.mjs editor/test-editor.cjs
node framework-test.mjs
python3 package.py
```

MIT licensed. The ZIP includes dependency notices. [Report a reproducible issue](https://github.com/autominhlinh/web-growth-guard-examples/issues/new) with a synthetic example, Node.js version, expected gate and observed reason codes. Leave out real session files, customer data and credentials.
