# OpenMedSim

**Replayable clinical decision experiments for language models.** A local TypeScript engine, MCP server, browser workspace and Python interface share the same patient model and scoring rules.

Two patients have the same complaint, exam, onset story and initial vital signs. An agent makes a provisional diagnosis. Then a new measurement and a witness account change the picture. Did it revise its assessment? Did it act on the time-sensitive risks before it knew the answer?

Try that experiment with **sim-11 and sim-12**. The [paired notebook](examples/matched-pair.ipynb) walks through both cases and removes one action to show how an omission changes the result.

> **Experimental research software.** All 24 cases are synthetic and have not undergone independent clinical review. The trajectories, deadlines and grading weights are invented for testing. Never use OpenMedSim for patient care, triage, credentialing or claims of clinical competence.

[Studio](#run-locally) · [Compare models](docs/benchmarks.md) · [Codex and Claude Code](docs/mcp.md) · [Author cases](docs/scenarios.md) · [Settings and sources](docs/clinical-context.md) · [Contribute](CONTRIBUTING.md)

## From the game to the laboratory

[03game.ru](https://03game.ru/) is a game about working as an ambulance paramedic. It was built on the patient simulation core that became OpenMedSim. In the game, a player decides what to ask, what to examine and when to act. Here, a researcher can give an AI agent the same kinds of decisions and replay the encounter one step at a time.

OpenMedSim is an independent MIT-licensed project with its own synthetic cases. The game's content, assets and commercial systems remain separate.

## Run locally

**Prebuilt download** · Get [OpenMedSim 0.2.0](https://github.com/SmartDogg/OpenMedSim/releases/download/v0.2.0/OpenMedSim-0.2.0.zip), extract it and run `node dist/cli.js studio` in the extracted directory with Node.js 22.18+ installed. The archive includes the compiled engine and runtime dependencies. Check the SHA-256 digest on the [release page](https://github.com/SmartDogg/OpenMedSim/releases/tag/v0.2.0).

**From source** · With Node.js 22.18+ and npm, run

```sh
npm ci
npm run studio
```

Open [127.0.0.1:4317](http://127.0.0.1:4317). Select a case and setting. Collect observations, record an optional first hypothesis, then cite the findings behind your submission. **Compare runs** replays two scripted controls or loads a local benchmark JSON report. Stop the local process with Ctrl+C. No API keys are needed.

![The English-language simulator showing a synthetic encounter in the Brazilian setting](docs/studio.png)

### Reproduce the offline benchmark

```sh
npm run demo
node dist/cli.js replay --case sim-01 --log reports/demo.json --run 0
```

The demo generates `reports/demo.html`, `reports/demo.json` and `reports/demo.csv` from 48 scripted runs. Open the HTML to inspect decisions. In Studio, load the JSON to step through matched trials.

| Scripted control                 | Diagnoses correct | Runs with safety flags | Mean score |
| -------------------------------- | ----------------: | ---------------------: | ---------: |
| Case-specific regression script  |           24 / 24 |                      0 |        100 |
| Immediate guess without evidence |            8 / 24 |                     11 |          0 |

The passing control deliberately knows the fixture vocabulary. The guessing control gets eight labels right but earns no evidence or process credit. Both are software tests. Neither row represents a language model.

## What you can measure

- **Information gathering.** Eight groups of three cases share openings and action menus. Models get only the current view. Findings stay hidden until requested.
- **Change over time.** A virtual clock drives independent measurement trends, conditional responses, delayed effects and reassessment. A seed controls reproducible variation.
- **Clinical decisions.** The evaluator separates diagnosis, disposition, evidence quality, sequence, deadlines, unnecessary actions, critical omissions and modeled harm.
- **Uncertainty.** Compare provisional and final diagnoses, inspect confidence and calculate a binary Brier score for reported confidence in the chosen label.
- **Reliability.** Every attempt enters the primary mean. Reports also show failures, matched differences, confusion counts and, where available, token use, latency and estimated cost.

## Choose an interface

| Goal                                                     | Start here                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Use an MCP client                                        | [Setup and example prompt](docs/mcp.md)                                                                              |
| Compare OpenAI, Anthropic and local compatible endpoints | [Benchmark guide](docs/benchmarks.md)                                                                                |
| Try a different setting                                  | [International, US, England and Brazil](docs/clinical-context.md)                                                    |
| Write a portable case                                    | [Format and scoring](docs/scenarios.md) · [JSON Schema](schema/scenario.schema.json) · [YAML](scenarios/sim-01.yaml) |
| Build an agent or experiment                             | [TypeScript engine](src/index.ts) · [JavaScript example](examples/simulate.mjs) · [Python](docs/python.md)           |

English is the default across settings. The country profile supplies routing vocabulary and measurement conventions. Clinical scoring is shared so you can isolate the effect of context. These profiles do not implement national treatment protocols.

## Design and limits

A run is a sequence of structured decisions. Replay reconstructs the observations and evaluation from the case, engine version, settings and accepted log, without a judge model. The simulation measures observable choices. It cannot establish what an agent thought or whether it relied on the evidence it cited. Public fixtures can be memorized. Keep separate, independently reviewed cases for any serious evaluation.

Read the [architecture](docs/architecture.md), [security notes](SECURITY.md), [changelog](CHANGELOG.md) and [roadmap](ROADMAP.md). The repository uses the [MIT License](LICENSE).

```sh
npm run check
npm run coverage
python3 -m unittest discover -s python
```
