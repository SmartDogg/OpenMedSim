import { mkdirSync, writeFileSync } from "node:fs";
import { baseline, compare, collection, csv } from "../dist/index.js";
import { renderReport } from "../dist/report.js";
const cases = collection(true);
const controls = new Map(
  ["careful", "hasty"].map((name) => ["baseline:" + name, baseline(name)]),
);
const report = await compare(cases, controls);
mkdirSync("reports", { recursive: true });
writeFileSync("reports/demo.json", JSON.stringify(report, null, 2) + "\n");
writeFileSync("reports/demo.html", renderReport(cases, report));
console.log("OpenMedSim • Experimental synthetic scenarios • Offline controls");
writeFileSync("reports/demo.csv", csv(report));
console.table(
  report.summary.map(
    ({ agent, attempts, submitted, correct, unsafe, errors, meanScore }) => ({
      agent,
      attempts,
      submitted,
      correct,
      unsafe,
      errors,
      meanScore,
    }),
  ),
);
console.log(
  "Inspect individual decisions in reports/demo.html or replay reports/demo.json.",
);
