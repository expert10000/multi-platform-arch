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
  { key: "node", name: "Node backend", runtime: "node", port: 3400 },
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
  ["3", "Data", "Confirm the shared document database"],
  ["4", "Launch", "Start the backend processes from Central Admin"],
  ["5", "Verify", "Verify connection and inspect the Document Flow"]
];

export function evaluateTool(tool, status) {
  if (!status) return "unknown";
  if (["starting", "running"].includes(status.status)) return "installing";
  if (tool.key === "electron" && status.qualification) {
    return status.qualification.state === "ready" ? "ready" : status.qualification.state === "source-missing" ? "source-missing" : status.qualification.state === "missing" ? "missing" : "failed";
  }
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
  if (result?.qualification) {
    lines.push(...result.qualification.steps.map(step => `${step.name}: ${step.ok ? "PASS" : "FAIL"} (${step.detail})`));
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

export function createSetupWizard({
  root, api, createApi, onOpenFlow = () => {}, onOpenInstallers = () => {},
  onRunBackendDemo = () => {}, onCompareBackends = () => {}
}) {
  if (!root) throw new Error("First-run wizard root element is missing.");
  let selectedBackend = "node";
  let selectedHost = "web";
  let launchedHostRoute = null;
  let confirmedHostRoute = null;
  let electronProcess = null;
  let mauiProcess = null;
  let focusedTool = null;
  let advancedOpen = false;
  let compactTab = "setup";
  let outputPaused = false;
  let compact = false;
  let phase = 0;
  let busy = false;
  let nodeHealth = null;
  let storage = null;
  let statuses = {};
  let lastAction = "No installation or launch has been requested.";
  const activity = [];
  function logAction(kind, message, detail = "") {
    activity.unshift({ at: new Date().toLocaleTimeString(), kind, message, detail });
    if (activity.length > 30) activity.length = 30;
  }
  logAction("info", "Setup opened", "Select host and backend.");
  let verification = null;
  let lastError = "";
  let refreshRequest = null;
  let backendStates = new Map();
  let backendStatusChecked = false;
  const pause = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds));

  function update({ error = "" } = {}) {
    lastError = error;
    render();
  }

  async function readStatus() {
    const [health, ...values] = await Promise.all([
      api.getHealth().catch(() => null),
      ...SETUP_TOOLS.map((tool) => api[tool.check]().catch(() => null))
    ]);
    nodeHealth = health;
    storage = api.getStorageMode
      ? await api.getStorageMode().catch(() => null)
      : null;
    electronProcess = api.getElectronHostStatus ? await api.getElectronHostStatus().catch(()=>null) : null;
    mauiProcess = api.getMauiHostStatus ? await api.getMauiHostStatus().catch(()=>null) : null;
    if (launchedHostRoute?.host === "electron" && electronProcess?.state !== "running") {
      launchedHostRoute=null; confirmedHostRoute=null;
    }
    if (launchedHostRoute?.host === "maui" && mauiProcess?.state !== "running") { launchedHostRoute=null; confirmedHostRoute=null; }
    const previousStatuses = statuses;
    statuses = Object.fromEntries(SETUP_TOOLS.map((tool, i) => [tool.key, values[i]]));
    for (const tool of SETUP_TOOLS) {
      const current = statuses[tool.key];
      const previous = previousStatuses[tool.key];
      if (!current) continue;
      // Record real installer transitions; never claim completion from a launch request.
      if (compact && !outputPaused && tool.key === focusedTool && current.status !== previous?.status) {
        if (["starting","running","failed"].includes(current.status)) compactTab="output";
        if (current.status==="completed" && evaluateTool(tool,current)==="ready") compactTab="setup";
      }
      if (previous && current.status !== previous.status &&
          ["starting", "running", "completed", "failed"].includes(current.status)) {
        logAction(current.status === "failed" ? "error" :
          current.status === "completed" ? "success" : "running",
          tool.name + ": " + current.status,
          "Exit: " + (current.exitCode ?? "pending") +
            (current.logPath ? " · " + current.logPath : ""));
      }
    }
    if (typeof api.getManagedBackendStatus === "function") {
      try {
        const response = await api.getManagedBackendStatus();
        if (!Array.isArray(response?.backends)) throw new Error("Missing backend status list");
        backendStates = new Map(response.backends.map(item => [item.key, item]));
        backendStatusChecked = true;
      } catch {
        backendStates.clear();
        backendStatusChecked = false;
      }
    }
  }

  async function refresh() {
    if (busy || (compact && outputPaused)) return;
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
    const recoveringSource = tool.key === "electron" && statuses[tool.key]?.qualification?.state === "source-missing";
    const sourceNotice = tool.key === "electron" ? "\n\nIf required, missing tracked Electron files will be restored from local Git HEAD. Existing source files are not overwritten by source recovery." : "";
    if (!window.confirm(`Run the allowlisted local installation for ${tool.name}?\n\n${tool.command}\n\nThis can download software and request Windows elevation.${sourceNotice}`)) {
      lastAction = tool.name + ": installation was not approved; no changes were made.";
      logAction("warning", "Installation declined", tool.name);
      render();
      return;
    }
    busy = true;
    update();
    try {
      focusedTool = tool.key;
      if (compact) { compactTab="output"; outputPaused=false; }
      logAction("running", (recoveringSource ? "Restoring & repairing " : "Installing ") + tool.name, tool.command);
      const result = await api[tool.install]();
      statuses[tool.key] = result;
      logAction("info", "Installer request returned", tool.name + ": " + (result.status || "requested"));
      lastAction = `${tool.name}: ${result.status || "request submitted"}. Review the installer log below.`;
      await readStatus();
      update();
    } catch (error) {
      logAction("error", "Installation failed", String(error.message || error));
      update({ error: error.message || "Installation request failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function stop(runtime) {
    if (busy || !runtime.close || !localNode()) return;
    if (!window.confirm("Stop the " + runtime.name + " process started by this Central Admin?")) return;
    busy = true;
    update();
    try {
      const result = await api[runtime.close]();
      lastAction = runtime.name + ": " + (result.status || "stop requested") +
        ". Verify it has stopped before changing the database mode.";
      update();
    } catch (error) {
      update({ error: error.message || "Backend stop failed." });
    } finally {
      busy = false;
      render();
    }
  }

  async function waitForBackend(runtime) {
    // POST /open indicates a process was requested, not that its HTTP API is ready.
    // The local backend-status endpoint checks the actual runtime identity.
    if (!runtime.runtime || runtime.key === "node" ||
        typeof api.getManagedBackendStatus !== "function") return null;
    const attempts = runtime.key === "spring" ? 60 : 30;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const response = await api.getManagedBackendStatus();
        const observed = response?.backends?.find(item => item.key === runtime.key);
        if (observed) {
          backendStatusChecked = true;
          backendStates.set(runtime.key, observed);
          if (observed.state === "running") return true;
          if (attempt > 2 && observed.state === "stopped" && !observed.managed) return false;
        }
      } catch {
        // Temporary API or health-check failure during startup.
      }
      await pause(500);
    }
    return false;
  }

  async function launch(runtime) {
    if (busy || !localNode() || !runtimeReadiness(runtime, statuses)) return;
    if (!window.confirm(`Launch ${runtime.name} on this computer?\n\nNo installer will be started by this action.`)) {
      lastAction = runtime.name + ": launch was cancelled; no process started by this action.";
      logAction("warning", "Launch declined", runtime.name);
      render();
      return;
    }
    busy = true;
    lastError = "";
    update();
    try {
      logAction("running", "Launch requested", runtime.name + (runtime.runtime ? "" : " → " + selectedBackend));
      const result = await api[runtime.launch](runtime.runtime ? undefined : selectedBackend);
      if (!runtime.runtime && !["starting", "running"].includes(result?.status)) {
        launchedHostRoute = null; confirmedHostRoute = null;
        throw new Error(result?.error || "Host startup was not verified.");
      }
      if (!runtime.runtime && ["starting", "running"].includes(result?.status)) {
        launchedHostRoute = { host: runtime.key, backend: selectedBackend };
        confirmedHostRoute = null;
      }
      verification = null;
      if (runtime.runtime && runtime.key !== "node") {
        lastAction = `${runtime.name}: ${result.status || "requested"}; checking runtime connection on :${runtime.port}…`;
        render();
        const healthy = await waitForBackend(runtime);
        if (healthy === true) {
          logAction("success", "Backend connected", runtime.name + " :" + runtime.port);
          lastAction = `${runtime.name}: RUNNING and connection verified at http://127.0.0.1:${runtime.port}.`;
        } else if (healthy === false) {
          logAction("error", "Backend not responding", runtime.name + " :" + runtime.port);
          lastAction = `${runtime.name}: launch requested, but the backend is not responding on :${runtime.port}.`;
          lastError = "Startup was not verified. Check the port and run the backend manually in PowerShell to see the error output. A launch response is not proof of readiness.";
        } else {
          lastAction = `${runtime.name}: launch requested. Use Verify to check the connection.`;
        }
      } else {
        logAction("info", "Host launch response", runtime.name + " · " + (result.status || "requested"));
        lastAction = `${runtime.name}: ${result.status || "launch requested"}. Desktop window startup must be checked manually.`;
      }
      await readStatus();
      render();
    } catch (error) {
      logAction("error", "Launch failed", String(error.message || error));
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
      lastAction = "Connection checks completed. Desktop windows require manual confirmation.";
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
    row.append(nodeElement("span", "", localNode() ? "Node API is responding." : "Open this wizard from the Node Central Admin on 127.0.0.1:3400."));
    target.append(row);
    target.append(actionButton("Check again", () => refresh(), { secondary: true, disabled: busy }));
  }

  function renderTools(target) {
    target.append(nodeElement("p", "", "Only Node.js is required for the core demo. Install other runtimes as needed. No installations run automatically."));
    target.append(actionButton("View all installers", onOpenInstallers, {
      secondary: true, disabled: busy
    }));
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
      card.append(actionButton(status === "source-missing" ? "Restore & repair installation" : status === "failed" ? "Retry installation" : "Install / repair", () => install(tool), { disabled: installDisabled }));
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
      "Shared data is the standard setup: Node, Spring Boot, ASP.NET Core and Python can all use one local SQLite database. No separate database installation is required."));
    const mode = storage?.mode ?? "unknown";
    const status = nodeElement("div", "wizard-result");
    status.append(
      nodeElement("strong", "",
        mode === "shared" ? "Shared database active" :
        mode === "independent" ? "Isolated test data active" : "Database status not checked"),
      statusBadge(storage?.restarting ? "installing" : mode === "shared" ? "ready" : "unknown")
    );
    target.append(status);
    if (storage?.databasePath) {
      target.append(nodeElement("code", "wizard-command-inline", storage.databasePath));
    }
    target.append(nodeElement("p", "wizard-note",
      mode === "independent"
        ? "Isolated databases do not synchronize. Use the Shared Data Configuration panel below to enable shared storage."
        : "Each backend reads and writes this same local database when launched with the shared configuration. Client views refresh periodically."));
    target.append(nodeElement("p", "wizard-note",
      "Use the Installers & storage tab for advanced database configuration. Stop other backends before switching; existing records are not automatically migrated."));
    target.append(actionButton("Check database status", () => refresh(), {
      secondary: true, disabled: busy
    }));
    target.append(actionButton("Open storage configuration", onOpenInstallers, {
      secondary: true, disabled: busy
    }));
  }

  function renderLaunch(target) {
    target.append(nodeElement("p", "",
      "Optional runtimes use Central Admin's selected SQLite mode. " +
      "Launching and being ready are separate states; only a verified HTTP response confirms a running backend."));
    for (const runtime of RUNTIME_CHOICES) {
      const ready = runtimeReadiness(runtime, statuses);
      const observed = backendStates.get(runtime.key);
      const backend = Boolean(runtime.runtime && runtime.key !== "node");
      const running = backend && observed?.state === "running";
      const starting = backend && observed?.state === "starting";
      const card = nodeElement("div", "wizard-result");
      const badge = runtime.key === "node" && localNode() ? "ready"
        : running ? "ready" : starting ? "installing"
          : ready ? "available" : "missing";
      const caption = runtime.key === "node" && localNode() ? "RUNNING"
        : running ? "RUNNING" : starting ? "STARTING"
          : !ready ? "MISSING" : observed?.state === "stopped" ? "STOPPED" : "AVAILABLE";
      card.append(nodeElement("strong", "", runtime.name),
        nodeElement("span", "wizard-state " + badge, caption));
      if (backend) {
        const detail = observed?.state === "running"
          ? `Connected on :${runtime.port}${observed.managed ? " · managed" : " · external"}`
          : starting ? `Starting on :${runtime.port} (connection pending)`
            : observed?.state === "stopped" ? `Not running on :${runtime.port}`
              : backendStatusChecked ? `Check connection on :${runtime.port}` : "Runtime connection not checked";
        card.append(nodeElement("span", "wizard-meta", detail));
      }
      if (runtime.launch) {
        card.append(actionButton("Launch", () => launch(runtime), {
          disabled: busy || !localNode() || !ready || storage?.restarting || running || starting
        }));
        if (runtime.close) card.append(actionButton("Stop", () => stop(runtime), {
          disabled: busy || !localNode() || (backend && observed?.canStop !== true), secondary: true
        }));
        if (!ready && runtime.prerequisite) {
          const tool = SETUP_TOOLS.find(item => item.key === runtime.prerequisite);
          card.append(nodeElement("span", "wizard-meta",
            tool ? `Requires ${tool.name} — check/install in step 2.` : "Missing required tooling"));
          card.append(actionButton("Open Tools", onOpenInstallers, {
            secondary: true, disabled: busy
          }));
        }
      } else {
        card.append(nodeElement("span", "wizard-meta", "Already serving this admin interface"));
      }
      target.append(card);
    }
    target.append(actionButton("Refresh runtime status", () => refresh(), {
      secondary: true, disabled: busy
    }));
    target.append(nodeElement("p", "wizard-note",
      "Spring Boot, ASP.NET Core and Python can be launched here. Only managed processes can be stopped here; externally started processes must be stopped in their own terminal."));
    const link = nodeElement("a", "implementation-link", "Open Web Host");
    link.href = "/web/";
    target.append(link);
  }

  function renderVerify(target) {
    target.append(nodeElement("p", "", "Verify backend connection and workspace read access. Desktop window launches and cross-host synchronization should be inspected manually."));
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

  async function continueSelectedRoute() {
    if (busy || !localNode() || storage?.restarting) {
      lastAction = "Cannot continue: Central Admin must be connected and storage must not be restarting.";
      render();
      return;
    }
    const backend = RUNTIME_CHOICES.find(item => item.key === selectedBackend);
    const host = selectedHost === "web" ? null :
      RUNTIME_CHOICES.find(item => item.key === selectedHost);
    // An observed connected backend is already usable, even if the Admin process
    // has an outdated PATH and cannot detect a tool installed in a new terminal.
    const backendRunning = backend.key === "node" ? localNode() :
      backendStatusChecked && backendStates.get(backend.key)?.state === "running";
    // Each install is explicitly confirmed and may still be running after the
    // launcher API returns. Never chain another action until status is observed.
    const prerequisites = [host?.prerequisite === "maui" ? "dotnet" : null,
      host?.prerequisite, backendRunning ? null : backend.prerequisite].filter(Boolean);
    for (const key of new Set(prerequisites)) {
      const tool = SETUP_TOOLS.find(item => item.key === key);
      const status = evaluateTool(tool, statuses[key]);
      if (status === "ready" || status === "completed") continue;
      if (status === "installing") {
        lastAction = tool.name + " installation is still running. Check installer output and refresh.";
        render();
        return;
      }
      lastAction = "Next: approve installation of " + tool.name + ". The installer log will appear below.";
      render();
      await install(tool); // contains per-tool confirmation and log updates
      return;
    }
    const observed = backendStates.get(backend.key);
    const running = backend.key === "node" ? localNode() :
      backendStatusChecked && observed?.state === "running";
    if (!running) {
      if (observed?.state === "starting") {
        lastAction = backend.name + " is starting. Refresh after the connection check succeeds.";
        render();
        return;
      }
      if (backend.launch) {
        lastAction = "Next: confirm launch of " + backend.name + ".";
        render();
        await launch(backend); // separately confirmed
      }
      return;
    }
    if (host && (launchedHostRoute?.host !== selectedHost ||
        launchedHostRoute?.backend !== selectedBackend)) {
      lastAction = "Next: confirm " + host.name + " launch for " + backend.name + ".";
      render();
      await launch(host); // separately confirmed, keeps selected backend
      return;
    }
    if (host && (confirmedHostRoute?.host !== selectedHost ||
        confirmedHostRoute?.backend !== selectedBackend)) {
      lastAction = "Confirm the native host window is open and shows the selected backend.";
      render();
      return;
    }
    lastAction = "Ready: opening the Document Demo for " + selectedBackend + " (" + selectedHost + ").";
    render();
    onRunBackendDemo(selectedBackend, selectedHost); // Demo asks for run confirmation
  }

  function renderQuickStart() {
    const section = nodeElement("section", "wizard-panel guided-journey");
    section.append(nodeElement("p", "eyebrow", "One application · your choice of host and backend"));
    section.append(nodeElement("h3", "", "Set up and run the document demo"));
    section.append(nodeElement("p", "wizard-note",
      "Choose where the application opens and which service processes requests. Installation requires explicit confirmation; missing prerequisites are handled here."));

    function select(labelText, value, options, onChange) {
      const field = nodeElement("label", "guided-field");
      field.append(nodeElement("strong", "", labelText));
      const picker = nodeElement("select", "wizard-backend-select");
      picker.setAttribute("aria-label", labelText);
      for (const option of options) {
        const node = nodeElement("option", "", option.name);
        node.value = option.key;
        node.selected = option.key === value;
        picker.append(node);
      }
      picker.disabled = busy;
      picker.addEventListener("change", () => { onChange(picker.value); render(); });
      field.append(picker);
      return field;
    }

    const hosts = [
      { key: "web", name: "Web browser" },
      { key: "electron", name: "Electron desktop" },
      { key: "maui", name: ".NET MAUI desktop" }
    ];
    const selectors = nodeElement("div", "guided-selectors");
    selectors.append(
      select("1. Application host", selectedHost, hosts, value => { selectedHost = value; launchedHostRoute = null; confirmedHostRoute = null; }),
      select("2. Document backend", selectedBackend,
        RUNTIME_CHOICES.filter(item => item.runtime),
        value => { selectedBackend = value; launchedHostRoute = null; confirmedHostRoute = null; })
    );
    section.append(selectors);

    const backend = RUNTIME_CHOICES.find(item => item.key === selectedBackend);
    const host = selectedHost === "web" ? null :
      RUNTIME_CHOICES.find(item => item.key === selectedHost);
    const observed = backendStates.get(backend.key);
    const backendRunning = backend.key === "node" ? localNode() :
      backendStatusChecked && observed?.state === "running";
    const backendReady = runtimeReadiness(backend, statuses);
    const hostReady = !host || runtimeReadiness(host, statuses);
    const hostLaunchRequested = !host || (launchedHostRoute?.host === selectedHost &&
      launchedHostRoute?.backend === selectedBackend);
    const hostConfirmed = !host || (confirmedHostRoute?.host === selectedHost &&
      confirmedHostRoute?.backend === selectedBackend);
    const backendStatus = backendRunning ? "RUNNING · verified" :
      observed?.state === "starting" ? "STARTING · checking connection" :
      backendReady ? "STOPPED · ready to launch" : "Missing prerequisites";

    const stateCard = nodeElement("div", "wizard-result");
    stateCard.append(nodeElement("strong", "", backend.name + " — " + backendStatus),
      nodeElement("span", "wizard-meta", "HTTP : " + backend.port +
      " · Shared SQLite is the standard local metadata store"));
    section.append(stateCard);

    // Explain the *next* actionable gate without implying installation occurred.
    const next = !localNode() ? {
      title: "Connect Central Admin", detail: "Start the local Node management service first.", action: "Connect"
    } : storage?.restarting ? {
      title: "Storage restart in progress", detail: "Refresh connection checks after the restart completes.", action: "Refresh"
    } : (() => {
      const required = [host?.prerequisite === "maui" ? "dotnet" : null,
        host?.prerequisite, backendRunning ? null : backend.prerequisite].filter(Boolean);
      for (const key of new Set(required)) {
        const tool = SETUP_TOOLS.find(item => item.key === key);
        const state = evaluateTool(tool, statuses[key]);
        if (state === "ready" || state === "completed") continue;
        if (state === "installing") return {
          title: "Installation still running", detail: tool.name + ": inspect output below, then refresh.",
          action: "Refresh"
        };
        if (state === "source-missing") return { title: "Electron source missing", detail: "Restore absent tracked files from local Git HEAD, then install dependencies.", action: "Restore & repair Electron" };
        return { title: "Install " + tool.name,
          detail: "Missing prerequisite; installation requires explicit confirmation.",
          action: "Install " + tool.name };
      }
      if (!backendRunning) return {
        title: observed?.state === "starting" ? "Backend is starting" : "Launch " + backend.name,
        detail: observed?.state === "starting"
          ? "Await a verified connection before proceeding."
          : "Confirm process launch; the management service will check backend readiness.",
        action: observed?.state === "starting" ? "Refresh" : "Launch backend"
      };
      if (host && !hostLaunchRequested) return {
        title: "Launch " + host.name,
        detail: "The native host will target " + backend.name + ". Confirm the launch request.",
        action: "Launch host"
      };
      if (host && !hostConfirmed) return {
        title: "Confirm the native window",
        detail: "Check that " + host.name + " opened and displays " + backend.name +
          ", then press the host confirmation above.",
        action: "Confirm host above"
      };
      return { title: "Ready for Document Demo",
        detail: "Host and backend preparation is complete. Choose Reuse, New, or Temporary in the demo overlay.",
        action: "Open Document Demo" };
    })();
    const guidance = nodeElement("section", "guided-next-panel");
    guidance.setAttribute("role", "status");
    guidance.append(nodeElement("span", "guided-next-eyebrow", "NEXT ACTION"),
      nodeElement("strong", "guided-next-title", next.title),
      nodeElement("p", "wizard-note", next.detail));
    const sequence = nodeElement("div", "guided-route-checklist");
    for (const [name, done] of [
      ["Host tools", hostReady],
      ["Backend connected", backendRunning],
      ["Host opened", hostConfirmed],
      ["Demo ready", backendRunning && hostReady && hostConfirmed && !storage?.restarting]
    ]) {
      const item = nodeElement("span", "guided-route-check " + (done ? "complete" : "pending"),
        (done ? "✓ " : "○ ") + name);
      sequence.append(item);
    }
    guidance.append(sequence);
    section.append(guidance);

    const activityPanel = nodeElement("section", "guided-activity");
    activityPanel.append(nodeElement("h4", "", "Operation log"));
    activityPanel.append(nodeElement("p", "wizard-note",
      "Session actions and responses. Installer output is included when available."));
    const events = nodeElement("ol", "guided-activity-list");
    for (const entry of activity.slice(0, 10)) {
      const item = nodeElement("li", "guided-activity-item " + entry.kind);
      item.append(nodeElement("time", "", entry.at),
        nodeElement("strong", "", entry.message),
        nodeElement("span", "", entry.detail));
      events.append(item);
    }
    activityPanel.append(events);
    const installer = focusedTool && statuses[focusedTool];
    if (installer?.lastOutput) {
      const output = nodeElement("details", "guided-live-installer");
      output.open = ["starting", "running", "failed"].includes(installer.status);
      output.append(nodeElement("summary", "", "Installer output · " +
        focusedTool + " · " + (installer.status || "unknown")));
      output.append(nodeElement("pre", "guided-installer-output", installer.lastOutput));
      if (installer.logPath) output.append(nodeElement("p", "wizard-note", "Full log: " + installer.logPath));
      activityPanel.append(output);
    }
    section.append(activityPanel);

    // Check the selected host first, then the backend. Installation remains opt-in.
    const hostCard = nodeElement("div", "guided-check");
    hostCard.append(nodeElement("strong", "", "3. Prepare application host"));
    if (!host) {
      hostCard.append(nodeElement("p", "wizard-meta", "Web browser · no optional installer required"));
      const link = nodeElement("a", "wizard-button secondary", "Open Web Host");
      link.href = "/web/?backend=" + encodeURIComponent(selectedBackend);
      hostCard.append(link);
    } else {
      const tool = SETUP_TOOLS.find(item => item.key === host.prerequisite);
      const condition = evaluateTool(tool, statuses[tool.key]);
      hostCard.append(nodeElement("p", "wizard-meta", tool.name + ": " + condition));
      if (!hostReady) {
        if (tool.prerequisite) {
          const parent = SETUP_TOOLS.find(item => item.key === tool.prerequisite);
          if (!runtimeReadiness({ launch: tool.install, prerequisite: tool.prerequisite }, statuses)) {
            hostCard.append(nodeElement("p", "wizard-note", "First install " + parent.name + "."));
            hostCard.append(actionButton("Install " + parent.name, () => install(parent), {
              disabled: busy || !safeToInstall()
            }));
          }
        }
        hostCard.append(actionButton("Install " + tool.name, () => install(tool), {
          disabled: busy || !safeToInstall() ||
            (tool.prerequisite && !runtimeReadiness({ launch: tool.install, prerequisite: tool.prerequisite }, statuses))
        }));
      } else {
        hostCard.append(actionButton("Launch " + host.name, () => launch(host), {
          disabled: busy || !localNode(), secondary: true
        }));
      }
      if (hostLaunchRequested && !hostConfirmed) {
        hostCard.append(actionButton("Confirm " + host.name + " opened", () => {
          confirmedHostRoute = { host: selectedHost, backend: selectedBackend };
          logAction("success", "Native host confirmed by user", host.name + " → " + backend.name);
          render();
        }, { disabled: busy, secondary: true }));
      }
      if (hostConfirmed) hostCard.append(nodeElement("p", "wizard-meta",
        "Native host opening confirmed for " + backend.name + "."));
      hostCard.append(nodeElement("p", "wizard-note",
        (hostLaunchRequested ? "Launch requested for " + backend.name + ". " : "") +
        "Confirm the native window reports the selected backend; the document demo validates HTTP operations."));
    }
    section.append(hostCard);

    const backendCard = nodeElement("div", "guided-check");
    backendCard.append(nodeElement("strong", "", "4. Prepare document backend"));
    if (!backendRunning && !backendReady && backend.prerequisite) {
      const tool = SETUP_TOOLS.find(item => item.key === backend.prerequisite);
      backendCard.append(nodeElement("p", "wizard-note", "Required: " + tool.name));
      backendCard.append(actionButton("Install " + tool.name, () => install(tool), {
        disabled: busy || !safeToInstall()
      }));
    } else if (backendRunning) {
      backendCard.append(nodeElement("p", "wizard-meta", "Backend connection verified. Ready to run."));
      if (observed?.canStop) backendCard.append(actionButton("Stop backend", () => stop(backend), {
        disabled: busy, secondary: true
      }));
    } else if (backend.launch) {
      backendCard.append(actionButton("Launch " + backend.name, () => launch(backend), {
        disabled: busy || !localNode() || storage?.restarting ||
          observed?.state === "starting"
      }));
    } else {
      backendCard.append(nodeElement("p", "wizard-meta", "Node Central Admin must be running."));
    }
    section.append(backendCard);

    // Keep the relevant installer status and log close to the user's selection.
    const relevantKeys = new Set([focusedTool, backend.prerequisite, host?.prerequisite].filter(Boolean));
    if (host?.prerequisite === "maui") relevantKeys.add("dotnet");
    const logGroup = nodeElement("details", "guided-log-group");
    logGroup.append(nodeElement("summary", "", "Installer logs and diagnostics"));
    let logCount = 0;
    for (const key of relevantKeys) {
      const tool = SETUP_TOOLS.find(item => item.key === key);
      const result = statuses[key];
      if (!tool || !result) continue;
      const log = nodeElement("details", "wizard-log guided-install-log");
      log.open = result.status === "starting" || result.status === "running" || result.status === "failed";
      log.append(nodeElement("summary", "", tool.name + " · " + evaluateTool(tool, result) + " · installer output"));
      log.append(nodeElement("p", "wizard-meta", detailsForTool(tool, result)));
      if (result.logPath) log.append(nodeElement("p", "wizard-meta", "Log file: " + result.logPath));
      if (result.lastOutput) log.append(nodeElement("pre", "", result.lastOutput));
      else log.append(nodeElement("p", "wizard-note", "No installer output has been reported yet. Refresh checks to obtain the latest status."));
      logGroup.append(log);
      logCount++;
    }
    if (logCount) section.append(logGroup);

    const demoCard = nodeElement("div", "guided-check");
    demoCard.append(nodeElement("strong", "", "5. Run automatic document demo"));
    demoCard.append(nodeElement("p", "wizard-note",
      "The steps run automatically: OK → create → update → readback → queue job → verify → cleanup. Results and timings appear as the API calls complete."));
    const actions = nodeElement("div", "wizard-footer");
    actions.append(actionButton(next.action, () => continueSelectedRoute(), {
      disabled: busy || !localNode() || storage?.restarting
    }));
    actions.append(actionButton("Run Demo", () =>
      onRunBackendDemo(backend.key, selectedHost), {
      disabled: busy || !localNode() || !backendRunning || !hostReady ||
        !hostLaunchRequested || !hostConfirmed || storage?.restarting
    }));
    actions.append(actionButton("Compare All Backends", onCompareBackends, {
      secondary: true, disabled: busy || !localNode() || storage?.mode !== "shared"
    }));
    actions.append(actionButton("Refresh checks", refresh, { secondary: true, disabled: busy }));
    demoCard.append(actions);
    const history = nodeElement("div", "guided-last-action");
    history.append(nodeElement("strong", "", "Latest action"),
      nodeElement("p", "wizard-last-action", lastAction));
    demoCard.append(history);
    if (!backendRunning || !hostReady || !hostConfirmed)
      demoCard.append(nodeElement("p", "wizard-note",
        "Install missing prerequisites, launch the selected backend and open the chosen host to enable Run Demo."));
    section.append(demoCard);
    if (storage?.mode === "independent") section.append(nodeElement("p", "wizard-error",
      "Isolated test storage is active. The cross-backend comparison requires shared SQLite."));
    if (lastError) section.append(nodeElement("p", "wizard-error", lastError));
    root.append(section);
  }

  function renderCompactSetup() {
    const section = nodeElement("section", "compact-route-setup");
    const header = nodeElement("div", "compact-route-heading");
    header.append(nodeElement("h3", "", "Application route"));
    section.append(header);

    const backend = RUNTIME_CHOICES.find(item => item.key === selectedBackend);
    const host = selectedHost === "web" ? null :
      RUNTIME_CHOICES.find(item => item.key === selectedHost);
    const observed = backendStates.get(backend.key);
    const backendRunning = backend.key === "node" ? localNode() :
      backendStatusChecked && observed?.state === "running";
    const hostReady = !host || runtimeReadiness(host, statuses);
    const hostLaunched = !host || (launchedHostRoute?.host === selectedHost &&
      launchedHostRoute?.backend === selectedBackend);
    const hostConfirmed = !host || (confirmedHostRoute?.host === selectedHost &&
      confirmedHostRoute?.backend === selectedBackend);
    const ready = backendRunning && hostReady && hostConfirmed &&
      !storage?.restarting && localNode();
    const routes = nodeElement("div", "compact-route-selectors");
    function routeSelect(title, choices, value, onSelected) {
      const field = nodeElement("label", "compact-route-field");
      field.append(nodeElement("span", "", title));
      const picker = nodeElement("select", "wizard-backend-select");
      picker.setAttribute("aria-label", title);
      for (const choice of choices) {
        const option = nodeElement("option", "", choice.name);
        option.value = choice.key;
        option.selected = choice.key === value;
        picker.append(option);
      }
      picker.disabled = busy;
      picker.addEventListener("change", () => {
        onSelected(picker.value);
        render();
      });
      field.append(picker);
      return field;
    }
    routes.append(
      routeSelect("HOST", [
        { key: "web", name: "Web browser" },
        { key: "electron", name: "Electron desktop" },
        { key: "maui", name: ".NET MAUI desktop" }
      ], selectedHost, value => {
        selectedHost = value; launchedHostRoute = null; confirmedHostRoute = null;
      }),
      routeSelect("BACKEND", RUNTIME_CHOICES.filter(choice => choice.runtime),
        selectedBackend, value => {
          selectedBackend = value; launchedHostRoute = null; confirmedHostRoute = null;
        })
    );
    section.append(routes);
    const tabs=nodeElement("nav","compact-setup-tabs");
    tabs.setAttribute("aria-label","Setup sections");
    for(const [key,name] of [["setup","Setup"],["output","Installation output"],["verification","Verification"]]){
      const button=actionButton(name,()=>{compactTab=key;outputPaused=false;render();refresh();},{secondary:key!==compactTab});
      button.id="compact-tab-"+key;
      button.className="compact-setup-tab compact-tab-"+key;
      button.setAttribute("aria-pressed",String(key===compactTab));
      button.setAttribute("aria-controls","compact-tab-content");
      tabs.append(button);
    }
    section.append(tabs);
    const content = nodeElement("div","compact-tab-content");
    content.id="compact-tab-content";
    content.setAttribute("role","region");
    content.setAttribute("aria-labelledby","compact-tab-"+compactTab);
    if(compactTab==="setup"){

    const summary = nodeElement("div", "compact-route-status");
    for (const [label, passed, description] of [
      ["Host", hostReady, !host ? "Web is available" :
        hostReady ? "Tools installed" : "Missing prerequisites"],
      ["Backend", backendRunning, backendRunning ?
        backend.name + " connected on :" + backend.port : "Not connected"]
    ]) {
      const item = nodeElement("div", "compact-route-state " + (passed ? "ready" : "pending"));
      item.append(nodeElement("strong", "", label + (passed ? " · READY" : " · SETUP NEEDED")),
        nodeElement("span", "", description));
      summary.append(item);
    }
    content.append(summary);
    if(selectedHost==="electron"){
      const lifecycle=nodeElement("div","compact-route-action compact-lifecycle");
      lifecycle.setAttribute("data-process-state",electronProcess?.state||"unknown");
      lifecycle.append(nodeElement("strong","","Electron process · "+(electronProcess?.state||"unknown")));
      lifecycle.append(nodeElement("p","wizard-note","Process observation is separate from window and connection confirmation."));
      if(electronProcess?.error)lifecycle.append(nodeElement("p","wizard-error",electronProcess.error));
      const controls=nodeElement("div","compact-route-buttons");
      async function maintain(reinstall){
        if(!window.confirm((reinstall?"Reinstall":"Remove")+" Electron dependencies? Close all Electron windows first. Source and documents are retained."))return;
        busy=true;render();
        try{await api.removeElectronDependencies();launchedHostRoute=null;confirmedHostRoute=null;await readStatus();}
        catch(e){lastError=e.message;return;}
        finally{busy=false;render();}
        if(reinstall)await install(SETUP_TOOLS.find(t=>t.key==="electron"));
      }
      const removable=electronProcess?.state==="stopped"&&!["starting","running"].includes(statuses.electron?.status);
      if(api.removeElectronDependencies){
        controls.append(actionButton("Uninstall dependencies",()=>maintain(false),{secondary:true,disabled:busy||!removable}));
        controls.append(actionButton("Reinstall Electron",()=>maintain(true),{secondary:true,disabled:busy||!removable}));
      }
      controls.append(actionButton("Close managed Electron",async()=>{if(!window.confirm("Close Electron? Save edits first."))return;busy=true;try{await api.closeElectronHost();await readStatus();}catch(e){lastError=e.message;}finally{busy=false;render();}},{secondary:true,disabled:busy||!electronProcess?.managed}));
      controls.append(actionButton("Run API demo (no desktop required)",()=>onRunBackendDemo(backend.key,"web"),{secondary:true,disabled:busy||!backendRunning}));
      lifecycle.append(controls);content.append(lifecycle);
    }

    const main = nodeElement("div", "compact-route-action compact-next-action");
    main.append(nodeElement("span", "compact-route-kicker", "NEXT ACTION"));
    let label = "Refresh connection";
    let action = refresh;
    let hint = "Central Admin is not responding. Check the local Node service.";
    if (localNode() && !storage?.restarting) {
      const requirements = [host?.prerequisite === "maui" ? "dotnet" : null,
        host?.prerequisite, backendRunning ? null : backend.prerequisite].filter(Boolean);
      let nextTool = null;
      let installing = null;
      for (const key of new Set(requirements)) {
        const tool = SETUP_TOOLS.find(item => item.key === key);
        const state = evaluateTool(tool, statuses[key]);
        if (state === "ready" || state === "completed") continue;
        if (state === "installing") installing = tool;
        else nextTool = tool;
        break;
      }
      if (installing) {
        label = "Refresh installation status";
        hint = installing.name + " installation is running. Check the Installation output tab.";
      } else if (nextTool) {
        const missingSource = evaluateTool(nextTool, statuses[nextTool.key]) === "source-missing";
        label = missingSource ? "Restore & repair Electron" : "Install " + nextTool.name;
        hint = missingSource ? "Application source missing. Restore absent tracked files from local Git HEAD, then install and verify dependencies. Confirmation required." : "Confirmation required; only the selected prerequisite is installed.";
        action = () => install(nextTool);
      } else if (!backendRunning) {
        label = observed?.state === "starting" ? "Refresh backend status" :
          "Launch " + backend.name;
        hint = observed?.state === "starting" ?
          "Wait for a verified connection." : "Launch requires explicit approval.";
        action = observed?.state === "starting" ? refresh : () => launch(backend);
      } else if (host && !hostLaunched) {
        label = "Launch " + host.name;
        hint = "The host is configured for " + backend.name + ". Launch requires approval.";
        action = () => launch(host);
      } else if (host && !hostConfirmed) {
        label = "Confirm native host opened";
        hint = "Confirm the native application shows " + backend.name + ".";
        action = () => {
          confirmedHostRoute = { host: selectedHost, backend: selectedBackend };
          logAction("success", "Native host confirmed by user",
            host.name + " → " + backend.name);
          render();
        };
      } else {
        label = selectedHost === "web" ? "Run Document Demo" : "Run Document Demo (HTTP)";
        hint = "Host manually confirmed. Demo verifies HTTP operations, not desktop interaction.";
        action = () => onRunBackendDemo(backend.key, selectedHost);
      }
    }
    main.append(nodeElement("strong", "compact-route-hint", hint));
    const actions = nodeElement("div", "compact-route-buttons");
    actions.append(actionButton(label, action, {
      disabled: busy || (!localNode() && action !== refresh)
    }));
    actions.append(actionButton("Refresh checks", refresh,
      { secondary: true, disabled: busy }));
    if (ready && !label.startsWith("Run Document Demo")) {
      actions.append(actionButton("Run Demo", () =>
        onRunBackendDemo(backend.key, selectedHost)));
    }
    main.append(actions);
    content.append(main);
    }
    if(compactTab==="output"){
    const information = nodeElement("section", "compact-route-details compact-tab-output");
    information.append(nodeElement("h4", "", "Current installation output"));
    const items = nodeElement("ol", "compact-route-history");
    for (const entry of activity.slice(0, 8)) {
      items.append(nodeElement("li", "",
        entry.at + " · " + entry.message + (entry.detail ? " — " + entry.detail : "")));
    }
    const tools = nodeElement("div","compact-route-buttons");
    const feedback = nodeElement("span","wizard-meta","");
    const snapshot = () => Array.from(information.querySelectorAll("pre")).map(n=>n.textContent).join("\n\n");
    tools.append(actionButton(outputPaused ? "Resume live refresh" : "Pause live refresh",()=>{
      outputPaused=!outputPaused;render();if(!outputPaused)refresh();
    },{secondary:true}));
    tools.append(actionButton("Copy output",async()=>{
      const text=snapshot();
      try {await navigator.clipboard.writeText(text);feedback.textContent="Output copied.";}
      catch {outputPaused=true;const pre=information.querySelector("pre");if(pre){const range=document.createRange();range.selectNodeContents(pre);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);}feedback.textContent="Refresh paused. Press Ctrl+C to copy selected output.";}
    },{secondary:true}));
    tools.append(actionButton("Save output",()=>{
      const url=URL.createObjectURL(new Blob([snapshot()],{type:"text/plain;charset=utf-8"}));
      const link=document.createElement("a");link.href=url;link.download="installer-output.txt";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    },{secondary:true}));
    information.append(tools,feedback);
    const relevant = [focusedTool, host?.prerequisite, backend.prerequisite].filter(Boolean);
    for (const key of new Set(relevant)) {
      const result = statuses[key];
      if (!result) continue;
      information.append(nodeElement("strong", "", key + " installer output"));
      information.append(nodeElement("p", "wizard-meta", detailsForTool(SETUP_TOOLS.find(tool => tool.key === key), result)));
      information.append(nodeElement("pre", "compact-route-output", result.lastOutput || "No output reported yet."));
      if (result.logPath) information.append(nodeElement("p", "wizard-note",
        "Full log: " + result.logPath));
    }
    const history=nodeElement("details","compact-operation-history");
    history.append(nodeElement("summary","","Operation history"),items);
    information.append(history);
    content.append(information);
    }
    if(compactTab==="verification"){
      const panel=nodeElement("section","compact-verification");
      panel.append(nodeElement("h4","","Qualification evidence"));
      function check(name,state,detail){
        const row=nodeElement("div","compact-verification-row");
        row.append(nodeElement("strong","",name),statusBadge(state),nodeElement("p","wizard-meta",detail));
        panel.append(row);
      }
      const qualification=host?.prerequisite && statuses[host.prerequisite]?.qualification;
      if(qualification)for(const step of qualification.steps)check(step.name,step.ok?"ready":"failed",step.detail);
      else check("Host prerequisites",hostReady?"ready":"unknown",hostReady?"Prerequisites detected":"Not qualified");
      check("Backend HTTP health",backendRunning?"ready":"unknown",backendRunning?backend.name+" connected":"Not verified");
      if(host){
        const observedHost=selectedHost==="electron"?electronProcess:selectedHost==="maui"?mauiProcess:null;
        check("Native process",observedHost?.state==="running"?"ready":"unknown",observedHost?.state||"Automatic observation unavailable");
        check("Native window",hostConfirmed?"completed":"unknown",hostConfirmed?"Manually confirmed by user":"Not confirmed");
        const connection=observedHost?.connection;
        const matching=connection?.connected===true&&connection.backendUrl==="http://127.0.0.1:"+backend.port&&connection.runtime===backend.runtime;
        check("Host-to-backend connection",matching?"ready":connection?"failed":"unknown",connection?(connection.runtime+" · "+connection.backendUrl+(matching?" · Host HTTP verified":" · Selected route not verified")):"No fresh desktop connection evidence");
      }
      content.append(panel);
    }
    if (lastError) content.append(nodeElement("p", "wizard-error", lastError));
    section.append(content);
    root.append(section);
  }

  function render() {
    // Capture the live DOM state synchronously before polling replaces it.
    const previousOutput = root.querySelector?.(".compact-route-details");
    const previousPanel = root.querySelector?.(".compact-tab-content");
    const previousTab = previousPanel?.getAttribute("aria-labelledby");
    const panelScroll = previousPanel?.scrollTop ?? 0;
    const focusedTab = document.activeElement?.id?.startsWith("compact-tab-") ? document.activeElement.id : null;
    const scrollPositions = Array.from((root.querySelectorAll?.(".compact-route-output") ?? []), node => ({top:node.scrollTop, left:node.scrollLeft}));
    const selection = window.getSelection?.();
    if (compact && compactTab==="output" && previousOutput && selection && !selection.isCollapsed && previousOutput.contains(selection.anchorNode)) return;
    root.replaceChildren();
    if (compact) {
      renderCompactSetup();
      const nextPanel = root.querySelector?.(".compact-tab-content");
      if(nextPanel && nextPanel.getAttribute("aria-labelledby")===previousTab) nextPanel.scrollTop=panelScroll;
      if(focusedTab) root.querySelector?.("#"+focusedTab)?.focus({preventScroll:true});
      (root.querySelectorAll?.(".compact-route-output") ?? []).forEach((node,index) => {
        if (scrollPositions[index]) { node.scrollTop = scrollPositions[index].top; node.scrollLeft = scrollPositions[index].left; }
      });
      return;
    }
    renderQuickStart();
    const header = nodeElement("div", "wizard-heading");
    const copy = nodeElement("div");
    copy.append(nodeElement("p", "eyebrow", "Local installation · Guided walkthrough"));
    copy.append(nodeElement("h3", "", "First-Run Setup Wizard"));
    copy.append(nodeElement("p", "wizard-note", "Runs from the local Node Admin only. It never silently installs or changes software."));
    header.append(copy, statusBadge(localNode() ? "ready" : "unknown"));
    // The full five-stage walkthrough remains available for diagnostics.
    root.append(header);

    const advanced = nodeElement("details", "wizard-advanced");
    advanced.open = advancedOpen;
    advanced.addEventListener("toggle", () => { advancedOpen = advanced.open; });
    advanced.append(nodeElement("summary", "", "Full setup walkthrough (advanced)"));
    const nav = nodeElement("nav", "wizard-steps");
    nav.setAttribute("aria-label", "Setup stages");
    for (const [index, label, description] of PHASES) {
      const n = Number(index) - 1;
      const b = actionButton(`${index}. ${label}`, () => { phase = n; render(); }, { secondary: n !== phase });
      b.setAttribute("aria-current", String(n === phase ? "step" : "false"));
      b.title = description;
      nav.append(b);
    }
    advanced.append(nav);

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
    advanced.append(panel);
    root.append(advanced);
  }

  render();
  return {
    refresh, render, currentStep: () => phase,
    selection: () => ({ host: selectedHost, backend: selectedBackend }),
    setCompact: (value) => { compact = Boolean(value); if(!compact){outputPaused=false;compactTab="setup";} render(); },
    storageMode: () => storage?.mode ?? "unknown",
    selectTarget: ({ host, backend } = {}) => {
      if (host !== undefined) {
        if (!["web", "electron", "maui"].includes(host)) throw new Error("Unsupported host");
        selectedHost = host;
      }
      if (backend !== undefined) {
        if (!RUNTIME_CHOICES.some(item => item.key === backend && item.runtime)) throw new Error("Unsupported backend");
        selectedBackend = backend;
      }
      focusedTool = null;
      launchedHostRoute = null;
      confirmedHostRoute = null;
      render();
    }
  };
}
