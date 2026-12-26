# AI Change Guard for VS Code

## Browse earlier edits

Run **AI Change Guard: Browse Recovery Timeline** in a trusted local folder. Choose a READY entry by capture time, select individual changes, then review read-only diffs. Export writes a separate copy. OPEN, UNVERIFIED and CONFLICT entries need manual review. The timeline examines up to 100 checkpoints in extension storage. Earlier checkpoints without receipts remain available through their original session.

A capture reserves the selected files for cooperating sessions in the same extension storage. Seal before detaching. If another session holds a file, pause editing and talk to its owner. CLI and MCP sessions using another storage location do not share these reservations. Interrupted sessions may require manual inspection. Keep backups.

## Preview a recovery

Use **AI Change Guard: Show Checkpoint History** to check storage use and review older checkpoints. The age threshold is a reminder only. Nothing is automatically deleted.

[Try the interactive sample](https://autominhlinh.github.io/web-growth-guard-examples/recovery.html) before working on a project.

1. Save your work in one trusted local folder. Run **AI Change Guard: Capture Recovery Checkpoint** and choose saved text files before the agent edits. Keep a separate backup. This command saves full plaintext in local extension storage. Exclude credentials and sensitive files.
2. Pause other writers. When the agent finishes, save files and run **AI Change Guard: Seal Agent Edit**. Every selected change during this interval is treated as the agent’s work.
3. After later edits, save again. Run **AI Change Guard: Preview Recovery**. Select one or more changes within each file with Space and press Enter. Each read-only diff compares the current file on the left with the proposed text on the right. An empty side may represent a missing file. Check the action label.
4. Review the tabs. Choose **Export selected** to write a new, partial copy outside the project. Its manifest opens in the editor. Conflicts stop the export and stale plans require another preview. No edits are applied to the source.
5. **AI Change Guard: Detach Recovery Checkpoint** expires previews and disconnects the session. Private files remain in extension storage. Do not share the vault or sync the preview over your project.

This file-level workflow supports up to 64 UTF-8 source and document files. Use the [command wrapper](https://github.com/autominhlinh/web-growth-guard-examples/blob/change-guard-v0.6.0/change-guard/recovery/QUICKSTART.md) for automatic capture around a foreground command. No global hook is installed.

## Check file scope

Start a review before an agent edits your files. Use one trusted local folder, a private policy and a small working copy.

1. Save open files and keep a separate recovery copy. Run **AI Change Guard: Start a Local Review** from the Command Palette. Select a JSON policy. For example, to restrict work to one component, save the following outside the workspace.

```json
{"allow":["src/Card.tsx"],"checks":[],"maxChanges":1}
```

2. Choose Git worktree for a trusted committed repository. Folder snapshot records current bytes without detecting earlier edits. For required checks, use the matching 0.4 CLI with the private session shown in Output. The extension never runs your tests.
3. Save your work. Click the shield in the status bar or run **AI Change Guard: Check Saved Changes**. Inspect the Problems panel for file-level findings and Output for removed files, missing evidence and the verdict. Line one marks the file, not a precise source location.
4. Run **AI Change Guard: End Local Review** to detach. Existing session files stay in extension storage. Keep the output and session private.

Only saved files count. External edits may leave the status bar stale. Recheck manually before handoff. No telemetry or cloud account. The extension hashes files locally and Git mode can invoke trusted Git filters. No writes to project code. No automatic undo or deployment.

[Project documentation](https://github.com/autominhlinh/web-growth-guard-examples/tree/change-guard-v0.6.0/change-guard)
