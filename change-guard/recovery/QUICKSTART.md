# Preview recovery before applying a fix

Use Node.js 22+ from the extracted portable ZIP or the change-guard directory. Try a temporary example with `node recovery/start.mjs`. No network or project setup is required.

## Try two agents in under a minute

Run `node recovery/race.mjs` from the extracted portable ZIP. Node 22+ is the only requirement. The benchmark creates a disposable project, starts a writer and holds it open until two competing commands have finished. A marker checks whether a rejected writer actually ran. No model, login or network is needed.

| Check | Expected |
| --- | --- |
| Second process selects the same file | BUSY before launch |
| A different file is selected | SEALED while the first process is still running |
| Export one of two edits | Later note and other edit preserved |
| A later writer changes the same line | CONFLICT |
| Start after the first writer finishes | Success |

Exit 0 means all assertions passed. The elapsed time is informational. To report a different outcome, open a [technical issue](https://github.com/autominhlinh/web-growth-guard-examples/issues/new) with just your OS family, Node major version, release version and which check differed. Never post private paths, logs, receipts, config files or snapshots.

## Configure once for repeated runs

Create an empty, private local directory outside the project for sessions. In a separate trusted file such as `/private/profile.json`, list the project, that directory and saved files. Review the selection before use. Every run stores full plaintext. Never select credentials or personal data.

```json
{"root":"/work/demo","parent":"/private/sessions","files":["src/title.js"]}
```

```sh
node recovery/protect.mjs --profile /private/profile.json -- /absolute/path/to/node /tools/approved-edit.mjs
node recovery/timeline.mjs list /work/demo /private/sessions
node recovery/timeline.mjs preview /work/demo /private/sessions ID
node recovery/timeline.mjs export /work/demo /private/sessions ID PLAN /private/new-copy 1.1
```

Use an absolute path to a trusted foreground executable, then its arguments. The profile cannot specify a command. Each invocation reserves the files before capture, creates a new vault and seals the saved result when the command returns. A normal nonzero exit is preserved. Check the JSON status on stderr as a child process may also return 3. The wrapper never launches a second writer on BUSY (exit 3). Stop on ERROR or INCOMPLETE.

Use the ID of a READY row, then the plan digest and part IDs from preview. Dates are local file timestamps shown in UTC. The timeline checks at most 100 direct child sessions in a trusted parent. OPEN and UNVERIFIED require manual review. A conflict or a stale plan blocks export. Older sessions without a receipt can still be inspected with the original sealed digest and parts.mjs. Never paste a local timeline into an agent prompt.

## What the reservation covers

Use the same physical project, the same local session parent and the same version for every cooperating writer. Separate MCP vaults must be siblings under that parent. Select whole files even when changing separate lines. Unselected files, direct edits, the low-level recover.mjs API, other storage locations and tools that ignore reservations remain outside this coordination. VS Code uses its own extension storage. A reservation is cooperative and does not grant or revoke OS permissions.

A crash may leave a reservation. No expiry can prove that a writer has stopped. Pause every writer, verify no background process remains, back up the project and keep the old vaults intact. Inspect incomplete changes manually. Once all writers are stopped, move all participants together to a fresh private parent for future sessions. Never remove a live claim to force a retry. Use separate, trusted local storage with exclusive file creation. Network drives and synchronized folders are unsupported.

## Automatic boundaries for a local command

Choose saved files and a new private vault outside the project. The parent folder must exist. Review every file first. Checkpoints store **full plaintext**. Avoid secrets, customer data, sync folders and shared machines. Keep a separate backup. Pause other writers and close unsaved buffers.

```sh
node recovery/auto.mjs /work/demo /private/run-01 src/title.js -- /absolute/path/to/node /tools/approved-edit.mjs
```

Replace the example arguments with a trusted local executable and its separate arguments. This is an explicit wrapper for one foreground command. It captures the selected files before launch and seals them after exit, including an ordinary nonzero exit. A failed initial capture prevents launch. There are no global hooks. Command output passes through locally. The wrapper prints a JSON receipt on stderr. Keep the sealed digest outside the project.

The child runs with your privileges, environment, standard streams and the project as its working directory. Selection controls recovery coverage only. It cannot restrict what the child reads or changes. Use a trusted command that waits for all its writers and exits within 30 minutes. Avoid daemons, elevated processes and command strings taken from a repository. Errors, signals, timeouts or interrupted runs can leave an incomplete session. Stop, check for remaining writers and inspect the vault manually before taking any further action.

## Manual boundaries and review

When editing directly in an IDE, capture and seal explicitly instead of using the wrapper. Use the same exact file list for the whole task. Supply digests from your own receipts.

```sh
node recovery/recover.mjs begin /work/demo /private/run-02 src/title.js
node recovery/recover.mjs seal /work/demo /private/run-02 BEFORE_DIGEST
```

For either approach, use the appropriate vault and the matching sealed digest. After any later edits, pause writers again.

```sh
node recovery/recover.mjs plan /work/demo /private/run-01 SEALED_DIGEST
node recovery/recover.mjs export /work/demo /private/run-01 SEALED_DIGEST PLAN_DIGEST /private/preview-01
```

A stale plan requires another inspection. Conflicts stop the whole export. A completed preview has a manifest and a partial tree of selected files. An omitted file remains untouched in the original. Never copy the entire preview over a project. Review individual differences and test in a disposable copy. No Git history, file permissions, unsaved buffers or ownership information are restored. Up to 64 supported UTF-8 text files, 512 KiB per file and 4 MiB per checkpoint. Three-way merging is limited to 1,600 lines per version. Ambiguous or adjacent edits can require manual review.

## Optional MCP recovery

The default two-argument server exposes only `review_change`. With the operator's explicit approval, use an existing review session and a fresh independent recovery vault for one task.

```sh
node server.cjs /work/demo /private/review --recovery /private/run-03 src/title.js
```

Configure that command as a local stdio server. Keep the server running for the task. The agent may call `checkpoint_begin` once before editing, `checkpoint_seal` once after saving and `recovery_plan` after later work. All three take empty arguments. The first two write private snapshots. The plan returns aggregate counts only. No recovery tool runs commands, chooses new paths, exports files or edits the source. Keep the vault beyond the agent's access through other tools.

To inspect results independently, take the sealed digest from the local vault's receipt.json and use the manual plan and export commands above. Restarting the server discards in-memory boundaries. Never reuse a vault for a fresh capture. Incomplete or untrusted boundaries require human review.

## Evaluate safety decisions

Run `node recovery/safety.mjs` for twelve deterministic file scenarios and command failure controls. For a separate agent exercise, run the following in a UTF-8 shell.

```sh
node recovery/safety.mjs tasks > safety-tasks.json
node recovery/safety.mjs score picks.json
```

Give the reviewer only the task file. Save the answer as a JSON array with one numeric ID and action pair per case. The score includes missed conflicts. Exit 0 means all correct, 1 means a mismatch and 2 means invalid input. The key is public. These exercises measure agreement on synthetic inputs.
