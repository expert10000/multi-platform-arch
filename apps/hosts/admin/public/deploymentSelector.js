import {technologyIcon} from "./technologyIcons.js";
// The launch card is an interactive entry point, not a static diagram.
export const CHOICES = Object.freeze({
  environment: [["native", "Native Windows", "▣"], ["docker", "Docker Desktop", "▦"], ["portable", "Portable Windows", "▧"]],
  host: [["web", "Web", "◎"], ["electron", "Electron", "▱"], ["maui", "MAUI GTK4", "▧"], ["uno", "Uno Desktop", "▣"], ["uno-wasm", "Uno WASM", "◎"]],
  backend: [["node", "Node.js", "JS"], ["spring", "Spring Boot", "♧"], ["aspnet", "ASP.NET Core", ".NET"], ["python", "Python", "Py"]],
  storage: [["shared", "Shared SQLite", "▤"], ["independent", "Isolated SQLite", "▤"]]
});

const PORTABLE_HOSTS = new Map([
  ["uno", "Uno Desktop"],
  ["maui", "MAUI Windows"]
]);

const BACKEND_LOCATIONS = [["docker", "Docker Desktop", "▦"], ["native", "Native Windows", "▣"]];

function backendLocationName(source) {
  return BACKEND_LOCATIONS.find(([key]) => key === source)?.[1];
}

const PORTABLE_STATES = new Map([
  ["available", ["Package ready", "online"]],
  ["missing", ["Package missing", "neutral"]],
  ["unavailable", ["Package unreadable", "error"]],
  ["unsupported", ["Unsupported", "neutral"]],
  ["starting", ["Starting process", "neutral"]],
  ["running", ["Process running", "online"]],
  ["failed", ["Launch failed", "error"]]
]);

export function routeIssue(route) {
  if (Object.keys(CHOICES).some(key => !CHOICES[key].some(([id]) => id === route[key]))) return "Unknown configuration.";
  if (route.storage !== "shared") return "Isolated persistent SQLite is not available across all four runtimes. Use Shared SQLite.";
  if (route.environment === "portable" && !PORTABLE_HOSTS.has(route.host)) return "Portable Windows packages are available for Uno Desktop and MAUI Windows.";
  if (route.environment === "native" && route.host === "uno-wasm") return "Uno WASM uses Docker Desktop.";
  return "";
}

function usesWindowsPackage(route) {
  return route.environment === "portable" || (route.environment === "native" && route.host === "uno");
}

export function mountDeploymentSelector(root, {
  onNative,
  onOpenContract,
  onRouteChange = () => {},
  api,
  detailsRoot,
  request = fetch,
  confirmLaunch = message => window.confirm(message),
  openWindow = () => window.open("about:blank", "_blank")
}) {
  if (!root) return;
  const route = { environment: "native", host: "electron", backend: "spring", backendSource: "docker", storage: "shared" };
  let busy = false;
  let feedback = "";
  let launchUrl = "";
  let checkingPackages = false;
  let portableStatus = null;
  let portableError = "";
  let fieldsEnvironment;
  const fieldMenus = new Map();
  const compactActions = detailsRoot ? el("div", "deployment-actions") : null;

  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function choiceName(key, id, name) {
    if (key !== "host") return name;
    if (route.environment === "portable") return PORTABLE_HOSTS.get(id);
    return id === "maui" && route.environment === "native" ? ".NET MAUI (Windows)" : name;
  }

  function availableChoices(key, choices = CHOICES[key]) {
    if (key !== "host") return choices;
    if (route.environment === "portable") return choices.filter(([id]) => PORTABLE_HOSTS.has(id));
    if (route.environment === "native") return choices.filter(([id]) => id !== "uno-wasm");
    return choices;
  }

  function field(key, title, choices) {
    const label = el("label", "deployment-field", title);
    const menu = el("select");
    menu.id = "deployment-field-" + key;
    for (const [id, name] of availableChoices(key, choices)) {
      const option = el("option", "", choiceName(key, id, name));
      option.value = id;
      menu.append(option);
    }
    menu.onchange = () => select(key, menu.value);
    fieldMenus.set(key, menu);
    label.append(menu);
    return label;
  }

  function section(key, title, choices) {
    const block = el("section", "deployment-layer");
    block.append(el("h3", "", title));
    const grid = el("div", "deployment-choices deployment-" + key);
    for (const [id, name] of availableChoices(key, choices)) {
      const active = route[key] === id;
      const button = el("button", "deployment-choice" + (active ? " selected" : ""));
      button.id = "deployment-" + key + "-" + id;
      button.type = "button";
      button.disabled = busy;
      button.setAttribute("aria-pressed", String(active));
      button.append(technologyIcon(id,"deployment-icon"), el("strong", "", choiceName(key, id, name)));
      if (active) button.append(el("small", "deployment-selected", "✓ Selected"));
      if (key === "storage" && id === "independent") button.append(el("small", "", "Planned across runtimes"));

      button.onclick = () => select(key, id);
      grid.append(button);
    }
    block.append(grid);
    return block;
  }

  function select(key, id) {
    if (busy) return;
    const wasPackaged = usesWindowsPackage(route);
    route[key] = id;
    feedback = "";
    launchUrl = "";
    if (route.environment === "portable" && !PORTABLE_HOSTS.has(route.host)) route.host = "uno";
    if (route.environment === "native" && route.host === "uno-wasm") route.host = "web";
    onRouteChange({...route});
    if (usesWindowsPackage(route) && (!wasPackaged || key === "environment") && !checkingPackages) {
      return refreshPortableStatus();
    }
    render();
  }

  async function refreshPortableStatus() {
    if (checkingPackages || busy) return;
    checkingPackages = true;
    portableStatus = null;
    portableError = "";
    render();
    try {
      portableStatus = await api.getPortableStatus();
    } catch (error) {
      portableError = error.message || "Unable to check portable packages.";
    } finally {
      checkingPackages = false;
      if (usesWindowsPackage(route)) render();
    }
  }

  function portablePackages() {
    const nativeUno = route.environment === "native";
    const block = el("section", "deployment-layer deployment-packages");
    block.setAttribute("aria-labelledby", "deployment-packages-heading");
    const header = el("div", "deployment-packages-header");
    const heading = el("h3", "", nativeUno ? "Uno Desktop package" : "Portable packages");
    heading.id = "deployment-packages-heading";
    const refresh = el("button", "ghost", nativeUno ? "Refresh package" : "Refresh packages");
    refresh.id = "deployment-packages-refresh";
    refresh.type = "button";
    refresh.disabled = checkingPackages || busy;
    refresh.onclick = refreshPortableStatus;
    header.append(heading, refresh);
    block.append(header);

    const list = el("ul", "deployment-package-list");
    for (const [key, name] of PORTABLE_HOSTS) {
      if (nativeUno && key !== "uno") continue;
      const row = portableStatus?.hosts?.find(item => item.key === key);
      const [state, style] = PORTABLE_STATES.get(row?.state)
        ?? [checkingPackages ? "Checking…" : "Unknown", "neutral"];
      const item = el("li", "dashboard-runtime-card");
      const backend = CHOICES.backend.find(([id]) => id === row?.backend)?.[1];
      item.append(el("strong", "", name), el("span", "dashboard-state " + style, state));
      if (backend) {
        const location = backendLocationName(row.backendSource);
        item.append(el("small", "", "Backend: " + (location ? location + " · " : "") + backend));
      }
      if(row?.connection)item.append(el("small","","Connection: "+(row.connection.connected?row.connection.runtime+" · "+row.connection.backendUrl:"Not connected")));
      if (row?.detail) item.append(el("small", "", row.detail));
      list.append(item);
    }
    block.append(list);
    if (portableError || portableStatus?.supported === false) {
      block.append(el("p", "deployment-message", portableError || "Open Central Admin on a Windows x64 machine to launch portable packages."));
    }
    if (portableStatus?.supported && portableStatus.hosts?.some(item =>
      item.state === "missing" && (!nativeUno || item.key === "uno"))) {
      const setup = el("details", "deployment-package-setup");
      setup.append(el("summary", "", "Build the portable packages from this checkout"),
        el("pre", "", "powershell -NoProfile -File scripts/setup-portable-windows.ps1 -SetupOnly"));
      block.append(setup);
    }
    return block;
  }

  function canLaunchPortable() {
    const state = portableStatus?.hosts?.find(item => item.key === route.host)?.state;
    return portableStatus?.supported && (state === "available" || state === "failed");
  }

  async function launch() {
    const packaged = usesWindowsPackage(route);
    if (busy || routeIssue(route) || (packaged && !canLaunchPortable())) return;
    const chosen = { ...route };
    const source = chosen.environment === "native" ? "native" : chosen.backendSource;
    if (chosen.environment !== "docker") {
      busy = true;
      if (packaged) feedback = "Starting " + PORTABLE_HOSTS.get(chosen.host) + "…";
      render();
      try {
        if (source === "native") {
          const storage = await api.getStorageMode();
          if (storage.mode !== "shared") throw Error("Switch native storage to Shared SQLite in Setup & Runtimes first.");
        }
        if (packaged) {
          if (chosen.environment === "native" && chosen.backend !== "node") {
            const status = await api.getManagedBackendStatus();
            if (!status.backends?.some(item => item.key === chosen.backend && item.state === "running")) {
              const backend = CHOICES.backend.find(([key]) => key === chosen.backend)[1];
              throw Error("Start " + backend + " in Setup & Runtimes, then launch Uno Desktop.");
            }
          }
          const result = await api.launchPortableHost(chosen.host, chosen.backend, source);
          feedback = result?.detail || "Launch requested. Verify the selected backend in the application window.";
        } else {
          onNative({ host: chosen.host, backend: chosen.backend });
        }
      } catch (error) {
        feedback = error.message;
      } finally {
        busy = false;
        if (packaged) await refreshPortableStatus();
        else render();
      }
      return;
    }
    if (!confirmLaunch("Launch the selected Docker host and backend? Changing the backend can recreate the host container; save unsaved edits first. Images must already be built.")) return;
    const tab = openWindow();
    if (tab) tab.opener = null;
    busy = true;
    feedback = "Starting selected backend and host…";
    launchUrl = "";
    render();
    try {
      const session = await request("/runtime/admin-session");
      if (!session.ok) throw Error("Open native Central Admin.");
      const { token } = await session.json();
      const result = await request("/runtime/docker/action", {
        method: "POST",
        headers: { "content-type": "application/json", "x-dzone-admin-token": token },
        body: JSON.stringify({ action: "launch", service: chosen.host, backend: chosen.backend, storage: chosen.storage })
      });
      const data = await result.json();
      if (!result.ok) throw Error(data.error || "Launch failed");
      launchUrl = data.url;
      if (typeof launchUrl !== "string" || !/^http:\/\/127\.0\.0\.1:(13100|13200|13300|13400|16081|16082|16083|16084)\/(web\/)?$/.test(launchUrl)) throw Error("Invalid local launch address");
      if (tab) tab.location.href = launchUrl;
      feedback = "Launch requested. Open the application and verify its runtime indicator.";
    } catch (error) {
      if (tab) tab.close();
      launchUrl = "";
      feedback = error.message;
    } finally {
      busy = false;
      render();
    }
  }

  function contractBand() {
    const band = el(onOpenContract ? "button" : "div", "deployment-contract");
    if (onOpenContract) {
      band.type = "button";
      band.onclick = onOpenContract;
    }
    band.append(technologyIcon("contract"), el("span", "", "Shared OpenAPI contract"));
    return band;
  }
  function renderFields(portable) {
    if (fieldsEnvironment !== route.environment) {
      fieldsEnvironment = route.environment;
      fieldMenus.clear();
      const fields = el("div", "deployment-fields");
      fields.append(field("environment", "Environment"), field("host", "Application host"));
      if (portable) fields.append(field("backendSource", "Backend location", BACKEND_LOCATIONS));
      fields.append(field("backend", "Backend"), field("storage", "Storage"));
      root.replaceChildren(fields, compactActions);
    }
    for (const [key, menu] of fieldMenus) {
      if (menu.value !== route[key]) menu.value = route[key];
      menu.disabled = busy;
    }
  }

  function renderDetails(target, portable, packaged) {
    target.classList.toggle("deployment-portable", portable);
    target.classList.toggle("deployment-native", route.environment === "native");
    target.replaceChildren(el("h3", "deployment-detail-title", "Route configuration"),
      section("environment", "Deployment environment"), section("host", "Application host"), contractBand());
    if (portable) target.append(section("backendSource", "Backend location", BACKEND_LOCATIONS));
    target.append(section("backend", "Backend runtime"), section("storage", "Storage"));
    const summary = el("div", "deployment-summary");
    const selected = Object.keys(CHOICES).map(key => {
      const [id, name] = CHOICES[key].find(([id]) => id === route[key]);
      if (portable && key === "backend") return backendLocationName(route.backendSource) + " · " + name;
      return choiceName(key, id, name);
    });
    summary.append(el("small", "", "Selected configuration"), el("strong", "", selected.join(" → ")));
    target.append(summary);
    if (packaged) target.append(portablePackages());
  }

  function render() {
    const focused = document.activeElement;
    const focusRoot = focused?.id && [root, detailsRoot].find(surface => surface?.contains(focused));
    const portable = route.environment === "portable";
    const packaged = usesWindowsPackage(route);
    if (detailsRoot) renderFields(portable);
    renderDetails(detailsRoot ?? root, portable, packaged);

    const issue = routeIssue(route);
    const launchLabel = packaged ? "Launch " + PORTABLE_HOSTS.get(route.host)
      : route.environment === "native" ? "Configure & launch" : "Launch application";
    const button = el("button", "primary deployment-launch", launchLabel);
    button.id = "deployment-launch";
    button.type = "button";
    button.disabled = busy || !!issue || (packaged && !canLaunchPortable());
    button.onclick = launch;
    const actions = compactActions ?? el("div", "deployment-actions");
    actions.replaceChildren(button);
    let instruction = route.environment==="native" ? "Select a route, then configure missing prerequisites and launch locally." : "Select a route, then launch. Docker images must be built before first use.";
    if (packaged) {
      const state = portableStatus?.hosts?.find(item => item.key === route.host)?.state;
      if (state === "running") instruction = "Close the running app and refresh packages to launch it with another backend.";
      else if (detailsRoot && checkingPackages) instruction = "Checking the Windows package…";
      else if (detailsRoot && !canLaunchPortable()) instruction = "Open Deployment details to check the Windows package.";
      else if (portable && route.backendSource === "docker") instruction = "Choose a running backend from Docker deployment. Central Admin supplies its address to the app.";
      else instruction = "Start the selected backend in Setup & Runtimes, then verify its connection in the application window.";
    }
    const message = el("p", "deployment-message", issue || feedback || instruction);
    message.setAttribute("role", "status");
    if (!detailsRoot || packaged || issue || feedback) actions.append(message);
    if (!compactActions) root.append(actions);
    if (launchUrl) {
      const link = el("a", "", "Open launched application");
      link.href = launchUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      actions.append(link);
    }
    if (focusRoot && document.activeElement !== focused) {
      focusRoot.querySelector("#" + focused.id)?.focus({ preventScroll: true });
    }
  }

  render();
  onRouteChange({...route});
  return { selectHost: host => select("host", host) };
}
