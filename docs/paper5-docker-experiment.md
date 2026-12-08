# Paper 5 — Optional Docker Compose experiment

This is **an optional local deployment experiment**, distinct from native Windows setup and from the actual Web/Electron/MAUI UI demo. It uses the repository's existing Node and Spring Boot backends, OpenAPI-compatible document operations and one Docker-managed **local SQLite named volume**. It does **not** create one common compiled service across languages.

## Deployment boundaries

```text
127.0.0.1:13400 → Docker Node.js :3400   ─┐
                                            ├─ named volume /data/platform.sqlite
127.0.0.1:13200 → Docker Spring :3200    ─┘
```

The ports are deliberately different from native `3400` / `3200`, so the native Windows services may keep running. Both container ports are published **only on host loopback**. The Node process listens on the container interface because Docker must forward traffic to it; this is **not the host's public network interface**. It still includes local management routes, but those routes reject non-loopback container bridge peers, and a regression probe checks this behavior. Never publish port 3400 directly on `0.0.0.0` on the host.

The volume-init service sets the shared volume owner to UID 1000; Node and Spring run as **the same non-root UID**, avoiding SQLite write-permission conflicts. Both runtimes set `DZONE_STORAGE_MODE=shared` and `DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite`. Shared-mode background workers stay paused. This is **one local Docker engine with a shared volume**, not a distributed/cluster database or a recommended multi-host SQLite setup.

## Run locally

Requires a running Docker Desktop / Docker Engine with Compose v2. On Windows PowerShell, from the checkout:

```powershell
cd D:\multi-platform-arch-latest

docker compose -f deploy/docker/compose.yaml build
docker compose -f deploy/docker/compose.yaml up -d
docker compose -f deploy/docker/compose.yaml ps
```

Docker may need to download base images and Maven dependencies on the first build. Use `docker compose ... logs` to investigate failed starts.

Validate the backend identities:

```powershell
Invoke-RestMethod http://127.0.0.1:13400/health
Invoke-RestMethod http://127.0.0.1:13200/health
```

Expected runtime identities: `node`, `spring-boot`.

Then, only when you want to create a disposable test fixture (the document is deleted, but its workspace remains):

```powershell
node scripts/capture-paper5-compose.js --execute
```

The same `capturePaper5Evidence` logic is used as the native experiment, but it skips querying Node's privileged `/runtime/storage-mode` endpoint because that route is intentionally unavailable over the Docker bridge. Instead, it actually writes through Spring and reads through Node, proving shared metadata behavior. The JSON report is written to `data/runtime/paper5-docker-evidence.json` and contains the observed individual PASS/FAIL steps, timing, document IDs, cleanup and backend identity. **Do not invent a successful result if the report fails.**

To verify that metadata persists across a restart:

```powershell
docker compose -f deploy/docker/compose.yaml restart node spring
node scripts/check-paper5-compose-restart.js
```

The check confirms that the retained test workspace is readable through **both runtimes** after restart. It also checks that the Node installer/session endpoint is not available via the host-mapped Docker port.

When finished:

```powershell
docker compose -f deploy/docker/compose.yaml down
```

**Do not use `down -v` as ordinary cleanup:** removing the volume deletes the SQLite metadata. If you explicitly need a clean experiment, choose to remove the volume separately after preserving any evidence.

## What this experiment adds to Paper 5

The native run establishes interoperability of the **source-built processes** on Windows. The Compose run investigates a different architectural variable: whether containerized packaging of independent Node and Spring implementations can preserve the same API behavior and **one shared metadata file**. The two environments can be compared on correctness, startup, operation durations, restart survival and security boundaries. These do not imply performance equivalence without repeated, comparable measurements.

Do not claim that `docker compose up` exercises the actual Web/Electron/MAUI host UI, that queued work is processed, or that sharing a SQLite file provides distributed replication.

## Evidence needed for publication

- Docker/Compose and base-image versions, source commit, clean build log
- Actual `/health` runtime identities and local port bindings
- Result JSON with Spring create/update, Node readback and deletion verification
- Restart evidence showing retained workspace ID from both runtimes
- Confirmation that privileged Node runtime management URLs are rejected over the Docker bridge
- Failure and concurrency tests before extending beyond a single local Docker engine

When CI passes, link the run and its JSON artifact in the main manuscript alongside native Windows/Linux evidence, but label Docker as a **separate deployment experiment**.
