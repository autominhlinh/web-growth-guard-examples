# One recovery session for a coding agent

Use an isolated project copy first. Only saved text is covered. Keep an independent backup. Checkpoints store full plaintext. Exclude personal records, credentials, private keys and shared or synchronized directories.

Download the 0.6.0 portable ZIP or the Recovery MCPB from [GitHub](https://github.com/autominhlinh/web-growth-guard-examples/releases/tag/change-guard-v0.6.0). Verify SHA256SUMS, then unpack to a trusted directory outside the project. For a desktop client that imports MCPB, select the bundle and supply the private configuration file when prompted. For manual stdio setup, use Node.js 22+ and the unpacked server.cjs.

## Coordinate two clients

Give each client a different private config and fresh vault. Put both vaults under the same trusted local parent, for example /private/sessions/a and /private/sessions/b. Both clients must use the same project root. Before editing, require STARTED. On BUSY, wait without writing. After the first writer seals, reread the current files before retrying the second capture. Keep writers paused if a tool call fails.

The server never captures on discovery. For automatic protection around a trusted foreground program, use the [private profile and benchmark](https://github.com/autominhlinh/web-growth-guard-examples/blob/change-guard-v0.6.0/change-guard/recovery/QUICKSTART.md). Choose one capture method per edit. Running the same checkpoint twice will cause contention. An interrupted client may leave reservations. Never force a release.

## Private configuration

Create a local file such as `/private/task.json` outside the project. Replace every example path. Use the actual absolute directory paths on your computer. Use forward slashes in relative file names. On Windows, absolute JSON paths may use forward slashes such as `C:/work/sample`. Keep the config outside version control. Choose a fresh vault for every run, with an existing trusted parent.

```json
{"root":"/work/sample","vault":"/private/task-01","files":["src/card.js"]}
```

The configuration file and vault must be controlled by the operator. Run the client in a reviewed environment where other agent tools cannot modify the vault. Do not pass untrusted settings through a repository or place the vault in the workspace. A server restart cannot reconnect to an existing checkpoint. Finish a sealed session locally with its receipt, then configure a new vault for another task.

## Codex

Use this entry in your own private [MCP configuration](https://developers.openai.com/codex/mcp/). Review the change first and retain your existing entries.

```toml
[mcp_servers.guard_recovery]
command = "node"
args = ["/tools/server.cjs", "--checkpoint-config", "/private/task.json"]
```

## Claude Code

In an isolated copy, register a [local stdio server](https://code.claude.com/docs/en/mcp) only if you want to persist a local client entry.

```sh
claude mcp add --transport stdio --scope local guard-recovery -- node /tools/server.cjs --checkpoint-config /private/task.json
```

## Cursor and compatible JSON clients

For a client that accepts the [mcpServers format](https://cursor.com/docs/context/mcp), merge the following entry in private client settings. Check the schema for your installed version and avoid committing machine paths.

```json
{"mcpServers":{"guard-recovery":{"command":"node","args":["/tools/server.cjs","--checkpoint-config","/private/task.json"]}}}
```

## Verify discovery

In Claude Code, run `claude mcp get guard-recovery` from the configured folder and check the connection status. In Codex, inspect the MCP tool list. A connected client alone does not confirm that an edit was captured. In a disposable folder, expect STARTED, SEALED and READY in sequence. Edit the same line again and confirm CONFLICT.

## Other clients and first verification

For a stdio client, use command `node` with the three separate arguments shown above. A bundle importer supplies these using the selected file. Do not add a network listener. Inspect the available tools. The standalone configuration intentionally exposes exactly three argument-free operations.

1. Ask the agent to call `checkpoint_begin` once before editing. Expect STARTED. Stop if the selection is wrong or capture fails.
2. Save the edit and pause writers. Call `checkpoint_seal` once before anyone else edits. Expect SEALED.
3. After later changes call `recovery_plan`. Counts summarize candidate actions. A conflict stops the export.

The server does not accept paths from tool calls, return text, apply changes, or execute a command. The owner can read the sealed digest from the private vault's receipt.json. In the portable ZIP, run the following against that same session.

```sh
node recovery/parts.mjs list ROOT VAULT SEALED_DIGEST
node recovery/parts.mjs export ROOT VAULT SEALED_DIGEST PLAN_DIGEST NEW_FOLDER 1.1 2.3
node recovery/history.mjs PRIVATE_PARENT NEW_REPORT.html 30
```

IDs mean file number and part number in the current plan. The first example selects part 1 of file 1 and part 3 of file 2. Review each proposed line range before exporting. Adjacent changed lines form one part. Whole-file additions, deletions, ambiguous alignments and large files may have only one safe unit. A changed source invalidates the plan. Any overlapping edits block the whole export. Keep the partial output separate from your project.

History reads direct child vault metadata. It lists last write time, byte count and review dates without names or contents. Store the HTML outside both the workspace and the vault parent. The age threshold is advisory. No automatic deletion occurs.

The regular review server keeps its previous two-argument read-only mode. These examples describe the separate Recovery entry point. The installer never edits client settings for you.
