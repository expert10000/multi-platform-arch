import assert from "node:assert/strict";
import test from "node:test";
import { readbackEnvironment } from "../apps/hosts/admin/public/crossRuntimeReadback.js";
import { routeFor, verifyDockerMutation } from "../scripts/test-paper5-docker-matrix.js";

const backends = readbackEnvironment("docker").backends;
const spring = backends.find(item => item.key === "spring");

test("qualification matrix preserves the four CA-19 observations and uses published Docker routes", () => {
  const routes = ["web", "electron", "uno", "maui", "uno-wasm"]
    .flatMap(host => backends.map(backend => routeFor(host, backend)));
  assert.equal(routes.length, 20);
  assert.equal(routes.filter(route => route.historicalCA19).length, 4);
  assert.equal(routeFor("web", spring).webUrl, "http://127.0.0.1:13400/web/?backend=spring");
  assert.equal(routeFor("web", spring).apiUrl, "http://127.0.0.1:13200");
  assert.equal(routeFor("maui", spring).guiEditSupported, false);
  assert.equal(routeFor("uno-wasm", spring).apiUrl, "http://127.0.0.1:16083/api/spring");
  assert.equal(routeFor("uno-wasm", spring).guiEditSupported, true);
});

const previous = { id: "doc-1", workspaceId: "workspace-1", title: "before", status: "draft", tags: [] };
const update = { title: "after", status: "review", tags: ["spring"] };
const written = { ...previous, ...update };

function fixtureApi(override = {}) {
  return {
    getHealth: async () => ({ ok: true, runtime: "spring-boot" }),
    getDocument: async id => { assert.equal(id, previous.id); return previous; },
    updateDocument: async (id, patch) => {
      assert.equal(id, previous.id);
      assert.deepEqual(patch, update);
      return written;
    },
    listDocuments: async id => { assert.equal(id, previous.workspaceId); return [written]; },
    ...override
  };
}

test("HTTP qualification checks the previous version, new metadata and shared readback for the same ID", async () => {
  const row = {};
  const result = await verifyDockerMutation({
    target: spring, api: fixtureApi(), previous, update, row,
    verify: async expected => {
      assert.deepEqual(expected, written);
      return { outcome: "passed" };
    }
  });
  assert.deepEqual(result, written);
  assert.deepEqual(row.before, previous);
  assert.deepEqual(row.written, written);
  assert.equal(row.readback.outcome, "passed");
});

test("HTTP qualification rejects an incorrect runtime before sending any document request", async () => {
  await assert.rejects(verifyDockerMutation({
    target: spring, previous, update, row: {},
    api: fixtureApi({
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getDocument: async () => assert.fail("Document request sent to the wrong runtime")
    })
  }), /Wrong backend runtime/);
});

test("HTTP qualification rejects document duplication and stale cross-runtime readback", async () => {
  await assert.rejects(verifyDockerMutation({
    target: spring, previous, update, row: {},
    api: fixtureApi({ listDocuments: async () => [written, { ...written, id: "duplicate" }] }),
    verify: async () => assert.fail("Duplicate document was accepted")
  }), /exactly one document/);
  const row = {};
  await assert.rejects(verifyDockerMutation({
    target: spring, previous, update, row, api: fixtureApi(),
    verify: async () => ({ outcome: "failed" })
  }), /Cross-runtime readback failed/);
  assert.equal(row.readback.outcome, "failed");
});
