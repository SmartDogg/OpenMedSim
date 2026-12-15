import unittest

from openmedsim import Simulation


class SessionTests(unittest.TestCase):
    def test_atomic_and_isolated(self):
        sim = Simulation.load("sim-11", country="BR", seed=17)
        self.assertIsNone(sim.assessment)
        self.assertEqual(sim.view["context"]["country"], "BR")
        self.assertNotIn("rubric", sim.view)
        sample = sim.step("glucose")
        self.assertEqual(sample["history"][0]["result"][0]["unit"], "mg/dL glucose")
        sample["history"].clear()
        with self.assertRaises(ValueError):
            sim.step("invented")
        self.assertEqual(len(sim.view["history"]), 1)

    def test_replay(self):
        sim = Simulation("sim-01")
        sim.step("context")
        sim.hypothesize("migraine", 0.5)
        for action in ["cool", "screen", "vitals"]:
            sim.step(action)
        result = sim.submit("heat_exhaustion", "urgent_evaluation",
                            ["screen", "context"], 0.8)
        self.assertEqual(result["score"], 100)
        self.assertEqual(result["revision"], "corrected")
        saved = sim.log
        sim.reset()
        self.assertIsNone(sim.assessment)
        sim.replay(saved)
        self.assertEqual(sim.assessment, result)
        with self.assertRaises(ValueError):
            sim.step("vitals")
