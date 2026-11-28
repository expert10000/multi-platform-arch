import {
  EXPERIMENT_BACKENDS, runBackendExperiment, summarizeExperiment
} from "/admin/runtimeExperimentCore.js";

function element(tag, className = "", value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}

function button(text, callback, disabled = false, secondary = false) {
  const node = element("button", secondary ? "experiment-button secondary" : "experiment-button", text);
  node.type = "button";
  node.disabled = disabled;
  node.addEventListener("click", callback);
  return node;
}

function statusPill(status) {
  return element("span", `experiment-status ${status}`, status.replaceAll("-", " "));
}

/**
 * Browser-only local experiment UI. Every mutation requires a user click and
 * a separate confirmation. It never runs installers or runtime launches.
 */
export function createRuntimeExperimentLab({
  root,
  createApi,
  confirm = (message) => window.confirm(message),
  clipboard = (value) => navigator.clipboard.writeText(value)
}) {
  if (!root) throw new Error("Runtime Experiment Lab root is missing.");
  const selected = new Set(["node"]);
  const health = new Map();
  const results = new Map();
  let running = false;
  let activeBackend = null;
  let progress = [];
  let errorMessage = "";
  let runStartedAt = null;

  async function checkHealth() {
    if (running) return;
    running = true;
    errorMessage = "";
    render();
    try {
      for (const backend of EXPERIMENT_BACKENDS) {
        try {
          const api = createApi({ baseUrl: backend.baseUrl });
          const result = await api.getHealth();
          const ok = result?.ok === true && result.runtime === backend.runtime;
          health.set(backend.key, { state: ok ? "available" : "mismatch", detail: result?.runtime || "Unknown runtime" });
        } catch (error) {
          health.set(backend.key, { state: "unavailable", detail: String(error?.message || error).slice(0, 150) });
        }
        render();
      }
    } finally {
      running = false;
      render();
    }
  }

  async function runSelected() {
    if (running || selected.size === 0) return;
    const targets = EXPERIMENT_BACKENDS.filter((backend) => selected.has(backend.key));
    const confirmed = confirm(
      `Run a document contract experiment against ${targets.map((item) => item.name).join(", ")}?\n\n` +
      "Each backend uses its own data store. A reusable experiment workspace and a temporary " +
      "document may be created. The document will be deleted if possible, but the workspace " +
      "and job history can remain. No installer or runtime launch is triggered."
    );
    if (!confirmed) return;

    running = true;
    errorMessage = "";
    progress = [];
    runStartedAt = new Date().toISOString();
    results.clear();
    render();
    try {
      // Serial execution avoids interacting with several stateful demo backends
      // at once and provides stable, per-backend evidence.
      for (const backend of targets) {
        activeBackend = backend.key;
        progress.push(`Starting ${backend.name} — ${backend.baseUrl}`);
        render();
        try {
          const evidence = await runBackendExperiment(backend.key, createApi, {
            onStep: (step) => {
              progress.push(`${backend.name}: ${step.outcome.toUpperCase()} — ${step.label} (${step.durationMs} ms)`);
              render();
            }
          });
          results.set(backend.key, evidence);
          progress.push(`${backend.name}: ${evidence.outcome.toUpperCase()} — cleanup ${evidence.cleanup}`);
        } catch (error) {
          // Unexpected errors should not prevent verifying the next selected backend.
          results.set(backend.key, {
            backend: backend.key, name: backend.name, runtime: backend.runtime,
            baseUrl: backend.baseUrl, startedAt: runStartedAt,
            finishedAt: new Date().toISOString(), outcome: "failed",
            totalMs: 0, cleanup: "unknown",
            steps: [{ label: "Unexpected experiment error", operation: "-", outcome: "fail",
              durationMs: 0, detail: String(error?.message || error).slice(0, 300) }]
          });
        }
        activeBackend = null;
        render();
      }
    } finally {
      running = false;
      activeBackend = null;
      render();
    }
  }

  async function copyEvidence() {
    if (results.size === 0) return;
    const report = {
      schema: "dzone-runtime-experiment/v1",
      generatedAt: new Date().toISOString(),
      startedAt: runStartedAt,
      interpretation: "Contract behavior and request latency, not a normalized performance benchmark.",
      backendIsolation: "Each runtime has a separate store; no cross-backend state migration was tested.",
      experiments: EXPERIMENT_BACKENDS.filter((backend) => results.has(backend.key))
        .map((backend) => results.get(backend.key))
    };
    try {
      await clipboard(JSON.stringify(report, null, 2));
      errorMessage = "Experiment evidence copied as JSON.";
    } catch {
      errorMessage = "Could not copy evidence; clipboard access may require localhost or HTTPS.";
    }
    render();
  }

  function renderSelection(target) {
    const heading = element("div", "experiment-section-title");
    heading.append(element("h4", "", "Select backends"), button("Check health (read-only)", checkHealth, running, true));
    target.append(heading);
    const grid = element("div", "experiment-backends");
    for (const backend of EXPERIMENT_BACKENDS) {
      const card = element("label", "experiment-backend");
      const row = element("div", "experiment-backend-name");
      const choice = element("input");
      choice.type = "checkbox";
      choice.checked = selected.has(backend.key);
      choice.disabled = running;
      choice.addEventListener("change", () => {
        if (choice.checked) selected.add(backend.key);
        else selected.delete(backend.key);
        render();
      });
      row.append(choice, element("strong", "", backend.name));
      card.append(row, element("code", "", backend.baseUrl));
      const status = health.get(backend.key);
      const state = status?.state || "not-checked";
      const stateRow = element("div", "experiment-backend-state");
      stateRow.append(statusPill(state), element("small", "", status?.detail || "Check health or run the scenario"));
      card.append(stateRow);
      grid.append(card);
    }
    target.append(grid);
    const actions = element("div", "experiment-actions");
    actions.append(
      button(running ? "Running…" : "Run selected document workflow", runSelected, running || !selected.size),
      element("span", "experiment-small", "Explicit confirmation required; runs sequentially; data changes are local to each backend")
    );
    target.append(actions);
  }

  function renderResults(target) {
    const heading = element("div", "experiment-section-title");
    heading.append(element("h4", "", "Contract comparison"));
    if (results.size > 0) heading.append(button("Copy evidence JSON", copyEvidence, running, true));
    target.append(heading);

    if (!results.size) {
      target.append(element("p", "experiment-empty", "No experiment executed. Select a backend and run the document workflow to record evidence."));
      return;
    }
    const container = element("div", "experiment-table-scroll");
    const table = element("table", "experiment-table");
    const header = element("tr");
    for (const name of ["Backend", "Result", "Steps passed", "Steps failed", "Elapsed", "Cleanup"]) {
      header.append(element("th", "", name));
    }
    const thead = element("thead");
    thead.append(header);
    table.append(thead);
    const body = element("tbody");
    for (const backend of EXPERIMENT_BACKENDS) {
      const evidence = results.get(backend.key);
      if (!evidence) continue;
      const summary = summarizeExperiment(evidence);
      const row = element("tr");
      row.append(element("td", "", backend.name));
      const status = element("td"); status.append(statusPill(summary.outcome)); row.append(status);
      row.append(element("td", "", summary.passed));
      row.append(element("td", "", summary.failed));
      row.append(element("td", "", `${summary.totalMs} ms`));
      row.append(element("td", "", summary.cleanup));
      body.append(row);
    }
    table.append(body);
    container.append(table);
    target.append(container);

    for (const backend of EXPERIMENT_BACKENDS) {
      const evidence = results.get(backend.key);
      if (!evidence) continue;
      const details = element("details", "experiment-evidence");
      const summary = element("summary", "", `${backend.name} — ${evidence.outcome.toUpperCase()} — ${evidence.steps.length} operations`);
      details.append(summary);
      for (const step of evidence.steps) {
        const item = element("div", "experiment-step");
        const left = element("div");
        left.append(element("strong", "", step.label), element("code", "", step.operation));
        const right = element("div", "experiment-step-right");
        right.append(statusPill(step.outcome), element("span", "", `${step.durationMs} ms`));
        item.append(left, right);
        item.append(element("p", "experiment-small", step.detail));
        details.append(item);
      }
      if (evidence.cleanup === "failed") {
        details.append(element("p", "experiment-warning", "Cleanup failed: a temporary document may remain. Inspect this backend's workspace."));
      }
      target.append(details);
    }
  }

  function renderProgress(target) {
    const details = element("details", "experiment-progress");
    if (running) details.open = true;
    details.append(element("summary", "", running ?
      `Running ${activeBackend || "health checks"}…` : "Execution trace"));
    if (!progress.length) details.append(element("p", "experiment-small", "No workflow steps recorded yet."));
    const log = element("ol");
    for (const line of progress.slice(-80)) log.append(element("li", "", line));
    details.append(log);
    target.append(details);
  }

  function render() {
    root.replaceChildren();
    const head = element("div", "experiment-heading");
    head.append(element("div"));
    head.firstChild.append(
      element("p", "eyebrow", "Evidence-driven architecture · Local demo"),
      element("h3", "", "Runtime Experiment Lab")
    );
    root.append(head);
    root.append(element("p", "experiment-intro",
      "Execute the same OpenAPI document workflow against Node.js, Spring Boot, ASP.NET Core, or Python. " +
      "This compares contract behavior—not shared databases, installed desktop UI automation, " +
      "or statistically reliable performance benchmarks."
    ));
    const selection = element("section", "experiment-section"); renderSelection(selection); root.append(selection);
    const output = element("section", "experiment-section"); renderResults(output); root.append(output);
    renderProgress(root);
    if (errorMessage) root.append(element("p", "experiment-feedback", errorMessage));
    root.append(element("p", "experiment-small",
      "The scenario reuses a dedicated workspace, attempts to delete the temporary document, and may leave job-history records. " +
      "Job acceptance is checked; job completion is not required. Health checks do not write data."
    ));
  }

  render();
  return {
    render,
    checkHealth,
    runSelected,
    getResults: () => Array.from(results.values()),
    select: (keys) => {
      selected.clear();
      for (const key of keys) {
        if (EXPERIMENT_BACKENDS.some((backend) => backend.key === key)) selected.add(key);
      }
      render();
    }
  };
}
