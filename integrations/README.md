# Review an HTML export in your editor

[Project agent tools](../launch-checker/agent-tools/README.md) · Use the local MCP server or CLI to inspect builds, check proposed shares and resume a review across sessions.

Install the project instructions for one client. Each adapter uses the same offline Python checker. The installer copies two Python files and the selected client instructions into your project. It never downloads packages, changes global settings or writes over a different file.

From a trusted checkout of this examples repository on Linux with Python 3.11+, inspect the files and preview installation. Set PROJECT to an existing project directory.

```bash
PROJECT=/path/to/my-project
python3 -I -B integrations/install.py codex "$PROJECT" --dry-run
python3 -I -B integrations/install.py codex "$PROJECT"
```

Replace `codex` with `claude` or `cursor` as needed. Review the added files before committing. If a file differs, inspect the conflict manually. To remove an adapter, remove only its added files and keep the shared .wgg-review directory while another adapter uses it.

| Client | Project file | Try this |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | [.agents/skills/web-growth-guard/SKILL.md](codex/web-growth-guard/SKILL.md) | $web-growth-guard |
| [Claude Code](https://code.claude.com/docs/en/skills) | [.claude/skills/web-growth-guard/SKILL.md](claude/web-growth-guard/SKILL.md) | /web-growth-guard |
| [Cursor](https://cursor.com/docs/context/rules) | [.cursor/rules/web-growth-guard.mdc](cursor/web-growth-guard.mdc) | Mention @web-growth-guard in chat |

## First review

Follow the [wheel download and sample export walkthrough](../route-policy/agent.md) once. Keep the wheel outside the exports. Set WGG_WHEEL in the environment where the agent runs or give it the absolute local wheel path. The checker verifies the SHA-256 before loading the engine. Open a new session in the target project, select the installed skill or rule, then supply the actual paths in this request.

> Review the export at /tmp/before with the approved baseline at /tmp/base and policy at /tmp/base/manifest.json. Use my local wheel. Explain each finding and the likely template. Preserve these inputs. Verify the rebuilt output at /tmp/fixed and show any new or unresolved findings.

Use a known-good baseline, a trusted policy and separate export directories. The checker reads rendered HTML. It does not build your app or send a report to a service. The editor may send context to its model provider. Use synthetic data or a permitted environment.

## Verify the adapter commands

```bash
python3 -B integrations/test_install.py "$WGG_WHEEL"
```

The tests install into temporary projects and execute both documented commands for each client with a deliberate noindex and a repair. They also check conflict refusal, symlinks, dry runs and repeated installation. Client UI discovery and model behavior require separate testing.
