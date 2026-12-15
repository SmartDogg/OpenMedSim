# Local Python interface

Use Python 3.10+ with Node and a built checkout. No Python runtime dependencies are required. The wrapper launches the same TypeScript engine through the CLI and replays the accepted log for each step. This makes the implementation easy to inspect, with process startup overhead. Use the Node benchmark for high-volume runs.

```sh
npm ci
npm run build
export PYTHONPATH="$PWD/python"
python3 -m unittest discover -s python
```

```python
from openmedsim import Simulation

patient = Simulation.load("sim-11", country="BR", seed=17)
print(patient.view["context"])
patient.step("screen")
patient.step("course")
patient.hypothesize("suspected_stroke", 0.55)
for action in ["call", "vitals", "glucose", "context", "handover"]:
    view = patient.step(action)
    print(view["history"][-1])

result = patient.submit(
    "hypoglycemia", "emergency_response",
    ["screen", "course", "glucose", "context"], confidence=0.8
)
print(result["revision"], result["score"])
```

This is an experimental scripted example for a synthetic case. To use a file instead, pass a path to `Simulation.load`. The `view`, `log` and `assessment` properties return copies. A rejected decision raises `ValueError` and leaves the accepted trace unchanged. Use `reset()` to start over or `replay(list_of_decisions)` to replace the trace.

Open [the Jupyter example](../examples/matched-pair.ipynb) from this checkout with a Python kernel. It runs offline after building.
