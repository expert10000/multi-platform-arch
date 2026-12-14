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

test("launch screen distinguishes installed tools from observed HTTP health", async () => {
  const priorDocument = globalThis.document;
  const priorWindow = globalThis.window;
  const priorNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let consent = false;
  let launchCount = 0;
  let pythonState = "stopped";
  try {
    globalThis.document = { createElement: name => new FakeElement(name) };
    globalThis.window = { confirm: () => consent };
    Object.defineProperty(globalThis, "navigator", {
      configurable: true, value: { platform: "Win32" }
    });
    const root = new FakeElement("section");
    const api = {
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getStorageMode: async () => ({ mode: "shared", managed: true }),
      getPythonToolingStatus: async () => ({ python: "installed" }),
      getDotnetToolingStatus: async () => ({ dotnet: "installed" }),
      getSpringSetupStatus: async () => ({ java: "installed", maven: "installed" }),
      getElectronDependenciesStatus: async () => ({ electronDependencies: "missing" }),
      getMauiSetupStatus: async () => ({ status: "idle" }),
      getManagedBackendStatus: async () => ({ backends: [
        { key: "python", state: pythonState, managed: pythonState === "running", canStop: pythonState === "running" },
        { key: "spring", state: "stopped", managed: false, canStop: false },
        { key: "aspnet", state: "stopped", managed: false, canStop: false }
      ] }),
      launchPythonBackend: async () => {
        launchCount++;
        pythonState = "running";
        return { status: "starting" };
      }
    };
    const wizard = createSetupWizard({ root, api, createApi: () => api });
    await wizard.refresh();
    const launchStep = root.find(item => item.tagName === "button" && item.textContent === "4. Launch");
    assert.ok(launchStep);
    launchStep.click();
    assert.ok(root.find(item => item.textContent === "STOPPED"),
      "Ready prerequisites do not imply the backend is already running");
    assert.ok(root.find(item => item.textContent === "Requires Electron dependencies — check/install in step 2."),
      "Missing native dependencies are explained directly on the Launch screen");
    const launchButton = root.find(item => item.tagName === "button" && item.textContent === "Launch");
    assert.ok(launchButton && !launchButton.disabled);
    await launchButton.click();
    assert.equal(launchCount, 0, "Launch requires explicit consent");
    consent = true;
    await launchButton.click();
    assert.equal(launchCount, 1);
    assert.ok(root.find(item => item.textContent === "RUNNING"),
      "The wizard reflects verified backend health");
    assert.ok(root.find(item => item.textContent.includes("connection verified")),
      "Success message is based on verified connection, not the spawn response");
  } finally {
    globalThis.document = priorDocument;
    globalThis.window = priorWindow;
    if (priorNavigator) Object.defineProperty(globalThis, "navigator", priorNavigator);
    else delete globalThis.navigator;
  }
});

test("Document Flow radio styles override global full-width text inputs", async () => {
  const css = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.flow-mode-option input\[type="radio"\]\s*\{/);
  assert.match(css, /width:\s*18px/);
  assert.match(css, /min-height:\s*18px/);
  assert.match(css, /\.flow-mode-option\s*\{[^}]*text-transform:\s*none/s);
});

test("compact route offers demo rather than reinstalling Maven when Spring is connected", async () => {
  const priorDocument = globalThis.document;
  const priorWindow = globalThis.window;
  const priorNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let installs = 0;
  let demos = 0;
  try {
    globalThis.document = { createElement: name => new FakeElement(name) };
    globalThis.window = { confirm: () => true };
    Object.defineProperty(globalThis, "navigator", {
      configurable: true, value: { platform: "Win32" }
    });
    const root = new FakeElement("section");
    const api = {
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getStorageMode: async () => ({ mode: "shared", managed: true }),
      getPythonToolingStatus: async () => ({ python: "installed" }),
      getDotnetToolingStatus: async () => ({ dotnet: "installed" }),
      getSpringSetupStatus: async () => ({ status: "idle", java: "installed", maven: "missing" }),
      setupSpringBackend: async () => { installs++; return { status: "starting" }; },
      getElectronDependenciesStatus: async () => ({ electronDependencies: "installed" }),
      getMauiSetupStatus: async () => ({ status: "idle" }),
      getManagedBackendStatus: async () => ({ backends: [
        { key: "spring", state: "running", managed: false, canStop: false }
      ] })
    };
    const wizard = createSetupWizard({
      root, api, createApi: () => api,
      onRunBackendDemo: () => { demos++; }
    });
    wizard.selectTarget({ host: "web", backend: "spring" });
    wizard.setCompact(true);
    await wizard.refresh();
    assert.equal(root.find(node => node.textContent === "key is not defined"), null);
    const verification = root.find(node => node.tagName === "button" && node.textContent === "Verification");
    assert.ok(verification);
    verification.click();
    await wizard.refresh();
    assert.ok(root.find(node => node.textContent === "Qualification evidence"));
    root.find(node => node.tagName === "button" && node.textContent === "Setup").click();
    await wizard.refresh();
    const run = root.find(node => node.tagName === "button" &&
      node.textContent === "Run Document Demo");
    assert.ok(run && !run.disabled, "connected Spring route must offer the demo");
    const install = root.find(node => node.tagName === "button" &&
      node.textContent.includes("Install Java 17 + Maven"));
    assert.equal(install, null, "must not prompt for tools when the backend is already connected");
    await run.click();
    assert.equal(demos, 1);
    assert.equal(installs, 0);
  } finally {
    globalThis.document = priorDocument;
    globalThis.window = priorWindow;
    if (priorNavigator) Object.defineProperty(globalThis, "navigator", priorNavigator);
    else delete globalThis.navigator;
  }
});
