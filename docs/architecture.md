# Architecture decision record • v1

## Goal and boundary

Measure observable decisions under partial information. Two investigators with the same case,
engine version and action log should get the same observations and assessment without a model
call. Model generation itself may vary. All bundled patients are synthetic and experimental.

Keep the reusable simulation primitives together in a standalone TypeScript library. Carry
forward the pure step/replay pattern, severity interpolation, time-ordered effects, snapshots
of measured values, log-based evaluation and offline strategy comparisons. Define a new
portable contract for them. No runtime database, identity service, game assets, proprietary
case formats, clinical catalogs, progression rules or external scoring service.

## Data flow

    trusted local JSON/YAML -> strict validation -> private scenario
                                                     |
    MCP client / policy -> decision -> pure transition + virtual clock
                               ^               |                   |
                               +-- public view +                   |
                                             terminal log -> local evaluator
                                                               |
                                                 replayable comparison report

1. Authoring uses versioned declarative data and a generated JSON Schema. Runtime checks
   enforce references, ordering and uniqueness beyond structural validation.
2. The engine accepts one action or final assessment at a time. Integer virtual minutes bound
   sessions. Time passes before an action completes. Interventions can change progression now
   or later. Only requested measurements are recorded. Replaying rebuilds state from scratch.
3. A projection explicitly selects fields for agents. Never serialize the private case into a
   prompt. The evaluator runs after termination and records diagnostic and disposition errors,
   missing or late decisions, supporting evidence and safety violations separately.
4. A local stdio MCP process owns a fixed case registry and isolated sessions. Clients cannot
   select filesystem paths or provider endpoints. A separate CLI benchmark uses the same
   projection and transitions for every policy, with explicit provider opt-in and bounded runs.
5. Keep the transport and provider clients at the edges. No model is needed for authoring,
   validation, scoring, replay, baseline comparisons or CI.

## Adapters and state

The collection compiler expands a compact teaching pack into the same validated v1 objects as local files. It is outside the simulator. The engine has a common severity curve plus per-channel offsets, drifts, bounds and optional exposure to conditional effects. Rendering converts units after calculations. See [authoring](scenarios.md).

Studio sends a case ID, profile, seed and accepted decisions to a loopback endpoint. The Python adapter sends the same log through a local subprocess. Neither adapter reimplements simulation or evaluation. A provider sees the English instruction and a detached public view. Replay uses the recorded seed and country with the case hash and engine version.

## Limits

The common severity coordinate and independent channel adjustments are teaching approximations. Timings, curves
and grading rules are authored assumptions. Real physiology, differential probabilities and
clinical competence cannot be inferred from the score. Prefer matched scenarios, blinded
holdouts and independent clinical review before drawing research conclusions.
