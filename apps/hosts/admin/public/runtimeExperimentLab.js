import {
  EXPERIMENT_BACKENDS, runBackendExperiment, summarizeExperiment
} from "/admin/runtimeExperimentCore.js";
import { runSharedSqliteScenario } from "/admin/sharedSqliteExperiment.js";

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
  let storageMode = "shared";
  let singleBackendMode = false;
  let sharedEvidence = null;
  let selectedHost = "web";
  let visualStep = 0;
  let failedStage = null;
  const JOURNEY_STAGES = ["OK", "Create", "Update", "Read", "Queue job", "Verify", "Cleanup"];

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

  async function runShared() {
    if (running) return;
    visualStep = 0;
    failedStage = null;
    selectedHost = "web";
    singleBackendMode = false;
    storageMode = "shared";
    if (!confirm(
      "Run a cross-runtime shared SQLite scenario?\\n\\n" +
      "All four local backends must be running with DZONE_STORAGE_MODE=shared " +
      "and point to the same DZONE_SHARED_SQLITE_PATH. A temporary workspace, " +
      "document and job will be created. Document cleanup is best-effort; " +
      "the workspace remains. Workers are paused in shared mode."
    )) return;
    running = true;
    activeBackend = "shared SQLite";
    progress = [];
    runStartedAt = new Date().toISOString();
    sharedEvidence = null;
    errorMessage = "";
    render();
    try {
      sharedEvidence = await runSharedSqliteScenario({
        createApi,
        onStep: (step) => {
          progress.push(step.backend + ": " + step.outcome.toUpperCase() +
            " — " + step.label + " (" + step.durationMs + " ms)");
          visualStep = Math.max(visualStep, stageForLabel(step.label));
          if (step.outcome === "fail" && failedStage === null) failedStage = stageForLabel(step.label);
          render();
        }
      });
      if (sharedEvidence.outcome !== "passed") {
        errorMessage = "Shared run failed; inspect operation errors and cleanup status.";
      }
    } catch (error) {
      errorMessage = "Shared scenario error: " + String(error?.message ?? error);
    } finally {
      running = false;
      activeBackend = null;
      render();
    }
  }

  async function runBackend(key, { host = "web" } = {}) {
    if (running) return;
    const backend = EXPERIMENT_BACKENDS.find((item) => item.key === key);
    if (!backend) throw new Error("Unknown backend: " + key);
    if (!confirm("Run the document demo on " + backend.name + "?\\n\\n" +
      "The backend must already be running. A test workspace and temporary document " +
      "will be used; document cleanup is attempted, and job history may remain.")) return;
    running = true;
    selectedHost = host;
    visualStep = 0;
    failedStage = null;
    singleBackendMode = true;
    storageMode = "independent";
    results.clear();
    sharedEvidence = null;
    progress = [];
    runStartedAt = new Date().toISOString();
    activeBackend = key;
    errorMessage = "";
    render();
    try {
      const evidence = await runBackendExperiment(key, createApi, {
        onStep: (step) => {
          progress.push(backend.name + ": " + step.outcome.toUpperCase() +
            " — " + step.label + " (" + step.durationMs + " ms)");
          visualStep = Math.max(visualStep, stageForLabel(step.label));
          if (step.outcome === "fail" && failedStage === null) failedStage = stageForLabel(step.label);
          render();
        }
      });
      results.set(key, evidence);
      if (evidence.outcome !== "passed") errorMessage =
        backend.name + " demo did not pass; review the trace and cleanup result.";
    } catch (error) {
      errorMessage = backend.name + " demo failed: " + String(error?.message ?? error);
    } finally {
      running = false;
      activeBackend = null;
      render();
    }
  }

  async function runSelected() {
    if (storageMode === "shared") return runShared();
    singleBackendMode = false;
    if (running || selected.size === 0) return;
    const targets = EXPERIMENT_BACKENDS.filter((backend) => selected.has(backend.key));
    const confirmed = confirm(
      `Run a document contract experiment against ${targets.map((item) => item.name).join(", ")}?\n\n` +
      "The selected backends use their currently configured data stores. A reusable experiment workspace and a temporary " +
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
    if (storageMode === "shared" && !singleBackendMode) {
      if (!sharedEvidence) return;
      try {
        await clipboard(JSON.stringify(sharedEvidence, null, 2));
        errorMessage = "Shared SQLite evidence copied as JSON.";
      } catch {
        errorMessage = "Clipboard unavailable.";
      }
      render();
      return;
    }
    if (results.size === 0) return;
    const report = {
      schema: "dzone-runtime-experiment/v1",
      generatedAt: new Date().toISOString(),
      startedAt: runStartedAt,
      interpretation: "Contract behavior and request latency, not a normalized performance benchmark.",
      backendIsolation: singleBackendMode
        ? "Single selected backend, with its currently configured storage; no cross-backend visibility is claimed."
        : "Independent contract checks; cross-backend state migration was not tested.",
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

  function renderMode(target) {
    const row = element("div", "experiment-storage-modes");
    for (const [key, label] of [
      ["shared", "Shared SQLite · Cross-backend demo"],
      ["independent", "Single-backend contract checks · Advanced"]
    ]) {
      const choice = button(label, () => {
        if (running) return;
        storageMode = key;
        singleBackendMode = false;
        progress = [];
        errorMessage = "";
        render();
      }, running, key !== storageMode);
      choice.setAttribute("aria-pressed", String(key === storageMode));
      row.append(choice);
    }
    target.append(row);
  }

  function renderSelection(target) {
    if (storageMode === "shared" && !singleBackendMode) {
      target.append(element("h4", "", "One document across four backends"));
      target.append(element("p", "experiment-small",
        "Node creates → Spring updates → ASP.NET reads → Python queues a job → Node verifies. " +
        "Use the same local SQLite file in every process. No database server is installed."));
      for (const backend of EXPERIMENT_BACKENDS) {
        target.append(element("p", "experiment-small",
          backend.name + ": " + backend.baseUrl));
      }
      const actions = element("div", "experiment-actions");
      actions.append(button("Run shared SQLite workflow", runShared, running));
      target.append(actions);
      return;
    }
    const heading = element("div", "experiment-section-title");
    heading.append(element("h4", "", "Select backends"), button("Check connection (read-only)", checkHealth, running, true));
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
      stateRow.append(statusPill(state), element("small", "", status?.detail || "Check connection or run the scenario"));
      card.append(stateRow);
      grid.append(card);
    }
    target.append(grid);
    const actions = element("div", "experiment-actions");
    actions.append(
      button(running ? "Running…" : "Run selected document workflow", runSelected, running || !selected.size),
      element("span", "experiment-small", "Explicit confirmation required; runs sequentially on each backend API")
    );
    target.append(actions);
  }

  function renderResults(target) {
    if (storageMode === "shared" && !singleBackendMode) {
      const head = element("div", "experiment-section-title");
      head.append(element("h4", "", "Cross-runtime shared database evidence"));
      if (sharedEvidence) head.append(button("Copy evidence JSON", copyEvidence, running, true));
      target.append(head);
      if (!sharedEvidence) {
        target.append(element("p", "experiment-small",
          "No shared experiment has run. Start all four backends in shared mode, then confirm the workflow."));
        return;
      }
      target.append(element("p", "experiment-small", "Outcome: " +
        sharedEvidence.outcome.toUpperCase() + " · " +
        sharedEvidence.totalMs + " ms · cleanup " + sharedEvidence.cleanup));
      const table = element("table", "experiment-table");
      const thead = element("thead");
      const header = element("tr");
      for (const key of ["Backend", "Step", "API", "Result", "Time"]) header.append(element("th", "", key));
      thead.append(header);
      table.append(thead);
      const tbody = element("tbody");
      for (const step of sharedEvidence.steps) {
        const row = element("tr");
        row.append(element("td", "", step.backend));
        row.append(element("td", "", step.label));
        row.append(element("td", "", step.operation));
        const cell = element("td"); cell.append(statusPill(step.outcome)); row.append(cell);
        row.append(element("td", "", step.durationMs + " ms"));
        tbody.append(row);
      }
      table.append(tbody);
      const scroll = element("div", "experiment-table-scroll");
      scroll.append(table);
      target.append(scroll);
      for (const step of sharedEvidence.steps.filter(item => item.outcome === "fail")) {
        target.append(element("p", "experiment-warning", step.backend + ": " + step.detail));
      }
      return;
    }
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

  function stageForLabel(label) {
    if (/delete|cleanup|deleted/i.test(label)) return 7;
    if (/health|identity/i.test(label)) return 1;
    if (/workspace|create/i.test(label)) return 2;
    if (/update/i.test(label)) return 3;
    if (/read|persisted/i.test(label) && !/job|delet/i.test(label)) return 4;
    if (/queue|processing job/i.test(label)) return 5;
    if (/job|second|verify/i.test(label) && !/delet/i.test(label)) return 6;
    return visualStep;
  }

  function renderJourney(target) {
    if (!running && !results.size && !sharedEvidence && !progress.length) return;
    const container = element("section", "guided-journey-progress");
    container.append(element("h4", "", running ? "Document journey · running" : "Document journey · results"));
    const backendName = activeBackend === "shared SQLite" ? "Four backends" :
      EXPERIMENT_BACKENDS.find(item => item.key === activeBackend)?.name ||
      EXPERIMENT_BACKENDS.find(item => results.has(item.key))?.name ||
      (sharedEvidence ? "Four backends" : "Not selected");
    const route = element("div", "guided-route-summary");
    route.append(element("strong", "", selectedHost === "web" ? "Web Host" :
      selectedHost === "electron" ? "Electron Host" : ".NET MAUI Host"),
      element("span", "", "→"),
      element("strong", "", "OpenAPI"),
      element("span", "", "→"),
      element("strong", "", backendName),
      element("span", "", "→"),
      element("strong", "", "Shared SQLite"));
    container.append(route);
    container.append(element("p", "experiment-small",
      "Real API calls are observed. Electron/MAUI window operations require separate native verification."));
    const track = element("ol", "guided-journey-track");
    JOURNEY_STAGES.forEach((stage, index) => {
      const row = element("li", "guided-journey-stage");
      const failed = failedStage === index + 1;
      const completed = !failed && (visualStep > index + 1 ||
        (!running && visualStep >= index + 1 && failedStage === null));
      const current = !failed && running && visualStep === index + 1;
      row.classList.add(failed ? "failed" : completed ? "complete" : current ? "current" : "pending");
      row.append(element("span", "guided-stage-number", failed ? "!" : completed ? "✓" : String(index + 1)));
      row.append(element("strong", "", stage));
      track.append(row);
    });
    container.append(track);
    target.append(container);
  }

  function renderProgress(target) {
    const details = element("details", "experiment-progress");
    if (running) details.open = true;
    details.append(element("summary", "", running ?
      `Running ${activeBackend || "connection checks"}…` : "Execution trace"));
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
      storageMode === "independent"
        ? "Run a document contract check on a chosen backend. The test does not claim independent storage or cross-backend visibility."
        : "One local SQLite file: verify a document written by Node is read and updated by other runtimes. Shared job workers remain paused."
    ));
    const advancedModes = element("details", "experiment-evidence");
    advancedModes.append(element("summary", "", "Advanced: choose experiment type"));
    const modePicker = element("section", "experiment-section"); renderMode(modePicker);
    advancedModes.append(modePicker);
    root.append(advancedModes);
    renderJourney(root);
    const selection = element("section", "experiment-section"); renderSelection(selection); root.append(selection);
    const output = element("section", "experiment-section"); renderResults(output); root.append(output);
    renderProgress(root);
    if (errorMessage) root.append(element("p", "experiment-feedback", errorMessage));
    root.append(element("p", "experiment-small",
      "The scenario reuses a dedicated workspace, attempts to delete the temporary document, and may leave job-history records. " +
      "Job acceptance is checked; job completion is not required. Connection checks do not write data."
    ));
  }

  render();
  return {
    render,
    checkHealth,
    runSelected,
    getResults: () => Array.from(results.values()),
    getSharedEvidence: () => sharedEvidence,
    runBackend,
    runShared,
    setStorageMode: (next) => {
      if (next !== "shared" && next !== "independent") throw new Error("Unsupported mode");
      if (!running) { storageMode = next; singleBackendMode = false; render(); }
    },
    select: (keys) => {
      selected.clear();
      for (const key of keys) {
        if (EXPERIMENT_BACKENDS.some((backend) => backend.key === key)) selected.add(key);
      }
      render();
    }
  };
}
