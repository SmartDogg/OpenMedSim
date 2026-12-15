import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  baseline,
  compare,
  episode,
  evaluate,
  hash,
  loadScenario,
  provider,
  replay,
} from "../dist/index.js";
const cases = ["sim-01.yaml", "sim-02.yaml", "sim-03.json"].map((f) =>
  loadScenario("scenarios/" + f),
);
const [s] = cases;
const cli = (...args) =>
  spawnSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8" });

test("all fixtures have a feasible trace, replay and a negative control", async () => {
  const agents = new Map([
    ["A", baseline("careful")],
    ["B", baseline("hasty")],
  ]);
  const r = await compare(cases, agents, 2, 10);
  assert.deepEqual(r, await compare(cases, agents, 2, 10));
  assert.equal(r.runs.length, 12);
  assert.equal(r.summary[0].meanScore, 100);
  assert.equal(r.summary[1].unsafe, 4);
  assert.equal(r.summary[1].diagnosticErrors, 4);
  for (const run of r.runs) {
    const fixture = cases.find((c) => c.id === run.scenario);
    assert.equal(run.scenarioHash, hash(fixture));
    assert.deepEqual(
      run.assessment,
      evaluate(fixture, replay(fixture, run.log)),
    );
  }
});

test("failed decisions are isolated and a partial safety record survives", async () => {
  const r = await compare(
    [s],
    new Map([
      ["invalid", async () => ({ action: "invented" })],
      ["truncated", async () => ({ action: "wait" })],
      ["malformed", async () => ({ text: "anything" })],
      ["ok", baseline("hasty")],
    ]),
    1,
    1,
  );
  assert.deepEqual(
    r.runs.map((x) => x.error),
    ["unavailable_decision", "turn_budget", "invalid_decision", null],
  );
  assert.equal(r.summary[1].meanScore, 0);
  assert.equal(r.summary[1].scoredMean, null);
  assert.equal(r.summary[1].unsafe, 1);
  assert.equal(r.summary[3].submitted, 1);
  await assert.rejects(
    compare([s], new Map([["one", baseline("careful")]]), 0),
  );
});

test("provider requests share a blind input and keep credentials separate", async (t) => {
  for (const [k, v] of Object.entries({
    OPENAI_API_KEY: "fake-a",
    ANTHROPIC_API_KEY: "fake-b",
    COMPATIBLE_BASE_URL: "http://127.0.0.1:1234/v1",
    COMPATIBLE_API_KEY: "fake-c",
  })) {
    const old = process.env[k];
    t.after(() => {
      if (old === undefined) delete process.env[k];
      else process.env[k] = old;
    });
    process.env[k] = v;
  }
  const inputs = [];
  const decision = JSON.stringify({
    diagnosis: "migraine",
    disposition: "outpatient_review",
    evidence: [],
  });
  for (const [kind, url, key] of [
    ["openai", "https://api.openai.com/v1/chat/completions", "Bearer fake-a"],
    ["anthropic", "https://api.anthropic.com/v1/messages", "fake-b"],
    [
      "compatible",
      "http://127.0.0.1:1234/v1/chat/completions",
      "Bearer fake-c",
    ],
  ]) {
    const policy = provider(
      kind + ":example-model",
      async (endpoint, options) => {
        inputs.push({ endpoint, options });
        return Response.json(
          kind === "anthropic"
            ? { content: [{ type: "text", text: decision }] }
            : { choices: [{ message: { content: decision } }] },
        );
      },
    );
    const result = await episode(s, policy, 1);
    assert.equal(result.status, "submitted");
    const { endpoint, options } = inputs.at(-1);
    assert.equal(url, endpoint);
    assert.equal(
      options.headers.authorization ?? options.headers["x-api-key"],
      key,
    );
    assert.equal(options.redirect, "error");
    assert.equal(JSON.parse(options.body).model, "example-model");
    assert.doesNotMatch(
      options.body,
      /rubric|fake-|sim-01|effects|explanation\b|truck/,
    );
    assert.doesNotMatch(JSON.stringify(result), /fake-/);
  }
  const prompts = inputs.map(
    (i) => JSON.parse(i.options.body).messages[0].content,
  );
  assert.equal(new Set(prompts).size, 1);
  for (const [mock, error] of [
    [async () => new Response("private failure", { status: 429 }), "http_429"],
    [
      async () =>
        Response.json({
          choices: [{ message: { content: "private failure" } }],
        }),
      "invalid_json",
    ],
    [
      async () => {
        throw Error("private failure");
      },
      "transport_error",
    ],
  ]) {
    const run = await episode(s, provider("openai:fake", mock), 1);
    assert.equal(run.error, error);
    assert.doesNotMatch(JSON.stringify(run), /private failure/);
  }
  process.env.COMPATIBLE_BASE_URL = "http://external.invalid";
  assert.throws(() => provider("compatible:fake"));
});

test("CLI replays a report by index, checks hashes and signals incomplete runs", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "openmedsim-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "report.json");
  const bench = cli("bench", "--agent", "baseline:careful");
  assert.equal(bench.status, 0, bench.stderr);
  writeFileSync(file, bench.stdout);
  const result = cli(
    "replay",
    "--case",
    "scenarios/sim-02.yaml",
    "--run",
    "1",
    "--log",
    file,
  );
  assert.equal(JSON.parse(result.stdout).assessment.score, 100);
  assert.match(
    cli(
      "replay",
      "--case",
      "scenarios/sim-01.yaml",
      "--run",
      "1",
      "--log",
      file,
    ).stderr,
    /hash mismatch/,
  );
  const failure = cli("bench", "--agent", "baseline:careful", "--budget", "1");
  assert.equal(failure.status, 1);
  assert.equal(JSON.parse(failure.stdout).summary[0].errors, 3);
});

test("HTML report includes observed evidence and escapes authored text", async () => {
  const { renderReport } = await import("../dist/report.js");
  const custom = structuredClone(s);
  custom.actions[0].response += " <script>alert(1)</script>";
  const report = await compare(
    [custom],
    new Map([["<img>", baseline("careful")]]),
  );
  const page = renderReport([custom], report);
  assert.doesNotMatch(page, /<script|<img>/);
  assert.match(page, /&lt;script&gt;/);
  assert.match(page, /&lt;img&gt;/);
  assert.match(page, /106 beats\/min/);
});

test("CLI preserves regional settings and version identity during replay", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "openmedsim-settings-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "log.json");
  const args = ["--case", "sim-11"];
  const run = cli(
    "bench",
    ...args,
    "--agent",
    "baseline:careful",
    "--country",
    "US",
    "--seed",
    "733",
    "--csv",
    join(dir, "table.csv"),
    "--html",
    join(dir, "report.html"),
  );
  assert.equal(run.status, 0, run.stderr);
  writeFileSync(file, run.stdout);
  const replayArgs = ["replay", ...args, "--log", file];
  const output = JSON.parse(cli(...replayArgs).stdout);
  assert.equal(output.view.context.country, "US");
  assert.deepEqual(
    output.assessment,
    JSON.parse(run.stdout).runs[0].assessment,
  );
  assert.match(cli(...replayArgs, "--country", "GB").stderr, /disagree/);
  const report = JSON.parse(run.stdout);
  report.version = "0.1.0";
  writeFileSync(file, JSON.stringify(report));
  assert.match(cli(...replayArgs).stderr, /version mismatch/);
});
