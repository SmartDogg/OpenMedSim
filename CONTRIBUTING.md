# Contributing

OpenMedSim welcomes reproducible bug reports, clinical critique, new synthetic cases,
adapter tests and documentation fixes. Start with [the architecture](docs/architecture.md)
and [development instructions](AGENTS.md).

## First contribution

Choose one focused change. Add a failing decision trace to an existing case, improve an
error message, or propose two synthetic patients with matching initial views and different
hidden findings. Explain what a researcher should learn from the difference.

1. Run `npm ci` and `npm run demo` on Node 22.18 or newer.
2. Add a test in `test/`. Reproduce the original behavior before making the change.
3. Run `npm run check`. Include the command and observed result in the pull request.
4. Explain changes to public behavior, compatibility and evaluation results. Include
   minimal synthetic examples. Leave out keys, real records and private reports.

## New scenarios

Follow the [format guide](docs/scenarios.md). Keep IDs neutral and the answer out of public
labels. Include a successful trace and a counterexample with expected feedback. Confirm
that a model can obtain every required observation within the time budget. Cite reliable
background sources and separate authored simulation assumptions from medical evidence.

Every v1 scenario must stay experimental. Identify uncertainty explicitly. Clinical review
is welcome, and should address ambiguity, harmful omissions and plausible alternatives.
Do not submit patient histories, de-identified excerpts, proprietary material or content you
cannot distribute under the [MIT License](LICENSE).

## Clinical or statistical changes

Review the [case register](docs/clinical-context.md) and [measurement guide](docs/measurement.md).
Include a paired comparison showing how old and new results differ. Run
`python3 -m unittest discover -s python` after the Node build and `npm run coverage`
when changing the engine. Keep the two interfaces consistent.
