import {
  loadScenario,
  initial,
  observe,
  step,
  evaluate,
} from "../dist/index.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const scenario = loadScenario(
  fileURLToPath(new URL("../scenarios/sim-01.yaml", import.meta.url)),
);
const decisions = JSON.parse(
  readFileSync(new URL("./trace.json", import.meta.url), "utf8"),
);
let state = initial(scenario);
for (const decision of decisions) {
  state = step(scenario, state, decision);
  if ("action" in decision)
    console.log(observe(scenario, state).history.at(-1));
}
console.log(evaluate(scenario, state));
