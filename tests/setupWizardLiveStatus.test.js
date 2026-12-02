import assert from "node:assert/strict";
import test from "node:test";
import {
  createSetupWizard, RUNTIME_CHOICES, runtimeDisplayState
} from "../apps/hosts/admin/public/setupWizard.js";

const backend = key => RUNTIME_CHOICES.find(item => item.key === key);

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.className = "";
    this.textContent = "";
    this.children = [];
    this.listeners = {};
    this.disabled = false;
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  click() { return this.listeners.click?.(); }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find?.(predicate);
      if (match) return match;
    }
    return null;
  }
}
function findRuntimeCard(root, name) {
  return root.find(item => item.className === "wizard-result" &&
    item.children.some(child => child.tagName === "strong" && child.textContent === name));
}
function button(root, text) {
  return root.find(item => item.tagName === "button" && item.textContent === text);
}
function badge(card, state) {
  return card.find(item => item.className === "wizard-state " + state);
}

test("actual health is independent of installed prerequisites", () => {
  const spring = backend("spring");
  assert.deepEqual(runtimeDisplayState(spring, { state:"stopped", managed:false, canStop:false },
    { nodeHealthy:true, toolsReady:true }), {
    state:"stopped", detail:"Not running on port 3200 · prerequisites ready",
    canLaunch:true, canStop:false
  });
  const healthyExternal = runtimeDisplayState(spring, {
    state:"running", managed:false, canStop:false
  }, { nodeHealthy:true, toolsReady:false });
  assert.equal(healthyExternal.state, "running");
  assert.equal(healthyExternal.canLaunch, false);
  assert.equal(healthyExternal.canStop, false);
  assert.match(healthyExternal.detail, /started externally/);

  const healthyManaged = runtimeDisplayState(spring, {
    state:"running", managed:true, canStop:true
  }, { nodeHealthy:true, toolsReady:true });
  assert.equal(healthyManaged.state, "running");
  assert.equal(healthyManaged.canStop, true);
  assert.match(healthyManaged.detail, /managed by Central Admin/);

  const starting = runtimeDisplayState(spring, {
    state:"starting", managed:true, canStop:true
  }, { nodeHealthy:true, toolsReady:true });
  assert.equal(starting.state, "starting");
  assert.equal(starting.canLaunch, false);

  const missingHealth = runtimeDisplayState(spring, null, {
    nodeHealthy:true, toolsReady:true
  });
  assert.equal(missingHealth.state, "unknown");
  assert.equal(missingHealth.canLaunch, false);
  assert.equal(missingHealth.canStop, false);
});

test("Node shows RUNNING; unmonitored desktop windows never claim RUNNING", () => {
  assert.equal(runtimeDisplayState(backend("node"), null, {
    nodeHealthy:true, toolsReady:true
  }).state, "running");
  const electron = runtimeDisplayState(backend("electron"), null, {
    nodeHealthy:true, toolsReady:true
  });
  assert.equal(electron.state, "unverified");
  assert.match(electron.detail, /not monitored/);
});

test("Launch step updates STOPPED / STARTING / RUNNING from observed backend health", async () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  try {
    globalThis.document = { createElement: name => new Element(name) };
    globalThis.window = { confirm: () => true };
    const root = new Element("div");
    let springState = { key:"spring", state:"stopped", managed:false, canStop:false };
    let launchCalls = 0;
    const api = {
      getHealth: async () => ({ ok:true, runtime:"node" }),
      getStorageMode: async () => ({ mode:"shared", managed:true }),
      getManagedBackendStatus: async () => ({
        backends: [
          { key:"python", state:"stopped", managed:false, canStop:false },
          springState,
          { key:"aspnet", state:"stopped", managed:false, canStop:false }
        ]
      }),
      getPythonToolingStatus: async () => ({ python:"installed", status:"completed" }),
      getDotnetToolingStatus: async () => ({ dotnet:"installed", status:"completed" }),
      getSpringSetupStatus: async () => ({ java:"installed", maven:"installed", status:"completed" }),
      getElectronDependenciesStatus: async () => ({ electronDependencies:"missing" }),
      getMauiSetupStatus: async () => ({ status:"idle" }),
      launchSpringBackend: async () => {
        launchCalls++;
        springState = { key:"spring", state:"starting", managed:true, canStop:true };
        return { status:"starting" };
      }
    };
    const wizard = createSetupWizard({ root, api, createApi: () => api });
    await wizard.refresh();
    await button(root, "4. Launch").click();
    let spring = findRuntimeCard(root, "Spring Boot");
    assert.ok(spring);
    assert.ok(badge(spring, "stopped"), "Installed prerequisites must not imply a running server");
    assert.ok(spring.find(node => node.textContent.includes("prerequisites ready")));
    assert.equal(button(spring, "Launch").disabled, false);
    assert.equal(button(spring, "Stop").disabled, true);
    assert.ok(badge(findRuntimeCard(root, "Node backend"), "running"));

    await button(spring, "Launch").click();
    assert.equal(launchCalls, 1);
    spring = findRuntimeCard(root, "Spring Boot");
    assert.ok(badge(spring, "starting"));
    assert.equal(button(spring, "Launch").disabled, true);
    assert.equal(button(spring, "Stop").disabled, false);

    springState = { key:"spring", state:"running", managed:true, canStop:true };
    await wizard.refresh();
    spring = findRuntimeCard(root, "Spring Boot");
    assert.ok(badge(spring, "running"));
    assert.equal(button(spring, "Launch").disabled, true);
    assert.equal(button(spring, "Stop").disabled, false);

    springState = { key:"spring", state:"running", managed:false, canStop:false };
    await wizard.refresh();
    spring = findRuntimeCard(root, "Spring Boot");
    assert.ok(badge(spring, "running"));
    assert.equal(button(spring, "Stop").disabled, true);
    assert.ok(spring.find(node => node.textContent.includes("started externally")));
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test("failed backend-status query shows UNKNOWN rather than incorrectly claiming stopped", async () => {
  const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: name => new Element(name) };
    const root = new Element("div");
    const api = {
      getHealth: async () => ({ ok:true, runtime:"node" }),
      getStorageMode: async () => ({ mode:"shared", managed:true }),
      getManagedBackendStatus: async () => { throw new Error("backend status offline"); },
      getPythonToolingStatus: async () => ({ python:"installed" }),
      getDotnetToolingStatus: async () => ({ dotnet:"installed" }),
      getSpringSetupStatus: async () => ({ java:"installed", maven:"installed" }),
      getElectronDependenciesStatus: async () => ({}),
      getMauiSetupStatus: async () => ({})
    };
    const wizard = createSetupWizard({ root, api, createApi: () => api });
    await wizard.refresh();
    await button(root, "4. Launch").click();
    const card = findRuntimeCard(root, "Spring Boot");
    assert.ok(badge(card, "unknown"));
    assert.equal(button(card, "Launch").disabled, true);
    assert.equal(button(card, "Stop").disabled, true);
    assert.ok(root.find(item => item.textContent.includes("backend status offline")));
  } finally {
    globalThis.document = previousDocument;
  }
});
