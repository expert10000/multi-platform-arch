import assert from "node:assert/strict";
import test from "node:test";
import { getDockerStatus, parseDockerStatus } from "../apps/backends/node/src/dockerStatus.js";
import { createServer } from "../apps/backends/node/src/server.js";
import { createCentralDashboard } from "../apps/hosts/admin/public/centralDashboard.js";
import { BACKENDS, HOSTS, capability, dockerServiceState, routeAvailability } from "../apps/hosts/admin/public/deploymentCatalog.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

const composeProject = "paper5-shared-platform";

function container(project, service, fields) {
  return JSON.stringify({
    Labels: `com.docker.compose.project=${project},com.docker.compose.service=${service}`,
    ...fields
  });
}

test("deployment routes reflect source launches, Compose services and the shared volume", () => {
  const native = { environment: "native", host: "electron", backend: "python", storage: "independent" };
  const docker = { environment: "docker", host: "maui-gtk4", backend: "spring", storage: "shared" };
  assert.equal(routeAvailability(native).supported, true);
  assert.equal(routeAvailability(docker).supported, true);
  assert.equal(routeAvailability({ ...native, host: "dotnet-desktop", backend: "node" }).supported, true);
  assert.equal(routeAvailability({ ...native, host: "dotnet-desktop" }).supported, false);
  assert.equal(routeAvailability({ ...docker, backend: "aspnet" }).supported, false);
  assert.equal(routeAvailability({ ...docker, host: "dotnet-desktop" }).supported, false);
  assert.equal(routeAvailability({ ...docker, storage: "independent" }).supported, false);
  assert.equal(routeAvailability({ ...native, environment: "portable" }).supported, false);
  assert.deepEqual(HOSTS.filter(item => capability(item, "portable").supported).map(item => item.key), ["maui", "uno"]);
  assert.ok(BACKENDS.every(item => capability(item, "portable").label === "Native backend"));
  assert.equal(routeAvailability({ ...native, host: "uno", environment: "portable" }).supported, true);
});

test("Docker status keeps only application services in the configured Compose project", () => {
  const ports = "127.0.0.1:13400->3400/tcp";
  const stdout = [
    container(composeProject, "node", { State: "running", Status: "Up 2 minutes", Ports: ports, ID: "ignored" }),
    container(composeProject, "maui", { State: "exited", Status: "Exited (1)" }),
    container(composeProject, "spring", {
      State: "running",
      Labels: `com.docker.compose.project=${composeProject},com.docker.compose.service=spring,com.docker.compose.oneoff=True`
    }),
    container("another-project", "spring", { State: "running" }),
    container(composeProject, "volume-init", { State: "exited" }),
    JSON.stringify({ Labels: "team=example", State: "running" }),
    ""
  ].join("\r\n");
  const services = parseDockerStatus(stdout);
  assert.deepEqual(services, [
    { key: "node", state: "running", status: "Up 2 minutes", ports },
    { key: "maui", state: "exited", status: "Exited (1)", ports: "" }
  ]);
  const snapshot = { available: true, services };
  assert.equal(dockerServiceState({ key: "maui-gtk4", service: "maui" }, snapshot), "exited");
  assert.equal(dockerServiceState({ key: "spring" }, snapshot), "Not created");
});

test("Docker status runs only a bounded container listing and reports failed checks as unavailable", async () => {
  let call;
  const observed = await getDockerStatus(async (...args) => {
    call = args;
    return { stdout: container(composeProject, "electron", { State: "running" }) };
  });
  assert.deepEqual(call, ["docker", [
    "ps", "--all", "--filter", `label=com.docker.compose.project=${composeProject}`, "--format", "{{json .}}"
  ], { timeout: 5000, maxBuffer: 256 * 1024, windowsHide: true, shell: false }]);
  assert.equal(observed.available, true);
  assert.equal(dockerServiceState({ key: "electron" }, observed), "Container running");

  const unavailable = await getDockerStatus(async () => { throw new Error("Docker command failed"); });
  assert.equal(unavailable.available, false);
  assert.deepEqual(unavailable.services, []);
  assert.match(unavailable.message, /Docker status unavailable/);
  assert.equal(dockerServiceState({ key: "electron" }, unavailable), "Not checked");
});

test("the checkout Compose project is isolated from legacy containers", async () => {
  const previous = process.env.DZONE_DOCKER_PROJECT;
  const checkout = "paper5-shared-platform-checkout";
  process.env.DZONE_DOCKER_PROJECT = checkout;
  try {
    const snapshot = await getDockerStatus(async (_command, args) => {
      assert.ok(args.includes(`label=com.docker.compose.project=${checkout}`));
      return { stdout: [
        container(composeProject, "spring", { State: "running" }),
        container(checkout, "node", { State: "running" })
      ].join("\n") };
    });
    assert.equal(snapshot.project, checkout);
    assert.deepEqual(snapshot.services.map(service => service.key), ["node"]);
  } finally {
    if (previous === undefined) delete process.env.DZONE_DOCKER_PROJECT;
    else process.env.DZONE_DOCKER_PROJECT = previous;
  }
});

test("Docker status is available through the shared client as a same-origin read-only admin endpoint", async () => {
  const snapshot = { available: true, services: [], checkedAt: "2026-01-01T00:00:00.000Z" };
  let checks = 0;
  const server = createServer(undefined, { getDockerStatus: async () => { checks++; return snapshot; } });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const endpoint = `${baseUrl}/runtime/deployments/docker/status`;
    const forbidden = await fetch(endpoint, { headers: { origin: "http://other.example" } });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.headers.get("access-control-allow-origin"), null);
    const unknownMethod = await fetch(endpoint, { method: "POST" });
    assert.equal(unknownMethod.status, 404);
    assert.equal(checks, 0);

    const status = await createPlatformApi({ baseUrl }).getLegacyDockerStatus();
    assert.deepEqual(status, snapshot);
    assert.equal(checks, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.textContent = "";
    this.disabled = false;
  }

  get lastChild() { return this.children.at(-1); }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }

  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find(predicate);
      if (match) return match;
    }
    return null;
  }
}

async function fakeDom(action) {
  const prior = globalThis.document;
  const createElement = tag => new FakeElement(tag);
  try {
    globalThis.document = { createElement, createElementNS: (_namespace, tag) => createElement(tag) };
    return await action(createElement("section"));
  } finally {
    globalThis.document = prior;
  }
}

test("right status panel follows the selected deployment across Docker and native", async () => fakeDom(async root => {
  const { mountRuntimeDashboard } = await import("../apps/hosts/admin/public/runtimeDashboard.js");
  const priorWindow = globalThis.window;
  globalThis.window = { setInterval, clearInterval };
  let dashboard;
  try {
    dashboard = mountRuntimeDashboard(root, {
      api: { getHealth: async () => ({ ok: true, runtime: "node" }) },
      request: async () => ({ ok: true, json: async () => ({
        services: [{ service: "spring", state: "running" }, { service: "uno", state: "running" }]
      }) })
    });
    dashboard.setRoute({ environment: "docker", backend: "spring", host: "web" });
    await new Promise(resolve => setImmediate(resolve));
    const [nativeView, dockerView] = root.children;
    assert.equal(nativeView.hidden, true);
    assert.equal(dockerView.hidden, false);
    assert.ok(dockerView.find(item => item.textContent === "Docker application hosts"));
    assert.ok(dockerView.find(item => item.attributes["aria-label"] === "Spring Boot — selected route"));
    const web = dockerView.find(item => item.attributes["aria-label"] === "Web — selected route");
    assert.equal(web.find(item => item.tagName === "a").href, "http://127.0.0.1:13200/web/");
    dashboard.setRoute({ environment: "native", backend: "node", host: "uno" });
    assert.equal(nativeView.hidden, false);
    assert.equal(dockerView.hidden, true);
    assert.ok(nativeView.find(item => item.textContent === "Native application hosts"));
    dashboard.setRoute({ environment: "docker", backend: "node", host: "uno" });
    assert.equal(root.children.length, 2);
    assert.ok(dockerView.find(item => item.attributes["aria-label"] === "Uno Desktop — selected route"));
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    dashboard?.dispose();
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
}));

function choose(root, label) {
  const choice = root.find(item => item.tagName === "button" &&
    item.children.some(child => child.tagName === "strong" && child.textContent === label));
  assert.ok(choice, `Dashboard option ${label}`);
  choice.listeners.click();
  return root.find(item => item.tagName === "button" && item.attributes["aria-pressed"] === "true" &&
    item.children.some(child => child.tagName === "strong" && child.textContent === label));
}

function button(root, label) {
  return root.find(item => item.tagName === "button" && item.textContent === label);
}

function link(root, label) {
  return root.find(item => item.tagName === "a" && item.textContent === label);
}

function observedStatus(root, label) {
  const card = root.find(item => item.tagName === "article" &&
    item.children.some(child => child.tagName === "strong" && child.textContent === label));
  assert.ok(card, `Status card for ${label}`);
  return card.children.find(child => child.tagName === "span").textContent;
}

test("dashboard preserves selected applications and storage when browsing another deployment", async () => fakeDom(async root => {
  const configured = [];
  const dashboard = createCentralDashboard({
    root,
    api: {
      getDockerStatus: () => assert.fail("Browsing available deployments must not query Docker"),
      getManagedBackendStatus: async () => ({ backends: [] }),
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getStorageMode: async () => ({ mode: "independent" }),
      getPortableStatus: async () => ({ supported: true, hosts: [] })
    },
    onConfigure: route => configured.push(route),
    locationInfo: () => ({ port: "3400" })
  });
  assert.equal(dashboard.selection().environment, "native");
  assert.ok(choose(root, "Web"));
  assert.ok(choose(root, "Python"));
  assert.ok(choose(root, "Isolated storage"));
  assert.ok(choose(root, "Docker"));
  assert.ok(button(root, "Combination not configured")?.disabled);
  assert.ok(choose(root, "Portable"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button(root, "Portable package not available").disabled, true);
  assert.ok(choose(root, "Native"));
  assert.deepEqual(dashboard.selection(), { environment: "native", host: "web", backend: "python", storage: "independent" });
  assert.deepEqual(configured, []);
  button(root, "Configure & launch application").listeners.click();
  assert.deepEqual(configured, [{ host: "web", backend: "python" }]);
}));

test("portable dashboard launches only discovered Windows packages with the selected backend", async () => fakeDom(async root => {
  const calls = [];
  let unoState = "available";
  createCentralDashboard({
    root,
    api: {
      getManagedBackendStatus: async () => ({ backends: [{ key: "spring", state: "running" }] }),
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getStorageMode: async () => ({ mode: "shared" }),
      getPortableStatus: async () => ({ supported: true, hosts: [
        { key: "maui", state: "missing" }, { key: "uno", state: unoState }
      ] }),
      launchPortableHost: async (host, backend) => {
        calls.push({ host, backend });
        unoState = "running";
        return { status: "running" };
      }
    },
    locationInfo: () => ({ port: "3400" })
  });
  choose(root, "Portable");
  choose(root, "MAUI Windows");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(observedStatus(root, "MAUI Windows"), "Package missing");
  assert.equal(button(root, "Launch MAUI Windows").disabled, true);
  choose(root, "Uno Desktop");
  choose(root, "Python");
  choose(root, "Isolated storage");
  assert.equal(button(root, "Launch Uno Desktop").disabled, true);
  assert.ok(button(root, "Configure storage"));
  choose(root, "Shared SQLite");
  assert.equal(button(root, "Launch Uno Desktop").disabled, false);
  await button(root, "Launch Uno Desktop").listeners.click();
  assert.deepEqual(calls, [{ host: "uno", backend: "python" }]);
  assert.equal(observedStatus(root, "Uno Desktop"), "Process running");
  assert.equal(button(root, "Launch Uno Desktop").disabled, true);
}));

test("Docker-hosted Central Admin directs status checks to native Central Admin", async () => fakeDom(async root => {
  let dockerChecks = 0;
  const dashboard = createCentralDashboard({
    root,
    api: { getDockerStatus: async () => { dockerChecks++; return { available: true, services: [] }; } },
    locationInfo: () => ({ port: "13400" })
  });
  assert.equal(dashboard.selection().environment, "docker");
  await dashboard.refresh();
  assert.equal(dockerChecks, 0);
  assert.equal(observedStatus(root, "Node.js"), "Not checked");
  assert.equal(link(root, "Open native Central Admin")?.href, "http://127.0.0.1:3400/");
}));

test("Docker application links open the selected Web backend or the Uno WASM published port", async () => fakeDom(async root => {
  const dashboard = createCentralDashboard({
    root,
    api: { getDockerStatus: async () => ({
      available: true,
      services: ["node", "spring", "uno-wasm"].map(key => ({ key, state: "running" }))
    }) },
    locationInfo: () => ({ port: "3400" })
  });
  choose(root, "Docker");
  choose(root, "Spring Boot");
  choose(root, "Web");
  await dashboard.refresh();
  assert.equal(link(root, "Open application")?.href, "http://127.0.0.1:13400/web/?backend=spring");
  choose(root, "Uno WASM");
  assert.equal(link(root, "Open application")?.href, "http://127.0.0.1:16083/");
}));

test("switching environments ignores late status and an unavailable Docker check clears previously observed containers", async () => fakeDom(async root => {
  let completeInitialDocker;
  let completeCurrentDocker;
  const initialDocker = new Promise(resolve => { completeInitialDocker = resolve; });
  const currentDocker = new Promise(resolve => { completeCurrentDocker = resolve; });
  const runningDocker = {
    available: true,
    services: ["node", "electron", "spring"].map(key => ({ key, state: "running" }))
  };
  let getStatus = () => initialDocker;
  const dashboard = createCentralDashboard({
    root,
    api: {
      getDockerStatus: () => getStatus(),
      getManagedBackendStatus: async () => ({ backends: [{ key: "spring", state: "stopped" }] }),
      getHealth: async () => ({ ok: true, runtime: "node" }),
      getStorageMode: async () => ({ mode: "shared" })
    },
    locationInfo: () => ({ port: "3400" })
  });

  choose(root, "Docker");
  const pending = dashboard.refresh();
  assert.equal(button(root, "Checking…").disabled, true);
  choose(root, "Native");
  await dashboard.refresh();
  assert.equal(observedStatus(root, "Node.js"), "running");
  assert.equal(observedStatus(root, "Spring Boot"), "stopped");
  assert.equal(observedStatus(root, "Electron"), "Process not verified");
  assert.equal(button(root, "Refresh status").disabled, false);

  choose(root, "Docker");
  assert.equal(observedStatus(root, "Node.js"), "Not checked");
  getStatus = () => currentDocker;
  const current = dashboard.refresh();
  completeInitialDocker(runningDocker);
  await pending;
  assert.equal(button(root, "Checking…")?.disabled, true);
  assert.equal(observedStatus(root, "Node.js"), "Not checked");

  completeCurrentDocker({ available: true, services: [{ key: "electron", state: "running" }] });
  await current;
  assert.equal(observedStatus(root, "Electron"), "Container running");
  assert.equal(link(root, "Open application"), null);

  getStatus = async () => runningDocker;
  await dashboard.refresh();
  assert.ok(link(root, "Open application"));

  getStatus = async () => ({ available: false, services: [], message: "Docker status unavailable." });
  await dashboard.refresh();
  assert.equal(observedStatus(root, "Node.js"), "Not checked");
  assert.equal(observedStatus(root, "Electron"), "Not checked");
  assert.equal(link(root, "Open application"), null);
  assert.ok(root.find(item => item.textContent.includes("Docker status unavailable.")));
}));

