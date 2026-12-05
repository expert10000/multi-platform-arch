import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createLocalSetupNavigation, LOCAL_SETUP_VIEWS
} from "../apps/hosts/admin/public/localSetupNavigation.js";

class FakeTab {
  constructor(view) {
    this.dataset = { localSetupTab: view };
    this.classes = new Set();
    this.classList = {
      toggle: (name, state) => {
        if (state) this.classes.add(name);
        else this.classes.delete(name);
      }
    };
    this.attributes = {};
    this.tabIndex = 0;
    this.listeners = {};
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  click() { this.listeners.click?.(); }
}

class FakePane {
  constructor(view) {
    this.dataset = { localSetupPane: view };
    this.hidden = false;
  }
}

function createFakeRoot() {
  const tabs = LOCAL_SETUP_VIEWS.map(view => new FakeTab(view));
  const panes = LOCAL_SETUP_VIEWS.map(view => new FakePane(view));
  return {
    tabs, panes,
    querySelectorAll(selector) {
      if (selector === "[data-local-setup-tab]") return tabs;
      if (selector === "[data-local-setup-pane]") return panes;
      return [];
    }
  };
}

test("Local Setup presents exactly one runtime/installer panel at a time", () => {
  const root = createFakeRoot();
  const updates = [];
  const nav = createLocalSetupNavigation({
    root, onChange: view => updates.push(view)
  });
  assert.equal(nav.currentView(), "runtimes");
  assert.deepEqual(root.panes.map(item => item.hidden), [false, true]);
  assert.deepEqual(root.tabs.map(item => item.attributes["aria-selected"]), ["true","false"]);
  assert.deepEqual(updates, [], "Initial display must not trigger an action");

  root.tabs[1].click();
  assert.equal(nav.currentView(), "installers");
  assert.deepEqual(root.panes.map(item => item.hidden), [true, false]);
  assert.deepEqual(root.tabs.map(item => item.tabIndex), [-1, 0]);
  assert.deepEqual(updates, ["installers"]);

  nav.show("runtimes");
  assert.deepEqual(root.panes.map(item => item.hidden), [false, true]);
  assert.deepEqual(updates, ["installers", "runtimes"]);
  assert.throws(() => nav.show("invalid"), /Unknown Local Setup view/);
});

test("Local Setup keeps wizard and advanced runtime controls separate from installers", async () => {
  const [html, css, app, wizard] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/setupWizard.js", import.meta.url), "utf8")
  ]);
  assert.match(html, /data-local-setup-tab="runtimes"/);
  assert.match(html, /data-local-setup-tab="installers"/);
  assert.match(html, /id="localSetupInstallersPane"[^>]*hidden>/);
  assert.ok(html.indexOf('id="setupWizard"') < html.indexOf('id="localSetupInstallersPane"'));
  assert.ok(html.indexOf('id="backendLifecycleControl"') < html.indexOf('id="localSetupInstallersPane"'));
  assert.ok(html.indexOf('id="localStorageModeControl"') > html.indexOf('id="localSetupInstallersPane"'));
  assert.match(html, /Advanced backend lifecycle controls/);
  assert.match(css, /\.local-setup-pane\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  assert.match(app, /createLocalSetupNavigation/);
  assert.match(app, /onOpenInstallers:[\s\S]*?localSetupNavigation\.show\("installers"\)/);
  assert.match(app, /closeArchitectureSetup\(\)/);
  assert.match(wizard, /View all installers/);
  assert.match(wizard, /Open storage configuration/);
});
