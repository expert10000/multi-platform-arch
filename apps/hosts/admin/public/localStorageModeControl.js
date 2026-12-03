/**
 * Local Tooling Installers: live storage topology selector.
 *
 * Only the managed, loopback-only Central Admin can change storage mode.
 * The server checks that alternative backends are stopped before changing.
 * The selector observes the actual restarted Node process, rather than
 * treating a successful 202 request as proof that the mode has switched.
 */
export const STORAGE_CHOICES = Object.freeze([
  {
    mode: "shared",
    label: "Shared data · Recommended",
    detail: "All active local backends use one SQLite database. Document changes become visible to other clients on their next refresh."
  },
  {
    mode: "independent",
    label: "Isolated databases · Testing only",
    detail: "Optional contract-testing mode. Each backend uses private storage; cross-backend data is not synchronized."
  }
]);

function el(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createLocalStorageModeControl({
  root,
  api,
  confirm = (message) => window.confirm(message),
  delay = (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  onModeApplied = () => {}
}) {
  if (!root) throw new Error("Local storage mode selector root is missing.");

  let info = null;
  let busy = false;
  let feedback = "";
  let errorMessage = "";

  function render() {
    root.replaceChildren();
    const card = el("section", "setup-storage-card");
    card.setAttribute("aria-label", "SQLite storage mode");
    const header = el("div", "setup-storage-heading");
    const heading = el("div");
    heading.append(
      el("p", "eyebrow", "Database configuration"),
      el("h4", "", "Shared Data Configuration")
    );
    const modeLabel = busy
      ? "RESTARTING"
      : info?.mode === "shared" ? "SHARED DATA ACTIVE"
        : info?.mode === "independent" ? "ISOLATED TESTING" : "NOT CHECKED";
    header.append(heading, el("span", "setup-storage-status", modeLabel));
    card.append(header);
    card.append(el("p", "setup-storage-intro",
      "Shared SQLite is the normal document store. All local backend implementations can access the same committed data; isolated stores are an advanced test option."));

    const choices = el("div", "setup-storage-choices");
    for (const choice of STORAGE_CHOICES) {
      const current = choice.mode === info?.mode;
      const button = el("button", current ? "setup-storage-choice active" : "setup-storage-choice");
      button.type = "button";
      button.setAttribute("aria-pressed", String(current));
      button.disabled = busy || !info?.managed || current;
      button.append(
        el("strong", "", choice.label + (current ? " · Active" : "")),
        el("span", "", choice.detail)
      );
      button.addEventListener("click", () => selectMode(choice.mode));
      if (choice.mode === "independent") {
        const advanced = el("details", "setup-storage-advanced");
        advanced.open = info?.mode === "independent";
        advanced.append(el("summary", "", "Advanced: isolated backend testing"), button);
        choices.append(advanced);
      } else {
        choices.append(button);
      }
    }
    card.append(choices);

    const details = el("div", "setup-storage-details");
    details.append(el("span", "", "Database: " +
      (info?.databasePath || "Check active configuration to see the file path")));
    if (info?.workers) {
      details.append(el("span", "", "Workers: " + info.workers));
    }
    card.append(details);

    const actions = el("div", "setup-storage-actions");
    const refreshButton = el("button", "implementation-link", "Check active configuration");
    refreshButton.type = "button";
    refreshButton.disabled = busy;
    refreshButton.addEventListener("click", refresh);
    actions.append(refreshButton);
    card.append(actions);

    const note = !info
      ? "Unable to read the current database mode; verify Central Admin is running."
      : !info.managed
        ? "Mode switching is disabled in this session. Start Central Admin using npm run start:admin."
        : "Changing storage requires stopping the other backends first. Central Admin restarts; existing data is not copied between database files.";
    card.append(el("p", "setup-storage-note", note));
    if (feedback) card.append(el("p", "setup-storage-feedback", feedback));
    if (errorMessage) {
      const message = el("p", "setup-storage-error", errorMessage);
      message.setAttribute("role", "alert");
      card.append(message);
    }
    root.append(card);
  }

  async function refresh() {
    if (busy) return;
    try {
      info = await api.getStorageMode();
      errorMessage = "";
    } catch (error) {
      errorMessage = "Could not read the active storage mode: " + String(error?.message ?? error);
    }
    render();
  }

  async function selectMode(mode) {
    if (busy || !info?.managed || info.mode === mode ||
        !STORAGE_CHOICES.some(choice => choice.mode === mode)) return;
    const label = STORAGE_CHOICES.find(choice => choice.mode === mode).label;
    if (!confirm(
      "Switch Central Admin to " + label + "?\n\n" +
      "Stop Spring Boot, ASP.NET Core and Python first. Central Admin will " +
      "restart using the selected database. Existing documents will remain " +
      "in their original database; nothing is migrated or deleted."
    )) return;

    busy = true;
    feedback = "Applying storage mode and verifying the restarted Central Admin…";
    errorMessage = "";
    render();
    try {
      const response = await api.configureStorageMode({ mode });
      if (response?.restarting) {
        let verified = false;
        for (let attempt = 0; attempt < 30; attempt++) {
          await delay(500);
          try {
            const next = await api.getStorageMode();
            // The first GET may still reach the old server before shutdown.
            if (next?.managed === true && next.mode === mode) {
              info = next;
              verified = true;
              break;
            }
          } catch {
            // Expected while the local Node child process is restarting.
          }
        }
        if (!verified) {
          feedback = "";
          errorMessage = "Central Admin has not confirmed the new mode. Check its PowerShell window and use 'Check active configuration'.";
          return;
        }
      } else {
        const next = await api.getStorageMode();
        if (next?.mode !== mode) throw new Error("Server did not confirm the requested storage mode.");
        info = next;
      }
      feedback = label + " is active. Launch the other backends from Setup Wizard → Launch.";
      await onModeApplied();
    } catch (error) {
      feedback = "";
      errorMessage = "Storage mode was not changed: " + String(error?.message ?? error);
    } finally {
      busy = false;
      render();
    }
  }

  render();
  return { render, refresh, selectMode, getStatus: () => info };
}
