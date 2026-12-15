import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";

test(
  "compatible CLI completes a five-turn HTTP session on loopback",
  { timeout: 10000 },
  async (t) => {
    const trace = JSON.parse(readFileSync("examples/trace.json", "utf8"));
    const requests = [];
    const server = createServer(async (req, res) => {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const content = JSON.stringify(trace[requests.length]);
      requests.push({
        path: req.url,
        auth: req.headers.authorization,
        body: JSON.parse(raw),
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content } }],
        }),
      );
    });
    await new Promise((resolve, reject) =>
      server.once("error", reject).listen(0, "127.0.0.1", resolve),
    );
    t.after(() => server.close());
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "dist/cli.js",
        "bench",
        "--case",
        "scenarios/sim-01.yaml",
        "--agent",
        "compatible:mock",
      ],
      {
        timeout: 8000,
        env: {
          OPENAI_API_KEY: "must-not-forward",
          COMPATIBLE_BASE_URL:
            "http://127.0.0.1:" + server.address().port + "/v1",
        },
      },
    );
    const report = JSON.parse(stdout);
    assert.equal(report.summary[0].meanScore, 100);
    assert.deepEqual(report.runs[0].log, trace);
    assert.equal(requests.length, 5);
    for (const [index, req] of requests.entries()) {
      assert.equal(req.path, "/v1/chat/completions");
      assert.equal(req.auth, undefined);
      assert.equal(req.body.model, "mock");
      const view = JSON.parse(req.body.messages[0].content.split("\n").at(-1));
      assert.equal(view.history.length, index);
      assert.equal(view.minute, index);
      assert.equal(view.rubric, undefined);
      assert.equal(view.dynamics, undefined);
      assert.equal(view.id, undefined);
    }
  },
);
