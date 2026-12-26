# AI Change Guard for VS Code

Start a review before an agent edits your files. Use one trusted local folder, a private policy and a small working copy.

1. Save open files and keep a separate recovery copy. Run **AI Change Guard: Start a Local Review** from the Command Palette. Select a JSON policy. For example, to restrict work to one component, save the following outside the workspace.

```json
{"allow":["src/Card.tsx"],"checks":[],"maxChanges":1}
```

2. Choose Git worktree for a trusted committed repository. Folder snapshot records current bytes without detecting earlier edits. For required checks, use the matching 0.3 CLI with the private session shown in Output. The extension never runs your tests.
3. Save your work. Click the shield in the status bar or run **AI Change Guard: Check Saved Changes**. Inspect the Problems panel for file-level findings and Output for removed files, missing evidence and the verdict. Line one marks the file, not a precise source location.
4. Run **AI Change Guard: End Local Review** to detach. Existing session files stay in extension storage. Keep the output and session private.

Only saved files count. External edits may leave the status bar stale. Recheck manually before handoff. No telemetry or cloud account. The extension hashes files locally and Git mode can invoke trusted Git filters. No writes to project code. No automatic undo or deployment.

[Project documentation](https://github.com/autominhlinh/web-growth-guard-examples/tree/change-guard-v0.3.0/change-guard)
