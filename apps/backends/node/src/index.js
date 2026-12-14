import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";
import { createServer } from "./server.js";
import { createSqlitePlatform } from "../../../../packages/platform/src/index.js";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const port = Number.parseInt(process.env.PORT ?? "3400", 10);
// Keep the installer-capable admin runtime local by default.
const host = process.env.DZONE_HOST ?? "127.0.0.1";
const storageMode = process.env.DZONE_STORAGE_MODE ?? "shared";
if (!["independent", "shared"].includes(storageMode)) {
  throw new Error("DZONE_STORAGE_MODE must be 'independent' or 'shared'.");
}
const databasePath = storageMode === "shared"
  ? (process.env.DZONE_SHARED_SQLITE_PATH ?? join(repoRoot, "data", "platform.sqlite"))
  : (process.env.DZONE_DATABASE_PATH ?? join(repoRoot, "data", "isolated-node.sqlite"));
const platform = createSqlitePlatform({ databasePath });
const managed = process.env.DZONE_ADMIN_MANAGED === "1";
const configPath = process.env.DZONE_ADMIN_CONFIG_PATH;
const server = createServer(platform, {
  fileStorageRoot: process.env.DZONE_FILE_STORAGE_PATH,
  getStorageMode: () => ({
    mode: storageMode,
    managed,
    databasePath,
    workers: storageMode === "shared" ? "paused" : "running"
  }),
  updateStorageMode: async (requested) => {
    if (!managed || !configPath) {
      return { changed: false, error: "Start Central Admin using npm run start:admin to change storage mode in the UI." };
    }
    if (requested === storageMode) return { changed: false, mode: storageMode };
    // Persist only the two supported modes; the supervisor supplies a fixed local file.
    await writeFile(configPath, JSON.stringify({ mode: requested }, null, 2) + "\n", "utf8");
    // Respond to the authenticated UI request before restarting.
    setTimeout(() => {
      if (workerEnabled) platform.workers.jobs.stop();
      server.close(() => {
        platform.close();
        process.exit(76);
      });
    }, 350);
    return { changed: true, mode: requested, restarting: true };
  }
});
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
