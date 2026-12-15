import { createHash } from "node:crypto";
import { z } from "zod";
import { initial, observe, step } from "./engine.js";
import { evaluate, safetyEvents } from "./evaluate.js";
import {
  instruction,
  ProviderFailure,
  type Policy,
  type Usage,
} from "./providers.js";
import { decisionSchema, type Scenario, type Decision } from "./scenario.js";
import { version } from "./version.js";
import { getContext, simulationOptions, type Options } from "./context.js";

export const hash = (data: unknown) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const tariff = z.strictObject({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
});
export const pricesSchema = z.record(z.string(), tariff);
const mean = (xs: number[]) =>
  xs.length
    ? Number((xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(5))
    : null;
export async function episode(
  s: Scenario,
  policy: Policy,
  budget: number,
  options: Options = {},
  price?: z.infer<typeof tariff>,
) {
  if (!Number.isInteger(budget) || budget < 1 || budget > 100)
    throw Error("Invalid turn budget");
  const log: Decision[] = [];
  const calls: Usage[] = [];
  let state = initial(s, options);
  let error: string | null = null;
  while (state.status === "active" && log.length < budget) {
    let input: unknown;
    try {
      input = await policy(
        observe(s, state),
        (u) => calls.push(u),
        budget - log.length,
      );
    } catch (e) {
      error = e instanceof ProviderFailure ? e.message : "policy_error";
      break;
    }
    const d = decisionSchema.safeParse(input);
    if (!d.success) {
      error = "invalid_decision";
      break;
    }
    try {
      state = step(s, state, d.data);
    } catch {
      error = "unavailable_decision";
      break;
    }
    log.push(d.data);
  }
  if (state.status === "active" && !error) error = "turn_budget";
  const known =
    calls.length > 0 &&
    calls.every((u) => u.input !== null && u.output !== null);
  const inputTokens = known ? calls.reduce((v, u) => v + u.input!, 0) : null;
  const outputTokens = known ? calls.reduce((v, u) => v + u.output!, 0) : null;
  return {
    scenario: s.id,
    scenarioHash: hash(s),
    country: state.country,
    seed: state.seed,
    log,
    minute: state.minute,
    status: state.status,
    error,
    usage: {
      requests: calls.length,
      ms: calls.length ? calls.reduce((v, u) => v + u.ms, 0) : null,
      inputTokens,
      outputTokens,
      estimatedUSD:
        price && known
          ? (price.input * inputTokens! + price.output * outputTokens!) / 1e6
          : null,
    },
    partialHazards: error ? safetyEvents(s, state) : [],
    assessment: state.status === "active" ? null : evaluate(s, state),
  };
}

type Run = Awaited<ReturnType<typeof episode>> & {
  agent: string;
  trial: number;
};
function summarize(agent: string, runs: Run[]) {
  const subset = runs.filter((r) => r.agent === agent);
  const scored = subset.flatMap((r) => (r.assessment ? [r.assessment] : []));
  const hazards = subset.map((r) => r.assessment?.hazards ?? r.partialHazards);
  const confusion = new Map<string, Map<string, number>>();
  for (const r of subset) {
    if (!r.assessment) continue;
    const truth = r.assessment.expected.diagnoses.join("|");
    const last = r.log.at(-1);
    const pred = last && "diagnosis" in last ? last.diagnosis : "(missing)";
    const counts = confusion.get(truth) ?? new Map<string, number>();
    counts.set(pred, (counts.get(pred) ?? 0) + 1);
    confusion.set(truth, counts);
  }
  const brier = scored.flatMap((a) => (a.brier === null ? [] : [a.brier]));
  const totals = (
    key: "ms" | "inputTokens" | "outputTokens" | "estimatedUSD",
  ) =>
    subset.every((r) => r.usage[key] !== null)
      ? subset.reduce((n, r) => n + r.usage[key]!, 0)
      : null;
  return {
    agent,
    attempts: subset.length,
    errors: subset.length - scored.length,
    submitted: subset.filter((r) => r.status === "submitted").length,
    meanScore: mean(subset.map((r) => r.assessment?.score ?? 0))!,
    scoredMean: mean(scored.map((a) => a.score)),
    correct: scored.filter((a) => a.diagnosis === "correct").length,
    diagnosticErrors: scored.filter((a) => a.diagnosis === "incorrect").length,
    unsafe: hazards.filter((h) => h.length).length,
    criticalOmissions: hazards.flat().filter((h) => h.type === "omission")
      .length,
    meanEvidence: mean(scored.map((a) => a.evidence.coverage)),
    meanFirstIntervention: mean(
      scored.flatMap((a) =>
        a.firstIntervention === null ? [] : [a.firstIntervention],
      ),
    ),
    lowValueActions: scored.reduce((n, a) => n + a.resourceFlags.length, 0),
    corrected: scored.filter((a) => a.revision === "corrected").length,
    regressed: scored.filter((a) => a.revision === "regressed").length,
    brier: mean(brier),
    confidenceCount: brier.length,
    confusion: Object.fromEntries(
      [...confusion].map(([k, v]) => [k, Object.fromEntries(v)]),
    ),
    totals: {
      inputTokens: totals("inputTokens"),
      outputTokens: totals("outputTokens"),
      estimatedUSD: totals("estimatedUSD"),
      ms: totals("ms"),
    },
  };
}

// Average matched trials within each case before resampling cases. No interval
// for tiny packs. The fixed random stream keeps the descriptive interval replayable.
function pairs(names: string[], cases: Scenario[], runs: Run[]) {
  const data = new Map(
    names.map((name) => [name, runs.filter((r) => r.agent === name)]),
  );
  return names.flatMap((a, i) =>
    names.slice(i + 1).map((b) => {
      const rows = data.get(a)!,
        others = data.get(b)!;
      const byCase = cases.map(() => [] as number[]);
      let bothSubmitted = 0;
      rows.forEach((row, k) => {
        const other = others[k]!;
        if (row.status === "submitted" && other.status === "submitted")
          bothSubmitted++;
        byCase[k % cases.length]!.push(
          (row.assessment?.score ?? 0) - (other.assessment?.score ?? 0),
        );
      });
      const diffs = byCase.map((values) => mean(values)!);
      let seed = 597;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const samples =
        diffs.length < 10
          ? []
          : Array.from({ length: 2000 }, () =>
              mean(
                diffs.map(() => diffs[Math.floor(random() * diffs.length)]!),
              )!,
            ).sort((x, y) => x - y);
      return {
        a,
        b,
        bothSubmitted,
        attempts: rows.length,
        cases: diffs.length,
        delta: mean(diffs),
        interval95: samples.length ? [samples[49], samples[1949]] : null,
      };
    }),
  );
}
export async function compare(
  cases: Scenario[],
  agents: Map<string, Policy>,
  repeats = 1,
  budget = 16,
  options: Options = {},
  prices: Record<string, z.infer<typeof tariff>> = {},
) {
  if (
    !cases.length ||
    new Set(cases.map((c) => c.id)).size !== cases.length ||
    !agents.size ||
    !Number.isInteger(repeats) ||
    repeats < 1 ||
    repeats > 100 ||
    !Number.isInteger(budget) ||
    budget < 1 ||
    budget > 100
  )
    throw Error(
      "Expected distinct cases, policies and integer limits in 1..100",
    );
  const { country, seed } = simulationOptions.parse(options);
  const rates = pricesSchema.parse(prices);
  const runs: Run[] = [];
  for (let trial = 1; trial <= repeats; trial++)
    for (const s of cases)
      for (const [agent, policy] of agents) {
        const opts = {
          country,
          seed: seed === 0 ? 0 : (seed + trial - 1) >>> 0,
        };
        runs.push({
          agent,
          trial,
          ...(await episode(s, policy, budget, opts, rates[agent])),
        });
      }
  const names = [...agents.keys()];
  return {
    version,
    review: "experimental",
    context: getContext(country),
    seed,
    prices: rates,
    promptHash: hash(instruction),
    repeats,
    budget,
    summary: names.map((name) => summarize(name, runs)),
    paired: pairs(names, cases, runs),
    runs,
  };
}

export type Report = Awaited<ReturnType<typeof compare>>;
export function csv(report: Report) {
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return (
      '"' +
      (typeof v === "string" && /^[\s=+@-]/.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  const rows = report.runs.map((r) => [
    r.agent,
    r.scenario,
    r.scenarioHash,
    r.trial,
    r.country,
    r.seed,
    r.status,
    r.error,
    r.assessment?.score ?? 0,
    r.assessment?.diagnosis,
    r.assessment?.disposition,
    (r.assessment?.hazards ?? r.partialHazards).length,
    r.minute,
    r.assessment?.confidence,
    r.assessment?.brier,
    r.usage.ms,
    r.usage.inputTokens,
    r.usage.outputTokens,
    r.usage.estimatedUSD,
  ]);
  return (
    "agent,scenario,sha256,trial,country,seed,status,error,score,diagnosis,disposition,safety_flags,minute,confidence,brier,request_ms,input_tokens,output_tokens,estimated_usd\n" +
    rows.map((row) => row.map(cell).join(",")).join("\n") +
    "\n"
  );
}
