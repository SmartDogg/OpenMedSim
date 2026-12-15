# Authoring a v1 scenario

Start with [the YAML fixture](../scenarios/sim-01.yaml) or [the JSON fixture](../scenarios/sim-03.json).
Use only original synthetic observations. All v1 cases require `synthetic: true` and
`review: experimental`. These are author declarations. A validator cannot detect
identifying text or verify medical accuracy.

```sh
mkdir -p reports
cp scenarios/sim-01.yaml reports/my-case.yaml
# Edit the copy, including its ID, then check and replay it.
node dist/cli.js validate --case reports/my-case.yaml
node dist/cli.js replay --case reports/my-case.yaml --log examples/trace.json
```

Update the trace when changing IDs. Use the generated [scenario schema](../schema/scenario.schema.json)
and [decision schema](../schema/decision.schema.json) for editors. The CLI also checks
references, distinct IDs, prerequisite cycles and individual deadlines. It cannot prove that a
jointly feasible clinical path exists. Supply tests that demonstrate one. Files are limited
to 512 KiB. Use JSON-compatible values, unique keys and no YAML aliases or custom tags.

To inspect any compiled case in full, export a standalone file. This includes the private answer key.

```sh
mkdir -p reports
node dist/cli.js export --case sim-11 > reports/patient.json
node dist/cli.js validate --case reports/patient.json
```

## Contract

| Field                       | Meaning                                                                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`, `id`             | Integer 1 and a stable neutral ID. IDs start with a lowercase ASCII letter, followed by lowercase letters, digits, underscores or hyphens, up to 64 characters total. |
| `presentation`, `horizon`   | Public opening and maximum simulated minutes, from 1 to 1440.                                                                                                         |
| `diagnoses`, `dispositions` | Public menus with at least two distinct choices each. Include plausible alternatives.                                                                                 |
| `dynamics`                  | Hidden initial severity strictly between 0 and 100, signed rate per minute and metric definitions.                                                                    |
| `actions`                   | Public IDs, labels, kinds and positive integer durations. Other fields stay hidden until used.                                                                        |
| `rubric`                    | Private accepted diagnoses and dispositions, evidence IDs, required actions, hazards, unsafe dispositions and an explanation.                                         |

A decision is either `{"action":"context"}` or a terminal assessment such as
`{"diagnosis":"migraine","disposition":"outpatient_review","evidence":["course","screen"]}`.
An optional `{"hypothesis":"migraine","confidence":0.6}` decision can be made once after the first observation. It uses a turn without advancing virtual time. A final answer may also include `confidence` from 0 to 1. The evidence field contains unique observation IDs. Unsupported claims count against the
assessment. Unknown menu choices and malformed decisions are rejected before mutation.

## Dynamics and ordering

Every action consumes its duration before returning a result. Each minute advances severity by
the current rate, clamps it to [0, 100], applies due effects and checks for a simulation limit.
At 100 the session ends without a diagnosis. This limit has no clinical interpretation.
An interrupted action contributes to safety review but earns no completion credit.
At the time horizon the agent may still submit. Submission costs zero minutes and freezes state.

- `ask` and `examine` reveal fixed authored responses once.
- `measure` samples the named metrics at completion. Each has a unit and values at
  severity 0 (`low`), initial severity (`initial`) and 100 (`high`). Values interpolate
  linearly between anchors, rounded to two decimals. High severity can correspond to
  a lower measurement. Earlier measurements remain unchanged.
- `intervene` returns a response once and schedules zero or more effects. An effect
  like `{"delay":2,"delta":-10,"rate":-1}` applies a signed change and optionally
  replaces the rate two minutes after completion. Zero delay is immediate.
  Ties use scheduling order. Effects beyond submission never apply.
- `wait` and `measure` may repeat. Elapsed time alone can change the next reading.

### Independent channels

Each metric may specify a signed `drift` per minute, nonnegative `spread` for deterministic variation and `bounds: [min, max]`. At seed 0 the starting offset is zero. Other seeds draw an offset in the configured range, independently keyed by metric ID. A reading combines severity interpolation with the accumulated offset, clamps to bounds, converts the display unit and rounds. Conditions use the unrounded pre-conversion reading. Clamping is applied at observation time.

A conditional intervention effect can target a channel. This fragment uses illustrative numbers to demonstrate the schema.

```yaml
delay: 2
delta: 0
when: { type: atLeast, metric: pulse, value: 100 }
shifts:
  - { metric: pulse, delta: -4, drift: 0 }
```

The condition is tested at intervention completion before scheduling. The shift is applied when due. A new drift replaces the prior drift. Other condition forms are `{type: atMost, metric: pulse, value: 80}` and `{type: prior, action: screen}`. An ask or examine action may carry a `variant` object with `when` and an alternate `response`. The base response is the fallback.

## Scoring

Citations must name completed ask, examine or measure actions. Let R be the reference evidence set and C the cited set. Relevance is `2 × |C ∩ R| / (|C| + |R|)`. Coverage is `|C ∩ R| / |R|`. Any unsupported citation sets both to zero. A repeated measurement contributes one ID. The evaluator checks identifiers and timing, without judging free-text explanations.

| Component    | Points | Rule                                                      |
| ------------ | -----: | --------------------------------------------------------- |
| Diagnosis    |     30 | Correct label times relevance                             |
| Disposition  |     15 | Accepted choice times relevance                           |
| Evidence     |     20 | Relevance                                                 |
| Process      |     25 | Fraction of required steps completed in order and on time |
| Resource use |     10 | Full coverage with no action listed in `lowValue`         |

Round each component to the nearest integer. An unexamined lucky guess earns zero. Citing every observation indiscriminately can reduce relevance. The reference list may omit reasonable alternatives, so examine individual traces and seek independent review.

A requirement has an inclusive `by` deadline and optional `after` prerequisite. A repeated measurement may satisfy an initially out-of-order requirement. If `critical: true`, missing, late and out-of-order completions generate a high-level omission flag. For unfinished provider runs only deadlines already reached count. On submission the full checklist is evaluated.

A hazard can be waived with `unlessPrior`. Actions listed under `contraindicated` and choices under `unsafeDispositions` generate high-level flags. A moderate hazard caps the total at 70 and a high hazard at 40. Without a submission the severity limit scores zero. Provider failures have no clinical assessment and enter the all-attempt mean as zero. See [measurement](measurement.md).

The [clinical register](clinical-context.md) lists sources and limitations for all cases. The rubric, numeric trajectories and cutoffs are experimental author choices. A zero-flag run only means that none of these authored rules fired.
