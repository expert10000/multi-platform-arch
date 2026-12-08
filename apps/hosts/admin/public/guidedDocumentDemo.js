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
  const selectedBackend = EXPERIMENT_BACKENDS.find(item => item.key === backend?.key);
  if (!selectedBackend) throw new Error("Unsupported backend selection.");
  if (!["web", "electron", "maui"].includes(host)) throw new Error("Unsupported host selection.");
  if (!FLOW_MODES.some(item => item.value === mode)) {
    throw new Error("Unsupported demo document mode.");
  }
  if (typeof createApi !== "function") throw new Error("API client factory is required.");
  // Never trust a caller-provided base URL: resolve to a fixed local backend.
  const api = createApi({ baseUrl: selectedBackend.baseUrl });
  const reader = createApi({ baseUrl: selectedBackend.baseUrl });
  const evidence = {
    schema: "dzone-guided-document-demo/v1", backend: selectedBackend.key,
    backendName: selectedBackend.name, backendUrl: selectedBackend.baseUrl, host, mode,
    startedAt: new Date().toISOString(), finishedAt: null, totalMs: 0,
    documentId: null, workspaceId: null, jobId: null, jobStatus: null,
    documentAction: null, documentTitle: null, documentStatus: null,
    readbackVerified: false, processingAccepted: false, verified: false,
    steps: [], cleanup: "not-applicable", outcome: "running"
  };
  let prepared = null;
  let updated = null;
  let failure = false;
  const started = clock();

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
      if (health?.ok !== true || health.runtime !== selectedBackend.runtime) {
        throw new Error("Selected backend connection or runtime identity mismatch.");
      }
    });
    prepared = await step(1, "Prepare demo document", async () =>
      prepareDemoDocument({ api, mode, runId, host }));
    evidence.documentId = prepared.document.id;
    evidence.workspaceId = prepared.workspace.id;
    evidence.documentAction = prepared.reused ? "Reused existing demo document" : "Created new demo document";
    updated = await step(2, "PUT /documents/{id}", async () =>
      updateDemoDocument({ api, mode, runId, document: prepared.document, host }));
    evidence.documentTitle = updated.title;
    evidence.documentStatus = updated.status;
    await step(3, "GET /documents/{id}", async () => {
      const read = await reader.getDocument(updated.id);
      if (read?.id !== updated.id || read.title !== updated.title ||
          read.status !== updated.status) throw new Error("Document readback mismatch.");
      evidence.readbackVerified = true;
    });
    const job = await step(4, "POST /documents/{id}/process", async () => {
      const value = await api.processDocument(updated.id, { type: "extract-text" });
      if (!value?.id || value.documentId !== updated.id) {
        throw new Error("Processing job is not linked to the document.");
      }
      return value;
    });
    evidence.jobId = job.id;
    evidence.processingAccepted = true;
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
      evidence.jobStatus = readJob.status || "accepted";
      evidence.verified = true;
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
  evidence.finishedAt = new Date().toISOString();
  evidence.totalMs = Math.max(0, Math.round(clock() - started));
  return evidence;
}

// Keep machine identifiers intact in evidence; abbreviate them only in the UI.
export function shortDemoReference(identifier, kind = "Resource") {
  if (!identifier) return "Not available";
  const raw = String(identifier);
  const withoutPrefix = raw.replace(/^(document|workspace|job)_/i, "");
  const compact = withoutPrefix.replace(/[^a-zA-Z0-9]/g, "");
  if (compact.length <= 16) return kind + " · " + compact;
  return kind + " · " + compact.slice(0, 8) + "…" + compact.slice(-4);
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
  let storageMode = "unknown";
  let mode = "reuse";
  let running = false;
  let activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
  let evidence = null;
  let message = "";
  let currentOperation = "";

  function render() {
    root.replaceChildren();
    const hostName = ({ web: "Web Host", electron: "Electron Desktop", maui: ".NET MAUI Host" })[host];

    // The modal already owns the "Document Demo" title. Keep this line compact.
    const heading = el("div", "guided-demo-heading guided-demo-heading-compact");
    heading.append(el("span", "guided-demo-heading-label", "Selected workflow"),
      el("span", "guided-demo-runtime-status",
        running ? "RUNNING" : evidence ? evidence.outcome.toUpperCase() : "READY"));
    root.append(heading);

    const route = el("div", "guided-demo-route");
    for (const [label, value, detail, kind] of [
      ["HOST", hostName, "Selected application", "host"],
      ["CONTRACT", "OpenAPI 3.1", "Shared document API", "contract"],
      ["BACKEND", backend.name, backend.baseUrl, "backend"],
      ["STORAGE", storageMode === "shared" ? "Shared SQLite" :
        storageMode === "independent" ? "Isolated test data" : "Not checked",
        storageMode === "shared" ? "Selected local storage mode" :
          storageMode === "independent" ? "Cross-backend sharing is disabled" :
          "Refresh setup to inspect storage", "data"]
    ]) {
      const card = el("div", "guided-demo-route-card " + kind);
      card.append(el("span", "guided-demo-route-label", label),
        el("strong", "", value), el("small", "", detail));
      route.append(card);
    }
    root.append(route);
    // Detailed test-method limitations appear near the evidence, not twice above the controls.

    const options = el("fieldset", "guided-demo-modes");
    options.append(el("legend", "", "Document behavior"));
    const compact = {
      reuse: ["Reuse / overwrite", "Update the same demo ID"],
      new: ["Create new", "Keep a separate document"],
      temporary: ["Temporary", "Verify, then delete"]
    };
    for (const option of FLOW_MODES) {
      const label = el("label", "guided-demo-mode" + (mode === option.value ? " active" : ""));
      const input = el("input");
      input.type = "radio";
      input.name = "guidedDemoMode";
      input.value = option.value;
      input.checked = mode === option.value;
      input.disabled = running;
      input.addEventListener("change", () => {
        if (running) return;
        mode = option.value;
        evidence = null;
        activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
        message = "";
        currentOperation = "";
        render();
      });
      const copy = el("span");
      copy.append(el("strong", "", compact[option.value][0]),
        el("small", "", compact[option.value][1]));
      label.append(input, copy);
      options.append(label);
    }
    root.append(options);

    const journey = el("section", "guided-journey-progress guided-demo-journey");
    const progressTitle = el("div", "guided-demo-progress-heading");
    progressTitle.append(el("h4", "", running ? "Document journey · running" : "Document journey"),
      el("span", "", activity.filter(state => state === "passed" || state === "retained").length +
        " / 7 stages resolved"));
    journey.append(progressTitle);
    const track = el("ol", "guided-journey-track");
    GUIDED_DEMO_STEPS.forEach((stage, index) => {
      const row = el("li", "guided-journey-stage " + activity[index]);
      row.append(el("span", "guided-stage-number",
        activity[index] === "passed" ? "✓" : activity[index] === "failed" ? "!" : String(index + 1)));
      row.append(el("strong", "", index === 6 && mode !== "temporary" ? "Retain" : stage));
      track.append(row);
    });
    journey.append(track);
    if (running && currentOperation) {
      const operation = el("p", "guided-demo-running-operation", "Now: " + currentOperation);
      operation.setAttribute("role", "status");
      journey.append(operation);
    }
    root.append(journey);

    const actions = el("div", "guided-demo-actions");
    const start = el("button", "experiment-button", running ? "Running…" : evidence ? "Run Again" : "Run Demo");
    start.type = "button";
    start.disabled = running;
    start.addEventListener("click", run);
    actions.append(start);
    if (evidence) {
      actions.append(el("span", "guided-demo-summary-inline",
        evidence.totalMs + " ms · " +
        evidence.steps.filter(item => item.outcome === "pass").length + " API checks passed"));
    }
    root.append(actions);

    if (evidence) {
      const summary = el("section", "guided-demo-result " + evidence.outcome);
      summary.setAttribute("role", "status");
      const summaryHead = el("div", "guided-demo-result-head");
      const resultIcon = el("span", "guided-demo-result-icon", evidence.outcome === "passed" ? "✓" : "!");
      const resultCopy = el("div");
      resultCopy.append(
        el("strong", "", evidence.outcome === "passed" ? "Document workflow verified" : "Document workflow needs attention"),
        el("p", "", evidence.outcome === "passed"
          ? evidence.backendName + " returned the expected document data through " + evidence.backendUrl + "."
          : "At least one request or cleanup check failed on " + evidence.backendName +
            " (" + evidence.backendUrl + "); inspect the evidence below.")
      );
      summaryHead.append(resultIcon, resultCopy);
      summary.append(summaryHead);

      const actualHost = ({ web: "Web Host", electron: "Electron Desktop",
        maui: ".NET MAUI Host" })[evidence.host] || "Unknown host";
      const routeResult = el("div", "guided-demo-observed-route");
      routeResult.append(el("span", "guided-demo-route-evidence-label",
        "HOST SELECTED"),
        el("strong", "", actualHost),
        el("span", "guided-demo-route-evidence-separator", "→"),
        el("span", "guided-demo-route-evidence-label", "TEST METHOD"),
        el("strong", "", "HTTP API readback"),
        el("span", "guided-demo-route-evidence-separator", "→"),
        el("span", "guided-demo-route-evidence-label", "BACKEND TESTED"),
        el("strong", "", evidence.backendName + " · " + evidence.backendUrl));
      summary.append(routeResult);
      summary.append(el("p", "guided-demo-observed-note",
        "Verified by automated HTTP requests from the local demo console, including a second API client. " +
        "The selected host is configuration context; its native UI was not exercised."));

      const facts = el("div", "guided-demo-result-grid");
      for (const [label, value, detail] of [
        ["DOCUMENT", evidence.documentTitle || "Not prepared", evidence.documentAction || "No document created"],
        ["DOCUMENT REF", shortDemoReference(evidence.documentId, "Document"),
          shortDemoReference(evidence.workspaceId, "Workspace")],
        ["STORED STATUS", evidence.documentStatus || "—",
          evidence.readbackVerified ? "Second API client readback verified" : "Readback not confirmed"],
        ["PROCESSING JOB", shortDemoReference(evidence.jobId, "Job"),
          evidence.processingAccepted
            ? "Accepted · " + (evidence.jobStatus || "status unconfirmed") + " (not completed)"
            : "Not queued"],
        ["PERSISTENCE", evidence.cleanup === "passed" ? "Deleted and checked" :
          evidence.cleanup === "retained" ? "Document retained" : "Cleanup " + evidence.cleanup,
          mode === "reuse" ? "Reuse same demo ID" : mode === "new" ?
            "Separate document per run" : "Temporary document"]
      ]) {
        const card = el("div", "guided-demo-fact");
        card.append(el("span", "guided-demo-fact-label", label),
          el("strong", "", value), el("small", "", detail));
        facts.append(card);
      }
      summary.append(facts);

      // Technical diagnostics retain all exact IDs with a deliberate copy action.
      // Never replace persisted IDs or truncate machine-readable evidence.
      const references = el("details", "guided-demo-full-references");
      references.append(el("summary", "", "Full document, workspace and job IDs · Copy"));
      const refList = el("div", "guided-demo-reference-list");
      for (const [label, value] of [
        ["Document ID", evidence.documentId],
        ["Workspace ID", evidence.workspaceId],
        ["Processing job ID", evidence.jobId]
      ]) {
        if (!value) continue;
        const line = el("div", "guided-demo-reference-line");
        const name = el("span", "guided-demo-reference-name", label);
        const exact = el("code", "guided-demo-reference-value", value);
        const copy = el("button", "guided-demo-reference-copy", "Copy");
        copy.type = "button";
        copy.setAttribute("aria-label", "Copy " + label);
        copy.addEventListener("click", async () => {
          try {
            if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
            await navigator.clipboard.writeText(value);
            copy.textContent = "Copied";
          } catch {
            copy.textContent = "Select ID to copy";
          }
        });
        line.append(name, exact, copy);
        refList.append(line);
      }
      references.append(refList);
      summary.append(references);

      const explanation = el("details", "guided-demo-result-explanation");
      explanation.append(el("summary", "", "What this run demonstrated · Full verification notes"));
      const detailsList = el("ul", "guided-demo-verification-list");
      for (const statement of [
        evidence.documentAction
          ? evidence.documentAction + " (document " + evidence.documentId + ") in workspace " + evidence.workspaceId + "."
          : "No document preparation was confirmed.",
        evidence.documentStatus
          ? "The selected backend returned the document titled “" + evidence.documentTitle +
            "” with stored status “" + evidence.documentStatus + "”."
          : "No updated document state was confirmed.",
        evidence.readbackVerified
          ? "A second independent HTTP client read the updated document from the same backend and confirmed its title and status."
          : "Independent HTTP readback was not verified.",
        evidence.processingAccepted
          ? "The backend accepted processing job " + evidence.jobId +
            " (observed status: " + (evidence.jobStatus || "not confirmed") +
            "). This does not prove that extraction completed."
          : "No processing-job acceptance was verified.",
        evidence.cleanup === "passed"
          ? "The temporary document was deleted and its absence was confirmed by a subsequent API read."
          : evidence.cleanup === "retained"
            ? "The demo document was retained by design (" +
              (evidence.mode === "reuse" ? "the same fixture can be reused" : "a separate document is kept") + ")."
            : "No successful cleanup was confirmed (status: " + evidence.cleanup + ")."
      ]) {
        detailsList.append(el("li", "", statement));
      }
      explanation.append(detailsList);
      summary.append(explanation);
      root.append(summary);
    }

    if (message) {
      const feedback = el("p", "experiment-feedback", message);
      feedback.setAttribute("role", "alert");
      root.append(feedback);
    }

    if (evidence) {
      const details = el("details", "experiment-evidence guided-demo-evidence");
      details.append(el("summary", "", "Inspect HTTP operations, timing and errors"));
      for (const item of evidence.steps) {
        const line = el("p", "experiment-small",
          (item.outcome === "pass" ? "✓ " : "! ") + item.operation +
          " · " + item.durationMs + " ms" + (item.detail ? " · " + item.detail : ""));
        details.append(line);
      }
      details.append(el("p", "experiment-small",
        "Job acceptance does not prove processing completion; native host interaction is not automated."));
      root.append(details);
    }
    root.append(el("p", "guided-demo-boundary",
      "Test scope: backend HTTP contract and independent API readback. " +
      "The Web, Electron or MAUI interface must be verified separately."));
  }

  async function run() {
    if (running) return;
    if (!confirm("Run " + mode + " document demo using " + backend.name +
      "? This may create or update a dedicated demo document and queue a job. " +
      (mode === "temporary" ? "Deletion will be attempted." : "Document will be retained."))) return;
    running = true;
    message = "";
    currentOperation = "";
    evidence = null;
    activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
    render();
    try {
      evidence = await executeGuidedDocumentDemo({
        backend, mode, host, createApi,
        onStep: step => {
          activity[step.index] = step.state;
          currentOperation = step.operation || "";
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
    storageMode = ["shared", "independent"].includes(selection.storageMode) ?
      selection.storageMode : "unknown";
    mode = "reuse";
    evidence = null;
    message = "";
    currentOperation = "";
    activity = Array(GUIDED_DEMO_STEPS.length).fill("pending");
    render();
  }

  render();
  return { open, run, isRunning: () => running, getEvidence: () => evidence };
}
