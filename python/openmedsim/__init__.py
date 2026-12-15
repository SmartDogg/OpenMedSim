"""Local Python interface to the OpenMedSim TypeScript engine."""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import subprocess

_CLI = Path(__file__).resolve().parents[2] / "dist" / "cli.js"


class Simulation:
    """A synthetic session backed by an accepted decision log."""

    def __init__(self, case: str | Path, *, country: str = "INT", seed: int = 0):
        self._args = [
            "node", str(_CLI), "turn", "--case", str(case),
            "--country", country, "--seed", str(seed),
        ]
        self.reset()

    @classmethod
    def load(cls, case: str | Path, **kwargs) -> Simulation:
        return cls(case, **kwargs)

    def _run(self, log: list[dict]) -> dict:
        if not _CLI.exists():
            raise RuntimeError("Build OpenMedSim first with npm ci && npm run build")
        proc = subprocess.run(
            self._args, input=json.dumps(log, allow_nan=False),
            text=True, capture_output=True, timeout=15, check=False,
        )
        if proc.returncode:
            raise ValueError(proc.stderr.strip())
        result = json.loads(proc.stdout)
        self._log = deepcopy(log)
        self._result = result
        return self.view

    @property
    def log(self) -> list[dict]:
        return deepcopy(self._log)

    @property
    def view(self) -> dict:
        return deepcopy(self._result["view"])

    @property
    def assessment(self) -> dict | None:
        return deepcopy(self._result["assessment"])

    def reset(self) -> dict:
        return self._run([])

    def replay(self, decisions: list[dict]) -> dict:
        return self._run(decisions)

    def step(self, decision: str | dict) -> dict:
        item = {"action": decision} if isinstance(decision, str) else decision
        return self._run([*self._log, item])

    def hypothesize(self, diagnosis: str, confidence: float) -> dict:
        return self.step({"hypothesis": diagnosis, "confidence": confidence})

    def submit(self, diagnosis: str, disposition: str, evidence: list[str],
               confidence: float | None = None) -> dict:
        decision = dict(diagnosis=diagnosis, disposition=disposition, evidence=evidence)
        if confidence is not None:
            decision["confidence"] = confidence
        self.step(decision)
        return self.assessment
