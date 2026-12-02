import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { backendLaunch } from "./helpers/backendLaunch.js";

test("Windows Maven command is launched through cmd.exe, not a .cmd shim directly", () => {
  const cmd = backendLaunch("spring", 3200, "C:\\demo", {
    platform: "win32",
    env: { ComSpec: "C:\\Windows\\System32\\cmd.exe" }
  });
  assert.equal(cmd.file, "C:\\Windows\\System32\\cmd.exe");
  assert.deepEqual(cmd.args.slice(0, 3), ["/d", "/s", "/c"]);
  assert.match(cmd.args[3], /^mvn\.cmd -f apps\/backends\/spring\/pom\.xml spring-boot:run$/);
  assert.notEqual(cmd.file, "mvn.cmd");
});

test("Windows Node, Python and .NET use native executables without a shell", () => {
  const path = join(tmpdir(), "backend launch test");
  const opts = { platform: "win32", env: {}, nodeExecutable: "C:\\Node\\node.exe" };
  assert.equal(backendLaunch("node", 3000, path, opts).file, "C:\\Node\\node.exe");
  assert.equal(backendLaunch("python", 3100, path, opts).file, "python.exe");
  assert.equal(backendLaunch("aspnet", 3300, path, opts).file, "dotnet");
});

test("Python executable override is honored and Linux Maven launches directly", () => {
  const py = backendLaunch("python", 3100, "/tmp/test", {
    platform: "linux", env: { PYTHON: "/usr/bin/python3" }
  });
  assert.equal(py.file, "/usr/bin/python3");
  const maven = backendLaunch("spring", 3200, "/tmp/test", { platform: "linux" });
  assert.deepEqual(maven, {
    file: "mvn", args: ["-f", "apps/backends/spring/pom.xml", "spring-boot:run"]
  });
  assert.throws(() => backendLaunch("unknown", 3200, "/tmp/demo"), /Unsupported demo backend/);
});

test("launcher never inserts test-user paths into Windows cmd.exe command string", () => {
  const path = "C:\\data files\\a & unexpected";
  const config = backendLaunch("spring", 3200, path, { platform: "win32", env: {} });
  assert.equal(config.args[3].includes(path), false);
  assert.match(config.args[3], /^mvn\.cmd /);
});
