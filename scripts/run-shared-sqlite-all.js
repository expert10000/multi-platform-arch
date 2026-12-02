import { spawnSync } from "node:child_process";

// Explicit opt-in; requires Java/Maven and .NET 10 installed locally.
const child = spawnSync(process.execPath, ["--test", "tests/sharedSqliteModes.test.js"], {
  env: { ...process.env, DZONE_INTEROP_ALL: "1" },
  stdio: "inherit"
});
process.exitCode = child.status ?? 1;
