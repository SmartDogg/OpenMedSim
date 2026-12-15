import { version } from "./version.js";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { type Scenario } from "./scenario.js";
import { observe, replay } from "./engine.js";
import { evaluate } from "./evaluate.js";
import { profiles, simulationOptions, type Options } from "./context.js";
import { compare, hash } from "./benchmark.js";
import { baseline } from "./providers.js";

export function turn(s: Scenario, options: Options, log: unknown) {
  if (!Array.isArray(log) || log.length > s.horizon + 2)
    throw Error("Expected a bounded decision array");
  const state = replay(s, log, options);
  return {
    view: observe(s, state),
    assessment: state.status === "active" ? null : evaluate(s, state),
  };
}

const assets = new Map([
  ["/", "index.html"],
  ["/studio.js", "studio.js"],
  ["/studio.css", "studio.css"],
]);
export function createStudio(cases: Scenario[], options: Options) {
  const defaults = simulationOptions.parse(options);
  return createServer(async (req, res) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    const host = "127.0.0.1:" + req.socket.localPort;
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    ) {
      res.writeHead(403);
      return res.end();
    }
    const json = (value: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    try {
      const path = req.url ?? "";
      if (path === "/favicon.ico") {
        res.writeHead(204);
        return res.end();
      }
      const asset = assets.get(path);
      if (asset && req.method === "GET") {
        const data = readFileSync(new URL("../web/" + asset, import.meta.url));
        res.writeHead(200, {
          "Content-Type": asset.endsWith("js")
            ? "text/javascript"
            : asset.endsWith("css")
              ? "text/css"
              : "text/html; charset=utf-8",
        });
        return res.end(data);
      }
      if (req.method === "GET" && path === "/catalog")
        return json({
          profiles,
          defaults,
          version,
          cases: cases.map((s) => ({
            id: s.id,
            presentation: s.presentation,
            hash: hash(s),
          })),
        });
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return json({ error: "Invalid request" }, 400);
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        if (raw.length > 512000) throw Error("Request too large");
      }
      const body = z
        .strictObject({
          id: z.string(),
          options: simulationOptions,
          log: z.array(z.unknown()),
        })
        .parse(JSON.parse(raw));
      const s = cases.find((c) => c.id === body.id);
      if (!s) throw Error("Unknown case");
      if (path === "/turn") return json(turn(s, body.options, body.log));
      if (path === "/controls") {
        const report = await compare(
          [s],
          new Map([
            ["baseline:careful", baseline("careful")],
            ["baseline:hasty", baseline("hasty")],
          ]),
          1,
          16,
          body.options,
        );
        return json(report);
      }
      return json({ error: "Unknown path" }, 404);
    } catch {
      return json({ error: "Check the case, seed and decision order." }, 400);
    }
  });
}
export function studio(cases: Scenario[], options: Options, port: number) {
  const server = createStudio(cases, options);
  server.on("error", (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    const addr = server.address();
    if (addr && typeof addr !== "string")
      console.log("OpenMedSim Studio • http://127.0.0.1:" + addr.port);
  });
}
