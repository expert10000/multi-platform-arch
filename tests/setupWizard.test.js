import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  createSetupWizard, SETUP_TOOLS, RUNTIME_CHOICES,
  evaluateTool, runtimeReadiness
} from "../apps/hosts/admin/public/setupWizard.js";

const byKey = (key) => SETUP_TOOLS.find((tool) => tool.key === key);
const runtime = (key) => RUNTIME_CHOICES.find((tool) => tool.key === key);

test("wizard evaluates real prerequisites, not only installer completion labels", () => {
  assert.equal(evaluateTool(byKey("spring"), { status: "idle", java: "installed", maven: "installed" }), "ready");
  assert.equal(evaluateTool(byKey("spring"), { status: "completed", java: "installed", maven: "missing" }), "missing");
  assert.equal(evaluateTool(byKey("python"), { status: "failed", python: "missing" }), "failed");
  assert.equal(evaluateTool(byKey("dotnet"), { status: "running", dotnet: "missing" }), "installing");
  assert.equal(evaluateTool(byKey("maui"), { status: "idle" }), "unknown");
  assert.equal(evaluateTool(byKey("maui"), { status: "completed", exitCode: 0 }), "completed");
  assert.equal(evaluateTool(byKey("maui"), { status: "completed", exitCode: 1 }), "unknown");
});

test("wizard prevents runtime launch while prerequisites are not ready", () => {
  assert.equal(runtimeReadiness(runtime("node"), {}), true);
  assert.equal(runtimeReadiness(runtime("spring"), { spring: { java: "installed", maven: "missing" } }), false);
  assert.equal(runtimeReadiness(runtime("spring"), { spring: { java: "installed", maven: "installed" } }), true);
  assert.equal(runtimeReadiness(runtime("aspnet"), { dotnet: { dotnet: "installed" } }), true);
  assert.equal(runtimeReadiness(runtime("maui"), { maui: { status: "idle" } }), false);
});

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.textContent = "";
    this.disabled = false;
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  setAttribute(name, value) { this[name] = value; }
  click() { return this.listeners.click?.(); }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const found = child.find?.(predicate);
      if (found) return found;
    }
    return null;
  }
}

test("setup wizard never starts installers without a confirmed user click", async () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const actions = [];
  let confirm = false;

  try {
    globalThis.document = { createElement: (name) => new FakeElement(name) };
    globalThis.window = { confirm: () => confirm };
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { platform: "Win32" } });

    const root = new FakeElement("section");
    let python = { host: "python", status: "idle", python: "missing" };
    const api = {
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getPythonToolingStatus: async () => python,
      setupPythonTooling: async () => {
        actions.push("setupPythonTooling");
        python = { host: "python", status: "starting", python: "missing" };
        return python;
      },
      getDotnetToolingStatus: async () => ({ status: "idle", dotnet: "installed" }),
      getSpringSetupStatus: async () => ({ status: "idle", java: "installed", maven: "installed" }),
      getElectronDependenciesStatus: async () => ({ status: "idle", electronDependencies: "installed" }),
      getMauiSetupStatus: async () => ({ status: "idle" })
    };

    const wizard = createSetupWizard({ root, api, createApi: () => api });
    await wizard.refresh();
    assert.deepEqual(actions, []);

    const goTools = root.find((node) => node.tagName === "button" && node.textContent === "2. Tools");
    assert.ok(goTools);
    goTools.click();
    const install = root.find((node) => node.tagName === "button" && node.textContent === "Install / repair");
    assert.ok(install);
    await install.click();
    assert.deepEqual(actions, [], "denied confirmation must not install");

    confirm = true;
    await install.click();
    assert.deepEqual(actions, ["setupPythonTooling"]);
    assert.equal(wizard.currentStep(), 1);
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else delete globalThis.navigator;
  }
});

test("admin UI mounts setup wizard and keeps installation API calls in the shared client", async () => {
  const [html, admin, client] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/shared/public/apiClient.js", import.meta.url), "utf8")
  ]);
  assert.match(html, /id="setupWizard"/);
  assert.match(admin, /createSetupWizard/);
  assert.match(admin, /setupWizard\.refresh\(\)/);
  assert.equal(admin.includes("fetch("), false);
  assert.match(client, /x-dzone-admin-token/);
});
