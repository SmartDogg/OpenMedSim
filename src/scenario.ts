import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { parseDocument, isAlias, visit } from "yaml";
import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const text = z.string().min(1).max(1000).regex(/\S/);
const minute = z.int().min(1).max(1440);
const ids = z.array(id).max(100);
const scalar = z.number().min(-100000).max(100000);
const rate = z.number().min(-100).max(100);
const metric = z.strictObject({
  id,
  unit: text,
  low: scalar,
  initial: scalar,
  high: scalar,
  drift: scalar.optional(),
  spread: z.number().min(0).max(1000).optional(),
  bounds: z.tuple([scalar, scalar]).optional(),
});
const condition = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("prior"), action: id }),
  z.strictObject({ type: z.literal("atLeast"), metric: id, value: scalar }),
  z.strictObject({ type: z.literal("atMost"), metric: id, value: scalar }),
]);
const conditionalResponse = z.strictObject({
  when: condition,
  response: text,
});
const effect = z.strictObject({
  delay: z.int().min(0).max(1440),
  delta: rate,
  when: condition.optional(),
  shifts: z
    .array(
      z.strictObject({ metric: id, delta: scalar, drift: scalar.optional() }),
    )
    .max(50)
    .optional(),
  rate: rate.optional(),
});
const base = { id, label: text, minutes: minute };
const action = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    kind: z.literal("ask"),
    response: text,
    variant: conditionalResponse.optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("examine"),
    response: text,
    variant: conditionalResponse.optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("measure"), metrics: ids.min(1) }),
  z.strictObject({
    ...base,
    kind: z.literal("intervene"),
    response: text,
    effects: z.array(effect).max(10),
  }),
  z.strictObject({ ...base, kind: z.literal("wait") }),
]);
const requirement = z.strictObject({
  action: id,
  by: minute,
  after: id.optional(),
  critical: z.boolean().optional(),
  reason: text,
});
const hazard = z.strictObject({
  action: id,
  unlessPrior: id.optional(),
  level: z.enum(["moderate", "high"]),
  reason: text,
});
export const scenarioSchema = z.strictObject({
  version: z.literal(1),
  id,
  synthetic: z.literal(true),
  review: z.literal("experimental"),
  presentation: text,
  horizon: minute,
  dynamics: z.strictObject({
    initial: z.number().gt(0).lt(100),
    rate,
    metrics: z.array(metric).min(1).max(50),
  }),
  actions: z.array(action).min(1).max(100),
  diagnoses: ids.min(2),
  dispositions: ids.min(2),
  rubric: z.strictObject({
    diagnoses: ids.min(1),
    dispositions: ids.min(1),
    evidence: ids.min(1),
    required: z.array(requirement).min(1).max(100),
    hazards: z.array(hazard).max(100),
    unsafeDispositions: ids,
    lowValue: ids.optional(),
    contraindicated: ids.optional(),
    explanation: text,
  }),
});

export type Scenario = z.infer<typeof scenarioSchema>;
export const decisionSchema = z.union([
  z.strictObject({ action: id }),
  z.strictObject({ hypothesis: id, confidence: z.number().min(0).max(1) }),
  z.strictObject({
    diagnosis: id,
    disposition: id,
    evidence: ids,
    confidence: z.number().min(0).max(1).optional(),
  }),
]);
export type Decision = z.infer<typeof decisionSchema>;
export type Assessment = Extract<Decision, { diagnosis: string }>;

function unique(values: string[], field: string) {
  if (new Set(values).size !== values.length)
    throw Error("Duplicate ID in " + field);
}
function references(values: string[], choices: string[], field: string) {
  unique(values, field);
  for (const value of values)
    if (!choices.includes(value))
      throw Error("Unknown " + field + " ID: " + value);
}
export function validateScenario(input: unknown): Scenario {
  const s = scenarioSchema.parse(input);
  const r = s.rubric;
  const actions = s.actions.map((a) => a.id);
  const metrics = s.dynamics.metrics.map((m) => m.id);
  unique(actions, "actions");
  unique(metrics, "metrics");
  unique(s.diagnoses, "diagnoses");
  unique(s.dispositions, "dispositions");
  references(r.diagnoses, s.diagnoses, "diagnosis");
  references(
    [...r.dispositions, ...r.unsafeDispositions],
    s.dispositions,
    "disposition",
  );
  references(
    r.evidence,
    s.actions
      .filter((a) => ["ask", "examine", "measure"].includes(a.kind))
      .map((a) => a.id),
    "evidence",
  );
  references(
    [...(r.lowValue ?? []), ...(r.contraindicated ?? [])],
    actions,
    "resource or safety rule",
  );
  for (const m of s.dynamics.metrics) {
    if (
      m.bounds &&
      (m.bounds[0] >= m.bounds[1] ||
        [m.low, m.initial, m.high].some(
          (x) => x < m.bounds![0] || x > m.bounds![1],
        ))
    )
      throw Error("Invalid bounds: " + m.id);
  }
  function checkWhen(cond?: z.infer<typeof condition>) {
    if (!cond) return;
    if (cond.type === "prior")
      references([cond.action], actions, "condition action");
    else references([cond.metric], metrics, "condition metric");
  }
  for (const a of s.actions) {
    if (a.kind === "intervene")
      for (const e of a.effects) {
        checkWhen(e.when);
        references(
          (e.shifts ?? []).map((x) => x.metric),
          metrics,
          "shift metric",
        );
      }
    if (a.kind === "ask" || a.kind === "examine") checkWhen(a.variant?.when);
    if (a.minutes > s.horizon) throw Error("Action exceeds horizon: " + a.id);
    if (a.kind === "measure") references(a.metrics, metrics, "metric");
  }
  for (const rule of r.hazards)
    references(
      rule.unlessPrior ? [rule.action, rule.unlessPrior] : [rule.action],
      actions,
      "hazard",
    );
  const prerequisites = new Map<string, string>();
  unique(
    r.required.map((req) => req.action),
    "required",
  );
  for (const req of r.required) {
    references(
      req.after ? [req.action, req.after] : [req.action],
      actions,
      "requirement",
    );
    if (req.by > s.horizon) throw Error("Deadline exceeds horizon");
    if (req.after) prerequisites.set(req.action, req.after);
  }
  for (const req of r.required) {
    const seen = new Set<string>();
    let duration = 0;
    for (
      let key: string | undefined = req.action;
      key;
      key = prerequisites.get(key)
    ) {
      if (seen.has(key)) throw Error("Cyclic requirements");
      seen.add(key);
      duration += s.actions.find((a) => a.id === key)!.minutes;
    }
    if (duration > req.by) throw Error("Unreachable deadline: " + req.action);
  }
  return s;
}

export function parseScenario(
  source: string,
  format: "json" | "yaml",
): Scenario {
  if (Buffer.byteLength(source) > 512 * 1024)
    throw Error("Scenario exceeds 512 KiB");
  if (format === "json") return validateScenario(JSON.parse(source));
  const doc = parseDocument(source, { schema: "core", uniqueKeys: true });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) throw issue;
  visit(doc, (_, node) => {
    if (isAlias(node)) throw Error("YAML aliases are disabled");
  });
  return validateScenario(doc.toJS({ maxAliasCount: 0 }));
}
export function loadScenario(file: string): Scenario {
  const ext = extname(file).toLowerCase();
  if (![".json", ".yaml", ".yml"].includes(ext))
    throw Error("Expected .json, .yaml or .yml");
  return parseScenario(
    readFileSync(file, "utf8"),
    ext === ".json" ? "json" : "yaml",
  );
}
