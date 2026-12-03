import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createBackendLifecycleControl,
  MANAGED_BACKENDS
} from "../apps/hosts/admin/public/backendLifecycleControl.js";
import { createServer, createPythonBackendController, createSpringBackendController, createAspNetCoreBackendController } from "../apps/backends/node/src/server.js";
import { createPlatform } from "../packages/platform/src/index.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.disabled = false;
    this.textContent = "";
    this.attributes = {};
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find?.(predicate);
      if (match) return match;
    }
    return null;
  }
}

async function fakeDom(action) {
  const prior = globalThis.document;
  try {
    globalThis.document = { createElement: tag => new FakeElement(tag) };
    return await action();
  } finally { globalThis.document = prior; }
}

function button(root, label) {
  return root.find(item => item.tagName === "button" && item.textContent === label);
}

const statuses = [
  { key: "spring", state: "running", managed: true, canStop: true },
  { key: "aspnet", state: "running", managed: false, canStop: false },
  { key: "python", state: "stopped", managed: false, canStop: false }
];

test("managed status API requires local-origin security and returns ownership", async () => {
  const server = createServer(createPlatform(), {
    launchSpringBackend: async () => ({ status: "running" }),
    launchPythonBackend: async () => ({ status: "starting" })
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const baseUrl = "http://127.0.0.1:" + server.address().port;
    const client = createPlatformApi({ baseUrl });
    const data = await client.getManagedBackendStatus();
    assert.equal(data.backends.length, 3);
    assert.deepEqual(data.backends.map(item => item.key), ["spring", "aspnet", "python"]);
    assert.ok(data.backends.every(item => item.canStop === false));
    const forbidden = await fetch(baseUrl + "/runtime/backends/status", {
      headers: { origin: "http://malicious.invalid" }
    });
    assert.equal(forbidden.status, 403);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("lifecycle actions cannot stop externally started runtimes", async () => fakeDom(async () => {
  const root = new FakeElement("section");
  const calls = [];
  let consent = true;
  const api = {
    getManagedBackendStatus: async () => ({ backends: statuses }),
    closeSpringBackend: async () => { calls.push("spring"); return { status: "stopping" }; },
    closeAspNetCoreBackend: async () => { calls.push("aspnet"); return { status: "stopping" }; },
    closePythonBackend: async () => { calls.push("python"); return { status: "stopping" }; }
  };
  const view = createBackendLifecycleControl({ root, api, confirm: () => consent });
  await view.refresh();
  assert.equal(MANAGED_BACKENDS.length, 3);
  assert.ok(root.find(item => item.textContent.includes("Externally started")));
  await view.stopAll();
  assert.deepEqual(calls, ["spring"]);
  consent = false;
  await view.stopAll();
  assert.deepEqual(calls, ["spring"]);
}));

test("controllers report ownership and refuse to claim external runtimes were stopped", async () => {
  for (const [factory, check, stopMethod, key] of [
    [createSpringBackendController, "checkSpringRuntime", "closeSpringBackend", "spring"],
    [createAspNetCoreBackendController, "checkAspNetCoreRuntime", "closeAspNetCoreBackend", "aspnet"],
    [createPythonBackendController, "checkPythonRuntime", "closePythonBackend", "python"]
  ]) {
    const controller = factory({ [check]: async () => "running", isProcessRunning: () => false });
    const status = await controller.getStatus();
    assert.equal(status.key, key);
    assert.equal(status.state, "running");
    assert.equal(status.managed, false);
    assert.equal(status.canStop, false);
    const result = await controller[stopMethod]({ backendUrl: "http://127.0.0.1/" });
    assert.equal(result.status, "external");
  }
});

test("Local Setup panel renders alongside storage toggle and existing installer cards", async () => {
  const [html, app] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8")
  ]);
  assert.ok(html.indexOf('id="backendLifecycleControl"') > html.indexOf('id="localSetupRuntimesPane"'));
  assert.ok(html.indexOf('id="backendLifecycleControl"') < html.indexOf('id="localSetupInstallersPane"'));
  assert.ok(html.indexOf('id="localStorageModeControl"') > html.indexOf('id="localSetupInstallersPane"'));
  assert.ok(html.indexOf('id="localStorageModeControl"') < html.indexOf('id="localSetupDetail"'));
  assert.match(app, /createBackendLifecycleControl/);
  assert.match(app, /backendLifecycleControl\.refresh\(\)/);
});
