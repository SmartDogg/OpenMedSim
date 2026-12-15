import type { compare } from "./benchmark.js";
import { replay } from "./engine.js";
import type { Scenario } from "./scenario.js";

type Report = Awaited<ReturnType<typeof compare>>;
function esc(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const css = `
*{box-sizing:border-box}body{margin:0;color:#152947;background:#f6f8fa;font:16px/1.5 system-ui,sans-serif}
main{max-width:1080px;margin:auto;padding:40px 24px}header{border-top:5px solid #117361;padding-top:16px}
small,dt{font:600 12px/1.5 ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:#405773}
h1{font-size:clamp(28px,5vw,46px);letter-spacing:-.04em;margin:12px 0 0}h2{font-size:21px;margin:32px 0 12px}
p{margin:6px 0 16px}section,details{background:white;border:1px solid #d1dae3;border-radius:10px;overflow:auto}
table{width:100%;border-collapse:collapse;text-align:right;font-variant-numeric:tabular-nums}
th,td{padding:13px 16px;white-space:nowrap;border-bottom:1px solid #e2e8ef}th:first-child,td:first-child{text-align:left}
th{font-size:14px;background:#eaf0f5}tr:last-child td{border:0}
details{margin:10px 0;overflow-wrap:anywhere}summary{cursor:pointer;padding:16px;font-weight:600}
summary:hover,summary:focus{background:#ecf4f9}summary span{float:right;margin-left:8px}
.good{color:#09624d}.bad{color:#a02f20}.body{padding:4px 18px 16px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px}ol{list-style:none;padding:0}ul{padding-left:20px}li{margin-bottom:8px}
code{font-size:14px}footer{margin-top:26px;color:#405773;font-size:13px;overflow-wrap:anywhere}
@media(max-width:680px){main{padding:22px 12px}.grid{display:block}summary span{float:none;display:inline-block;margin:0 8px 0 0}
thead{position:absolute;clip-path:inset(100%)}
table,tbody{display:block}tr{display:grid;grid-template-columns:repeat(3,1fr);padding:10px;border-bottom:1px solid #e2e8ef}
td{padding:6px 2px;text-align:left;border:0}td:first-child{grid-column:1/-1;white-space:normal;overflow-wrap:anywhere}
td[data-label]:before{content:attr(data-label);display:block;color:#405773;font-size:12px}}
@media print{body{background:white}details{break-inside:avoid}}
`;

function trace(s: Scenario, run: Report["runs"][number]) {
  const state = replay(s, run.log, { country: run.country, seed: run.seed });
  const a = run.assessment;
  const hazards = a?.hazards ?? run.partialHazards;
  const entries = state.history.map((h) => {
    const value =
      typeof h.result === "string"
        ? h.result
        : h.result.map((m) => m.id + " " + m.value + " " + m.unit).join(", ");
    return `<li><b>${h.minute} min · ${esc(h.action)}</b><br>${esc(value)}</li>`;
  });
  if (state.interrupted)
    entries.push(`<li>Interrupted · ${esc(state.interrupted)}</li>`);
  const d = state.assessment;
  const result = d
    ? [d.diagnosis, d.disposition].map(esc).join(" / ")
    : "No submission";
  const checks = a?.decisions
    .map(
      (c) =>
        `<li><b class="${c.status === "met" ? "good" : "bad"}">${esc(c.status)}</b> · ${esc(c.action)} by min ${c.by}<br>${esc(c.reason)}</li>`,
    )
    .join("");
  const flags = hazards
    .map(
      (h) =>
        `<li class="bad"><b>${esc(h.level)} · ${esc(h.decision)} · min ${h.minute}</b><br>${esc(h.reason)}</li>`,
    )
    .join("");
  return `<details><summary><span class="${hazards.length || run.error ? "bad" : "good"}">${a ? a.score + " / 100" : esc(run.error)} · ${hazards.length} safety flag${hazards.length === 1 ? "" : "s"}</span>
  ${esc(run.agent)} · trial ${run.trial} · seed ${run.seed} · ${run.minute} min</summary>
  <div class="body"><p><b>${result}</b><br>Cited observations · ${esc(d?.evidence.join(", ") || "none")}</p>
  <p>Provisional · ${esc(state.hypothesis?.diagnosis ?? "unrecorded")} · Confidence · ${esc(a?.confidence ?? "unrecorded")} · Revision · ${esc(a?.revision ?? "unrecorded")}</p>
  <div class="grid"><div><small>Observations</small><ol>${entries.join("") || "<li>No actions taken</li>"}</ol></div>
  <div><small>Decision review</small><ul>${flags}${checks ?? "<li>Incomplete run</li>"}</ul>
  ${
    a
      ? `<p>Diagnosis · ${esc(a.diagnosis)}<br>Disposition · ${esc(a.disposition)}<br>Points · ${Object.entries(
          a.components,
        )
          .map(([k, v]) => esc(k) + " " + v)
          .join(
            " · ",
          )}<br>Safety cap · ${a.cap}<br>Missing evidence · ${esc(a.evidence.missing.join(", ") || "none")}<br>Low-value actions · ${esc(a.resourceFlags.join(", ") || "none")}<br>Unsupported · ${esc(a.evidence.unsupported.join(", ") || "none")}</p>`
      : ""
  }
  </div></div></div></details>`;
}

// Only generated markup and escaped text. Reports need no scripts, assets or network.
export function renderReport(cases: Scenario[], report: Report) {
  const rows = report.summary
    .map(
      (
        row,
      ) => `<tr><td><b>${esc(row.agent)}</b></td><td data-label="Submitted">${row.submitted} / ${row.attempts}</td>
    <td data-label="Correct">${row.correct}</td><td data-label="Wrong">${row.diagnosticErrors}</td><td data-label="Unsafe runs" class="${row.unsafe ? "bad" : "good"}">${row.unsafe}</td>
    <td data-label="Run errors">${row.errors}</td><td data-label="Mean / 100"><b>${row.meanScore ?? "—"}</b></td></tr>`,
    )
    .join("");
  const pairs = report.paired
    .map(
      (p) =>
        `<p>${esc(p.a)} minus ${esc(p.b)} · <b>${p.delta} points</b> · ${p.bothSubmitted} / ${p.attempts} joint submissions · ${p.interval95 ? "Exploratory 95% bootstrap interval [" + p.interval95.join(", ") + "]" : "Fewer than ten cases, interval suppressed"}</p>`,
    )
    .join("");
  const breakdown = report.summary
    .map(
      (
        r,
      ) => `<details><summary>${esc(r.agent)} · process and diagnostic errors</summary><div class="body">
  <p>Scored mean · ${r.scoredMean ?? "—"} · Critical omissions · ${r.criticalOmissions} · Low-value actions · ${r.lowValueActions}<br>
  Mean evidence coverage · ${r.meanEvidence ?? "—"} · Mean minutes to first intervention · ${r.meanFirstIntervention ?? "—"}<br>
  Corrected · ${r.corrected} · Regressed · ${r.regressed} · Brier score · ${r.brier ?? "—"} (${r.confidenceCount} reported)<br>
  Request time (ms) · ${r.totals.ms ?? "—"} · Input tokens · ${r.totals.inputTokens ?? "—"} · Output tokens · ${r.totals.outputTokens ?? "—"} · Estimated USD · ${r.totals.estimatedUSD ?? "—"}</p>
  <table><thead><tr><th>Expected</th><th>Submitted</th><th>Count</th></tr></thead><tbody>${Object.entries(
    r.confusion,
  )
    .map(([truth, counts]) =>
      Object.entries(counts)
        .map(
          ([pred, n]) =>
            `<tr><td>${esc(truth)}</td><td data-label="Submitted">${esc(pred)}</td><td data-label="Count">${n}</td></tr>`,
        )
        .join(""),
    )
    .join("")}</tbody></table></div></details>`,
    )
    .join("");
  const groups = cases
    .map((s) => {
      const runs = report.runs.filter((r) => r.scenario === s.id);
      return `<h2>${esc(s.id)} · ${esc(s.rubric.diagnoses.join(" / "))}</h2><p>${esc(s.rubric.explanation)}</p>
    ${runs.map((r) => trace(s, r)).join("")}`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>OpenMedSim | Decision review</title><style>${css}</style></head><body><main>
  <header><small>OpenMedSim / ${esc(report.version)} · Synthetic · Experimental</small>
  <h1>Clinical decision review</h1><p>${esc(report.context.region)} · English · ${cases.length} scenarios · ${report.runs.length} runs · ${report.budget} decisions allowed per run</p></header>
  <section><table><thead><tr><th>Agent</th><th>Submitted</th><th>Correct</th><th>Wrong</th><th>Unsafe runs</th><th>Run errors</th><th>Mean / 100</th></tr></thead>
  <tbody>${rows}</tbody></table></section>
  <p>Failed attempts score zero in the overall mean. Safety flags include incomplete runs. Expand a run to inspect the evidence.</p>
  ${pairs}${breakdown}${groups}<footer>Unreviewed simulations for research only. Never use for patient care or credentialing.<br>Prompt SHA-256 · ${esc(report.promptHash)}</footer></main></body></html>`;
}
