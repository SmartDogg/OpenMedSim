import { z } from "zod";
import { readFileSync, writeFileSync } from "node:fs";
import { scenarioSchema, decisionSchema } from "../dist/index.js";
for (const [name, schema] of Object.entries({
  scenario: scenarioSchema,
  decision: decisionSchema,
})) {
  const path = "schema/" + name + ".schema.json";
  const json = JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if (readFileSync(path, "utf8") !== json)
      throw Error("Run npm run schema to update " + path);
  } else writeFileSync(path, json);
}
