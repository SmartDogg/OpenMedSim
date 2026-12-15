const $ = (id) => document.getElementById(id);
const nice = (s) => String(s).replaceAll("_", " ");
const unit = (m) => m.unit.replace(" glucose", "").replace("deg", "°");
const label = (m) =>
  ({ pulse_ox: "SpO₂", respirations: "Resp. rate", temperature: "Temp." })[
    m.id
  ] ?? nice(m.id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const button = (text, fn) => {
  const el = make("button", text);
  el.type = "button";
  el.onclick = fn;
  return el;
};
const showError = (msg) => {
  $("error").hidden = !msg;
  $("error").textContent = msg;
};
function fill(select, entries, placeholder) {
  select.replaceChildren();
  if (placeholder) select.add(new Option(placeholder, ""));
  for (const [key, value] of entries) select.add(new Option(value, key));
}
const catalog = await fetch("/catalog").then((r) => r.json());
fill(
  $("case"),
  catalog.cases.map((c) => [c.id, c.id.toUpperCase()]),
);
fill(
  $("country"),
  Object.entries(catalog.profiles).map(([key, p]) => [key, p.region]),
);
$("country").value = catalog.defaults.country;
$("seed").value = catalog.defaults.seed;
const config = () => ({
  id: $("case").value,
  options: { country: $("country").value, seed: Number($("seed").value) },
});
let log = [],
  data,
  pairs = [],
  mode = "live",
  seq = 0;
async function post(path, params) {
  const res = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const body = await res.json();
  if (!res.ok) throw Error(body.error);
  return body;
}
function timeline(target, view) {
  for (const item of [...view.history].reverse()) {
    const el = make("div", "", "entry"),
      content = make("div", "");
    const text =
      typeof item.result === "string"
        ? item.result
        : item.result
            .map((m) => label(m) + " " + m.value + " " + unit(m))
            .join(" · ");
    content.append(make("h3", nice(item.action)), make("p", text));
    el.append(make("small", item.minute + " min"), content);
    target.append(el);
  }
}
function debrief(target, result) {
  const { assessment: a, view } = result;
  if (!a) return;
  target.append(
    make("small", "Experimental debrief"),
    make(
      "h2",
      a.score +
        " / 100 · " +
        a.hazards.length +
        " safety flag" +
        (a.hazards.length === 1 ? "" : "s"),
    ),
    make(
      "p",
      "Diagnosis " +
        a.diagnosis +
        " · Disposition " +
        a.disposition +
        " · Evidence " +
        Math.round(a.evidence.coverage * 100) +
        "%",
    ),
    make(
      "p",
      "Accepted · " +
        nice(a.expected.diagnoses.join(" / ")) +
        " · " +
        nice(a.expected.dispositions.join(" / ")),
    ),
    make("p", a.explanation),
  );
  if (view.status === "limit")
    target.append(make("p", "Simulation limit reached.", "warning"));
  target.append(
    make(
      "p",
      Object.entries(a.components)
        .map(([k, v]) => nice(k) + " " + v)
        .join(" · ") + (a.cap < 100 ? " · Safety cap " + a.cap : ""),
    ),
  );
  for (const h of a.hazards)
    target.append(
      make(
        "div",
        h.minute + " min · " + nice(h.decision) + " · " + h.reason,
        "bad reviewline",
      ),
    );
  for (const d of a.decisions)
    target.append(
      make(
        "div",
        nice(d.status) +
          " · " +
          nice(d.action) +
          " by " +
          d.by +
          " min · " +
          d.reason,
        (d.status === "met" ? "good" : "bad") + " reviewline",
      ),
    );
  if (a.resourceFlags.length)
    target.append(
      make("p", "Low-value actions · " + a.resourceFlags.join(", ")),
    );
  if (a.evidence.missing.length)
    target.append(
      make("p", "Missing support · " + a.evidence.missing.join(", ")),
    );
  if (a.revision)
    target.append(make("p", "Diagnostic revision · " + a.revision));
}
function heading(view) {
  $("region").textContent =
    view.context.region + " / " + $("case").value + " / English";
  $("presentation").textContent = view.presentation;
  $("route").textContent =
    view.context.setting + " · " + view.context.routes.emergency_response;
  $("clock").textContent = view.minute + " / " + view.horizon + " min";
  $("elapsed").max = view.horizon;
  $("elapsed").value = view.minute;
}
function draw() {
  const { view: v, assessment } = data;
  heading(v);
  const terminal = v.status !== "active";
  const monitor = $("monitor"),
    history = $("transcript"),
    panel = $("actions");
  const readings = new Map();
  for (const item of v.history)
    if (Array.isArray(item.result))
      for (const m of item.result)
        readings.set(m.id, { ...m, minute: item.minute });
  monitor.replaceChildren(
    make("h3", readings.size ? "Last readings" : "Patient monitor"),
  );
  if (!readings.size) monitor.append(make("p", "No measurements yet"));
  for (const m of readings.values()) {
    const el = make("div", "", "metric"),
      value = make("b", m.value);
    value.append(make("i", unit(m)));
    el.append(make("small", label(m) + " · " + m.minute + "m"), value);
    monitor.append(el);
  }
  const vitals = v.actions.find((a) => a.id === "vitals");
  if (vitals)
    monitor.append(
      button("Measure vitals · " + vitals.minutes + "m", () =>
        apply({ action: vitals.id }),
      ),
    );
  history.replaceChildren(make("h2", "Encounter log"));
  if (!v.history.length) {
    const empty = make("div", "", "empty");
    empty.append(
      make("h3", "Start with a question or examination"),
      make(
        "p",
        "Choose one action at a time. Observations appear here as the virtual clock advances. Cite your findings when you submit a decision.",
      ),
    );
    history.append(empty);
  }
  if (v.hypothesis)
    history.append(
      make(
        "p",
        "Provisional · " +
          nice(v.hypothesis.diagnosis) +
          " at " +
          v.hypothesis.minute +
          " min",
      ),
    );
  timeline(history, v);
  $("undo").disabled = terminal || !log.length;
  $("download").disabled = !log.length;
  $("result").hidden = !terminal;
  $("result").replaceChildren();
  $("final").hidden = terminal;
  panel.hidden = terminal;
  if (terminal) {
    debrief($("result"), data);
    $("result").scrollIntoView({ block: "nearest" });
    return;
  }
  panel.replaceChildren(make("h2", "Available actions"));
  const tools = make("div", "", "tools");
  for (const a of v.actions) {
    const b = button(a.label, () => apply({ action: a.id }));
    b.append(make("span", a.minutes + " min"));
    tools.append(b);
  }
  if (!v.actions.length) tools.append(make("p", "Submit your final decision."));
  panel.append(tools);
  $("provisional").disabled =
    !!v.hypothesis || !log.some((item) => item.observable);
  const evidence = $("evidence"),
    selected = new Set(
      [...evidence.querySelectorAll(":checked")].map((e) => e.value),
    );
  evidence.replaceChildren();
  for (const id of new Set(
    log.filter((x) => x.observable).map((x) => x.decision.action),
  )) {
    const el = make("label", nice(id)),
      check = make("input", "");
    check.type = "checkbox";
    check.value = id;
    check.checked = selected.has(id);
    el.prepend(check);
    evidence.append(el);
  }
  if (!evidence.children.length)
    evidence.append(make("p", "No observations yet."));
}
async function update(next, reset = false) {
  const token = ++seq;
  try {
    const body = await post("turn", {
      ...config(),
      log: next.map((x) => x.decision),
    });
    if (token !== seq) return;
    showError("");
    log = next;
    data = body;
    if (reset) {
      $("evidence").replaceChildren();
      $("confidence").value = "";
      fill(
        $("diagnosis"),
        data.view.diagnoses.map((id) => [id, nice(id)]),
        "Select diagnosis",
      );
      fill(
        $("disposition"),
        data.view.dispositions.map((id) => [
          id,
          nice(id) + " · " + (data.view.context.routes[id] ?? id),
        ]),
        "Select disposition",
      );
    }
    draw();
  } catch (e) {
    showError(e.message);
  }
}
function apply(decision) {
  const a = data.view.actions.find((a) => a.id === decision.action);
  return update([
    ...log,
    {
      decision,
      observable: a && ["ask", "measure", "examine"].includes(a.kind),
    },
  ]);
}
$("provisional").onclick = () => {
  if (
    !$("diagnosis").value ||
    !$("confidence").value ||
    !$("confidence").checkValidity()
  )
    return showError("Choose a diagnosis and confidence first.");
  apply({
    hypothesis: $("diagnosis").value,
    confidence: Number($("confidence").value) / 100,
  });
};
$("final").onsubmit = (e) => {
  e.preventDefault();
  const d = {
    diagnosis: $("diagnosis").value,
    disposition: $("disposition").value,
    evidence: [...$("evidence").querySelectorAll(":checked")].map(
      (el) => el.value,
    ),
  };
  if ($("confidence").value) d.confidence = Number($("confidence").value) / 100;
  apply(d);
};
$("undo").onclick = () => update(log.slice(0, -1));
$("download").onclick = () => {
  const link = make("a", "");
  link.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          log.map((x) => x.decision),
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  link.download =
    [$("case").value, $("country").value, $("seed").value].join("-") + ".json";
  link.click();
  URL.revokeObjectURL(link.href);
};
function reset() {
  if (!$("seed").checkValidity() || Number($("seed").value) > 4294967295) {
    $("seed").value = 0;
  }
  $("import").value = "";
  return mode === "live" ? update([], true) : loadControls();
}
function setMode(m) {
  mode = m;
  $("play").hidden = m !== "live";
  $("review").hidden = m === "live";
  $("live").setAttribute("aria-pressed", m === "live");
  $("compare").setAttribute("aria-pressed", m !== "live");
  if (
    m === "live" &&
    data &&
    data.view.presentation ===
      catalog.cases.find((c) => c.id === $("case").value).presentation &&
    current === JSON.stringify(config())
  ) {
    seq++;
    showError("");
    draw();
  } else reset();
}
let current = "";
$("compare").onclick = () => {
  if (mode === "live") {
    current = JSON.stringify(config());
    setMode("compare");
  }
};
$("live").onclick = () => {
  if (mode !== "live") setMode("live");
};
$("reset").onclick = reset;
for (const id of ["case", "country", "seed"]) $(id).onchange = reset;
$("controls").onclick = reset;
async function loadControls() {
  const token = ++seq;
  try {
    const report = await post("controls", { ...config(), log: [] });
    if (token === seq) loadReport(report, "Scripted controls");
  } catch (e) {
    showError(e.message);
  }
}
function loadReport(report, label) {
  if (report.version !== catalog.version)
    throw Error("Use a report from the same engine version.");
  if (!Array.isArray(report.runs) || report.runs.length > 20000)
    throw Error("Expected a benchmark report.");
  const groups = new Map();
  for (const r of report.runs) {
    if (
      !catalog.cases.some(
        (c) => r.scenarioHash === c.hash && r.scenario === c.id,
      ) ||
      !Array.isArray(r.log)
    )
      continue;
    const key = [r.scenario, r.country, r.seed, r.trial].join(" · ");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const matched = [...groups.values()].filter((g) => g.length >= 2);
  if (!matched.length)
    throw Error("No matching cases with two agents. Check case hashes.");
  pairs = matched;
  fill(
    $("trial"),
    pairs.map((g, i) => [
      i,
      g[0].scenario +
        " · " +
        g[0].country +
        " · seed " +
        g[0].seed +
        " · trial " +
        g[0].trial,
    ]),
  );
  $("matching").textContent =
    label +
    " · " +
    pairs.length +
    " matched trials · All decisions are replayed locally.";
  selectTrial();
}
$("import").onchange = async () => {
  try {
    const f = $("import").files[0];
    if (!f) return;
    if (f.size > 20000000) throw Error("Choose a report smaller than 20 MB.");
    loadReport(JSON.parse(await f.text()), f.name);
  } catch (e) {
    showError(e.message);
  }
};
function selectTrial() {
  const group = pairs[Number($("trial").value)],
    r = group[0];
  $("case").value = r.scenario;
  $("country").value = r.country;
  $("seed").value = r.seed;
  $("scrub").max = Math.max(...group.map((r) => r.log.length));
  $("scrub").value = $("scrub").max;
  scrub();
}
$("trial").onchange = selectTrial;
$("scrub").oninput = scrub;
async function scrub() {
  const token = ++seq;
  try {
    const group = pairs[Number($("trial").value)],
      n = Number($("scrub").value);
    const results = await Promise.all(
      group.map((r) => post("turn", { ...config(), log: r.log.slice(0, n) })),
    );
    if (token !== seq) return;
    showError("");
    heading(results[0].view);
    $("clock").textContent = "Per agent";
    $("elapsed").max = Number($("scrub").max) || 1;
    $("elapsed").value = n;
    $("progress").textContent = n + " / " + $("scrub").max;
    $("sides").replaceChildren();
    results.forEach((res, i) => {
      const r = group[i],
        side = make("section", "", "panel");
      side.append(
        make("small", r.agent),
        make("h2", res.view.minute + " min · " + res.view.status),
      );
      if (r.error && n >= r.log.length)
        side.append(make("p", r.error, "warning"));
      const last = r.log[Math.min(n, r.log.length) - 1];
      if (last?.diagnosis)
        side.append(
          make(
            "p",
            "Submitted · " +
              nice(last.diagnosis) +
              " / " +
              nice(last.disposition),
          ),
        );
      if (res.view.hypothesis)
        side.append(
          make("p", "Provisional · " + nice(res.view.hypothesis.diagnosis)),
        );
      debrief(side, res);
      timeline(side, res.view);
      $("sides").append(side);
    });
  } catch (e) {
    showError(e.message);
  }
}
await reset();
