# Working on OpenMedSim

Read [the architecture](docs/architecture.md) and [scenario contract](docs/scenarios.md)
before changing the simulator. Work from the repository root using Node 22.18+ and npm.

- Install with `npm ci`. Edit TypeScript in `src/`. Run `npm test` to build and test,
  then `npm run check` before submitting. Use `npx prettier --write .` for formatting.
- Keep transitions pure. All time is virtual. Add a deterministic replay test whenever
  effects, timing, observations or decision semantics change.
- Treat `observe` as a data boundary. Never pass the private scenario, rubric, future
  observations or evaluator output to a policy during a run. Test the stdio boundary.
- Keep the Zod definitions authoritative. After schema edits run `npm run build && npm run schema`
  and commit both generated schemas. Describe breaking changes and version migrations.
- Add only original synthetic data, clearly marked experimental. Include rationale,
  references, a passing trace and at least one safety or diagnostic failure. A passing
  trace does not establish medical validity. Do not use patient records or identifying data.
- Keep examples and CI offline after dependency installation. Mock provider transports.
  Never check in credentials, local reports, third-party clinical datasets or evaluation logs.
- Keep distribution and release steps manual. Do not publish packages or push changes
  without an explicit maintainer request.

- Keep regional display choices separate from clinical rules. Check [context sources](docs/clinical-context.md)
  and document the scope of any regional updates. Preserve equivalent matched views.
- Check `npm run demo` and `python3 -m unittest discover -s python` when changing public
  contracts. Test Studio against both scripted controls and a local benchmark report.
