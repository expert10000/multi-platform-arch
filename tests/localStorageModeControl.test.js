import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createLocalStorageModeControl,
  STORAGE_CHOICES
} from "../apps/hosts/admin/public/localStorageModeControl.js";

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.disabled = false;
    this.textContent = "";
    this.attributes = {};
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  click() { return this.listeners.click?.(); }
  find(fn) {
    if (fn(this)) return this;
    for (const child of this.children) {
      const match = child.find?.(fn);
      if (match) return match;
    }
    return null;
  }
  all(fn, collection = []) {
    if (fn(this)) collection.push(this);
    for (const child of this.children) child.all?.(fn, collection);
    return collection;
  }
}

async function withFakeDom(fn) {
  const prior = globalThis.document;
  try {
    globalThis.document = { createElement: (name) => new FakeElement(name) };
    return await fn();
  } finally {
    globalThis.document = prior;
  }
}

function button(root, text) {
  return root.find(node => node.tagName === "button" &&
    node.children.some(child => child.tagName === "strong" && child.textContent.startsWith(text)));
}

test("Local Tooling selector renders only two real SQLite modes and active status", async () =>
  withFakeDom(async () => {
    const root = new FakeElement("section");
    const api = {
      getStorageMode: async () => ({
        mode: "independent", managed: true,
        databasePath: "D:\\demo\\data\\platform.sqlite", workers: "running"
      })
    };
    const control = createLocalStorageModeControl({ root, api });
    await control.refresh();
    assert.deepEqual(STORAGE_CHOICES.map(value => value.mode), ["shared", "independent"]);
    assert.equal(button(root, "Isolated databases · Testing only").disabled, true);
    assert.equal(button(root, "Shared data · Recommended").disabled, false);
    assert.equal(button(root, "Isolated databases · Testing only").attributes["aria-pressed"], "true");
    assert.ok(root.find(node => node.textContent === "ISOLATED TESTING"));
    assert.ok(root.find(node => node.textContent.includes("platform.sqlite")));
  }));

test("mode switching requires confirmation and only reports success after live verification", async () =>
  withFakeDom(async () => {
    const root = new FakeElement("section");
    let active = "independent";
    const calls = [];
    let approved = false;
    const api = {
      getStorageMode: async () => ({
        mode: active, managed: true, databasePath: "D:\\demo\\shared-platform.sqlite",
        workers: active === "shared" ? "paused" : "running"
      }),
      configureStorageMode: async ({ mode }) => {
        calls.push(mode);
        active = mode;
        return { restarting: true };
      }
    };
    const control = createLocalStorageModeControl({
      root, api, confirm: () => approved,
      delay: async () => {}, onModeApplied: () => calls.push("sync wizard")
    });
    await control.refresh();
    await button(root, "Shared data · Recommended").click();
    assert.deepEqual(calls, [], "Declining confirmation must not change mode");

    approved = true;
    await button(root, "Shared data · Recommended").click();
    assert.deepEqual(calls, ["shared", "sync wizard"]);
    assert.equal(control.getStatus().mode, "shared");
    assert.ok(root.find(node => node.textContent === "SHARED DATA ACTIVE"));
    assert.equal(button(root, "Shared data · Recommended").disabled, true);
  }));

test("unmanaged Central Admin and failed backend-running interlock cannot switch modes", async () =>
  withFakeDom(async () => {
    const root = new FakeElement("section");
    let managed = false;
    let calls = 0;
    const api = {
      getStorageMode: async () => ({ mode: "independent", managed }),
      configureStorageMode: async () => {
        calls++;
        throw new Error("Stop Spring, ASP.NET Core and Python backends before switching storage mode.");
      }
    };
    const control = createLocalStorageModeControl({ root, api, confirm: () => true });
    await control.refresh();
    assert.equal(button(root, "Shared data · Recommended").disabled, true);
    await control.selectMode("shared");
    assert.equal(calls, 0);
    managed = true;
    await control.refresh();
    await control.selectMode("shared");
    assert.equal(calls, 1);
    assert.equal(control.getStatus().mode, "independent");
    assert.ok(root.find(node => node.textContent.includes("Stop Spring, ASP.NET Core")));
  }));

test("mode toggle occupies the Local Tooling Installers section, above tooling cards", async () => {
  const [html, app, css] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8")
  ]);
  assert.ok(html.indexOf('id="localStorageModeControl"') > html.indexOf("Local Tooling Installers"));
  assert.ok(html.indexOf('id="localStorageModeControl"') < html.indexOf('id="localSetupDetail"'));
  assert.match(app, /createLocalStorageModeControl/);
  assert.match(app, /localStorageModeControl\.refresh\(\)/);
  assert.match(css, /\.setup-storage-choices/);
  assert.match(css, /\.setup-storage-choice\.active/);
});
