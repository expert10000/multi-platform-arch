/**
 * Two mutually exclusive Local Setup surfaces. This controls presentation only:
 * runtime/installer state stays in the existing controllers.
 */
export const LOCAL_SETUP_VIEWS = Object.freeze(["runtimes", "installers"]);

export function createLocalSetupNavigation({ root, onChange = () => {} }) {
  if (!root) throw new Error("Missing Local Setup view container.");
  const tabs = Array.from(root.querySelectorAll("[data-local-setup-tab]"));
  const panes = Array.from(root.querySelectorAll("[data-local-setup-pane]"));
  for (const view of LOCAL_SETUP_VIEWS) {
    if (tabs.filter(item => item.dataset.localSetupTab === view).length !== 1 ||
        panes.filter(item => item.dataset.localSetupPane === view).length !== 1) {
      throw new Error("Local Setup needs exactly one tab and one panel for " + view);
    }
  }

  let selected = null;
  function show(view, { notify = true } = {}) {
    if (!LOCAL_SETUP_VIEWS.includes(view)) throw new Error("Unknown Local Setup view: " + view);
    const changed = selected !== view;
    selected = view;
    for (const tab of tabs) {
      const active = tab.dataset.localSetupTab === view;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const pane of panes) {
      const visible = pane.dataset.localSetupPane === view;
      pane.hidden = !visible;
    }
    if (changed && notify) onChange(view);
  }

  tabs.forEach(tab => tab.addEventListener("click", () => show(tab.dataset.localSetupTab)));
  show("runtimes", { notify: false });
  return { show, currentView: () => selected };
}
