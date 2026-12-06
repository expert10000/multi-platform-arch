import {
  FLOW_MODES, prepareDemoDocument, updateDemoDocument, cleanupTemporaryDocument
} from "./flowDemoModes.js";
import { EXPERIMENT_BACKENDS } from "./runtimeExperimentCore.js";

export const GUIDED_DEMO_STEPS = Object.freeze([
  "OK", "Prepare", "Update", "Read", "Queue job", "Verify", "Cleanup"
]);

// Separate reusable workflow from the UI; the second client is an independent
// HTTP client instance at the same backend URL, not an instrumented native host.
export async function executeGuidedDocumentDemo({
  backend, mode, host = "web", createApi, runId = crypto.randomUUID(),
  clock = () => performance.now(), onStep = () => {}
}) {
  if (!EXPERIMENT_BACKENDS.some(item => item.key === backend?.key)) {
    throw new Error("Unsupported backend selection.");
  }
  if (!FLOW_MODES.some(item => item.value === mode)) {
    throw new Error("Unsupported demo document mode.");
  }
  const api = createApi({ baseUrl: backend.baseUrl });
  const reader = createApi({ baseUrl: backend.baseUrl });
  const evidence = {
    schema: "dzone-guided-document-demo/v1", backend: backend.key, host, mode,
    documentId: null, workspaceId: null, jobId: null,
    steps: [], cleanup: "not-applicable", outcome: "running"
  };
  let prepared = null;
  let updated = null;
  let failure = false;

  async function step(index, operation, action) {
    onStep({ index, state: "running", operation });
    const tick = clock();
    try {
      const result = await action();
      const entry = { index, operation, outcome: "pass",
        durationMs: Math.max(0, Math.round(clock() - tick)) };
      evidence.steps.push(entry);
      onStep({ ...entry, state: "passed" });
      return result;
    } catch (error) {
      failure = true;
      const entry = { index, operation, outcome: "fail",
        detail: String(error?.message ?? error).slice(0, 300),
        durationMs: Math.max(0, Math.round(clock() - tick)) };
      evidence.steps.push(entry);
      onStep({ ...entry, state: "failed" });
      throw error;
    }
  }

  try {
    await step(0, "GET /health", async () => {
      const health = await api.getHealth();
      if (health?.ok !== true || health.runtime !== backend.runtime) {
        throw new Error("Selected backend connection or runtime identity mismatch.");
      }
    });
    prepared = await step(1, "Prepare demo document", async () =>
      prepareDemoDocument({ api, mode, runId, host }));
    evidence.documentId = prepared.document.id;
    evidence.workspaceId = prepared.workspace.id;
    updated = await step(2, "PUT /documents/{id}", async () =>
      updateDemoDocument({ api, mode, runId, document: prepared.document, host }));
    await step(3, "GET /documents/{id}", async () => {
      const read = await reader.getDocument(updated.id);
      if (read?.id !== updated.id || read.title !== updated.title ||
          read.status !== updated.status) throw new Error("Document readback mismatch.");
    });
    const job = await step(4, "POST /documents/{id}/process", async () => {
      const value = await api.processDocument(updated.id, { type: "extract-text" });
      if (!value?.id || value.documentId !== updated.id) {
        throw new Error("Processing job is not linked to the document.");
      }
      return value;
    });
    evidence.jobId = job.id;
    await step(5, "GET /documents + GET /jobs/{id}", async () => {
      const [documents, readJob] = await Promise.all([
        reader.listDocuments(prepared.workspace.id), reader.getJob(job.id)
      ]);
      const visible = documents.find(item => item.id === updated.id);
      if (!visible || visible.title !== updated.title || visible.status !== updated.status) {
        throw new Error("Independent API client cannot see the updated document.");
      }
      if (readJob?.id !== job.id || readJob.documentId !== updated.id) {
        throw new Error("Processing job verification failed.");
      }
    });
  } catch {
    // The failed operation remains in the evidence and cleanup is attempted
    // for a newly created temporary fixture only.
  } finally {
    if (mode === "temporary" && prepared) {
      try {
        await step(6, "DELETE /documents/{id} + verify absence", async () =>
          cleanupTemporaryDocument({
            api, readApi: reader, workspace: prepared.workspace,
            document: prepared.document
          }));
        evidence.cleanup = "passed";
      } catch {
        evidence.cleanup = "failed";
      }
    } else if (mode !== "temporary" && prepared) {
      evidence.cleanup = "retained";
      onStep({ index: 6, state: "retained", operation: "Document retained" });
    }
  }
  evidence.outcome = failure ? "failed" : "passed";
  return evidence;
}

function el(tag, className = "", value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}

export function createGuidedDocumentDemo({
  root, createApi, confirm = question => window.confirm(question)
}) {
  if (!root) throw new Error("Guided demo root is missing.");
  let host = "web";
  let backend = EXPERIMENT_BACKENDS[0];
  let mode = "reuse";
  let running = false;
  let activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
  let evidence = null;
  let message = "";

  function render() {
    root.replaceChildren();
    root.append(el("p", "eyebrow", "Selected document workflow"));
    root.append(el("h3", "", "Automatic Document Demo"));
    const route = el("div", "guided-route-summary");
    route.append(el("strong", "", ({ web: "Web", electron: "Electron", maui: ".NET MAUI" })[host]),
      el("span", "", "→"), el("strong", "", "OpenAPI"),
      el("span", "", "→"), el("strong", "", backend.name),
      el("span", "", "→"), el("strong", "", "Shared SQLite"));
    root.append(route);

    const options = el("fieldset", "guided-demo-modes");
    options.append(el("legend", "", "Choose what happens to the demo document"));
    for (const option of FLOW_MODES) {
      const label = el("label", "guided-demo-mode" + (mode === option.value ? " active" : ""));
      const input = el("input");
      input.type = "radio";
      input.name = "guidedDemoMode";
      input.value = option.value;
      input.checked = mode === option.value;
      input.disabled = running;
      input.addEventListener("change", () => { mode = option.value; evidence = null; render(); });
      const copy = el("span");
      copy.append(el("strong", "", option.title), el("small", "", option.description));
      label.append(input, copy);
      options.append(label);
    }
    root.append(options);

    const journey = el("section", "guided-journey-progress");
    journey.append(el("h4", "", running ? "Document journey · running" : "Document journey"));
    const track = el("ol", "guided-journey-track");
    GUIDED_DEMO_STEPS.forEach((stage, index) => {
      const row = el("li", "guided-journey-stage " + activity[index]);
      row.append(el("span", "guided-stage-number",
        activity[index] === "passed" ? "✓" : activity[index] === "failed" ? "!" : String(index + 1)));
      row.append(el("strong", "", index === 6 && mode !== "temporary" ? "Retain" : stage));
      track.append(row);
    });
    journey.append(track);
    root.append(journey);

    const actions = el("div", "guided-demo-actions");
    const start = el("button", "experiment-button", running ? "Running…" : evidence ? "Run Again" : "Run Demo");
    start.type = "button";
    start.disabled = running;
    start.addEventListener("click", run);
    actions.append(start);
    if (evidence) {
      const result = el("strong", "guided-demo-outcome", evidence.outcome.toUpperCase() +
        " · " + evidence.steps.filter(item => item.outcome === "pass").length + " checks passed");
      actions.append(result);
    }
    root.append(actions);
    if (message) root.append(el("p", "experiment-feedback", message));
    if (evidence) {
      const details = el("details", "experiment-evidence");
      details.append(el("summary", "", "Inspect HTTP operations and evidence"));
      for (const item of evidence.steps) {
        const line = el("p", "experiment-small",
          (item.outcome === "pass" ? "✓ " : "! ") + item.operation +
          " · " + item.durationMs + " ms" + (item.detail ? " · " + item.detail : ""));
        details.append(line);
      }
      details.append(el("p", "experiment-small",
        "Document: " + (evidence.documentId ?? "none") +
        " · Cleanup: " + evidence.cleanup +
        " · Job acceptance does not prove processing completion."));
      root.append(details);
    }
    root.append(el("p", "experiment-small",
      "This demonstrates selected-backend HTTP behavior, not native Electron/MAUI UI automation. " +
      "Reuse changes only the dedicated demo fixture; New retains a new test document; Temporary deletes its document."));
  }

  async function run() {
    if (running) return;
    if (!confirm("Run " + mode + " document demo using " + backend.name +
      "? This may create or update a dedicated demo document and queue a job. " +
      (mode === "temporary" ? "Deletion will be attempted." : "Document will be retained."))) return;
    running = true;
    message = "";
    evidence = null;
    activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
    render();
    try {
      evidence = await executeGuidedDocumentDemo({
        backend, mode, host, createApi,
        onStep: step => {
          activity[step.index] = step.state;
          if (step.state === "failed") message = step.detail;
          render();
        }
      });
      if (evidence.outcome !== "passed") message ||= "Workflow failed. Inspect the HTTP evidence.";
    } catch (error) {
      message = String(error?.message ?? error);
    } finally {
      running = false;
      render();
    }
  }

  function open(selection) {
    if (running) return;
    if (!["web", "electron", "maui"].includes(selection.host)) throw new Error("Unknown host.");
    const target = EXPERIMENT_BACKENDS.find(item => item.key === selection.backend);
    if (!target) throw new Error("Unknown backend.");
    host = selection.host;
    backend = target;
    mode = "reuse";
    evidence = null;
    message = "";
    activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
    render();
  }

  render();
  return { open, run, isRunning: () => running, getEvidence: () => evidence };
}
