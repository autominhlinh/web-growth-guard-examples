# Optional project hooks

Use one trusted local project and one active session. Choose an absolute path to the extracted tool, project root and private session. Paths in this example are fictional. Replace them with your own and quote each argument. The examples use POSIX shell syntax. For Windows paths use forward slashes and review the command with your configured shell.

Do not replace existing settings. Merge only the desired entry after reviewing it. Keep personal paths out of commits. Set up the hook **before** capture. Run `git-start` or `start` once per task outside the agent loop. Update the session argument before the next task. Remove only the entry you added to disable reminders.

## Codex and Claude Code

Use a trusted project’s [Codex hooks.json](https://developers.openai.com/codex/hooks/) at `.codex/hooks.json`. For [Claude Code](https://code.claude.com/docs/en/hooks) use `.claude/settings.local.json` with `claude` in place of `codex`. Accept host trust prompts yourself only after reviewing the local files.

```json
{
  "hooks": {
    "Stop": [{
      "hooks": [{
        "type": "command",
        "command": "node \"/tools/hooks.mjs\" codex \"/projects/work\" \"/private/session\""
      }]
    }]
  }
}
```

## Cursor

For [clients supporting the Cursor stop protocol](https://cursor.com/docs/agent/hooks), use `.cursor/hooks.json`.

```json
{
  "version": 1,
  "hooks": {
    "stop": [{
      "command": "node \"/tools/hooks.mjs\" cursor \"/projects/work\" \"/private/session\"",
      "loop_limit": 1
    }]
  }
}
```

## Behavior and boundaries

The adapter reads one JSON event from stdin, capped at 1 MiB. It ignores transcript paths, assistant text, unmatched workspaces, nested working directories, repeated continuations and unrelated events. In Cursor mode only a completed first stop in a matching single-root workspace qualifies. The configured root and session are fixed command arguments.

On BLOCK, REVIEW or a review error, the adapter asks the host for a single reporting turn. This can consume a model turn under your provider's plan. It is opt-in. The reminder contains a fixed message and gate, without project content. PASS and UNCHANGED emit an empty object. Invalid event data exits with an error. Hosts can ignore hooks or impose timeouts. Always run a final CLI review before relying on a verdict.

The installer handles skills only. The test suite sends synthetic events through real adapter processes. Live editor activation depends on the installed host and permissions.
