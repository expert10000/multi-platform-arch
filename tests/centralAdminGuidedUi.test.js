import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const base = new URL("../apps/hosts/admin/public/", import.meta.url);

test("guided setup is the initial Central Admin view and Document Demo is prominent", async () => {
  const html = await readFile(new URL("index.html", base), "utf8");
  const script = await readFile(new URL("app.js", base), "utf8");
  assert.match(script, /activeCentralSection:\s*"setup"/);
  assert.match(html, /class="central-view active" data-central-view="setup"/);
  assert.match(html, /class="central-tab active"[^>]+data-central-section="setup"/);
  assert.ok(html.indexOf('data-central-section="setup"') < html.indexOf('data-central-section="flow"'));
  assert.ok(html.indexOf('data-central-section="flow"') < html.indexOf('data-central-section="platform"'));
});

test("storage configuration is advanced while shared mode is the default visible path", async () => {
  const html = await readFile(new URL("index.html", base), "utf8");
  const diagram = await readFile(new URL("diagrams/shared-platform-overview.svg", base), "utf8");
  assert.match(html, /<details class="local-setup-advanced">\s*<summary>Storage diagnostics/);
  assert.match(diagram, /Shared SQLite metadata · Default local configuration/);
  assert.doesNotMatch(diagram, /Mode A · Independent persistence|Mode B · Shared SQLite persistence/);
});

test("backend quick start retains explicit limitations and separate host controls", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  assert.match(wizard, /Choose a backend/);
  assert.match(wizard, /Installation requires explicit confirmation/);
  assert.match(wizard, /selecting a backend here does not redirect that demo/);
  assert.match(wizard, /Open Web Host/);
  assert.match(wizard, /Launch " \+ host.name/);
  assert.match(wizard, /advancedOpen/);
});
