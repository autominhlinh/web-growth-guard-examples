# Start with Web Growth Guard Agent Tools

Use Node.js 22 or newer. This release contains a self-contained stdio server, CLI, sample generator and configuration printer. No npm install, API key, background service or global MCP installation is required.

## Verify and try the portable ZIP

Download the ZIP and SHA256SUMS from the [release](https://github.com/autominhlinh/web-growth-guard-examples/releases/tag/agent-tools-v0.1.0). Compare the printed hash with the ZIP entry before extracting. On Linux use `sha256sum web-growth-guard-agent-tools-0.1.0.zip`. On Windows use `Get-FileHash .\web-growth-guard-agent-tools-0.1.0.zip -Algorithm SHA256`. On macOS use `shasum -a 256 web-growth-guard-agent-tools-0.1.0.zip`.

Extract into a new local folder outside your repositories. Open a terminal in that folder. Use a fresh private destination for the example.

```sh
node demo.mjs ./example
node cli.mjs ./example/workspace.json island doctor
node cli.mjs ./example/workspace.json island verify
node cli.mjs ./example/workspace.json island save
```

The fictional island site resolves six issues. Copy the token from the save result and replace TOKEN below. The final command deliberately blocks a fictional email address on the second site and returns exit 2.

```sh
node cli.mjs ./example/workspace.json island resume TOKEN
node cli.mjs ./example/workspace.json all privacy
```

## Connect one project to an agent

If your desktop client supports MCPB for Node.js 22+, import the verified MCPB instead of configuring a second copy of the server. Select the trusted workspace JSON and enter one alias such as island. The ZIP and MCPB contain identical files. Generate the demo using the CLI first if you need a sample config.

For manual setup, run one of the following commands inside the extracted ZIP. Each prints a local snippet containing absolute paths. Review it and merge only the new entry into the appropriate trusted client configuration. Preserve existing entries. The printer does not edit settings or run the server. Avoid committing local paths.

| Client | Print a snippet | Where to use it |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | `node configure.cjs codex ./example/workspace.json island` | Project-scoped TOML in a trusted workspace |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `node configure.cjs claude ./example/workspace.json island` | MCP JSON entry, or use local scope below |
| [Cursor](https://cursor.com/docs/context/mcp) | `node configure.cjs cursor ./example/workspace.json island` | Project MCP JSON settings |
| Other stdio clients | `node configure.cjs stdio ./example/workspace.json island` | Use the command and argument array |

For a Claude Code local registration, run this from the trusted target project with your own absolute paths. This optional command changes that client's settings.

```sh
claude mcp add --transport stdio --scope local wgg_review -- node /absolute/path/server.cjs /absolute/path/workspace.json island
```

Reconnect the client and confirm it lists eight wgg_ tools. If the client cannot find Node, replace the command with the absolute path of your trusted Node executable. To disconnect, remove only the wgg_review entry you added and restart the client.

> For project island, run wgg_doctor, wgg_impact and wgg_verify. Check wgg_privacy before sharing anything. Return a short wgg_handoff summary with the actual gate, findings and unresolved coverage. Do not execute project scripts or publish.

## Configure a real workspace

Use the [configuration reference](https://github.com/autominhlinh/web-growth-guard-examples/tree/agent-tools-v0.1.0/launch-checker/agent-tools). Copy only the configuration pattern. Keep the config and checkpoints private and outside all project roots. Use static exports in separate folders. The optional share folder is a dedicated copy of material being reviewed for publication.

The eight tools are wgg_doctor, wgg_scan, wgg_verify, wgg_fixes, wgg_impact, wgg_privacy, wgg_handoff and wgg_resume. All are read-only. Only the separate CLI save action writes checkpoints. The server takes a workspace path and one alias. The literal all broadens access to every project and is deliberately excluded by the snippet printer. Do not grant it by default.

Check gate even when an MCP call succeeds. For a completed repair require CLEAR, VERIFIED, full coverage and the intended resolved IDs. Treat a STALE result as a reason to refresh evidence. CURRENT describes covered inputs only. Sharing checks are heuristic. Inspect the actual files before release. Metadata such as aliases and IDs may reach your client provider. The server does not run the site, deploy code or grant authority based on prior notes.
