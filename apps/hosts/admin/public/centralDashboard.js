import { ENVIRONMENTS, HOSTS, BACKENDS, ADMIN_APPS, capability, routeAvailability, dockerServiceState } from "./deploymentCatalog.js";

const paths = {
  web: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z",
  desktop: "M3 4h18v13H3ZM8 21h8M12 17v4",
  grid: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  node: "m12 2 9 5v10l-9 5-9-5V7ZM8 16V8l8 8V8",
  leaf: "M4 20c0-10 5-16 17-17 0 12-6 17-15 15M4 20 17 7",
  dotnet: "M3 5h18v14H3ZM7 9v6M11 15V9l4 6V9M18 9v6",
  code: "m8 6-6 6 6 6M16 6l6 6-6 6M14 3l-4 18",
  storage: "M4 6c0-5 16-5 16 0s-16 5-16 0Zm0 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0",
  layers: "m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"
};

const portableLabels = {
  missing: "Package missing", available: "Package found", starting: "Starting", running: "Process running",
  failed: "Launch failed", unavailable: "Package inaccessible", unsupported: "Windows x64 required"
};

function el(tag, className = "", text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", paths[name] || paths.layers);
  svg.append(path);
  return svg;
}
function button(text, callback, className = "") {
  const node = el("button", `dashboard-button ${className}`, text);
  node.type = "button";
  node.addEventListener("click", callback);
  return node;
}
function link(text, href) {
  const node = el("a", "dashboard-button secondary", text);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

export function createCentralDashboard({ root, api, onConfigure, onNavigate, locationInfo = () => window.location }) {
  let environment = "native", host = "electron", backend = "spring", storage = "shared";
  let native = null, docker = null, actualStorage = null, checkedAt = null, problem = "", checking = false;
  let generation = 0;
  let portable = null, launching = false, portableMessage = "";
  const sessionEnvironment = locationInfo().port === "13400" ? "docker" : "native";
  environment = sessionEnvironment;

  function choose(kind, value) {
    if (kind === "environment") {
      environment = value;
      generation++;
      checking = false;
      problem = "";
      checkedAt = null;
      native = null;
      docker = null;
      portable = null;
      actualStorage = null;
    } else if (kind === "host") host = value;
    else if (kind === "backend") backend = value;
    else storage = value;
    render();
    if (kind === "environment" && value === "portable") void refresh();
  }

  function portableHost(key) {
    return portable?.hosts?.find(item => item.key === key);
  }

  async function launchPortable() {
    if (launching || environment !== "portable") return;
    const launchHost = host;
    const launchBackend = backend;
    const launchName = HOSTS.find(item => item.key === launchHost).name;
    launching = true;
    portableMessage = `Starting ${launchName}…`;
    render();
    try {
      const result = await api.launchPortableHost(launchHost, launchBackend);
      portableMessage = result?.detail || `${launchName} started. Check the app window for backend connectivity.`;
    } catch (error) {
      portableMessage = error.message || `${launchName} could not start.`;
    } finally {
      launching = false;
      if (environment === "portable") {
        render();
        await refresh();
      }
    }
  }

  function options(title, items, selected, kind) {
    const section = el("section", "dashboard-step");
    section.append(el("h3", "", title));
    const grid = el("div", `dashboard-options dashboard-options-${kind}`);
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", title);
    for (const item of items) {
      const current = capability(item, environment);
      const controlId = `dashboard-${kind}-${item.key}`;
      const card = button("", () => {
        choose(kind, item.key);
        root.querySelector?.(`#${controlId}`)?.focus({ preventScroll: true });
      }, "dashboard-choice");
      card.id = controlId;
      card.setAttribute("aria-pressed", String(item.key === selected));
      if (item.icon) card.append(icon(item.icon));
      card.append(el("strong", "", item.name), el("small", "", kind === "environment" ? item.note : current.label));
      card.title = kind === "environment" ? item.note : current.detail;
      grid.append(card);
    }
    section.append(grid);
    return section;
  }

  function stateFor(item, isHost) {
    if (!capability(item, environment).supported) return capability(item, environment).label;
    if (environment === "docker") {
      return dockerServiceState(item.key === "web" ? { key: "node" } : item, docker);
    }
    if (environment === "portable" && isHost) return portableLabels[portableHost(item.key)?.state] || (portable?.supported === false ? "Windows x64 required" : "Not checked");
    if (isHost) return item.key === "web" && sessionEnvironment === "native" ? "Served by Central Admin" : "Process not verified";
    return native?.find(value => value.key === item.key)?.state || "Not checked";
  }

  function statusPanel(title, items, isHost = false) {
    const panel = el("section", "panel dashboard-status-panel");
    panel.append(el("h2", "", title));
    const grid = el("div", `dashboard-status-grid ${isHost ? "hosts" : ""}`);
    for (const item of items) {
      const card = el("article", "dashboard-status-card");
      const status = stateFor(item, isHost);
      const badge = el("span", "dashboard-badge", status);
      if (["running", "Container running", "Process running"].includes(status)) badge.className += " observed";
      card.append(icon(item.icon), el("strong", "", item.name), badge);
      const port = environment === "docker" ? (item.dockerPort || item.port && isHost && item.docker && item.port) : !isHost ? item.port : null;
      if (port) card.append(el("small", "", `Port ${port}`));
      const detail = capability(item, environment);
      card.append(el("small", "", detail.detail));
      if (environment === "portable" && isHost) {
        const statusDetail = portableHost(item.key)?.detail;
        if (statusDetail) card.append(el("small", "", statusDetail));
      }
      if (environment === "docker" && detail.supported) {
        const service = docker?.services?.find(value => value.key === (item.service || (item.key === "web" ? "node" : item.key)));
        if (service?.status) card.append(el("small", "", service.status));
        if (service?.ports) card.append(el("small", "dashboard-port-map", service.ports));
        if (service?.state === "running") {
          const target = item.key === "web" || !isHost ? `http://127.0.0.1:${item.dockerPort || 13400}/${isHost ? "web/?backend=node" : "health"}` : `http://127.0.0.1:${item.port}/${item.key === "uno-wasm" ? "" : "vnc.html"}`;
          card.append(link(isHost ? "Open" : "View health", target));
        }
      }
      grid.append(card);
    }
    panel.append(grid);
    return panel;
  }

  function render() {
    const active = document.activeElement;
    const focusedId = active?.id && root.contains?.(active) ? active.id : null;
    root.replaceChildren();
    const intro = el("div", "dashboard-heading");
    const title = el("div");
    title.append(el("p", "eyebrow", "Shared Platform Explorer"), el("h2", "", "One platform. Every application."));
    intro.append(title, button(checking ? "Checking…" : "Refresh status", refresh, "secondary"));
    intro.lastChild.disabled = checking || launching && environment === "portable";
    root.append(intro);
    const layout = el("div", "dashboard-layout");
    const config = el("section", "panel dashboard-configuration");
    config.append(options("01 / Deployment environment", ENVIRONMENTS, environment, "environment"),
      options("02 / Application host", HOSTS, host, "host"));
    const contract = el("div", "dashboard-contract");
    contract.append(icon("layers"), el("strong", "", "Shared OpenAPI contract · HTTP / JSON"));
    config.append(contract, options("03 / Backend runtime", BACKENDS, backend, "backend"),
      options("04 / Storage", [{ key: "shared", name: "Shared SQLite", icon: "storage", storage: true, native: "Same-machine shared database", docker: "Shared metadata volume" },
        { key: "independent", name: "Isolated storage", icon: "storage", storage: true, native: "Runtime-specific stores" }], storage, "storage"));
    const route = routeAvailability({ environment, host, backend, storage });
    const selected = el("div", "dashboard-selected");
    selected.append(el("small", "", "Selected configuration"), el("strong", "", `${ENVIRONMENTS.find(item => item.key === environment).name} → ${HOSTS.find(item => item.key === host).name} → ${BACKENDS.find(item => item.key === backend).name} → ${storage === "shared" ? "Shared SQLite" : "Isolated storage"}`), el("p", "", route.reason));
    if (environment !== "docker" && actualStorage) selected.append(el("small", "", `Active admin storage: ${actualStorage.mode}. Selection does not change the running database.`));
    if (environment === "portable" && route.supported) {
      const current = portableHost(host);
      const launcherName = HOSTS.find(item => item.key === host).name;
      if (current?.detail) selected.append(el("small", "", current.detail));
      const storageMismatch = actualStorage?.mode && actualStorage.mode !== storage;
      const start = button(launching ? "Starting application…" : `Launch ${launcherName}`, launchPortable);
      start.id = "dashboard-launch-portable";
      start.disabled = checking || launching || !portable?.supported || !["available", "failed"].includes(current?.state) || Boolean(storageMismatch);
      selected.append(start);
      if (storageMismatch) selected.append(button("Configure storage", () => onNavigate("setup"), "secondary"));
      if (current?.state === "missing") {
        const commands = el("details", "dashboard-commands");
        commands.append(el("summary", "", "Install portable packages in this checkout"), el("pre", "", "powershell -NoProfile -File scripts/setup-portable-windows.ps1 -SetupOnly"));
        selected.append(commands);
      }
    } else if (environment === "native" && route.supported) {
      const setupHost = ["web", "electron", "maui"].includes(host);
      selected.append(button(setupHost ? "Configure & launch application" : "Open desktop launch controls", () => {
        if (sessionEnvironment !== "native") return;
        if (!setupHost) onNavigate("runtime");
        else if (actualStorage?.mode && actualStorage.mode !== storage) onNavigate("setup");
        else onConfigure({ host, backend });
      }));
      selected.lastChild.disabled = sessionEnvironment !== "native";
      if (host === "web" && sessionEnvironment === "native") selected.append(link("Open Web workspace", `/web/?backend=${backend}`));
    } else if (environment === "docker" && route.supported) {
      const serviceKey = host === "web" ? "node" : HOSTS.find(item => item.key === host).service || host;
      const running = docker?.services?.some(item => item.key === serviceKey && item.state === "running") && docker?.services?.some(item => item.key === backend && item.state === "running");
      const hostItem = HOSTS.find(item => item.key === host);
      if (running) selected.append(link("Open application", host === "web" ? `http://127.0.0.1:13400/web/?backend=${backend}` : `http://127.0.0.1:${hostItem.port}/${host === "uno-wasm" ? "" : "vnc.html"}`));
      const commands = el("details", "dashboard-commands");
      commands.append(el("summary", "", "Compose launch command"));
      const base = "docker compose -f deploy/docker/compose.yaml";
      const desktop = host === "web" ? "" : ` -f deploy/docker/desktop.compose.yaml --profile ${serviceKey}`;
      const checkout = docker?.project === "paper5-shared-platform-checkout" ? " -f deploy/docker/checkout.compose.yaml" : "";
      commands.append(el("pre", "", `${base}${desktop}${checkout} up --build -d`));
      selected.append(commands);
    } else {
      const unavailable = button(environment === "portable" ? "Portable package not available" : "Combination not configured", () => {});
      unavailable.disabled = true;
      selected.append(unavailable);
    }
    config.append(selected);
    const right = el("div", "dashboard-right");
    right.append(statusPanel("Backend runtime status", BACKENDS), statusPanel("Application hosts", HOSTS, true));
    const evidence = el("section", "panel dashboard-evidence");
    evidence.setAttribute("role", "status");
    const checkedDetail = environment === "docker" ? "Container state does not verify a desktop window or document workflow." :
      environment === "portable" ? "Package and process checks are shown. Verify backend connectivity in the app window." :
        "HTTP runtime status does not verify desktop windows or document workflows.";
    evidence.append(el("h2", "", "Status & evidence"), el("p", "", problem || (checkedAt ? `Checked ${new Date(checkedAt).toLocaleTimeString()}. ${checkedDetail}` : "Status has not been checked for this deployment. Use Refresh status.")));
    if (sessionEnvironment === "docker") evidence.append(link("Open native Central Admin", "http://127.0.0.1:3400/"));
    if (environment === "portable" && portableMessage) evidence.append(el("p", "", portableMessage));
    right.append(evidence);
    layout.append(config, right);
    root.append(layout);
    const lower = el("div", "dashboard-lower");
    for (const [name, text, target] of [["Setup & runtimes", "Install tools, configure storage and manage native processes.", "setup"], ["Architecture Explorer", "Explore the shared contract, services, repositories and host implementations.", "platform"], ["Runtime Experiment Lab", "Compare native backend API behavior and inspect workflow evidence. Docker qualification uses the Compose experiment scripts.", "experiment"]]) {
      const card = el("section", "panel dashboard-shortcut");
      card.append(el("h2", "", name), el("p", "", text), button("Open", () => onNavigate(target), "secondary"));
      lower.append(card);
    }
    root.append(lower);
    const apps = el("section", "panel dashboard-apps");
    apps.append(el("h2", "", "Runtime & worker applications"), el("p", "", "Admin interfaces served by this Central Admin. Runtime pages target native ports, except Node (same origin) and Spring (Compose port when opened on 13400). Worker pages target native services. Opening a page does not start or verify its runtime."));
    const links = el("div", "dashboard-app-links");
    for (const [name, href] of ADMIN_APPS) links.append(link(name, href));
    links.append(link("Web workspace", "/web/"));
    apps.append(links);
    root.append(apps);
    if (focusedId) root.querySelector(`#${focusedId}`)?.focus({ preventScroll: true });
  }

  async function refresh() {
    if (checking || launching && environment === "portable") return;
    const currentGeneration = ++generation;
    const selectedEnvironment = environment;
    checking = true;
    problem = "";
    render();
    try {
      if (selectedEnvironment === "docker") {
        if (sessionEnvironment === "docker") throw new Error("Docker discovery runs from native Central Admin on port 3400. The Docker-hosted admin cannot inspect the Docker engine.");
        const result = await (api.getLegacyDockerStatus ? api.getLegacyDockerStatus() : api.getDockerStatus());
        if (currentGeneration !== generation) return;
        docker = result;
        problem = result.available ? "" : `${result.message || "Docker status unavailable."} Use native Central Admin on localhost:3400 for Docker discovery.`;
      } else {
        if (sessionEnvironment !== "native") throw new Error("Native processes cannot be observed from the Docker admin. Open Central Admin on port 3400.");
        const checks = [() => api.getManagedBackendStatus(), () => api.getHealth(), () => api.getStorageMode()];
        if (selectedEnvironment === "portable") checks.push(() => api.getPortableStatus());
        const results = await Promise.allSettled(checks.map(check => Promise.resolve().then(check)));
        if (currentGeneration !== generation) return;
        native = results[0].status === "fulfilled" ? results[0].value.backends : [];
        if (results[1].status === "fulfilled" && results[1].value.ok === true && results[1].value.runtime === "node") native = [...native, { key: "node", state: "running" }];
        actualStorage = results[2].status === "fulfilled" ? results[2].value : null;
        portable = results[3]?.status === "fulfilled" ? results[3].value : null;
        if (results[3]?.status === "rejected") problem = "Portable package status is unavailable.";
        else if (results.some(result => result.status === "rejected")) problem = "Some runtime status checks failed.";
      }
      checkedAt = new Date().toISOString();
    } catch (error) {
      if (currentGeneration !== generation) return;
      native = null;
      docker = null;
      portable = null;
      problem = error.message || "Status unavailable";
    } finally {
      if (currentGeneration === generation) { checking = false; render(); }
    }
  }
  render();
  return {
    refresh, choose,
    selection: () => ({ environment, host, backend, storage }),
    setRoute: (route) => {
      if (environment !== "native") return;
      if (HOSTS.some(item => item.key === route.host)) host = route.host;
      if (BACKENDS.some(item => item.key === route.backend)) backend = route.backend;
      render();
    }
  };
}

