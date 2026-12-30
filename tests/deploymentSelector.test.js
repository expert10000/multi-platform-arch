import test from "node:test";
import assert from "node:assert/strict";
import { CHOICES, mountDeploymentSelector, routeIssue } from "../apps/hosts/admin/public/deploymentSelector.js";

test("all twenty shared Docker routes are selectable", () => {
  for (const [host] of CHOICES.host) {
    for (const [backend] of CHOICES.backend) {
      assert.equal(routeIssue({ environment: "docker", host, backend, storage: "shared" }), "");
    }
  }
});

test("native Uno is supported and Uno WASM stays in Docker", () => {
  assert.match(routeIssue({ environment: "docker", host: "uno", backend: "spring", storage: "independent" }), /not available/);
  assert.equal(routeIssue({ environment: "native", host: "uno", backend: "spring", storage: "shared" }), "");
  assert.match(routeIssue({ environment: "native", host: "uno-wasm", backend: "spring", storage: "shared" }), /Docker/);
  assert.equal(routeIssue({ environment: "native", host: "electron", backend: "node", storage: "shared" }), "");
});

test("portable routes support Uno Desktop and MAUI Windows with each backend", () => {
  for (const [host] of CHOICES.host) {
    for (const [backend] of CHOICES.backend) {
      const issue = routeIssue({ environment: "portable", host, backend, storage: "shared" });
      assert.equal(issue === "", ["uno", "maui"].includes(host));
    }
  }
});

class Element {
  children = [];
  classList = { toggle() {} };
  textContent = "";
  disabled = false;

  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this[name] = value; }
  click() { if (!this.disabled) return this.onclick(); }

  find(id) {
    if (this.id === id) return this;
    for (const child of this.children) {
      const found = child.find(id);
      if (found) return found;
    }
  }

  get text() { return [this.textContent, ...this.children.map(child => child.text)].join(" "); }
}

function mountSelector(t, api, options = {}) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => new Element() };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const root = new Element();
  mountDeploymentSelector(root, {
    ...options,
    api,
    onNative: () => assert.fail("Portable launch opened the native setup wizard."),
    confirmLaunch: () => assert.fail("Portable launch prompted for a Docker action.")
  });
  return root;
}

test("compact fields and expanded cards select the same route", t => {
  const detailsRoot = new Element();
  const root = mountSelector(t, {}, { detailsRoot });
  const host = root.find("deployment-field-host");
  host.value = "web";
  host.onchange();
  assert.equal(detailsRoot.find("deployment-host-web")["aria-pressed"], "true");

  detailsRoot.find("deployment-backend-node").click();
  assert.equal(root.find("deployment-field-backend").value, "node");
  assert.equal(root.find("deployment-field-host").value, "web");
  assert.match(detailsRoot.text, /Native Windows → Web → Node.js → Shared SQLite/);
  assert.equal(detailsRoot.find("deployment-launch"), undefined);
});

test("portable package discovery preserves the active route controls", async t => {
  const detailsRoot = new Element();
  let finishDiscovery;
  const root = mountSelector(t, {
    getPortableStatus: () => new Promise(resolve => { finishDiscovery = resolve; })
  }, { detailsRoot });
  const environment = root.find("deployment-field-environment");
  environment.value = "portable";
  const discovery = environment.onchange();
  const host = root.find("deployment-field-host");
  host.value = "maui";
  host.onchange();
  finishDiscovery({ supported: true, hosts: [{ key: "maui", state: "available" }] });
  await discovery;

  assert.equal(root.find("deployment-field-host"), host);
  assert.equal(host.value, "maui");
  assert.equal(detailsRoot.find("deployment-host-maui")["aria-pressed"], "true");
  assert.equal(root.find("deployment-launch").disabled, false);
});

test("Native Windows launches the installed Uno package with the selected native backend", async t => {
  const launches = [];
  let backendState = "stopped";
  const root = mountSelector(t, {
    getPortableStatus: async () => ({ supported: true, hosts: [{ key: "uno", state: "available" }] }),
    getStorageMode: async () => ({ mode: "shared" }),
    getManagedBackendStatus: async () => ({ backends: [{ key: "spring", state: backendState }] }),
    launchPortableHost: async (...route) => { launches.push(route); return { status: "running" }; }
  });
  assert.equal(root.find("deployment-host-uno-wasm"), undefined);
  await root.find("deployment-host-uno").click();
  assert.equal(root.find("deployment-launch").textContent, "Launch Uno Desktop");
  await root.find("deployment-launch").click();
  assert.match(root.text, /Start Spring Boot in Setup/);
  assert.deepEqual(launches, []);
  backendState = "running";
  await root.find("deployment-launch").click();
  assert.deepEqual(launches, [["uno", "spring", "native"]]);
});

test("portable selector defaults to Docker and launches both hosts with the selected backend", async t => {
  let supported = true;
  const hosts = [
    { key: "uno", state: "missing", detail: "Uno executable is missing." },
    { key: "maui", state: "available", detail: "MAUI executable found." }
  ];
  const launches = [];
  let nativeStorageChecks = 0;
  const root = mountSelector(t, {
    getPortableStatus: async () => ({ supported, hosts: hosts.map(host => ({ ...host })) }),
    getStorageMode: async () => { nativeStorageChecks++; return { mode: "shared" }; },
    launchPortableHost: async (key, backend, backendSource) => {
      launches.push([key, backend, backendSource]);
      Object.assign(hosts.find(host => host.key === key), { state: "running", backend, backendSource });
      return { status: "running", detail: "Verify the backend in the application window." };
    }
  });

  await root.find("deployment-environment-portable").click();
  assert.match(root.text, /Package missing.*Uno executable is missing/);
  assert.match(root.text, /Package ready.*MAUI executable found/);
  assert.match(root.text, /setup-portable-windows\.ps1 -SetupOnly/);
  assert.equal(root.find("deployment-host-electron"), undefined);
  assert.equal(root.find("deployment-launch").textContent, "Launch Uno Desktop");
  assert.equal(root.find("deployment-launch").disabled, true);

  root.find("deployment-host-maui").click();
  root.find("deployment-backend-spring").click();
  assert.equal(root.find("deployment-launch").textContent, "Launch MAUI Windows");
  await root.find("deployment-launch").click();
  assert.match(root.text, /Process running.*Backend: Docker Desktop · Spring Boot/);
  assert.match(root.text, /Verify the backend in the application window/);
  assert.equal(root.find("deployment-launch").disabled, true);

  Object.assign(hosts[0], { state: "available", detail: "Uno executable found." });
  root.find("deployment-host-uno").click();
  root.find("deployment-backend-node").click();
  await root.find("deployment-packages-refresh").click();
  assert.equal(root.find("deployment-launch").disabled, false);
  await root.find("deployment-launch").click();
  assert.deepEqual(launches, [["maui", "spring", "docker"], ["uno", "node", "docker"]]);
  assert.equal(nativeStorageChecks, 0);

  hosts[0].state = "available";
  root.find("deployment-backendSource-native").click();
  await root.find("deployment-packages-refresh").click();
  await root.find("deployment-launch").click();
  assert.deepEqual(launches[2], ["uno", "node", "native"]);
  assert.equal(nativeStorageChecks, 1);

  supported = false;
  await root.find("deployment-packages-refresh").click();
  assert.equal(root.find("deployment-launch").disabled, true);
  assert.match(root.text, /Windows x64 machine/);
});
