# Web Growth Guard agent tools

A project-scoped MCP server and CLI for [AI Website Launch Checker](../README.md). Review an export, trace affected pages, check a proposed share and pass evidence between sessions. The tools never build the site, execute project scripts, publish content or modify client settings.

## Install the portable release

[Download the ZIP or MCPB and checksums](https://github.com/autominhlinh/web-growth-guard-examples/releases/tag/agent-tools-v0.1.0) · [Setup for Codex, Claude Code, Cursor and other stdio clients](release/START.md)

The portable kit runs on Node.js 22+ without installing npm packages. It ships the same read-only MCP server, CLI and two-project demo as this source tree. No global settings are modified. The existing Python server is a separate product and keeps its own name and version.

To rebuild from a checkout after the two npm installation commands below, run the following from the launch-checker directory. The packaging step also requires Python 3.11+.

```sh
node agent-tools/release/build.mjs
node agent-tools/release/smoke.mjs
python3 agent-tools/release/package.py
```

## Try two fictional projects

Use Node.js 22 or 24. Run from the repository root. Installation uses npm. After installation the tools run offline. The first command installs the existing HTML parser, and the second adds the official MCP SDK in its own package.

```bash
cd launch-checker
npm ci --ignore-scripts --no-fund --no-audit
npm --prefix agent-tools ci --ignore-scripts --no-fund --no-audit
npm --prefix agent-tools test
```

In a POSIX shell, create a private working directory. The demo refuses to replace an existing directory. On Windows, use a new directory outside the checkout and pass the full workspace.json path to each command.

```bash
work=$(mktemp -d)
node agent-tools/demo.mjs "$work/example"
config="$work/example/workspace.json"
node agent-tools/cli.mjs "$config" island doctor
node agent-tools/cli.mjs "$config" island verify
node agent-tools/cli.mjs "$config" island impact --local
node agent-tools/cli.mjs "$config" island handoff
node agent-tools/cli.mjs "$config" island save
```

Island resolves six findings. Copy the 24-character token under results[0].result into TOKEN below. It identifies a local checkpoint.

```bash
node agent-tools/cli.mjs "$config" island resume TOKEN
node agent-tools/cli.mjs "$config" garden privacy
node agent-tools/cli.mjs "$config" all handoff
```

Garden contains a fictional contact address and a broken site. The privacy check and combined handoff intentionally return exit 2. The combined result retains each project's gate. The CLI uses exit 0 for CLEAR, 1 for ERROR, 2 for BLOCK and 3 for REVIEW. Save and resume accept one alias at a time. Read the JSON even on a nonzero exit. A saved checkpoint can record blocked work.

## Connect an MCP client

Use an isolated local client configuration. Start the server through stdio with absolute paths. Substitute your own trusted paths and alias. There is no listening port or global installation. Never commit the resulting configuration.

```json
{
  "mcpServers": {
    "wgg-review": {
      "command": "node",
      "args": [
        "/absolute/path/to/launch-checker/agent-tools/server.mjs",
        "/absolute/path/to/workspace.json",
        "island"
      ]
    }
  }
}
```

The configuration wrapper varies by client. The server exposes only the chosen project. Pass the literal selection `all` at startup to expose every configured alias to this client. Restart after changing the configuration. Tools accept a project alias. The resume tool also requires a token. MCP never accepts raw paths, arbitrary commands or a request to reveal filenames. It has no write tool. A CLI user must choose to persist a handoff.

| MCP tool | CLI action | Result |
| --- | --- | --- |
| wgg_doctor | doctor | Framework markers, package manager, recognized script names, export directories and suggested checks |
| wgg_scan | scan | Findings from the current export |
| wgg_verify | verify | Before and after coverage, IDs and launch gate |
| wgg_fixes | fixes | Markdown fix plan for the current scan |
| wgg_impact | impact | Affected pages, reasons, missing mappings and coverage limits |
| wgg_privacy | privacy | Pattern and file coverage report for the proposed share |
| wgg_handoff | handoff | Current evidence, recorded constraints and next tasks |
| wgg_resume | resume | Recomputed handoff and drift against a local checkpoint |

For example, call `wgg_verify` with `{"project":"island"}`. A successful MCP request can still contain a BLOCK or REVIEW. Read structuredContent.gate. For a completed repair require CLEAR, verification.result VERIFIED and the intended finding IDs in resolved. For resume, read status and fresh.gate. STALE blocks reuse even if the new scan is clear.

> Inspect the selected project. Keep all inputs local. Run doctor and impact, review unmapped changes and scan the current export. Compare against the baseline when available. Check only the designated sharing directory for privacy. Summarize verified findings separately from operator reports. Return a handoff with blockers and next steps. Do not run project scripts or publish.

## Configure your own projects

Keep workspace.json, operator notes and checkpoints in a restricted local directory outside all project roots. Use harmless project aliases. Choose disjoint project directories. Use trusted, stable files and a separate working copy of a proposed public change. Do not point these tools at credentials, live production folders or mutable shared directories.

```json
{
  "projects": [
    {
      "alias": "island",
      "root": "island",
      "current": "out",
      "before": "before",
      "share": "share",
      "context": "island.json",
      "changes": ["src/layout.tsx", "bay.svg"],
      "rules": [{"prefix": "src/", "routes": ["index.html", "walks/index.html"]}]
    }
  ]
}
```

Root is absolute or relative to the configuration directory. Context is relative to that directory. Current, before and share are project-relative, distinct and non-overlapping. The first two accept a directory or ZIP. Share is a separate folder of proposed publication files. Before is required for verify and impact. Without share, a handoff requests review. Only alias, root and current are mandatory. Use forward slashes for relative paths. Up to 24 projects are supported. The alias all is reserved.

Changes are operator-supplied relative names, such as paths from a reviewed source diff. A prefix ending in a slash matches a directory. Other prefixes match exactly. Routes are export file paths or a single wildcard "*". Unknown mappings require review. Impact compares HTML and root crawler text, file presence, direct HTML references, and common scripts, styles, fonts and images in directory exports. Up to 1 MiB per supported asset and 16 MiB total are hashed. ZIPs use an archive fingerprint for drift and require asset review. Dynamic imports, transitive CSS dependencies, server rewrites and unlisted source changes require separate checks.

### Optional operator context

Use a separate JSON file per project. Example values are declarations only.

```json
{
  "phase": 1,
  "completed": ["inspect", "build"],
  "checks": [],
  "blocker": "none",
  "next": "verify",
  "permissions": [{"operation": "deploy", "status": "forbidden"}]
}
```

Use a numeric phase from 0 to 10000. Stage names are inspect, build, repair, test, review, verify, privacy, request_approval, handoff and done. Blockers are none, build, tests, coverage, privacy, auth, approval, cost and input. Optional entries inside checks must specify kind (unit, integration, ci, browser, manual or build), status (passed, failed, pending or skipped) and commit (40 lowercase hexadecimal characters). Permissions use operation (local_edit, local_test, public_pr, merge, publish, deploy, paid_service or shared_mcp) and status (reported_approved, forbidden or pending). Free text is refused. No recorded approval grants permission to act. Independently verify the active user's authorization, test evidence and current revision.

Save creates an immutable-by-convention JSON snapshot in .wgg-handoffs beside the config. It uses exclusive creation without hard links. An interrupted write can leave an incomplete file. Resume rejects incomplete or altered snapshots. Save a new checkpoint if needed. Permissions on Windows depend on the parent directory ACL. The resume token is a content fingerprint, not authentication. Resume recomputes evidence from the selected inputs. CURRENT means those fingerprints match. It cannot establish that other files or a remote branch have stayed unchanged.

## Sharing and limits

Privacy checks cover common credential patterns, email addresses, local paths, private endpoints and sensitive file names. Restricted names are blocked without reading the file. Empty, binary, unreadable, malformed or over-budget input cannot get a clean share result. Keep each proposed share under 2,000 entries, 1 MiB per file and 8 MiB total. Review archives separately. Pattern scans can miss proprietary content and personal data and may flag example code or attribution. Review the actual diff and publishing rights manually.

Default results omit file paths and input text. They still contain aliases, stable IDs and counts, and may contain reported commit IDs. A client may forward that metadata to a model provider. Use a trusted client. The optional CLI flag --local reveals relative paths on scan, verify, privacy, impact and handoff. Keep that output private. Oversized reports are refused. Do not use a report as a release authorization.
