import { EXPERIMENT_BACKENDS } from "./runtimeExperimentCore.js";

/**
 * Fixed-target, four-backend shared-SQLite document experiment.
 * HTTP-observed evidence, not internal tracing or proof of worker execution.
 * All four local backends must be started using DZONE_STORAGE_MODE=shared and
 * the same DZONE_SHARED_SQLITE_PATH. No program installation/launch occurs.
 */
export async function runSharedSqliteScenario({
  createApi,
  now = () => performance.now(),
  id = () => crypto.randomUUID(),
  onStep = () => {}
}) {
  const started = now();
  const report = {
    schema: "dzone-shared-sqlite/v1",
    mode: "shared",
    outcome: "running",
    totalMs: 0,
    steps: [],
    cleanup: "not-needed",
    note: "A single local SQLite file shared across four independently implemented HTTP backends. Workers paused."
  };
  const apis = Object.fromEntries(EXPERIMENT_BACKENDS.map(item =>
    [item.key, createApi({ baseUrl: item.baseUrl })]));
  let documentId = null;
  let workspaceId = null;
  let failed = false;

  async function step(backend, label, operation, action) {
    const start = now();
    try {
      const detail = await action();
      const entry = {
        backend, label, operation, outcome: "pass",
        durationMs: Math.max(0, Math.round(now() - start)),
        detail: String(detail ?? "Verified").slice(0, 250)
      };
      report.steps.push(entry);
      onStep(entry);
      return detail;
    } catch (error) {
      failed = true;
      const entry = {
        backend, label, operation, outcome: "fail",
        durationMs: Math.max(0, Math.round(now() - start)),
        detail: String(error?.message ?? error).slice(0, 250)
      };
      report.steps.push(entry);
      onStep(entry);
      throw error;
    }
  }

  try {
    for (const backend of EXPERIMENT_BACKENDS) {
      await step(backend.key, "Verify backend identity", "GET /health", async () => {
        const health = await apis[backend.key].getHealth();
        if (health?.ok !== true || health.runtime !== backend.runtime) {
          throw new Error("Backend unavailable or wrong runtime identity");
        }
        return health.runtime;
      });
    }
    const label = "Shared SQLite Lab " + id().slice(0, 12);
    const workspace = await step("node", "Create shared workspace", "POST /workspaces", async () => {
      const item = await apis.node.createWorkspace({ name: label });
      if (!item.id) throw new Error("No workspace ID");
      return item;
    });
    workspaceId = workspace.id;
    const created = await step("node", "Create document", "POST /documents", async () => {
      const item = await apis.node.createDocument({
        workspaceId, title: "Shared SQLite draft", status: "draft", tags: ["shared", "sqlite"]
      });
      if (item.workspaceId !== workspaceId || item.status !== "draft") {
        throw new Error("Invalid Node create response");
      }
      return item;
    });
    documentId = created.id;
    await step("spring", "Update Node document", "PUT /documents/{id}", async () => {
      const updated = await apis.spring.updateDocument(documentId, {
        title: "Reviewed through Spring", status: "review", tags: ["shared", "verified"]
      });
      if (updated.id !== documentId || updated.status !== "review") {
        throw new Error("Spring did not update shared document");
      }
      return "Same ID " + updated.id + "; status review";
    });
    await step("aspnet", "Read Spring update", "GET /documents/{id}", async () => {
      const read = await apis.aspnet.getDocument(documentId);
      if (read.id !== documentId || read.title !== "Reviewed through Spring" ||
        read.status !== "review" || !read.tags.includes("verified")) {
        throw new Error("ASP.NET read mismatch; verify all backends use the same SQLite path");
      }
      return "Same document ID and updated fields";
    });
    const job = await step("python", "Queue processing job", "POST /documents/{id}/process", async () => {
      const queued = await apis.python.processDocument(documentId, { type: "extract-text" });
      if (!queued.id || queued.documentId !== documentId) throw new Error("Job link mismatch");
      return queued;
    });
    await step("node", "Verify Python job", "GET /jobs/{id}", async () => {
      const seen = await apis.node.getJob(job.id);
      if (seen.documentId !== documentId || seen.status !== "queued") {
        throw new Error("Shared job visibility/worker-disabled check failed");
      }
      return "Same job ID, queued (workers intentionally paused)";
    });
  } catch {
    // Keep failing operation in report; attempt cleanup on original owner.
  } finally {
    if (documentId) {
      try {
        await step("node", "Delete temporary document", "DELETE /documents/{id}", async () => {
          await apis.node.deleteDocument(documentId);
          return "Deleted from shared SQLite";
        });
        await step("python", "Verify deletion on another backend", "GET /documents?workspaceId=…", async () => {
          const items = await apis.python.listDocuments(workspaceId);
          if (items.some(item => item.id === documentId)) throw new Error("Cross-backend deletion not visible");
          return "Document not present in shared store";
        });
        report.cleanup = "passed";
      } catch {
        report.cleanup = "failed";
      }
    }
    report.totalMs = Math.max(0, Math.round(now() - started));
    report.outcome = failed ? "failed" : "passed";
  }
  return report;
}
