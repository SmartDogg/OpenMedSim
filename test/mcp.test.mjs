import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

test("real stdio session, isolation, redaction, terminal feedback and cleanup", async (t) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("dist/cli.js"), "mcp"],
    cwd: tmpdir(),
  });
  const client = new Client({ name: "integration", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  const call = async (name, args = {}, error = false) => {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(Boolean(result.isError), error, result.content[0].text);
    return error ? result.content[0].text : JSON.parse(result.content[0].text);
  };
  assert.equal((await client.listTools()).tools.length, 8);
  const list = await call("list_cases");
  assert.equal(list.length, 3);
  assert.doesNotMatch(JSON.stringify(list), /rubric|diagnoses|generator/);
  await call("start_case", { id: "../../anything" }, true);
  const { session, view } = await call("start_case", { id: "sim-03" });
  const other = await call("start_case", { id: "sim-03" });
  assert.notEqual(session, other.session);
  assert.doesNotMatch(JSON.stringify(view), /generator|rubric|severity/);
  await call("debrief", { session }, true);
  await call("act", { session, action: "bad" }, true);
  assert.deepEqual(await call("observe", { session }), view);
  const response = await call("act", { session, action: "context" });
  assert.match(response.history[0].result, /generator/);
  assert.deepEqual(await call("observe", { session: other.session }), view);
  await call("hypothesize", {
    session,
    hypothesis: "uncertain",
    confidence: 0.4,
  });
  await call(
    "hypothesize",
    { session, hypothesis: "migraine", confidence: 0.7 },
    true,
  );
  const brazil = await call("start_case", {
    id: "sim-01",
    country: "BR",
    seed: 52,
  });
  assert.equal(brazil.view.context.country, "BR");
  assert.match(brazil.view.context.routes.emergency_response, /192/);
  await call("submit", {
    session,
    diagnosis: "migraine",
    disposition: "no_follow_up",
    evidence: ["context"],
  });
  await call("act", { session, action: "screen" }, true);
  const report = await call("debrief", { session });
  assert.equal(report.diagnosis, "incorrect");
  assert.equal(report.hazards[0].level, "high");
  await call("close_case", { session });
  await call("observe", { session }, true);
});
