/**
 * Runtime lifecycle controls on Local Setup, separate from installer cards.
 * Only backends launched by the current local Central Admin can be stopped.
 * Externally started backends are displayed, never terminated by these buttons.
 */
export const MANAGED_BACKENDS = Object.freeze([
  { key: "spring", name: "Spring Boot", port: 3200,
    launch: "launchSpringBackend", stop: "closeSpringBackend" },
  { key: "aspnet", name: "ASP.NET Core", port: 3300,
    launch: "launchAspNetCoreBackend", stop: "closeAspNetCoreBackend" },
  { key: "python", name: "Python", port: 3100,
    launch: "launchPythonBackend", stop: "closePythonBackend" }
]);

function el(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createBackendLifecycleControl({
  root, api,
  confirm = (question) => window.confirm(question),
  delay = (ms) => new Promise(resolve => setTimeout(resolve, ms))
}) {
  if (!root) throw new Error("Missing backend lifecycle container.");
  let statuses = new Map();
  let active = false;
  let message = "";
  let problem = "";

  function render() {
    root.replaceChildren();
    const card = el("section", "backend-lifecycle-card");
    card.append(el("h4", "", "Backend Runtime Controls"),
      el("p", "backend-lifecycle-note",
        "Start and stop the optional backend processes here. Central Admin (Node.js) remains running. " +
        "Only backends started by this Central Admin can be stopped here."));
    const controls = el("div", "backend-lifecycle-grid");
    for (const backend of MANAGED_BACKENDS) {
      const current = statuses.get(backend.key);
      const slot = el("article", "backend-lifecycle-item");
      const title = el("div", "backend-lifecycle-title");
      title.append(el("strong", "", backend.name + " · :" + backend.port),
        el("span", "backend-lifecycle-state", current?.state ?? "not checked"));
      slot.append(title);
      const detail = current?.state === "running" && !current?.managed
        ? "Externally started: stop in its own terminal"
        : current?.managed
          ? "Managed by this Central Admin"
          : current?.state === "stopped" ? "Not running" : "Check status";
      slot.append(el("span", "backend-lifecycle-note", detail));
      const actions = el("div", "backend-lifecycle-actions");
      const launch = el("button", "implementation-link", "Launch");
      launch.type = "button";
      launch.disabled = active || current?.state === "running" || current?.state === "starting";
      launch.addEventListener("click", () => change(backend, "launch"));
      const stop = el("button", "implementation-link", "Stop");
      stop.type = "button";
      stop.disabled = active || current?.canStop !== true;
      stop.addEventListener("click", () => change(backend, "stop"));
      actions.append(launch, stop);
      slot.append(actions);
      controls.append(slot);
    }
    card.append(controls);
    const footer = el("div", "backend-lifecycle-actions");
    const reload = el("button", "implementation-link", "Refresh backend status");
    reload.type = "button";
    reload.disabled = active;
    reload.addEventListener("click", refresh);
    const all = el("button", "implementation-link", "Stop all managed backends");
    all.type = "button";
    all.disabled = active || !Array.from(statuses.values()).some(item => item.canStop);
    all.addEventListener("click", stopAll);
    footer.append(reload, all);
    card.append(footer);
    if(message) card.append(el("p", "backend-lifecycle-note", message));
    if(problem) {
      const warning = el("p", "backend-lifecycle-error", problem);
      warning.setAttribute("role", "alert");
      card.append(warning);
    }
    root.append(card);
  }

  async function readStatuses() {
    const response = await api.getManagedBackendStatus();
    const items = response?.backends;
    if (!Array.isArray(items)) throw new Error("Backend status response is missing.");
    statuses = new Map(items.map(item => [item.key, item]));
  }

  async function refresh() {
    if (active) return;
    try {
      await readStatuses();
      problem = "";
    } catch (error) {
      problem = "Cannot read backend status: " + String(error?.message ?? error);
    }
    render();
  }

  async function action(backend, verb) {
    const method = verb === "stop" ? backend.stop : backend.launch;
    const result = await api[method]();
    if (result?.status === "external") throw new Error(
      backend.name + " was started outside Central Admin; it was not stopped.");
    // The response is a requested transition, not proof of process completion.
    message = backend.name + ": " + (result?.status || "requested") + ".";
    await readStatuses();
  }

  async function change(backend, verb) {
    if (active || (verb === "stop" && !statuses.get(backend.key)?.canStop)) return;
    const msg = verb === "stop"
      ? "Stop the managed " + backend.name + " backend? Any in-flight requests may be interrupted."
      : "Launch " + backend.name + " using the Central Admin storage configuration?";
    if (!confirm(msg)) return;
    active = true;
    problem = "";
    render();
    try {
      await action(backend, verb);
    } catch (error) {
      problem = String(error?.message || error);
    } finally {
      active = false;
      render();
    }
  }

  async function stopAll() {
    if (active) return;
    const managed = MANAGED_BACKENDS.filter(item => statuses.get(item.key)?.canStop === true);
    if (!managed.length || !confirm(
      "Stop " + managed.map(item => item.name).join(", ") +
      "? In-flight operations will be interrupted; Central Admin stays running."
    )) return;
    active = true;
    problem = "";
    render();
    try {
      const errors = [];
      for (const backend of managed) {
        try {
          await action(backend, "stop");
        } catch (error) {
          errors.push(backend.name + ": " + String(error?.message ?? error));
        }
      }
      if (errors.length) problem = errors.join("; ");
      else message = "Stop requested for all managed backends. Refresh to confirm they are offline.";
    } finally {
      active = false;
      render();
    }
  }

  render();
  return { refresh, stopAll, getStatuses: () => Array.from(statuses.values()) };
}
