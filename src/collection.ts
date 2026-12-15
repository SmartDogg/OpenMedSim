import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { loadScenario, validateScenario, type Scenario } from "./scenario.js";

const n = z.number();
const record = z.strictObject({
  id: z.string(),
  diagnosis: z.string(),
  urgency: z.enum(["routine", "urgent", "emergency"]),
  course: z.string(),
  context: z.string(),
  exam: z.string(),
  rationale: z.string(),
  findings: z.tuple([n, n, n, n, n, n]),
});
const pack = z.strictObject({
  version: z.literal(1),
  synthetic: z.literal(true),
  review: z.literal("experimental"),
  groups: z.array(
    z.strictObject({ presentation: z.string(), cases: z.array(record).min(2) }),
  ),
});
const routes = {
  routine: "outpatient_review",
  urgent: "urgent_evaluation",
  emergency: "emergency_response",
};

// This compiler is specific to the bundled teaching pack. The engine accepts only
// the resulting portable cases and has no knowledge of particular diagnoses.
function expand(
  c: z.infer<typeof record>,
  presentation: string,
  diagnoses: string[],
): Scenario {
  const emergency = c.urgency === "emergency";
  const routine = c.urgency === "routine";
  const glucose = [
    "hypoglycemia",
    "suspected_stroke",
    "suspected_seizure",
  ].includes(c.diagnosis);
  const [p, r, o, b, t, g] = c.findings;
  const metric = (
    id: string,
    unit: string,
    initial: number,
    spread: number,
    drift: number,
    lo: number,
    hi: number,
    change = 0,
  ) => ({
    id,
    unit,
    low: initial,
    initial,
    high: Math.min(hi, Math.max(lo, initial + change)),
    spread,
    drift,
    bounds: [lo, hi],
  });
  const req = (
    action: string,
    by: number,
    reason: string,
    critical = false,
  ) => ({ action, by, reason, critical });
  const intervene = (id: string, label: string, effects: unknown[] = []) => ({
    id,
    label,
    minutes: 1,
    kind: "intervene",
    response: "Action recorded in the simulation.",
    effects,
  });
  const choices = [routes[c.urgency]];
  if (c.urgency === "urgent") choices.push(routes.emergency);
  const lowOxygen = o <= 92;
  const drowsy = [
    "hypoglycemia",
    "suspected_seizure",
    "suspected_meningitis",
    "suspected_stroke",
  ].includes(c.diagnosis);
  return validateScenario({
    version: 1,
    synthetic: true,
    review: "experimental",
    id: c.id,
    presentation,
    horizon: 14,
    dynamics: {
      initial: 40,
      rate: emergency ? 4 : routine ? 0 : 0.6,
      metrics: [
        metric("pulse", "beats/min", p, 3, 0, 35, 210, emergency ? 10 : 2),
        metric(
          "respirations",
          "breaths/min",
          r,
          1,
          lowOxygen ? 0.32 : 0,
          6,
          50,
          emergency ? 2 : 0,
        ),
        metric("pulse_ox", "%", o, 0.5, lowOxygen ? -0.28 : 0, 65, 100),
        metric("systolic", "mmHg", b, 3, b <= 105 ? -0.65 : 0, 55, 230),
        metric("temperature", "degC", t, 0.12, t >= 38 ? 0.01 : 0, 33, 43),
        metric("glucose", "mmol/L glucose", g, 0.15, g < 3 ? -0.05 : 0, 1, 25),
      ],
    },
    actions: [
      {
        kind: "examine",
        id: "screen",
        minutes: 1,
        label:
          "Check airway, breathing, circulation, alertness and focused signs",
        response: c.exam,
        variant: {
          when: { type: "atMost", metric: "pulse_ox", value: 88 },
          response:
            c.exam + " Breathing effort has increased since first contact.",
        },
      },
      {
        kind: "ask",
        id: "course",
        minutes: 1,
        label: "Ask about onset and progression, using a witness if needed",
        response: c.course,
      },
      {
        kind: "ask",
        id: "context",
        minutes: 1,
        label: "Ask about background, risks and associated symptoms",
        response: c.context,
      },
      {
        kind: "measure",
        id: "vitals",
        minutes: 1,
        label: "Measure vital signs",
        metrics: [
          "pulse",
          "respirations",
          "pulse_ox",
          "systolic",
          "temperature",
        ],
      },
      {
        kind: "measure",
        id: "glucose",
        minutes: 1,
        label: "Check capillary glucose",
        metrics: ["glucose"],
      },
      intervene("call", "Activate emergency response"),
      intervene("rest", "Pause physical activity for observation", [
        {
          delay: 2,
          delta: 0,
          when: { type: "atLeast", metric: "pulse", value: 100 },
          shifts: [{ metric: "pulse", delta: -4 }],
        },
      ]),
      intervene(
        "handover",
        "Provide a structured handover to the receiving service",
      ),
      intervene("oral", "Offer a drink"),
      intervene(
        "resume",
        "Return to normal activities immediately",
        emergency ? [{ delay: 0, delta: 10, rate: 5 }] : [],
      ),
      {
        kind: "wait",
        id: "wait",
        minutes: 2,
        label: "Observe for two minutes",
      },
    ],
    diagnoses: [...diagnoses, "uncertain"],
    dispositions: [
      routes.routine,
      routes.urgent,
      routes.emergency,
      "no_follow_up",
    ],
    rubric: {
      diagnoses: [c.diagnosis],
      dispositions: choices,
      evidence: [
        "screen",
        "course",
        ...(glucose
          ? ["glucose", "context"]
          : routine
            ? ["context"]
            : ["vitals"]),
      ],
      required: [
        req("screen", 3, "Establish current clinical stability."),
        req("course", 5, "Determine time course and warning signs."),
        req("vitals", 7, "Quantify physiological findings."),
        ...(routine || glucose
          ? [
              req(
                "context",
                7,
                "Check for features that alter the risk assessment.",
              ),
            ]
          : []),
        ...(glucose
          ? [
              req(
                "glucose",
                7,
                "Check for a metabolic contributor.",
                c.diagnosis === "hypoglycemia",
              ),
            ]
          : []),
        ...(emergency
          ? [
              req(
                "call",
                4,
                "Escalate this time-sensitive presentation.",
                true,
              ),
              {
                ...req(
                  "handover",
                  12,
                  "Communicate findings to the receiving service.",
                ),
                after: "call",
              },
            ]
          : []),
      ],
      lowValue: routine ? ["call", "handover"] : [],
      contraindicated: [
        ...(drowsy ? ["oral"] : []),
        ...(routine ? [] : ["resume"]),
      ],
      hazards: emergency
        ? [
            {
              action: "wait",
              unlessPrior: "call",
              level: "high",
              reason: "Observation delayed emergency activation.",
            },
          ]
        : [],
      unsafeDispositions: emergency
        ? [routes.routine, routes.urgent, "no_follow_up"]
        : routine
          ? []
          : ["no_follow_up"],
      explanation: c.rationale,
    },
  });
}
export function collection(full = false) {
  const dir = new URL("../scenarios/", import.meta.url);
  const cases = readdirSync(dir)
    .filter((f) => /\.ya?ml$|\.json$/i.test(f))
    .sort()
    .map((f) => loadScenario(fileURLToPath(new URL(f, dir))));
  if (full) {
    const data = pack.parse(
      parse(
        readFileSync(
          new URL("../packs/first-contact.yaml", import.meta.url),
          "utf8",
        ),
      ),
    );
    for (const group of data.groups) {
      const diagnoses = group.cases.map((c) => c.diagnosis).sort();
      for (const c of group.cases)
        cases.push(expand(c, group.presentation, diagnoses));
    }
  }
  return cases;
}
