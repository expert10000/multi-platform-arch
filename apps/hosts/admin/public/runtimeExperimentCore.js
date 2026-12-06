// Contract-oriented experiments. No runtime install/launch endpoints are used here.
// Every target is explicitly pinned to a local backend. The same scenario is
// executed independently in each backend's own repository.
export const EXPERIMENT_BACKENDS = Object.freeze([
  Object.freeze({ key: "node", name: "Node.js", runtime: "node", baseUrl: "http://127.0.0.1:3400" }),
  Object.freeze({ key: "spring", name: "Spring Boot", runtime: "spring-boot", baseUrl: "http://127.0.0.1:3200" }),
  Object.freeze({ key: "aspnet", name: "ASP.NET Core", runtime: "aspnet-core", baseUrl: "http://127.0.0.1:3300" }),
  Object.freeze({ key: "python", name: "Python", runtime: "python", baseUrl: "http://127.0.0.1:3100" })
]);

export const EXPERIMENT_WORKSPACE = "DZONE Runtime Experiment Lab";

function requireCondition(condition, detail) {
  if (!condition) throw new Error(detail);
}

function describeError(error) {
  return String(error instanceof Error ? error.message : error).slice(0, 300);
}

function elapsed(start, clock) {
  return Math.max(0, Math.round(clock() - start));
}

function describeSuccess(value) {
  if (value === null || value === undefined) return "Verified";
  if (Array.isArray(value)) return `${value.length} record(s)`;
  if (typeof value === "object") {
    if (typeof value.id === "string") {
      return `Resource ID ${value.id}`.slice(0, 300);
    }
    if (typeof value.runtime === "string") return `Connected runtime: ${value.runtime}`;
    return "Response received";
  }
  return String(value).slice(0, 300);
}

function defaultId() {
  return crypto.randomUUID();
}

function safeRunId(value) {
  return String(value).replace(/[^a-z0-9-]/gi, "").slice(0, 30) || "run";
}

/**
 * Exercises the shared API on an injected client, with a separate read-only
 * second client to prove the HTTP boundary rather than a native UI click.
 * No state is shared between backend implementations.
 *
 * The dedicated workspace remains because the public API has no DELETE workspace
 * operation; the experiment document is deleted and deletion is verified.
 * Jobs may remain in the backend's job history, even when the document is deleted.
 */
export async function runContractScenario({
  backend, api, secondClient = api,
  clock = () => performance.now(),
  newId = defaultId,
  timestamp = () => new Date().toISOString(),
  onStep = () => {}
}) {
  requireCondition(backend && typeof backend.key === "string", "Backend identity is required.");
  const startedAt = timestamp();
  const started = clock();
  const evidence = {
    backend: backend.key,
    name: backend.name,
    runtime: backend.runtime,
    baseUrl: backend.baseUrl,
    startedAt,
    finishedAt: null,
    totalMs: 0,
    outcome: "running",
    steps: [],
    workspaceId: null,
    documentId: null,
    jobId: null,
    cleanup: "not-needed",
    note: "Separate backend stores; no state migration or native desktop automation is claimed."
  };
  let documentId = null;
  let failed = false;
  let healthFailed = false;

  async function step(label, operation, task) {
    const tick = clock();
    try {
      const detail = await task();
      const recorded = {
        label, operation, outcome: "pass",
        durationMs: elapsed(tick, clock), detail: describeSuccess(detail)
      };
      evidence.steps.push(recorded);
      onStep({ backend: backend.key, ...recorded });
      return detail;
    } catch (error) {
      failed = true;
      const recorded = {
        label, operation, outcome: "fail",
        durationMs: elapsed(tick, clock), detail: describeError(error)
      };
      evidence.steps.push(recorded);
      onStep({ backend: backend.key, ...recorded });
      throw error;
    }
  }

  try {
    let health;
    try {
      health = await step("Connection and runtime identity", "GET /health", async () => {
        const result = await api.getHealth();
        requireCondition(result?.ok === true, "Backend did not report ok=true.");
        requireCondition(result.runtime === backend.runtime,
          `Expected runtime '${backend.runtime}', got '${result.runtime ?? "unknown"}'.`);
        return result;
      });
    } catch (error) {
      healthFailed = true;
      // A failed probe must not create workspaces or documents.
      return evidence;
    }

    const workspaces = await step("Find experiment workspace", "GET /workspaces", async () => {
      const result = await api.listWorkspaces();
      requireCondition(Array.isArray(result), "Expected an array of workspaces.");
      return result;
    });
    let workspace = workspaces.find((item) => item.name === EXPERIMENT_WORKSPACE);
    if (!workspace) {
      workspace = await step("Create experiment workspace", "POST /workspaces", async () => {
        const result = await api.createWorkspace({
          name: EXPERIMENT_WORKSPACE,
          description: "Reusable contract experiment fixture; do not store personal files."
        });
        requireCondition(typeof result?.id === "string" && result.id.length > 0,
          "Backend returned no workspace ID.");
        return result;
      });
    }
    requireCondition(typeof workspace.id === "string" && workspace.id.length > 0,
      "Existing workspace has no ID.");
    evidence.workspaceId = workspace.id;

    const tag = safeRunId(newId());
    const title = `Runtime Lab ${tag}`;
    const updatedTitle = `Runtime Lab verified ${tag}`;
    const created = await step("Create document", "POST /documents", async () => {
      const result = await api.createDocument({
        workspaceId: workspace.id, title, status: "draft", tags: ["runtime-lab", "contract-test"]
      });
      requireCondition(typeof result?.id === "string" && result.workspaceId === workspace.id,
        "Created document ID/workspace mismatch.");
      requireCondition(result.title === title && result.status === "draft",
        "Created document differs from the request.");
      return result;
    });
    documentId = created.id;
    evidence.documentId = documentId;

    await step("Update document", `PUT /documents/${documentId}`, async () => {
      const updated = await api.updateDocument(documentId, {
        title: updatedTitle, status: "review", tags: ["runtime-lab", "verified"]
      });
      requireCondition(updated?.id === documentId && updated.title === updatedTitle &&
        updated.status === "review", "Document update contract mismatch.");
      return "Title and review status returned correctly";
    });

    await step("Read persisted document", `GET /documents/${documentId}`, async () => {
      const stored = await api.getDocument(documentId);
      requireCondition(stored?.id === documentId && stored.title === updatedTitle &&
        stored.status === "review", "Document readback mismatch.");
      requireCondition(Array.isArray(stored.tags) && stored.tags.includes("verified"),
        "Updated tags not visible.");
      return "Updated title, status and tags read back";
    });

    await step("Read through second API client", "GET /documents?workspaceId=…", async () => {
      const listed = await secondClient.listDocuments(workspace.id);
      requireCondition(Array.isArray(listed), "Expected a document collection.");
      const observed = listed.find((item) => item.id === documentId);
      requireCondition(observed?.title === updatedTitle && observed.status === "review",
        "Second client does not see the update.");
      return "Second API client observes the same document";
    });

    const job = await step("Queue processing job", `POST /documents/${documentId}/process`, async () => {
      const queued = await api.processDocument(documentId, { type: "extract-text" });
      requireCondition(typeof queued?.id === "string" && queued.documentId === documentId,
        "Job is not linked to the document.");
      requireCondition(queued.type === "extract-text", "Job type does not match.");
      return queued;
    });
    evidence.jobId = job.id;

    await step("Read processing job", `GET /jobs/${job.id}`, async () => {
      const observed = await api.getJob(job.id);
      requireCondition(observed?.id === job.id && observed.documentId === documentId,
        "Job readback mismatch.");
      requireCondition(typeof observed.status === "string", "Job status is missing.");
      return `Job accepted; observed status: ${observed.status} (completion not required)`;
    });
  } catch {
    // Some non-HTTP invariants are checked between steps. They must still
    // fail the overall experiment even if no individual HTTP operation failed.
    failed = true;
  } finally {
    if (documentId) {
      try {
        await step("Delete experiment document", `DELETE /documents/${documentId}`, async () => {
          await api.deleteDocument(documentId);
          return "Document deletion requested";
        });
        await step("Verify document deleted", "GET /documents?workspaceId=…", async () => {
          const remaining = await api.listDocuments(evidence.workspaceId);
          requireCondition(Array.isArray(remaining) && !remaining.some((item) => item.id === documentId),
            "Document still exists after deletion.");
          return "Experiment document no longer listed";
        });
        evidence.cleanup = "passed";
      } catch {
        evidence.cleanup = "failed";
      }
    }
    evidence.finishedAt = timestamp();
    evidence.totalMs = elapsed(started, clock);
    evidence.outcome = healthFailed ? "unavailable" : failed ? "failed" : "passed";
  }

  return evidence;
}

export async function runBackendExperiment(key, createApi, options = {}) {
  const backend = EXPERIMENT_BACKENDS.find((item) => item.key === key);
  requireCondition(backend, "Unknown backend. Only the four fixed loopback runtimes are supported.");
  requireCondition(typeof createApi === "function", "API client factory is required.");
  const api = createApi({ baseUrl: backend.baseUrl });
  const secondClient = createApi({ baseUrl: backend.baseUrl });
  return runContractScenario({ backend, api, secondClient, ...options });
}

export function summarizeExperiment(result) {
  return {
    backend: result.backend,
    outcome: result.outcome,
    passed: result.steps.filter((step) => step.outcome === "pass").length,
    failed: result.steps.filter((step) => step.outcome === "fail").length,
    totalMs: result.totalMs,
    cleanup: result.cleanup
  };
}
