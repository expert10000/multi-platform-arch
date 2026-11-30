import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatform } from "../packages/platform/src/index.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";
import {
  EXPERIMENT_BACKENDS, EXPERIMENT_WORKSPACE,
  runContractScenario, runBackendExperiment, summarizeExperiment
} from "../apps/hosts/admin/public/runtimeExperimentCore.js";

function fakeClients() {
  const state = { workspaces: [], documents: [], jobs: [], history: [], nextId: 0 };
  const id = () => `case-${++state.nextId}`;
  function client() {
    return {
      async getHealth() { state.history.push("health"); return { ok: true, runtime: "node" }; },
      async listWorkspaces() { state.history.push("listWorkspaces"); return [...state.workspaces]; },
      async createWorkspace(input) {
        state.history.push("createWorkspace");
        const item = { ...input, id: id() };
        state.workspaces.push(item);
        return item;
      },
      async createDocument(input) {
        state.history.push("createDocument");
        const item = { ...input, id: id() };
        state.documents.push(item);
        return { ...item };
      },
      async updateDocument(documentId, input) {
        state.history.push("updateDocument");
        const document = state.documents.find((item) => item.id === documentId);
        Object.assign(document, input);
        return { ...document };
      },
      async getDocument(documentId) {
        state.history.push("getDocument");
        return { ...state.documents.find((item) => item.id === documentId) };
      },
      async listDocuments(workspaceId) {
        state.history.push("listDocuments");
        return state.documents.filter((item) => item.workspaceId === workspaceId).map((item) => ({ ...item }));
      },
      async processDocument(documentId, input) {
        state.history.push("processDocument");
        const job = { id: id(), documentId, type: input.type, status: "queued" };
        state.jobs.push(job);
        return { ...job };
      },
      async getJob(jobId) {
        state.history.push("getJob");
        return { ...state.jobs.find((item) => item.id === jobId) };
      },
      async deleteDocument(documentId) {
        state.history.push("deleteDocument");
        state.documents = state.documents.filter((item) => item.id !== documentId);
      }
    };
  }
  return { state, client };
}

const NODE_BACKEND = EXPERIMENT_BACKENDS[0];

test("core experiment verifies the full contract workflow and cleans up documents", async () => {
  const { state, client } = fakeClients();
  const api = client();
  const secondClient = client();
  const messages = [];
  const result = await runContractScenario({
    backend: NODE_BACKEND, api, secondClient,
    newId: () => "case-1",
    onStep: (step) => messages.push(step)
  });
  assert.equal(result.outcome, "passed");
  assert.equal(result.cleanup, "passed");
  assert.equal(result.steps.every((step) => step.outcome === "pass"), true);
  assert.ok(result.steps.some((step) => step.label === "Read through second API client"));
  assert.equal(result.jobId?.length > 0, true);
  assert.equal(state.workspaces.length, 1);
  assert.equal(state.workspaces[0].name, EXPERIMENT_WORKSPACE);
  assert.equal(state.documents.length, 0);
  assert.equal(state.jobs.length, 1, "job history intentionally retained");
  assert.deepEqual(messages.map((step) => step.outcome), result.steps.map((step) => step.outcome));
  assert.deepEqual(summarizeExperiment(result), {
    backend: "node", outcome: "passed",
    passed: result.steps.length, failed: 0,
    totalMs: result.totalMs, cleanup: "passed"
  });

  const second = await runContractScenario({ backend: NODE_BACKEND, api, secondClient, newId: () => "case-2" });
  assert.equal(second.outcome, "passed");
  assert.equal(state.workspaces.length, 1, "repeat run reuses fixture workspace");
  assert.equal(state.documents.length, 0);
});

test("unreachable backend does not write any fixture data", async () => {
  let writes = 0;
  const api = {
    getHealth: async () => { throw new Error("Connection refused"); },
    createWorkspace: async () => { writes++; }
  };
  const result = await runContractScenario({ backend: NODE_BACKEND, api });
  assert.equal(result.outcome, "unavailable");
  assert.equal(result.cleanup, "not-needed");
  assert.equal(result.steps.length, 1);
  assert.equal(result.steps[0].outcome, "fail");
  assert.equal(writes, 0);
});

test("workflow failure triggers best-effort cleanup and records the failed operation", async () => {
  const { state, client } = fakeClients();
  const api = client();
  api.updateDocument = async () => { throw new Error("backend refused update"); };
  const result = await runContractScenario({ backend: NODE_BACKEND, api, newId: () => "case-failure" });
  assert.equal(result.outcome, "failed");
  assert.equal(result.cleanup, "passed");
  assert.ok(result.steps.some((step) => step.label === "Update document" && step.outcome === "fail"));
  assert.equal(state.documents.length, 0);
  assert.equal(state.workspaces.length, 1);
});

test("cleanup failure is reported rather than silently claiming a passed run", async () => {
  const { state, client } = fakeClients();
  const api = client();
  api.deleteDocument = async () => { throw new Error("read-only backend"); };
  const result = await runContractScenario({ backend: NODE_BACKEND, api, newId: () => "case-cleanup" });
  assert.equal(result.outcome, "failed");
  assert.equal(result.cleanup, "failed");
  assert.ok(result.steps.some((step) => step.label === "Delete experiment document" && step.outcome === "fail"));
  assert.equal(state.documents.length, 1);
});

test("browser experiment targets are pinned to four explicit loopback APIs", async () => {
  assert.deepEqual(EXPERIMENT_BACKENDS.map((backend) => backend.key),
    ["node", "spring", "aspnet", "python"]);
  for (const backend of EXPERIMENT_BACKENDS) {
    assert.match(backend.baseUrl, /^http:\/\/127\.0\.0\.1:3(?:000|100|200|300)$/);
  }
  await assert.rejects(
    runBackendExperiment("https://untrusted.example", () => { throw new Error("should not be called"); }),
    /Unknown backend/
  );
});

test("Node integration: real HTTP contract scenario passes without a native desktop", async () => {
  const server = createServer(createPlatform());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const result = await runContractScenario({
      backend: { ...NODE_BACKEND, baseUrl: url },
      api: createPlatformApi({ baseUrl: url }),
      secondClient: createPlatformApi({ baseUrl: url }),
      newId: () => "http-smoke"
    });
    assert.equal(result.outcome, "passed", JSON.stringify(result.steps, null, 2));
    assert.equal(result.cleanup, "passed");
    assert.ok(result.steps.some((step) => step.label === "Queue processing job"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Central Admin mounts the experiment and includes no browser fetch in UI modules", async () => {
  const { readFile } = await import("node:fs/promises");
  const files = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/runtimeExperimentLab.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8")
  ]);
  assert.match(files[0], /data-central-section="experiment"/);
  assert.match(files[0], /id="runtimeExperimentLab"/);
  assert.match(files[1], /createRuntimeExperimentLab/);
  assert.equal(files[2].includes("fetch("), false);
  assert.match(files[3], /experiment-table/);
});
