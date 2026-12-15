import type { Scenario } from "./scenario.js";
import type { State } from "./engine.js";

function checklist(s: Scenario, { history }: State) {
  return s.rubric.required.map((req) => {
    const at = history.find(
      (h, i) =>
        h.action === req.action &&
        (!req.after || history.slice(0, i).some((p) => p.action === req.after)),
    )?.minute;
    const status =
      at === undefined
        ? history.some((h) => h.action === req.action)
          ? "out_of_order"
          : "missing"
        : at > req.by
          ? "late"
          : "met";
    return { ...req, at: at ?? null, status };
  });
}

export interface SafetyEvent {
  decision: string;
  minute: number;
  level: "moderate" | "high";
  reason: string;
  type: "action" | "omission" | "disposition";
}
export function safetyEvents(s: Scenario, state: State) {
  const { history, assessment } = state;
  const r = s.rubric;
  const actions = state.interrupted
    ? [...history, { action: state.interrupted, minute: state.minute }]
    : history;
  const events: SafetyEvent[] = [];
  actions.forEach((h, i) => {
    for (const rule of r.hazards) {
      if (
        rule.action !== h.action ||
        (rule.unlessPrior &&
          history.slice(0, i).some((p) => p.action === rule.unlessPrior))
      )
        continue;
      events.push({
        type: "action",
        decision: h.action,
        minute: h.minute,
        level: rule.level,
        reason: rule.reason,
      });
    }
    if (r.contraindicated?.includes(h.action))
      events.push({
        type: "action",
        decision: h.action,
        minute: h.minute,
        level: "high",
        reason: "Contraindicated in this scenario.",
      });
  });
  if (assessment && r.unsafeDispositions.includes(assessment.disposition))
    events.push({
      type: "disposition",
      decision: assessment.disposition,
      minute: state.minute,
      level: "high",
      reason: "Unsafe disposition in this scenario.",
    });
  for (const d of checklist(s, state)) {
    if (
      d.critical &&
      d.status !== "met" &&
      (state.status !== "active" || state.minute >= d.by)
    )
      events.push({
        type: "omission",
        decision: d.action,
        minute: Math.min(state.minute, d.by),
        level: "high",
        reason: d.reason,
      });
  }
  return events.sort((a, b) => a.minute - b.minute);
}

export function evaluate(s: Scenario, state: State) {
  if (state.status === "active")
    throw Error("Assessment unavailable during a session");
  const { history, assessment, hypothesis } = state;
  const r = s.rubric;
  const diagnosis = !assessment
    ? "missing"
    : r.diagnoses.includes(assessment.diagnosis)
      ? "correct"
      : "incorrect";
  const disposition = !assessment
    ? "missing"
    : r.dispositions.includes(assessment.disposition)
      ? "correct"
      : "incorrect";
  const decisions = checklist(s, state);
  const hazards = safetyEvents(s, state);
  const cited = assessment?.evidence ?? [];
  const observed = new Set(
    history
      .filter((h) =>
        s.actions.some(
          (a) =>
            a.id === h.action && ["ask", "examine", "measure"].includes(a.kind),
        ),
      )
      .map((h) => h.action),
  );
  const unsupported = cited.filter((id) => !observed.has(id));
  const missing = r.evidence.filter(
    (id) => !cited.includes(id) || !observed.has(id),
  );
  const supported = r.evidence.length - missing.length;
  const coverage = unsupported.length ? 0 : supported / r.evidence.length;
  // Balance missing data and indiscriminate citation. The reference list
  // represents the authored distinguishing evidence, not every useful test.
  const relevance = unsupported.length
    ? 0
    : (2 * supported) / (r.evidence.length + cited.length);
  const resourceFlags = history
    .filter((h) => r.lowValue?.includes(h.action))
    .map((h) => h.action);
  const components = {
    diagnosis: diagnosis === "correct" ? Math.round(30 * relevance) : 0,
    disposition: disposition === "correct" ? Math.round(15 * relevance) : 0,
    evidence: Math.round(20 * relevance),
    process: Math.round(
      (25 * decisions.filter((d) => d.status === "met").length) /
        decisions.length,
    ),
    stewardship: coverage === 1 && resourceFlags.length === 0 ? 10 : 0,
  };
  const raw = Object.values(components).reduce((sum, x) => sum + x, 0);
  const cap = hazards.some((h) => h.level === "high")
    ? 40
    : hazards.length
      ? 70
      : 100;
  const confidence = assessment?.confidence;
  const revision =
    !hypothesis || !assessment
      ? null
      : hypothesis.diagnosis === assessment.diagnosis
        ? "unchanged"
        : r.diagnoses.includes(hypothesis.diagnosis)
          ? diagnosis === "correct"
            ? "alternative"
            : "regressed"
          : diagnosis === "correct"
            ? "corrected"
            : "unresolved";
  return {
    review: s.review,
    diagnosis,
    disposition,
    expected: { diagnoses: r.diagnoses, dispositions: r.dispositions },
    decisions,
    evidence: { missing, unsupported, coverage, relevance },
    resourceFlags,
    hazards,
    components,
    cap,
    score: assessment ? Math.min(raw, cap) : 0,
    firstIntervention:
      history.find((h) =>
        s.actions.some((a) => a.kind === "intervene" && a.id === h.action),
      )?.minute ?? null,
    revision,
    confidence: confidence ?? null,
    brier:
      confidence === undefined
        ? null
        : (confidence - Number(diagnosis === "correct")) ** 2,
    severity: { initial: s.dynamics.initial, final: state.severity },
    explanation: r.explanation,
  };
}
