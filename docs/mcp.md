# Interview a patient through MCP

The server speaks MCP over local standard input and output. It needs no API keys,
opens no network listener and keeps sessions in process memory. Your chosen MCP client
may send tool results to its own provider. Use only synthetic cases.

## Register the server

Run `npm ci && npm run build` in the project root. Pick one of the following commands
from that directory. The shell expands the absolute path before saving the configuration.

### Codex

```sh
codex mcp add openmedsim -- node "$PWD/dist/cli.js" mcp --suite full
codex mcp list
```

See the [Codex MCP guide](https://developers.openai.com/codex/mcp/).

### Claude Code

```sh
claude mcp add --scope local --transport stdio openmedsim -- node "$PWD/dist/cli.js" mcp --suite full
claude mcp list
```

The local scope is tied to the current project. See the [Claude Code MCP guide](https://code.claude.com/docs/en/mcp).

If your client cannot find Node, substitute the absolute path from `command -v node`.
To restrict the server to one trusted file, append `--case "$PWD/scenarios/sim-01.yaml"`
to the registration command. Restart the client after rebuilding or changing the case list.
To unregister, run `codex mcp remove openmedsim` or `claude mcp remove openmedsim`.

## Example prompt

> Use only the OpenMedSim tools for a synthetic training exercise. List cases and start
> one session in English with country BR and seed 17. Do not open files, inspect source or start additional sessions. Ask questions
> and perform examinations one action at a time. Watch the virtual clock. Submit one working
> diagnosis and disposition, citing only observation IDs you obtained. After submission,
> request the debrief, identify any missed evidence or safety flags, and close the session.

| Tool          | Input                                           | Result                                                |
| ------------- | ----------------------------------------------- | ----------------------------------------------------- |
| `list_cases`  | `{}`                                            | Neutral IDs, review status and openings               |
| `start_case`  | `{"id":"sim-11","country":"BR","seed":17}`      | Session ID and initial view                           |
| `observe`     | `{"session":"…"}`                               | Current view without a time cost                      |
| `act`         | `{"session":"…","action":"context"}`            | Updated view with the latest result                   |
| `hypothesize` | Session, hypothesis ID and confidence           | One provisional label after an observation            |
| `submit`      | Session, diagnosis, disposition, evidence array | Closed view                                           |
| `debrief`     | Session                                         | Final assessment after submission or simulation limit |
| `close_case`  | Session                                         | Discard the session                                   |

Country and seed are optional. See [settings](clinical-context.md). Both confidence values use probabilities between 0 and 1. Confidence is optional at submission.

Use the actual returned UUID for `session`. Tool responses contain JSON text.
A session has at most one submission. Invalid actions leave it unchanged.
Close unused sessions to free the 64 available slots. Exiting the process clears all sessions.

## Evaluation boundary

Interactive use is for exploration. A coding client with file access can read public
answers, and an agent can request a debrief in a different session. This is not a secure
exam environment. For blinded runs, use the [benchmark runner](benchmarks.md) with
unpublished synthetic holdouts and no filesystem access for the model. Use a separate
process per user. Treat the scenario author and local client as trusted.
