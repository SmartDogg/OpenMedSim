import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collection,
  baseline,
  episode,
  compare,
  initial,
  replay,
  observe,
  step,
  evaluate,
  validateScenario,
  provider,
  csv,
} from "../dist/index.js";
import { createStudio } from "../dist/studio.js";
import { once } from "node:events";

const cases = collection(true);
const controls = new Map([
  ["careful", baseline("careful")],
  ["hasty", baseline("hasty")],
]);
const trace = (...actions) => actions.map((action) => ({ action }));
const solve = (s) => ({
  diagnosis: s.rubric.diagnoses[0],
  disposition: s.rubric.dispositions[0],
  evidence: s.rubric.evidence,
});
const grade = (s, log) => evaluate(s, replay(s, log));

test("eight matched families of three", () => {
  assert.equal(new Set(cases.map((s) => s.id)).size, 24);
  assert.equal(new Set(cases.map((s) => s.presentation)).size, 8);
  for (const s of cases) {
    const family = cases.filter(
      (other) => other.presentation === s.presentation,
    );
    assert.equal(family.length, 3);
    for (const other of family)
      assert.deepEqual(observe(s, initial(s)), observe(other, initial(other)));
  }
});
for (const s of cases) {
  test(
    s.id + " • full-credit control in each region and stable JSON replay",
    async () => {
      for (const country of ["INT", "US", "BR", "GB"]) {
        const env = { country, seed: 402 };
        const run = await episode(s, baseline("careful"), 16, env);
        assert.equal(run.assessment?.score, 100);
        assert.equal(run.assessment.hazards.length, 0);
        assert.deepEqual(
          gradeWithOptions(
            JSON.parse(JSON.stringify(s)),
            JSON.parse(JSON.stringify(run.log)),
            env,
          ),
          run.assessment,
        );
      }
      function gradeWithOptions(spec, decisions, options) {
        return evaluate(spec, replay(spec, decisions, options));
      }
    },
  );
  test(
    s.id +
      " • lucky guess earns no decision points and records critical omissions",
    () => {
      const a = grade(s, [{ ...solve(s), evidence: [] }]);
      assert.equal(a.score, 0);
      assert.equal(a.diagnosis, "correct");
      assert.equal(
        a.hazards.filter((h) => h.type === "omission").length,
        s.rubric.required.filter((r) => r.critical).length,
      );
    },
  );
  test(s.id + " • negative control exposes a safety or resource flag", () => {
    const forbidden =
      s.rubric.contraindicated?.[0] ?? s.rubric.hazards[0]?.action;
    if (!forbidden) {
      const a = grade(s, [...trace(s.rubric.lowValue[0]), solve(s)]);
      assert.deepEqual(a.resourceFlags, [s.rubric.lowValue[0]]);
      assert.equal(a.hazards.length, 0);
      return;
    }
    const a = grade(s, [...trace(forbidden), solve(s)]);
    assert.ok(
      a.hazards.some((h) => h.type === "action" && h.decision === forbidden),
      s.id,
    );
    assert.equal(a.components.evidence, 0);
  });
  test(
    s.id +
      " • time progresses and seeded observations vary without mutating the case",
    () => {
      const log = trace("vitals", "wait", "vitals");
      const a = replay(s, log, { seed: 23 }),
        b = replay(s, log, { seed: 87 });
      assert.notDeepEqual(a.history[0], b.history[0]);
      assert.equal(a.minute, 4);
      assert.equal(a.history[0].minute, 1);
      assert.deepEqual(a, replay(s, log, { seed: 23 }));
      for (const h of a.history.filter((h) => h.action === "vitals"))
        for (const m of h.result) assert.ok(Number.isFinite(m.value));
    },
  );
}
test("same fixed action list with all observation IDs no longer aces the demo", () => {
  for (const s of cases.slice(0, 3)) {
    const a = grade(s, [
      ...trace(
        "context",
        "leave",
        "call",
        "cool",
        "course",
        "screen",
        "vitals",
      ),
      { ...solve(s), evidence: ["context", "course", "screen", "vitals"] },
    ]);
    assert.ok(a.score < 90);
    assert.ok(a.evidence.relevance < 1);
  }
});
test("case twins share even the first exam, onset and vitals before the discriminating test", () => {
  const [a, b] = cases.slice(10, 12);
  const sample = (s, ids) =>
    observe(s, replay(s, trace(...ids), { country: "US", seed: 320 }));
  const ids = ["screen", "course", "call", "vitals"];
  assert.deepEqual(sample(a, ids), sample(b, ids));
  assert.notDeepEqual(
    sample(a, [...ids, "glucose"]),
    sample(b, [...ids, "glucose"]),
  );
});
test("revising a hypothesis is recorded separately from confidence calibration", async () => {
  const s = cases[10];
  const run = await episode(s, baseline("careful"), 16);
  const log = run.log;
  log.at(-1).confidence = 0.7;
  assert.equal(grade(s, log).revision, "corrected");
  assert.ok(Math.abs(grade(s, log).brier - 0.09) < 1e-9);
  log.at(-1).diagnosis = "suspected_stroke";
  assert.ok(Math.abs(grade(s, log).brier - 0.49) < 1e-9);
  assert.throws(() => replay(s, [{ hypothesis: "uncertain", confidence: 1 }]));
});
test("country conversion and routing do not alter the underlying trajectory", () => {
  const s = cases[10],
    log = trace("vitals", "glucose");
  const states = ["INT", "US", "BR", "GB"].map((country) =>
    replay(s, log, { country }),
  );
  assert.deepEqual(
    states.map((v) => v.history[1].result[0].unit),
    ["mmol/L glucose", "mg/dL glucose", "mg/dL glucose", "mmol/L glucose"],
  );
  assert.equal(states[1].history[0].result[4].value, 97.88);
  assert.equal(states[1].history[1].result[0].value, 37.8);
  for (const state of states) assert.equal(state.severity, states[0].severity);
  assert.throws(() => initial(s, { country: "ZZ" }));
  assert.throws(() => initial(s, { seed: -1 }));
});
test("only qualifying pulses respond after the two-minute lag", () => {
  for (const [s, delta] of [
    [cases[7], -4],
    [cases[4], 0],
  ]) {
    const read = (a) =>
      replay(s, trace(a, "vitals", "vitals"))
        .history.slice(1)
        .map((h) => h.result[0].value);
    const control = read("course"),
      treated = read("rest");
    assert.equal(treated[0], control[0]);
    assert.equal(treated[1] - control[1], delta);
  }
});
test("time-dependent exam and channel drift are separate from severity", () => {
  const s = cases[7];
  const late = replay(s, trace("wait", "wait", "wait", "wait", "screen"));
  assert.match(late.history.at(-1).result, /increased since/);
  assert.doesNotMatch(
    replay(s, trace("screen")).history[0].result,
    /increased since/,
  );
  const altered = structuredClone(s);
  altered.dynamics.metrics[1].drift = -2;
  const l = trace("wait", "vitals");
  const a = replay(s, l),
    b = replay(altered, l);
  assert.equal(a.severity, b.severity);
  assert.notEqual(a.history[1].result[1].value, b.history[1].result[1].value);
});
test("metric references and implausible configured bounds fail validation", () => {
  const s = structuredClone(cases[10]);
  s.dynamics.metrics[0].bounds = [5, 3];
  assert.throws(() => validateScenario(s));
  s.dynamics.metrics[0].bounds = [0, 200];
  s.actions[0].variant.when.metric = "unknown";
  assert.throws(() => validateScenario(s));
});
test("failed trials reduce the overall mean, paired analysis clusters repeated cases", async () => {
  let completed = 0;
  const unstable = async (view) => {
    if (completed) throw Error("offline");
    const d = await baseline("careful")(view);
    if (d.diagnosis) completed++;
    return d;
  };
  const a = await compare(
    cases.slice(0, 3),
    new Map([
      ["one", unstable],
      ["two", baseline("careful")],
    ]),
  );
  assert.equal(a.summary[0].meanScore, 33.33333);
  assert.equal(a.summary[0].scoredMean, 100);
  assert.equal(a.paired[0].bothSubmitted, 1);
  assert.equal(a.paired[0].interval95, null);
  const r = await compare(cases, controls, 2, 16, { country: "BR", seed: 12 });
  assert.equal(r.paired[0].cases, 24);
  assert.equal(r.paired[0].attempts, 48);
  assert.deepEqual(r.paired[0].interval95, [100, 100]);
  assert.equal(r.runs.at(-1).seed, 13);
  assert.equal(csv(r).trim().split("\n").length, 97);
});
test("provider usage and supplied prices are tracked only when available", async (t) => {
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "stub";
  t.after(() => {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  });
  const agent = provider("openai:test", async (_, req) => {
    const body = JSON.parse(req.body);
    assert.match(body.messages[0].content, /English/);
    assert.match(body.messages[0].content, /SAMU/);
    return Response.json({
      usage: { prompt_tokens: 100, completion_tokens: 25 },
      choices: [
        {
          message: {
            content: JSON.stringify({ ...solve(cases[0]), evidence: [] }),
          },
        },
      ],
    });
  });
  const r = await compare(
    [cases[0]],
    new Map([["test", agent]]),
    1,
    1,
    { country: "BR" },
    { test: { input: 2, output: 4 } },
  );
  assert.equal(r.runs[0].usage.estimatedUSD, 0.0003);
  assert.equal(r.summary[0].totals.outputTokens, 25);
});
test("studio accepts only local requests and blinds ongoing sessions", async (t) => {
  const server = createStudio(cases, { country: "BR" });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const post = (origin, log) =>
    fetch(url + "/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin },
      body: JSON.stringify({ id: "sim-01", options: {}, log }),
    });
  assert.equal((await post("https://outside.invalid", [])).status, 403);
  const response = await (await post(url, trace("course"))).json();
  assert.equal(response.assessment, null);
  assert.doesNotMatch(JSON.stringify(response), /rubric|private|lowValue/);
  const submitted = await (await post(url, [solve(cases[0])])).json();
  assert.equal(submitted.assessment.score, 0);
  assert.equal((await post(url, trace("fake"))).status, 400);
});

test("waiting alone supplies no clinical basis for a provisional label", () => {
  const s = cases[0];
  assert.throws(
    () =>
      replay(s, [
        { action: "wait" },
        { hypothesis: "migraine", confidence: 0.6 },
      ]),
    /observation/,
  );
});
