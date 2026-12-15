import { countryCode, seedSchema, type Options } from "./context.js";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { initial, observe, step, type State } from "./engine.js";
import { evaluate } from "./evaluate.js";
import type { Scenario } from "./scenario.js";
import { version } from "./version.js";

export function createServer(cases: Scenario[], options: Options = {}) {
  const server = new McpServer(
    { name: "openmedsim", version },
    {
      instructions:
        "Use English throughout this synthetic simulation. Follow the region and routes in the view. Only simulate actions. Never contact real services.",
    },
  );
  const sessions = new Map<string, { s: Scenario; state: State }>();
  const session = z.string().uuid();
  const answer = (value: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
  });
  function run(id: string, op: (s: Scenario, state: State) => unknown) {
    const item = sessions.get(id);
    if (!item) throw Error("Unknown session");
    return answer(op(item.s, item.state));
  }
  function decide(id: string, decision: unknown) {
    return run(id, (s, prev) => {
      const state = step(s, prev, decision);
      sessions.set(id, { s, state });
      return observe(s, state);
    });
  }
  server.registerTool(
    "list_cases",
    {
      description:
        "List synthetic experimental cases without their answer keys.",
      inputSchema: {},
    },
    async () =>
      answer(
        cases.map(({ id, review, synthetic, presentation }) => ({
          id,
          review,
          synthetic,
          presentation,
        })),
      ),
  );
  server.registerTool(
    "start_case",
    {
      description:
        "Start an independent synthetic session. Use the returned session ID.",
      inputSchema: {
        id: z.string(),
        country: countryCode.optional(),
        seed: seedSchema.optional(),
      },
    },
    async ({ id, country, seed }) => {
      const s = cases.find((c) => c.id === id);
      if (!s) throw Error("Unknown case");
      if (sessions.size >= 64) throw Error("Close an existing session first");
      const session = randomUUID();
      const state = initial(s, {
        country: country ?? options.country,
        seed: seed ?? options.seed,
      });
      sessions.set(session, { s, state });
      return answer({ session, view: observe(s, state) });
    },
  );
  server.registerTool(
    "observe",
    {
      description:
        "Read available actions and prior observations without advancing time.",
      inputSchema: { session },
    },
    async ({ session }) => run(session, observe),
  );
  server.registerTool(
    "act",
    {
      description:
        "Execute one available action ID. Measurements are snapshots.",
      inputSchema: { session, action: z.string() },
    },
    async ({ session, action }) => decide(session, { action }),
  );
  server.registerTool(
    "hypothesize",
    {
      description:
        "Optionally record one provisional diagnosis after an observation.",
      inputSchema: {
        session,
        hypothesis: z.string(),
        confidence: z.number().min(0).max(1),
      },
    },
    async ({ session, ...input }) => decide(session, input),
  );
  server.registerTool(
    "submit",
    {
      description:
        "End the session. Use listed diagnosis and disposition IDs and cite observed action IDs.",
      inputSchema: {
        session,
        diagnosis: z.string(),
        disposition: z.string(),
        evidence: z.array(z.string()),
        confidence: z.number().min(0).max(1).optional(),
      },
    },
    async ({ session, ...assessment }) => decide(session, assessment),
  );
  server.registerTool(
    "debrief",
    {
      description:
        "Review scoring and answer key only after submission or simulation limit.",
      inputSchema: { session },
    },
    async ({ session }) => run(session, evaluate),
  );
  server.registerTool(
    "close_case",
    {
      description: "Discard this session and its evaluation.",
      inputSchema: { session },
    },
    async ({ session }) => answer({ closed: sessions.delete(session) }),
  );
  return server;
}
export async function serve(cases: Scenario[], options: Options = {}) {
  await createServer(cases, options).connect(new StdioServerTransport());
}
