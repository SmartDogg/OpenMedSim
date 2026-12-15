#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";

import { collection, csv, simulationOptions, version } from "./index.js";
import { turn, studio } from "./studio.js";
import { parseArgs } from "node:util";
import {
  baseline,
  compare,
  evaluate,
  hash,
  loadScenario,
  observe,
  provider,
  replay,
  type Policy,
} from "./index.js";

import { renderReport } from "./report.js";
const help = `OpenMedSim • synthetic, experimental, not for clinical use

  openmedsim validate [--case FILE ...]
  openmedsim studio [--port 4317]
  openmedsim export --case sim-04
  openmedsim turn --case ID < decisions.json
  openmedsim mcp [--case FILE ...]
  openmedsim replay --case FILE --log FILE [--run INDEX]
  openmedsim bench --agent SPEC [--agent SPEC ...] [--case FILE ...] [--repeat N] [--budget N] [--html FILE] [--csv FILE] [--prices FILE]

Options: --country INT|US|GB|BR --seed UINT32 --suite demo|full --case ID|FILE
Default: 3 demo cases. Full suite: 24 experimental cases. Agents: baseline:careful, baseline:hasty,
openai:MODEL, anthropic:MODEL, compatible:MODEL. Only bench with a named
provider uses the network. JSON goes to stdout. Run indices start at zero.`;

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: "string" },
      suite: { type: "string" },
      seed: { type: "string" },
      country: { type: "string" },
      csv: { type: "string" },
      prices: { type: "string" },
      html: { type: "string" },
      case: { type: "string", multiple: true },
      agent: { type: "string", multiple: true },
      repeat: { type: "string" },
      budget: { type: "string" },
      log: { type: "string" },
      run: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [cmd] = positionals;
  if (!cmd || v.help) return console.log(help);
  if (positionals.length !== 1) throw Error(help);
  const options = simulationOptions.parse({
    country: v.country,
    seed: Number(v.seed ?? 0),
  });
  const suite = v.suite ?? (cmd === "studio" ? "full" : "demo");
  if (!["demo", "full"].includes(suite)) throw Error("Unknown suite");
  const bundled = collection(
    suite === "full" || !!v.case?.some((f) => /^sim-\d+$/.test(f)),
  );
  const cases = v.case
    ? v.case.map((f) => bundled.find((c) => c.id === f) ?? loadScenario(f))
    : bundled;
  if (!cases.length || new Set(cases.map((s) => s.id)).size !== cases.length)
    throw Error("Provide cases with distinct IDs");
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  switch (cmd) {
    case "studio":
      return studio(cases, options, Number(v.port ?? 4317));
    case "turn":
    case "export": {
      if (cases.length !== 1) throw Error("Select one case");
      return print(
        cmd === "export"
          ? cases[0]
          : turn(cases[0]!, options, JSON.parse(readFileSync(0, "utf8"))),
      );
    }
    case "validate":
      return print(
        cases.map((s) => ({
          id: s.id,
          review: s.review,
          synthetic: s.synthetic,
          scenarioHash: hash(s),
        })),
      );
    case "mcp":
      return (await import("./mcp.js")).serve(cases, options);
    case "replay": {
      const [s] = cases;
      if (!v.log || !s || cases.length !== 1) throw Error(help);
      const input = JSON.parse(readFileSync(v.log, "utf8"));
      const run = input.runs?.[Number(v.run ?? 0)];
      if (!Array.isArray(input) && run?.scenarioHash !== hash(s))
        throw Error("Run unavailable or scenario hash mismatch");
      const log = Array.isArray(input) ? input : run.log;
      if (!Array.isArray(log)) throw Error("Expected a decision array");
      if (run && input.version !== version)
        throw Error("Engine version mismatch");
      const env = run
        ? simulationOptions.parse({ country: run.country, seed: run.seed })
        : options;
      if (
        run &&
        ((v.country && v.country !== env.country) ||
          (v.seed && Number(v.seed) !== env.seed))
      )
        throw Error("Replay options disagree with report");
      const state = replay(s, log, env);
      return print({
        view: observe(s, state),
        assessment: state.status === "active" ? null : evaluate(s, state),
      });
    }
    case "bench": {
      const agents = new Map<string, Policy>();
      if (!v.agent) throw Error("Select --agent explicitly");
      for (const spec of v.agent) {
        if (agents.has(spec)) throw Error("Duplicate agent");
        agents.set(
          spec,
          spec.startsWith("baseline:")
            ? baseline(spec.slice(9))
            : provider(spec),
        );
      }
      const report = await compare(
        cases,
        agents,
        Number(v.repeat ?? 1),
        Number(v.budget ?? 16),
        options,
        v.prices ? JSON.parse(readFileSync(v.prices, "utf8")) : {},
      );
      if (v.csv) writeFileSync(v.csv, csv(report));
      if (v.html) writeFileSync(v.html, renderReport(cases, report));
      print(report);
      if (report.summary.some((row) => row.errors)) process.exitCode = 1;
      return;
    }
    default:
      throw Error(help);
  }
}
main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Command failed");
  process.exitCode = 1;
});
