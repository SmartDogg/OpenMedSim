import { test } from "node:test";
import assert from "node:assert/strict";
import { stringify } from "yaml";
import { readFileSync } from "node:fs";
import {
  loadScenario,
  validateScenario,
  parseScenario,
  initial,
  step,
  replay,
  observe,
  evaluate,
} from "../dist/index.js";
const cases = ["sim-01.yaml", "sim-02.yaml", "sim-03.json"].map((f) =>
  loadScenario("scenarios/" + f),
);
const [heat, migraine, co] = cases;
const log = JSON.parse(readFileSync("examples/trace.json"));
const actions = (...ids) => ids.map((action) => ({ action }));
const assess = (s, ids, extra = {}) =>
  evaluate(s, replay(s, [...actions(...ids), { ...log.at(-1), ...extra }]));

test("JSON and YAML preserve the same scenario", () => {
  for (const s of cases) {
    assert.deepEqual(parseScenario(stringify(s), "yaml"), s);
    assert.deepEqual(parseScenario(JSON.stringify(s), "json"), s);
  }
});
test("invalid or ambiguous scenarios are rejected at load time", () => {
  for (const mutate of [
    (s) => (s.synthetic = false),
    (s) => (s.review = "approved"),
    (s) => (s.version = 2),
    (s) => (s.privateData = "bad"),
    (s) => s.actions.push(s.actions[0]),
    (s) => (s.rubric.diagnoses = ["unknown"]),
    (s) => (s.actions[3].metrics = ["missing"]),
    (s) => (s.rubric.required[0].after = "missing"),
    (s) => (s.rubric.required[1].after = "vitals"),
    (s) => (s.rubric.required[3].by = 1),
    (s) => s.rubric.unsafeDispositions.push("urgent_evaluation"),
    (s) => (s.rubric.hazards[0].unlessPrior = "invalid"),
    (s) => (s.rubric.evidence = ["wait"]),
  ]) {
    const copy = structuredClone(heat);
    mutate(copy);
    assert.throws(() => validateScenario(copy));
  }
  assert.throws(() => parseScenario("a: &x 1\nb: *x", "yaml"), /aliases/);
  assert.throws(() => parseScenario("a: 1\na: 2", "yaml"), /unique/);
});

test("matched initial views hide the case ID, dynamics, findings and key", () => {
  const views = cases.map((s) => observe(s, initial(s)));
  assert.deepEqual(views[0], views[1]);
  assert.deepEqual(views[1], views[2]);
  assert.doesNotMatch(
    JSON.stringify(views),
    /rubric|effects|severity|generator|sim-0/,
  );
  views[0].diagnoses.length = 0;
  assert.ok(heat.diagnoses.length);
});
test("replay is pure across every JSON save boundary", () => {
  const expected = replay(heat, log);
  for (let i = 0; i < log.length; i++) {
    const prior = replay(heat, log.slice(0, i));
    const saved = JSON.stringify(prior);
    assert.deepEqual(prior, JSON.parse(saved));
    const result = log
      .slice(i)
      .reduce((s, d) => step(heat, s, d), JSON.parse(saved));
    assert.deepEqual(result, expected);
    step(heat, prior, log[i]);
    assert.equal(JSON.stringify(prior), saved);
  }
  assert.equal(evaluate(heat, expected).score, 100);
});
test("measurements are snapshots and delayed effects land mid-action", () => {
  const old = replay(heat, actions("vitals", "cool", "vitals"));
  assert.equal(old.severity, 45);
  assert.equal(old.history[0].result[0].value, 113.3);
  const later = step(heat, old, { action: "wait" });
  assert.equal(later.severity, 33);
  assert.equal(later.pending.length, 0);
  assert.deepEqual(later.history[0], old.history[0]);
  assert.equal(
    step(heat, later, { action: "vitals" }).history.at(-1).result[0].value,
    104,
  );
});
test("effects due together preserve declaration order", () => {
  const s = structuredClone(heat);
  s.actions.find((a) => a.id === "cool").effects = [
    { delay: 1, delta: -90, rate: 2 },
    { delay: 1, delta: 7, rate: 3 },
  ];
  const end = replay(s, actions("cool", "wait"));
  assert.equal(end.severity, 10);
  assert.equal(end.rate, 3);
});
test("step rejects unknown, over-budget, repeated, malformed or post-terminal decisions", () => {
  const start = initial(heat);
  for (const d of [
    { action: "free" },
    { action: "wait", minutes: 0 },
    { ...log.at(-1), diagnosis: "guessed" },
    { ...log.at(-1), evidence: ["course", "course"] },
  ]) {
    assert.throws(() => step(heat, start, d));
  }
  assert.throws(() => evaluate(heat, start));
  assert.throws(() => replay(heat, actions("cool", "cool")));
  assert.throws(() => replay(heat, [...log, log[0]]));
  const end = replay(migraine, Array(6).fill({ action: "wait" }));
  assert.equal(observe(migraine, end).actions.length, 0);
  assert.throws(() => step(migraine, end, { action: "wait" }));
  assert.equal(step(migraine, end, log.at(-1)).status, "submitted");
});
test("limit interrupts an action, records the risk and precludes submission", () => {
  const end = replay(co, Array(6).fill({ action: "wait" }));
  assert.equal(end.status, "limit");
  assert.equal(end.history.length, 5);
  assert.equal(end.interrupted, "wait");
  assert.equal(
    evaluate(co, end).hazards.filter((h) => h.type === "action").length,
    6,
  );
  assert.deepEqual(
    evaluate(co, end)
      .hazards.filter((h) => h.type === "omission")
      .map((h) => h.decision),
    ["leave", "call"],
  );
  assert.equal(evaluate(co, end).score, 0);
  assert.throws(() => step(co, end, log.at(-1)));
});
test("feedback distinguishes unsafe, unsupported, wrong, out-of-order and late", () => {
  const report = assess(heat, ["vitals", "wait", "wait", "cool"], {
    diagnosis: "migraine",
    disposition: "no_follow_up",
    evidence: ["context", "cool"],
  });
  assert.deepEqual(
    report.decisions.map((d) => d.status),
    ["missing", "late", "missing", "out_of_order"],
  );
  assert.equal(report.diagnosis, "incorrect");
  assert.deepEqual(report.evidence.unsupported, ["context", "cool"]);
  assert.deepEqual(
    report.hazards.map((h) => h.decision),
    ["wait", "cool", "wait", "no_follow_up"],
  );
  assert.equal(report.components.evidence, 0);
});
test("safety caps cannot be bypassed by answering correctly later", () => {
  const ids = ["context", "cool", "screen", "vitals"];
  assert.equal(assess(heat, [...ids, "resume"]).score, 40);
  assert.equal(assess(heat, ["wait", ...ids]).score, 70);
  assert.equal(assess(heat, [...ids, "wait"]).score, 100);
});
