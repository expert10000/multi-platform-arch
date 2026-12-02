import { join } from "node:path";
import { createServer } from "./server.js";
import { createSqlitePlatform } from "../../../../packages/platform/src/index.js";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
// Keep the installer-capable admin runtime local by default.
const host = process.env.DZONE_HOST ?? "127.0.0.1";
const storageMode = process.env.DZONE_STORAGE_MODE ?? "independent";
if (!["independent", "shared"].includes(storageMode)) {
  throw new Error("DZONE_STORAGE_MODE must be 'independent' or 'shared'.");
}
const databasePath = storageMode === "shared"
  ? (process.env.DZONE_SHARED_SQLITE_PATH ?? join(process.cwd(), "data", "shared-platform.sqlite"))
  : (process.env.DZONE_DATABASE_PATH ?? join(process.cwd(), "data", "platform.sqlite"));
const platform = createSqlitePlatform({ databasePath });
const server = createServer(platform);
// Shared mode is intentionally a single-writer document interoperability demo.
// Do not auto-consume cross-runtime jobs until an atomic job-claim protocol exists.
const workerEnabled = storageMode !== "shared";
if (workerEnabled) platform.workers.jobs.start();

function shutdown() {
  if (workerEnabled) platform.workers.jobs.stop();
  server.close(() => {
    platform.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(port, host, () => {
  console.log(`DZONE API on http://${host}:${port} — storage ${storageMode} (${databasePath}); workers ${workerEnabled ? "enabled" : "paused"}`);
});
