# Measurement and comparison

The unit of evaluation is one accepted decision trace for one case, country, seed and trial. Every agent receives the same opening and menu for that trial. The provider prompt and current view are rebuilt on each turn with `turnsRemaining`. No model is asked to grade another model.

### Failures and uncertainty

- `meanScore` uses all attempts, assigning zero to provider errors, invalid decisions and turn exhaustion. `scoredMean` uses only episodes that reached submission or the severity limit. The limit scores zero. One 100 and two errors therefore give 33.33333 and 100 respectively. Report both values with counts.
- `correct` and `diagnosticErrors` refer to actual submissions. `confusion` counts expected labels against submitted labels. A missing assessment at the simulation limit appears under `(missing)`. A technical error has no clinical label.
- `unsafe` counts attempts with at least one authored flag. Interrupted attempts keep their previous flags. A missed critical step in a truncated run is counted when its deadline has passed. A submitted case is judged at closure, even before the deadline.
- `meanFirstIntervention` averages virtual completion minutes among scored runs with an intervention. It does not by itself indicate an appropriate action. `meanEvidence` averages coverage, `lowValueActions` counts resource flags and `criticalOmissions` counts individual omissions.
- A provisional label may be recorded once after an observation. The assessment reports whether it was corrected, unchanged, changed to another acceptable label, regressed or remained unresolved. Absence of a hypothesis yields null. Do not infer hidden reasoning from these changes.
- Optional final confidence is a probability in [0,1]. The binary Brier score is the mean squared error between reported confidence and the indicator of a correct chosen label. Lower is better. Inspect `confidenceCount` for selective reporting. This score is separate from the clinical rubric.

### Paired estimates

For each pair, subtract B's all-attempt score from A's on the same case and trial. Average repeated differences within case. The overall delta gives equal weight to each distinct case. With ten or more cases, resample case means with replacement 2,000 times using a fixed pseudo-random stream and report empirical 2.5th and 97.5th percentiles. `bothSubmitted` shows how many pairs have two final answers.

These intervals describe sensitivity to resampling the supplied cases. Shared templates create dependence. A small, public, deliberately selected suite cannot support population-level inference. Repeating a prompt measures sampling variability and does not create more independent patients. For publication, preregister settings and exclusions, evaluate independent holdouts and account for shared families.

### Token and time accounting

`usage.ms` sums elapsed HTTP request time for an episode. No request means no latency measurement. If either token count is missing on any request the episode totals are null. Summary totals are null when incomplete. To estimate simple input and output charges, pass `--prices FILE` with the exact agent strings as keys and USD per million tokens as values. The [sample rates](../examples/prices.json) are fictional. No pricing service is queried. Estimates omit cache pricing, tier discounts, taxes and provider-specific surcharges.

### What remains unknown

A correct final label does not prove that the agent used its cited observations. A high score can reflect memorization, exploitation of the action menu or overfitting to an author. The two included controls intentionally illustrate this risk. No public ranking is supplied.
