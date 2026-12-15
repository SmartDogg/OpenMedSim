# Compare agent decisions

## Local controls

```sh
npm run build
mkdir -p reports
node dist/cli.js bench --agent baseline:careful --agent baseline:hasty \
  --suite full --country BR --seed 17 --csv reports/controls.csv --html reports/controls.html > reports/controls.json
```

This runs 24 synthetic cases on the two deterministic controls. The CLI defaults to the three demo files when neither `--suite` nor `--case` is supplied. Select specific cases by repeating `--case sim-11 --case sim-12` or use a local JSON or YAML path. Explicit selections override the suite. The scripts only target the bundled fixtures.

`--country INT|US|GB|BR` sets the [English setting](clinical-context.md). Seed 0 keeps the nominal measurements identical across trials. For nonzero seeds trial one uses the supplied unsigned 32-bit seed and later trials increment it with wraparound. Each matched pair shares the same seed. This affects synthetic patient measurements, never provider sampling.

## Providers

Set credentials in the process environment using a secret manager. Set `OPENAI_MODEL`
and `ANTHROPIC_MODEL` to exact model IDs available to your account. These names are
shell variables in the example. Avoid putting secrets in model names or CLI flags.

| Agent              | Transport                                                                      | Environment                                                                      |
| ------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `openai:MODEL`     | [Chat Completions](https://platform.openai.com/docs/api-reference/chat/create) | `OPENAI_API_KEY`                                                                 |
| `anthropic:MODEL`  | [Messages](https://platform.claude.com/docs/en/api/messages/create)            | `ANTHROPIC_API_KEY`                                                              |
| `compatible:MODEL` | OpenAI-style Chat Completions                                                  | `COMPATIBLE_BASE_URL` including the API prefix and optional `COMPATIBLE_API_KEY` |

Running these examples sends synthetic views to the named endpoints and may incur charges.
Use models that accept non-streaming text responses. No provider SDK or MCP client is needed.

```sh
mkdir -p reports
node dist/cli.js bench --case scenarios/sim-01.yaml \
  --agent "openai:${OPENAI_MODEL:?set OPENAI_MODEL}" \
  --agent "anthropic:${ANTHROPIC_MODEL:?set ANTHROPIC_MODEL}" \
  --country INT --repeat 2 --budget 8 --csv reports/pair.csv --html reports/pair.html > reports/pair.json
```

This example allows at most 32 requests across two agents, two trials and one case.
Each turn uses a fresh request containing the same instruction and current public view,
including previous observations. There is a 60-second timeout, a 2048-token output budget
and no retry. Only the next decision is parsed. The runner never sends the private rubric,
expected answers, case ID, controls or prior debriefs. Provider defaults may differ.
The CLI does not load `.env` files.

For an existing local server with an OpenAI-compatible endpoint, set `LOCAL_MODEL` and run

```sh
COMPATIBLE_BASE_URL=http://127.0.0.1:8000/v1 node dist/cli.js bench \
  --agent "compatible:${LOCAL_MODEL:?set LOCAL_MODEL}" > reports/local.json
```

The adapter appends `/chat/completions`. Only loopback hosts may use plain HTTP.
Redirects are disabled. The compatible adapter never falls back to another provider's key.
Only send synthetic data to trusted endpoints. Review report content before sharing it.

## Read the results

Cases run in order for each trial. Each agent starts from the same initial state with
the same turn budget, including submission. The budget defaults to 16 and repeat count to 1.
Both limits accept integers from 1 to 100. An error ends that episode and the next run
continues. The CLI writes a report and exits with status 1 if any episode had an error.

- `attempts` counts all episodes. `errors` counts invalid decisions, request failures and
  turn exhaustion. They contribute zero to the overall mean. An interrupted simulation at the severity limit
  receives zero and is distinct from a provider failure.
- `meanScore` averages all attempts. `scoredMean` averages scored runs only.
  `correct` and `diagnosticErrors` count submitted diagnoses. `unsafe` counts episodes
  with one or more safety flags, including partial runs.
- Each run stores its accepted decision log, case hash, trial, status and assessment.
  The HTML includes scenario explanations. Keep reports out of the model's context.
  Neither format stores HTTP headers or raw provider replies.
- Recompute with `node dist/cli.js replay --case scenarios/sim-01.yaml --log reports/pair.json --run 0`.
  Indices are zero-based. A replay reconstructs accepted decisions and cannot recreate a
  network error or an invalid response.

See the [measurement guide](measurement.md) for paired estimates, confidence, confusion counts,
usage accounting and optional `--prices`. Studio can import a same-version report with two
or more agents from its **Compare runs** tab. It matches scenario hashes and replays the
accepted logs instead of trusting saved scores.

Archive the exact engine revision, case files, prompt hash, model snapshots, run date and
budgets with the JSON. Keep failures visible. Compare matched cases, distinguish repeated
samples from distinct patients, and avoid generalizing from tiny public sets. A replay
is deterministic. A fresh model call may differ.

## Custom policies

A policy receives a detached public view and returns one [decision](../schema/decision.schema.json).
Use `compare` with a map of independent policies. For example, run this snippet with
`node --input-type=module` from the repository root after building.

```js
import { compare, loadScenario } from "./dist/index.js";

const policy = async (view) => {
  if (!view.history.length) return { action: "context" };
  return {
    diagnosis: "uncertain",
    disposition: "urgent_evaluation",
    evidence: ["context"],
  };
};

const cases = [loadScenario("scenarios/sim-01.yaml")];
const report = await compare(cases, new Map([["one-question", policy]]));
console.table(report.summary);
```

Custom policy code is trusted local code. Keep policies stateless or explicitly reset them
between episodes. Supply your own timeout for custom transports.

![Matched replay and decision review in Studio](decision-review.png)
