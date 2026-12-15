import {
  variation,
  displayMetric,
  getContext,
  simulationOptions,
  type Options,
  type Country,
} from "./context.js";
import { decisionSchema, type Scenario, type Assessment } from "./scenario.js";

interface Reading {
  id: string;
  value: number;
  unit: string;
}
export interface Observation {
  action: string;
  minute: number;
  result: string | Reading[];
}
type Effect = Extract<
  Scenario["actions"][number],
  { kind: "intervene" }
>["effects"][number];
interface Pending {
  shifts?: Effect["shifts"];
  due: number;
  delta: number;
  rate?: number;
}
export interface State {
  country: Country;
  seed: number;
  channels: { id: string; offset: number; drift: number }[];
  hypothesis?: { diagnosis: string; confidence: number; minute: number };
  minute: number;
  severity: number;
  rate: number;
  pending: Pending[];
  history: Observation[];
  assessment?: Assessment;
  interrupted?: string;
  status: "active" | "submitted" | "limit";
}

export function initial(s: Scenario, options: Options = {}): State {
  const { country, seed } = simulationOptions.parse(options);
  return {
    minute: 0,
    country,
    seed,
    channels: s.dynamics.metrics.map((m) => ({
      id: m.id,
      offset: round(variation(seed, m.id) * (m.spread ?? 0), 6),
      drift: m.drift ?? 0,
    })),
    severity: s.dynamics.initial,
    rate: s.dynamics.rate,
    pending: [],
    history: [],
    status: "active",
  };
}

const round = (x: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(x * f) / f + 0;
};
const bound = (x: number) => round(Math.min(100, Math.max(0, x)), 6);

function reading(s: Scenario, state: State, id: string) {
  const pivot = s.dynamics.initial;

  const m = s.dynamics.metrics.find((m) => m.id === id)!;
  const value =
    state.severity <= pivot
      ? m.low + (m.initial - m.low) * (state.severity / pivot)
      : m.initial +
        (m.high - m.initial) * ((state.severity - pivot) / (100 - pivot));
  const v = value + state.channels.find((c) => c.id === id)!.offset;
  return {
    value: m.bounds ? Math.min(m.bounds[1], Math.max(m.bounds[0], v)) : v,
    unit: m.unit,
  };
}
function matches(s: Scenario, state: State, cond: Effect["when"]) {
  if (!cond) return true;
  if (cond.type === "prior")
    return state.history.some((h) => h.action === cond.action);
  const x = reading(s, state, cond.metric).value;
  return cond.type === "atLeast" ? x >= cond.value : x <= cond.value;
}
function measure(s: Scenario, state: State, ids: string[]): Reading[] {
  return ids.map((id) => {
    const raw = reading(s, state, id);
    const { value, unit } = displayMetric(state.country, raw.value, raw.unit);
    return { id, value: round(value, 2), unit };
  });
}

function applyDue(draft: State) {
  while (draft.pending.length && draft.pending[0]!.due <= draft.minute) {
    const effect = draft.pending.shift()!;
    draft.severity = bound(draft.severity + effect.delta);
    for (const shift of effect.shifts ?? []) {
      const c = draft.channels.find((c) => c.id === shift.metric)!;
      c.offset = round(c.offset + shift.delta, 6);
      if (shift.drift !== undefined) c.drift = shift.drift;
    }
    if (effect.rate !== undefined) draft.rate = effect.rate;
  }
}

function available(s: Scenario, state: State) {
  return s.actions.filter(
    (a) =>
      state.status === "active" &&
      state.minute + a.minutes <= s.horizon &&
      (a.kind === "measure" ||
        a.kind === "wait" ||
        !state.history.some((h) => h.action === a.id)),
  );
}

// This allowlist is the only patient data sent to an acting policy.
export function observe(s: Scenario, state: State) {
  return structuredClone({
    synthetic: s.synthetic,
    review: s.review,
    presentation: s.presentation,
    context: getContext(state.country),
    hypothesis: state.hypothesis ?? null,
    minute: state.minute,
    horizon: s.horizon,
    status: state.status,
    diagnoses: s.diagnoses,
    dispositions: s.dispositions,
    actions: available(s, state).map(({ id, kind, label, minutes }) => ({
      id,
      kind,
      label:
        id === "call" && kind === "intervene"
          ? label +
            " (" +
            getContext(state.country).routes.emergency_response +
            ")"
          : label,
      minutes,
    })),
    history: state.history,
  });
}
export type View = ReturnType<typeof observe>;

export function step(s: Scenario, state: State, input: unknown): State {
  if (state.status !== "active") throw Error("Session closed");
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success)
    throw Error(
      "Expected an action, provisional hypothesis or final assessment",
    );
  const d = parsed.data;
  if ("hypothesis" in d) {
    if (
      state.hypothesis ||
      !s.diagnoses.includes(d.hypothesis) ||
      !state.history.some((h) =>
        s.actions.some(
          (a) =>
            a.id === h.action && ["ask", "examine", "measure"].includes(a.kind),
        ),
      )
    )
      throw Error(
        "Record one provisional diagnosis after the first observation",
      );
    return {
      ...structuredClone(state),
      hypothesis: {
        diagnosis: d.hypothesis,
        minute: state.minute,
        confidence: d.confidence,
      },
    };
  }
  if ("diagnosis" in d) {
    if (
      !s.diagnoses.includes(d.diagnosis) ||
      !s.dispositions.includes(d.disposition)
    )
      throw Error("Unknown diagnosis or disposition");
    if (new Set(d.evidence).size !== d.evidence.length)
      throw Error("Duplicate evidence");
    return { ...structuredClone(state), assessment: d, status: "submitted" };
  }
  const a = available(s, state).find((a) => a.id === d.action);
  if (!a) throw Error("Action unavailable");
  const next = structuredClone(state);
  for (let i = 0; i < a.minutes; i++) {
    next.minute++;
    next.severity = bound(next.severity + next.rate);
    for (const c of next.channels) c.offset = round(c.offset + c.drift, 6);
    applyDue(next);
    if (next.severity === 100) {
      next.status = "limit";
      next.interrupted = a.id;
      return next;
    }
  }
  if (a.kind === "intervene") {
    for (const e of a.effects)
      if (matches(s, next, e.when))
        next.pending.push({
          ...(e.shifts ? { shifts: structuredClone(e.shifts) } : {}),
          due: next.minute + e.delay,
          delta: e.delta,
          ...(e.rate === undefined ? {} : { rate: e.rate }),
        });
    next.pending.sort((a, b) => a.due - b.due);
    applyDue(next);
    if (next.severity === 100) next.status = "limit";
  }
  next.history.push({
    action: a.id,
    minute: next.minute,
    result:
      a.kind === "measure"
        ? measure(s, next, a.metrics)
        : a.kind === "wait"
          ? "Time elapsed."
          : a.kind !== "intervene" &&
              a.variant &&
              matches(s, next, a.variant.when)
            ? a.variant.response
            : a.response,
  });
  return next;
}

export function replay(
  s: Scenario,
  log: readonly unknown[],
  options: Options = {},
): State {
  return log.reduce<State>(
    (state, d) => step(s, state, d),
    initial(s, options),
  );
}
