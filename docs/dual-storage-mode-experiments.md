# Shared database by default, isolated databases for experiments

One local SQLite database is the normal document store; all four backends
can access its committed metadata through independent repository adapters.
No PostgreSQL, Docker or separate database installation is required.
The document API, four language-local DocumentService implementations, and
repository interfaces remain the same in both modes.

| Mode | Node.js | Spring Boot | ASP.NET Core | Python |
|---|---|---|---|---|
| B: shared (default) | one common `data/platform.sqlite` file | same file via SQLite JDBC | same file via Microsoft.Data.Sqlite | same file via stdlib sqlite3 |
| A: independent (advanced tests) | private SQLite `data/isolated-node.sqlite` | in memory | in memory | in memory |

Only use shared mode on **the same local computer**, with the **same absolute
path**. SQLite is an embedded file, not a network database service.
All runtimes keep their own HTTP endpoints (3400, 3200, 3300, 3100).
The default database path is `data/platform.sqlite` from the repository root.
A custom `DZONE_SHARED_SQLITE_PATH` must be identical across runtimes.
Previously created `data/shared-platform.sqlite` files are not moved automatically.
Existing saved Central Admin selections are retained.

## Fast, standalone demonstrations (no server installation)

From the repository root with Node.js 22+ and Python available:

```powershell
npm run demo:storage
```

This automatically starts isolated Node and Python servers, runs **both**
independent and shared scenarios, validates cross-runtime visibility, and
removes the temporary database. It does not modify existing workspaces.

For all four runtimes, also install JDK 17+ with Maven and .NET SDK 10:

```powershell
npm run demo:storage:all
```

This runs both modes, but the shared scenario executes a single document
journey across four HTTP implementations:

1. Node creates a workspace and document.
2. Spring Boot updates that exact document ID to `review`.
3. ASP.NET Core reads the updated title, status and tags.
4. Python queues an `extract-text` job linked to that document.
5. Node reads the Python job with status `queued`.
6. Node deletes the temporary document and Python confirms it disappeared.

These scripts use temporary files, local random ports, and explicit process
cleanup. They **do not** install tools or launch the desktop applications.
They are repeatable acceptance experiments rather than latency benchmarks.

## Interactive Experiment Lab — both modes

Start the local backends manually, then open
`http://127.0.0.1:3400/` → **Experiment Lab**.

**Mode A**, an advanced isolated testing option, runs a contract scenario per backend.
**Mode B**, the default shared data setup, runs the above single cross-backend workflow. It requires *all four
backends* to be running with the same shared-file configuration. The UI
does not silently modify running processes or switch their storage modes.

### Windows shared-mode setup

For an explicit custom shared database, in **each** of four PowerShell terminals, from the repo root, set:

```powershell
$env:DZONE_STORAGE_MODE = 'shared'
$env:DZONE_SHARED_SQLITE_PATH = 'D:\multi-platform-arch-latest\data\shared-platform.sqlite'
```

The `DZONE_STORAGE_MODE=shared` setting shown above is optional on new
clones; it is explicit here to make the experiment reproducible. The custom
shared path is required only when overriding the default file. Then run one
process per terminal:

```powershell
npm run start:backend:node
npm run start:backend:spring
npm run start:backend:aspnet
npm run start:backend:python
```

Use exactly the same database-file path in each process. The common schema is
the existing Node SQLite layout with `workspaces`, `documents` and `jobs`
tables. The adapters preserve JSON tags and UTC timestamp values. SQLite's
busy timeout allows short concurrent waits; the demo sends operations in
sequence and uses a rollback journal rather than WAL.

### Windows independent-mode setup

Explicitly set `DZONE_STORAGE_MODE=independent`; leaving it unset now selects shared storage.
The isolated repositories and worker behavior remain in use. The Experiment
Lab demonstrates contract equivalence *without* shared document visibility.

## Local Central Admin lifecycle controls

Open Central Admin from `npm run start:admin`, then use **Local Setup**.
The **Backend Runtime Controls** panel appears below the SQLite mode toggle
and before the installer cards. It lists Spring Boot, ASP.NET Core and Python
with running/stopped state and whether the process belongs to this Admin.
Use **Stop** or **Stop all managed backends**, each requiring confirmation,
then refresh health before switching the SQLite mode.

Backends launched in an external terminal remain externally owned; they are
reported as such and cannot be stopped by Central Admin. Close those processes
in their original terminals. The Node Admin process itself stays running.

## Boundaries and safety

- **No automatic worker execution in shared mode.** Existing workers do not
  provide an atomic cross-process claim. Leaving jobs `queued` avoids two
  runtimes silently executing one job. This mode demonstrates submission and
  cross-backend visibility, not completed content extraction.
- Workspaces created by the interactive Lab may remain after its temporary
  document is removed. Deleting a document cascades to its jobs in SQLite.
- File metadata is shared; uploaded file **bytes** still use backend-specific
  file roots and are not transparently shared between hosts.
- Concurrent readers and brief writers can use a local SQLite database. This
  is not a horizontally scaled server database or a recommendation to share
  SQLite files over SMB/NFS/cloud mounts.
- A service/repository-layer refactor is required first: PR #8 remains the
  parent of this implementation. Do not merge the child before PR #8.
- The demo does not cover distributed transactions, high-contention load,
  concurrent worker processing, auth across server instances, or multi-host
  production deployments.

## Paper treatment

Present Mode A as the **contract-compatibility baseline** and Mode B as a
**same-machine data-interoperability experiment**. The architectural
invariants are the same HTTP contract and each runtime's DocumentService
boundary. Repository implementations and storage topology change.

Figure 4 should show either four independent stores or one shared SQLite file,
never claim that the shared mode implies direct business-source reuse.
