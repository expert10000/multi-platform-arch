// First-run guidance for the local Node Central Admin.
// This is an opt-in interface to the existing allowlisted runtime operations,
// not a generic command runner or an installer hosted on a public website.

export const SETUP_TOOLS = Object.freeze([
  {
    key: "python", name: "Python 3.11", optional: true,
    description: "Python backend and document workers.",
    check: "getPythonToolingStatus", install: "setupPythonTooling",
    fields: ["python"], command: "winget install Python.Python.3.11"
  },
  {
    key: "dotnet", name: ".NET SDK 10", optional: true,
    description: "ASP.NET Core and Windows desktop hosts.",
    check: "getDotnetToolingStatus", install: "setupDotnetTooling",
    fields: ["dotnet"], command: "winget install Microsoft.DotNet.SDK.10"
  },
  {
    key: "spring", name: "Java 17 + Maven", optional: true,
    description: "Spring Boot backend (Java and Maven are both required).",
    check: "getSpringSetupStatus", install: "setupSpringBackend",
    fields: ["java", "maven"], command: "winget: Microsoft.OpenJDK.17 + Apache.Maven"
  },
  {
    key: "electron", name: "Electron dependencies", optional: true,
    description: "Desktop host dependencies; install after cloning the repository.",
    check: "getElectronDependenciesStatus", install: "setupElectronDependencies",
    fields: ["electronDependencies"], command: "npm --prefix apps/hosts/electron install"
  },
  {
    key: "maui", name: ".NET MAUI workload", optional: true,
    description: "Optional Windows native host; requires .NET first.",
    check: "getMauiSetupStatus", install: "setupMauiHost",
    fields: [], command: "dotnet workload install maui", prerequisite: "dotnet"
  }
]);

export const RUNTIME_CHOICES = Object.freeze([
  { key: "node", name: "Node backend", runtime: "node", port: 3000 },
  { key: "python", name: "Python", runtime: "python", port: 3100,
    launch: "launchPythonBackend", close: "closePythonBackend", prerequisite: "python" },
  { key: "spring", name: "Spring Boot", runtime: "spring-boot", port: 3200,
    launch: "launchSpringBackend", close: "closeSpringBackend", prerequisite: "spring" },
  { key: "aspnet", name: "ASP.NET Core", runtime: "aspnet-core", port: 3300,
    launch: "launchAspNetCoreBackend", close: "closeAspNetCoreBackend", prerequisite: "dotnet" },
  { key: "electron", name: "Electron host", launch: "launchElectronHost", prerequisite: "electron" },
  { key: "maui", name: ".NET MAUI host", launch: "launchMauiHost", prerequisite: "maui" }
]);

const PHASES = [
  ["1", "Start", "Confirm the local Node runtime"],
  ["2", "Tools", "Check or install optional prerequisites"],
  ["3", "Storage", "Choose independent or shared SQLite mode"],
  ["4", "Launch", "Start the backend processes from Central Admin"],
  ["5", "Verify", "Check health and inspect the Document Flow"]
];

export function evaluateTool(tool, status) {
  if (!status) return "unknown";
  if (["starting", "running"].includes(status.status)) return "installing";
  if (status.status === "failed") return "failed";
  if (tool.fields.length === 0) {
    // The existing MAUI runner reports process outcome, not a current
    // dotnet workload inventory: don't claim it was found on a fresh machine.
    return status.status === "completed" && status.exitCode === 0 ? "completed" : "unknown";
  }
  if (tool.fields.every((field) => status[field] === "installed")) return "ready";
  if (tool.fields.some((field) => status[field] === "missing")) return "missing";
  return "unknown";
}

export function runtimeReadiness(runtime, toolStates) {
  if (!runtime.launch) return true;
  if (!runtime.prerequisite) return true;
  const tool = SETUP_TOOLS.find((candidate) => candidate.key === runtime.prerequisite);
  if (!tool) return false;
  const result = evaluateTool(tool, toolStates[tool.key]);
  return result === "ready" || result === "completed";
}

/**
 * Runtime health is distinct from prerequisite installation readiness.
 * Only GET /runtime/backends/status (backed by each local health check) may
 * claim a server is running. Missing status information must not become STOPPED.
 */
export function runtimeDisplayState(runtime, observed, { nodeHealthy = false, toolsReady = false } = {}) {
  if (runtime.key === "node") {
    return {
      state: nodeHealthy ? "running" : "stopped",
      detail: nodeHealthy ? "Central Admin is responding on port 3000." : "Central Admin not responding.",
      canLaunch: false, canStop: false
    };
  }
  if (!runtime.runtime) {
    return {
      state: toolsReady ? "unverified" : "missing",
      detail: toolsReady
        ? "Prerequisites ready; desktop window state is not monitored."
        : "Install its optional prerequisites in step 2.",
      canLaunch: nodeHealthy && toolsReady, canStop: false
    };
  }
  if (!observed || !["running", "starting", "stopped"].includes(observed.state)) {
    return {
      state: "unknown",
      detail: "Backend health unavailable. Refresh status before launching.",
      canLaunch: false, canStop: false
    };
  }
  if (observed.state === "running") {
    return {
      state: "running",
      detail: observed.managed
        ? "Healthy on port " + runtime.port + " · managed by Central Admin"
        : "Healthy on port " + runtime.port + " · started externally; stop in its terminal",
      canLaunch: false, canStop: observed.canStop === true
    };
  }
  if (observed.state === "starting") {
    return {
      state: "starting",
      detail: "Process launched, waiting for health on port " + runtime.port,
      canLaunch: false, canStop: observed.canStop === true
    };
  }
  return {
    state: "stopped",
    detail: toolsReady
      ? "Not running on port " + runtime.port + " · prerequisites ready"
      : "Not running on port " + runtime.port + " · prerequisites missing",
    canLaunch: nodeHealthy && toolsReady, canStop: false
  };
}

function nodeElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function actionButton(text, handler, { disabled = false, secondary = false } = {}) {
  const el = nodeElement("button", secondary ? "wizard-button secondary" : "wizard-button", text);
  el.type = "button";
  el.disabled = disabled;
  el.addEventListener("click", handler);
  return el;
}

function statusBadge(status) {
  return nodeElement("span", `wizard-state ${status}`, status);
}

function detailsForTool(tool, result) {
  const lines = [];
  for (const key of tool.fields) {
    lines.push(`${key}: ${result?.[key] ?? "unknown"}`);
  }
  if (result?.status) lines.push(`installer: ${result.status}`);
  if (result?.exitCode !== undefined && result?.exitCode !== null) {
    lines.push(`exit: ${result.exitCode}`);
  }
  return lines.join(" · ") || "No explicit installed-workload check available";
}

function isWindowsClient() {
  const platform = navigator.userAgentData?.platform || navigator.platform || "";
  return /win/i.test(platform);
}

export function createSetupWizard({ root, api, createApi, onOpenFlow = () => {} }) {
  if (!root) throw new Error("First-run wizard root element is missing.");
  let phase = 0;
  let busy = false;
  let nodeHealth = null;
  let storage = null;
  let statuses = {};
  let backendStatuses = new Map();
  let backendStatusError = "";
  let lastAction = "No installation or launch has been requested.";
  let verification = null;
  let lastError = "";
  let refreshRequest = null;

  function update({ error = "" } = {}) {
    lastError = error;
    render();
  }

  async function readStatus() {
    const [health, values, activeStorage, backends] = await Promise.all([
      api.getHealth().catch(() => null),
      Promise.all(SETUP_TOOLS.map((tool) => api[tool.check]().catch(() => null))),
      api.getStorageMode ? api.getStorageMode().catch(() => null) : Promise.resolve(null),
      api.getManagedBackendStatus
        ? api.getManagedBackendStatus().catch((error) => ({ error: String(error?.message ?? error) }))
        : Promise.resolve({ error: "Backend status endpoint is unavailable." })
    ]);
    nodeHealth = health;
    storage = activeStorage;
    statuses = Object.fromEntries(SETUP_TOOLS.map((tool, i) => [tool.key, values[i]]));
    if (Array.isArray(backends?.backends)) {
      backendStatuses = new Map(backends.backends.map((item) => [item.key, item]));
      backendStatusError = "";
    } else {
      backendStatuses = new Map(); // Do not mistake a failed health check for STOPPED.
      backendStatusError = backends?.error || "No backend health information returned.";
    }
  }

  async function refresh() {
    if (busy) return;
    if (refreshRequest) return refreshRequest;
    refreshRequest = readStatus()
      .then(() => update())
      .catch((error) => update({ error: error.message || "Unable to check prerequisites." }))
      .finally(() => { refreshRequest = null; });
    return refreshRequest;
  }

  const localNode = () => nodeHealth?.ok === true && nodeHealth?.runtime === "node";
  const safeToInstall = () => localNode() && isWindowsClient();

  async function install(tool) {
    if (busy || !safeToInstall()) return;
    if (tool.prerequisite && !runtimeReadiness({ launch: tool.install, prerequisite: tool.prerequisite }, statuses)) {
      update({ error: `Install ${tool.prerequisite} before installing ${tool.name}.` });
      return;
    }
    if (!window.confirm(`Run the allowlisted local installation for ${tool.name}?\n\n${tool.command}\n\nThis can download software and request Windows elevation.`)) return;
    busy = true;
    update();
    try {
      const result = await api[tool.install]();
      statuses[tool.key] = result;
      lastAction = `${tool.name}: ${result.status || "request submitted"}. Review the installer log below.`;
      await readStatus();
      update();
    } catch (error) {
      update({ error: error.message || "Installation request failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function configureStorage(mode) {
    if (busy || !localNode() || !["independent", "shared"].includes(mode)) return;
    if (storage?.mode === mode) return;
    if (!window.confirm(
      "Switch the local Central Admin database to " + mode + "?\n\n" +
      "Existing documents stay in the previous database. Stop all three " +
      "other backends first. Central Admin will restart; this can briefly " +
      "disconnect the browser."
    )) return;
    busy = true;
    update();
    try {
      const result = await api.configureStorageMode({ mode });
      lastAction = result.restarting
        ? "Central Admin is restarting in " + mode + " mode. Click Check again once it is online."
        : "Storage selection unchanged.";
      storage = { ...storage, restarting: !!result.restarting };
    } catch (error) {
      update({ error: error.message || "Storage mode change failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function stop(runtime) {
    const state = runtimeDisplayState(runtime, backendStatuses.get(runtime.key), {
      nodeHealthy: localNode(), toolsReady: runtimeReadiness(runtime, statuses)
    });
    if (busy || !runtime.close || !localNode() || !state.canStop) return;
    if (!window.confirm("Stop the " + runtime.name + " process started by this Central Admin?")) return;
    busy = true;
    update();
    try {
      const result = await api[runtime.close]();
      lastAction = runtime.name + ": " + (result.status || "stop requested") +
        ". Its runtime badge will change to STOPPED only after health is no longer reachable.";
      await readStatus();
      update();
    } catch (error) {
      update({ error: error.message || "Backend stop failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function launch(runtime) {
    const state = runtimeDisplayState(runtime, backendStatuses.get(runtime.key), {
      nodeHealthy: localNode(), toolsReady: runtimeReadiness(runtime, statuses)
    });
    if (busy || !state.canLaunch) return;
    if (!window.confirm(`Launch ${runtime.name} on this computer?\n\nNo installer will be started by this action.`)) return;
    busy = true;
    update();
    try {
      const result = await api[runtime.launch]();
      lastAction = `${runtime.name}: ${result.status || "launch requested"}. Waiting for the health check to confirm RUNNING.`;
      verification = null;
      await readStatus();
      update();
    } catch (error) {
      update({ error: error.message || "Runtime launch failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function verify() {
    if (busy) return;
    busy = true;
    update();
    try {
      const results = await Promise.all(RUNTIME_CHOICES.filter((r) => r.runtime).map(async (runtime) => {
        try {
          const service = runtime.key === "node"
            ? api
            : createApi({ baseUrl: `http://127.0.0.1:${runtime.port}` });
          const health = await service.getHealth();
          return { name: runtime.name, ok: health.ok === true && health.runtime === runtime.runtime, detail: health.runtime || "Unknown runtime" };
        } catch {
          return { name: runtime.name, ok: false, detail: "Not reachable" };
        }
      }));
      let documents = "Not checked";
      try {
        const workspaces = await api.listWorkspaces();
        documents = `Node API returned ${workspaces.length} workspaces`;
      } catch {
        documents = "Node workspace API unavailable";
      }
      verification = { results, documents };
      lastAction = "Health checks completed. Desktop windows require manual confirmation.";
      update();
    } catch (error) {
      update({ error: error.message || "Verification failed." });
    } finally {
      busy = false;
      render();
    }
  }

  function addMessage(target) {
    if (lastError) target.append(nodeElement("p", "wizard-error", lastError));
    target.append(nodeElement("p", "wizard-last-action", lastAction));
  }

  function renderStart(target) {
    target.append(nodeElement("p", "", "The assistant can prepare installation steps, but software is installed only on this computer after you explicitly approve each action. Node.js is the bootstrap prerequisite."));
    const code = nodeElement("pre", "wizard-command",
      "git clone https://github.com/expert10000/multi-platform-arch.git\ncd multi-platform-arch\nnpm install\nnpm run start:admin");
    target.append(code);
    const row = nodeElement("div", "wizard-result");
    row.append(nodeElement("strong", "", "Local Node service"), statusBadge(localNode() ? "ready" : "missing"));
    row.append(nodeElement("span", "", localNode() ? "Node API is responding." : "Open this wizard from the Node Central Admin on 127.0.0.1:3000."));
    target.append(row);
    target.append(actionButton("Check again", () => refresh(), { secondary: true, disabled: busy }));
  }

  function renderTools(target) {
    target.append(nodeElement("p", "", "Only Node.js is required for the core demo. Install other runtimes as needed. No installations run automatically."));
    target.append(actionButton("Refresh prerequisite checks", () => refresh(), { secondary: true, disabled: busy }));
    for (const tool of SETUP_TOOLS) {
      const result = statuses[tool.key];
      const status = evaluateTool(tool, result);
      const card = nodeElement("article", "wizard-tool");
      const heading = nodeElement("div", "wizard-tool-title");
      heading.append(nodeElement("strong", "", tool.name), statusBadge(status));
      card.append(heading, nodeElement("p", "", tool.description));
      card.append(nodeElement("code", "wizard-command-inline", tool.command));
      card.append(nodeElement("p", "wizard-meta", detailsForTool(tool, result)));
      const needParent = tool.prerequisite && !runtimeReadiness({ launch: tool.install, prerequisite: tool.prerequisite }, statuses);
      const installDisabled = busy || !safeToInstall() || !!needParent || status === "ready" || status === "installing";
      card.append(actionButton(status === "failed" ? "Retry installation" : "Install / repair", () => install(tool), { disabled: installDisabled }));
      if (result?.lastOutput || result?.logPath) {
        const log = nodeElement("details", "wizard-log");
        log.append(nodeElement("summary", "", "Installer output"));
        if (result.logPath) log.append(nodeElement("p", "wizard-meta", `Log: ${result.logPath}`));
        if (result.lastOutput) log.append(nodeElement("pre", "", result.lastOutput));
        card.append(log);
      }
      target.append(card);
    }
    if (!isWindowsClient()) {
      target.append(nodeElement("p", "wizard-note", "Automatic installers use PowerShell/winget on Windows. Use the displayed commands and official tooling instructions on other platforms."));
    }
  }

  function renderStorage(target) {
    target.append(nodeElement("p", "",
      "Both storage modes use built-in SQLite. No database server is installed. " +
      "Mode A keeps each backend's data separate; Mode B lets all four use one local SQLite file."));
    const mode = storage?.mode || "unknown";
    const row = nodeElement("div", "wizard-result");
    row.append(nodeElement("strong", "", "Central Admin storage: " + mode),
      statusBadge(storage?.restarting ? "installing" : storage?.managed ? "ready" : "unknown"));
    target.append(row);
    if (storage?.databasePath) {
      target.append(nodeElement("code", "wizard-command-inline", storage.databasePath));
    }
    target.append(nodeElement("p", "wizard-note",
      storage?.managed
        ? "Choose a mode below. Changes are saved and Central Admin restarts. Stop other backends first."
        : "For UI mode switching, launch Central Admin with: npm run start:admin"));
    for (const [choice, label] of [
      ["independent", "Use Mode A — Independent storage"],
      ["shared", "Use Mode B — Shared SQLite"]
    ]) {
      const action = actionButton(label, () => configureStorage(choice), {
        disabled: busy || !localNode() || !storage?.managed || storage?.restarting || choice === mode,
        secondary: choice !== mode
      });
      target.append(action);
    }
    target.append(actionButton("Check active storage mode", () => refresh(), {
      secondary: true, disabled: busy
    }));
  }

  function renderLaunch(target) {
    target.append(nodeElement("p", "",
      "RUNNING / STOPPED / STARTING comes from live backend health checks, not from installed tools. " +
      "Optional desktop hosts have no automatic window-health verification."));
    target.append(actionButton("Refresh runtime status", () => refresh(), {
      disabled: busy, secondary: true
    }));
    if (backendStatusError) {
      target.append(nodeElement("p", "wizard-note",
        "Backend status unavailable: " + backendStatusError));
    }
    for (const runtime of RUNTIME_CHOICES) {
      const ready = runtimeReadiness(runtime, statuses);
      const observed = backendStatuses.get(runtime.key);
      const display = runtimeDisplayState(runtime, observed, {
        nodeHealthy: localNode(), toolsReady: ready
      });
      const card = nodeElement("div", "wizard-result");
      const status = nodeElement("div", "wizard-runtime-status");
      status.append(statusBadge(display.state), nodeElement("span", "wizard-meta", display.detail));
      card.append(nodeElement("strong", "", runtime.name), status);
      if (runtime.launch) {
        card.append(actionButton("Launch", () => launch(runtime), {
          disabled: busy || storage?.restarting || !display.canLaunch
        }));
        if (runtime.close) card.append(actionButton("Stop", () => stop(runtime), {
          disabled: busy || !display.canStop, secondary: true
        }));
      } else {
        card.append(nodeElement("span", "wizard-meta", "Central Admin is this running Node backend."));
      }
      target.append(card);
    }
    target.append(nodeElement("p", "wizard-note",
      "Status refreshes automatically while Local Setup is open. " +
      "Stop is enabled only for processes managed by this Central Admin; externally started backends must be stopped in their own terminals."));
    const link = nodeElement("a", "implementation-link", "Open Web Host");
    link.href = "/web/";
    target.append(link);
  }

  function renderVerify(target) {
    target.append(nodeElement("p", "", "Verify backend health and workspace read access. Desktop window launches and cross-host synchronization should be inspected manually."));
    target.append(actionButton("Run verification", verify, { disabled: busy || !localNode() }));
    if (verification) {
      for (const row of verification.results) {
        const result = nodeElement("div", "wizard-result");
        result.append(nodeElement("strong", "", row.name), statusBadge(row.ok ? "ready" : "missing"));
        result.append(nodeElement("span", "wizard-meta", row.detail));
        target.append(result);
      }
      target.append(nodeElement("p", "wizard-meta", verification.documents));
    }
    target.append(actionButton("Go to Document Flow", onOpenFlow, { secondary: true }));
  }

  function render() {
    root.replaceChildren();
    const header = nodeElement("div", "wizard-heading");
    const copy = nodeElement("div");
    copy.append(nodeElement("p", "eyebrow", "Local installation · Guided walkthrough"));
    copy.append(nodeElement("h3", "", "First-Run Setup Wizard"));
    copy.append(nodeElement("p", "wizard-note", "Runs from the local Node Admin only. It never silently installs or changes software."));
    header.append(copy, statusBadge(localNode() ? "ready" : "unknown"));
    root.append(header);

    const nav = nodeElement("nav", "wizard-steps");
    nav.setAttribute("aria-label", "Setup stages");
    for (const [index, label, description] of PHASES) {
      const n = Number(index) - 1;
      const b = actionButton(`${index}. ${label}`, () => { phase = n; render(); }, { secondary: n !== phase });
      b.setAttribute("aria-current", String(n === phase ? "step" : "false"));
      b.title = description;
      nav.append(b);
    }
    root.append(nav);

    const panel = nodeElement("div", "wizard-panel");
    panel.append(nodeElement("h4", "", PHASES[phase][2]));
    if (phase === 0) renderStart(panel);
    if (phase === 1) renderTools(panel);
    if (phase === 2) renderStorage(panel);
    if (phase === 3) renderLaunch(panel);
    if (phase === 4) renderVerify(panel);
    addMessage(panel);
    const footer = nodeElement("div", "wizard-footer");
    footer.append(actionButton("Back", () => { phase--; render(); }, { secondary: true, disabled: phase === 0 }));
    footer.append(nodeElement("span", "wizard-meta", `Step ${phase + 1} of ${PHASES.length}`));
    footer.append(actionButton("Next", () => { phase++; render(); }, { disabled: phase === PHASES.length - 1 }));
    panel.append(footer);
    root.append(panel);
  }

  render();
  return { refresh, render, currentStep: () => phase };
}
