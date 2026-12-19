# DZONE Shared Platform

This workspace implements the runtime-independent platform described in the template:

- shared domain models and business services
- repository abstractions with an in-memory implementation
- SQLite persistence for the local backend runtime
- worker protocol with an in-memory queue
- OpenAPI contract as the public boundary
- Node HTTP backend as one replaceable runtime host
- Spring Boot backend as a JVM/server runtime option
- local web host for workspaces, documents, and processing jobs
- background worker lifecycle for queued jobs
- local file ingestion with document metadata stored in SQLite

The key idea is that hosts, backends, databases, and workers can change while the domain workflow and public contract stay stable.

## Project Layout

```text
contracts/
  openapi.yaml                 Public API contract
packages/
  platform/src/                Runtime-independent domain, repositories, services, workers
apps/
  backends/node/src/           Node HTTP implementation of the contract
  backends/python/             Python HTTP implementation of the same contract
  backends/spring/             Spring Boot implementation of the same contract
  hosts/admin/public/          Central admin console
  hosts/web/public/            Separate web workspace host
  hosts/electron/              Desktop host scaffold
  hosts/dotnet-desktop/        Lightweight .NET desktop host
  hosts/maui/                  Optional .NET MAUI desktop host notes
  hosts/shared/public/         Contract-named browser API client
tests/
  platform.test.js             Service-level verification
  jobWorker.test.js            Worker lifecycle verification
docs/
  architecture.md              Implementation notes
```

## Document application module examples

Every layer of the Shared Platform Explorer is now illustrated by a step from
the same document-management workflow (create, update, read, process, cleanup),
with source excerpts, highlighted responsibilities and optional live evidence.

Run the standalone, non-destructive integration example using:

```bash
npm run demo:platform
```

This verifies domain validation, application services, a test worker handler,
a real Node HTTP adapter, and SQLite persistence in a temporary directory.
See [DZone document-workflow examples](docs/dzone-document-workflow-examples.md)
for short article-ready code snippets.

## Interactive Shared Platform Explorer

Central Admin includes a **Shared Platform** tab with a source-backed architecture
diagram, guided views for domain/services/OpenAPI/repositories/workers/hosts,
links to the implementations, copyable verification commands, and an opt-in
Node document scenario. Read [the explorer guide](docs/shared-platform-explorer.md)
or [open the scalable diagram](apps/hosts/admin/public/diagrams/shared-platform-overview.svg).
This is an explanatory architecture trace, not server-side instrumentation.

The **Local Setup** tab installs optional runtimes, while the **Experiment Lab**
compares API behavior across separately stored backend implementations.

## Central Admin deployment dashboard

On Windows x64, run the checkout bootstrap from the repository root. It installs
private build tools, builds the two portable desktop packages and starts Central
Admin. Add `-Docker` to build and start the checkout's Compose backends with an
already running Docker Desktop Linux engine.

```powershell
powershell -NoProfile -File scripts/setup-portable-windows.ps1
```

Start `npm run start:admin` and open [Central Admin](http://127.0.0.1:3400/).
The dashboard lists native source launch options, the partial Docker Compose
deployment and Windows x64 portable packages for Uno Desktop and MAUI Windows.
Choose the environment, host, backend, and storage on the left. The right panel
shows backend and host status for the selected environment, along with experiment
shortcuts and logs. Each panel has its own **Compact** toggle.

![Central Admin with the deployment selector on the left and native runtime status, experiment tools, and logs on the right](docs/figures/paper5-central-admin-native-dashboard.jpg)

<details>
<summary>View the compact panels at full size</summary>

**Left panel · Deployment selector**

![Compact deployment selector with three environments, four native hosts, the shared OpenAPI contract, four backend runtimes, and SQLite storage options](docs/images/central-admin-deployment-panel.png)

**Right panel · Runtime status and evidence**

![Compact runtime status panel with four native backends, four native hosts, experiment shortcuts, and session logs](docs/images/central-admin-status-panel.png)

</details>

See the [deployment dashboard guide](docs/central-admin-deployments.md) for the
supported combinations, Compose profile URLs and limits of each status check.

## Run

```bash
npm run check:local
npm test
npm start
```

The backend listens on `http://localhost:3400` by default.
Open `http://localhost:3400` for the central admin console.
Open `http://localhost:3400/web/` for the separate web host.
Data is stored locally in `data/platform.sqlite`.
Uploaded files are stored locally under `data/files/`.

The browser hosts call the backend through `apps/hosts/shared/public/apiClient.js`, whose
operation names match `contracts/openapi.yaml`.
Processing jobs are picked up by the local worker and move from `queued` to
`running` to `completed`.

## Fresh Clone Setup

On Windows, check the local machine:

```powershell
npm run check:local
```

If prerequisites are missing, bootstrap the local developer machine:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-local.ps1
```

That script installs or repairs:

- Node.js LTS through `winget`
- Python 3.11 through `winget`
- .NET SDK 10 through `winget`
- Java 17 through `winget`
- Maven through `winget`, with an official Apache Maven archive fallback
- Electron host dependencies through `npm --prefix apps/hosts/electron install`

The optional MAUI workload is intentionally not installed by default because it is large.
Install it only when needed:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -IncludeMaui
```

Important bootstrap boundary: Node.js must exist before the dashboard can start.
After Node is installed, the Central Admin console can launch local runtimes.
Its Local Setup tab can install or repair Python, .NET SDK, Electron host
dependencies, Spring Java/Maven tooling, and the optional MAUI workload from the
web UI.

### Fresh Computer Smoke Test

Expected first run on another Windows computer:

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
npm install
npm run start:backend:node
```

Then open `http://localhost:3400/` and use the Central Admin **Local Setup** tab.
From there, install or repair Python, .NET SDK, Electron dependencies,
Spring Java/Maven tooling, and MAUI as needed.

Requirements and caveats:

- Node.js must be installed before this dashboard can run.
- Internet access is required for `winget`, Maven fallback downloads, and npm installs.
- `winget` should be available for automatic Windows tool installs.
- PowerShell script execution must be allowed for the setup scripts.
- Some installers may ask for administrator or UAC approval.
- If an installer changes `PATH`, restart the terminal before retrying a runtime.

## Comparable service and repository architecture

All four runtimes now expose the same conceptual application boundary:
HTTP adapter → language-local `DocumentService` → repository port → storage
adapter. Node shares the original JavaScript service and repository code;
Spring Boot, ASP.NET Core and Python implement equivalent responsibilities in
their own languages. See [Cross-runtime DocumentService implementation](docs/cross-runtime-document-services.md)
for exact code locations, qualification commands and limitations.

## Paper 5 — architecture, code and reproducibility

This repository includes a source-controlled [Paper 5 manuscript](docs/paper5-paper.md) explaining how the shared platform is implemented, a [public source-code viewer](docs/source-viewer/index.html) with a [Node-versus-Spring comparison](docs/source-viewer/compare.html) and a [clean Windows installation guide](docs/paper5-clean-windows-install.md) with curated line-numbered excerpts, and a [publication landing page](docs/index.html).

- [Paper 5 final DZone article (HTML)](docs/paper5-dzone.html) · [DZone HTML editor body](docs/paper5-dzone-body.html) · [publication Markdown](docs/paper5-dzone.md)
- [Paper 5 working manuscript PDF (18 December 2026)](docs/pdfs/Paper5-Repository-Manuscript-2026-12-18.pdf)
- [Native Windows and Docker evidence PDF](docs/pdfs/Paper5_Native_vs_Docker_Figures_Revised_2026-12-10.pdf)

After GitHub Pages is enabled for the project's workflow, the site is deployed under the repository's GitHub Pages project path. The workflow at [publish-paper5-pages.yml](.github/workflows/publish-paper5-pages.yml) generates a PDF edition from the manuscript. The separate editorial working draft is distributed independently; do not confuse it with the generated source-controlled edition.

**Interactive Central Admin remains local-only.** The static source viewer links public repository files and never runs software or exposes local management controls.

## Recommended first run: one Central Admin command

With Node.js 22+ installed and the repository checked out, start the managed
local admin interface using:

```powershell
npm install
npm run start:admin
```

Open `http://127.0.0.1:3400/` and choose **Local Setup**.
The wizard checks/installs Python, .NET SDK, Java/Maven (each with
confirmation), uses Shared SQLite by default (isolated storage is optional), launches all
three alternative backends from the interface, and verifies their health.
Changing storage mode restarts the managed Node backend after confirmation
and requires the other runtimes to be stopped first.

See [one-command Central Admin guide](docs/central-admin-one-command.md).
No separate PostgreSQL, Docker or SQLite installer is needed.

## One logical Shared Platform and managed backend lifecycle

The Shared Platform is one **logical** document-management architecture:
OpenAPI + domain/service/repository responsibilities. Node directly reuses
the shared JavaScript module; the three alternative runtimes have independent
language-local implementations. The default local setup uses one shared SQLite
*data store*, not a shared in-process business service.

Central Admin → **Local Setup** now includes backend lifecycle controls.
Spring Boot, ASP.NET Core and Python can be launched, stopped individually,
or stopped together when those processes were started by the Admin.
Externally launched backends are visible but protected from accidental
termination. [Updated architecture diagram](apps/hosts/admin/public/diagrams/shared-platform-overview.svg).

## Two storage modes — no PostgreSQL required

**Shared data (default):** Node, Spring Boot, ASP.NET Core and Python use
the same local `data/platform.sqlite` database through their own repository
adapters. Committed document changes are visible to other backends on their
next read. Electron, web and MAUI clients poll for updates while active.
**Isolated data (advanced testing):** Node uses a private
`data/isolated-node.sqlite`; the other backends use independent in-memory
stores. No cross-backend replication occurs in that mode.
No separate database server or Docker installation is required.

Existing explicit mode selections in `data/runtime/admin-storage.json` remain
in force. The former default shared file `data/shared-platform.sqlite` is not
silently migrated: set `DZONE_SHARED_SQLITE_PATH` to it if you need that data.
Stop every backend before changing SQLite database paths.

Try both modes with `npm run demo:storage` (Node + Python), or the full
four-runtime cross-language experiment with `npm run demo:storage:all` after
installing Java/Maven and .NET 10. The Central Admin Experiment Lab also
offers an Independent / Shared SQLite selector. The shared UI run requires
all four backends to have been started with the same SQLite path.

See [two storage modes and Windows setup](docs/dual-storage-mode-experiments.md)
and [storage topology Figure 5](docs/figures/storage-modes.svg).

## Document Flow demo modes and run history

Central Admin → **Document Flow** now offers three optional data behaviors:

- **Reuse existing document** (default): resets and updates the same tagged document; three runs leave one document.
- **Create new document each run**: creates a new fixture with its own document ID and preserves earlier runs.
- **Temporary experiment**: creates a fixture, verifies it through a second API client, then deletes that fixture and verifies its absence. An interrupted manual sequence may require cleanup.

Full walkthrough runs are recorded in **Run History** with timestamp, selected mode,
backend, document ID, outcome, cleanup status, and duration. The most recent
20 records are stored in the browser's localStorage, not in the shared SQLite
database. Clearing history never deletes documents. A successful API readback
is not a native Electron or MAUI UI test.

## Backends

Run the Node backend and bundled web host:

```bash
npm run start:backend:node
```

Run the dependency-free Python backend:

```bash
npm run start:backend:python
```

Run the Spring Boot backend after installing JDK 17+ and Maven:

```bash
npm run start:backend:spring
```

The Spring Boot backend listens on `http://localhost:3200` by default.

Run the ASP.NET Core backend after installing the .NET SDK:

```bash
npm run start:backend:aspnet
```

The ASP.NET Core backend listens on `http://localhost:3300` by default.

All backends expose the same OpenAPI route surface and use one local SQLite
metadata database by default. In isolated testing, the Python and Spring Boot
backends use their independent in-memory stores. Uploaded file bytes remain
in backend-specific file directories, not the shared metadata database. Backends allow cross-origin requests so
hosts can be served separately and point their API client at any compatible
backend URL.

## Backend Choice

Use Node as the local/default dashboard backend, especially for desktop launcher
workflows and quick local development. Use Spring Boot for shared/server
deployments where JVM operations, enterprise integrations, and Java ecosystem
tooling are preferred. Desktop hosts should not be hardwired to one backend:
keep `DZONE_BACKEND_URL` as the switch so a desktop can use Node locally or
Spring Boot when connected to a shared service.

For cross-host document updates, Electron and MAUI may connect to the same
backend or to different local backends using the shared SQLite file. Electron
can edit metadata; MAUI refreshes its document list periodically while open.
Cross-backend consistency means shared committed database state, **not**
replication between independent databases or real-time push notifications.

The Central Admin **Document Flow** tab runs a sample create, update, stored
resource check, and second-client read against the backend serving the dashboard.
**Run Demo** opens a five-stage walkthrough; **Run Again** replays it. The
individual step buttons expose each request, and the launch buttons open
Electron and MAUI on that same backend when their local tooling is installed.
The walkthrough uses dashboard API clients, not automated clicks inside the
desktop apps. Re-running it reuses the `Cross-Host Demo` workspace and tagged
sample document.

![Central Admin document flow walkthrough](docs/images/document-flow-walkthrough.png)

The diagram below shows the intended Electron-to-MAUI flow through the shared
contract. With the default shared-data configuration, different backend URLs can read
and update the same document metadata when all processes use the same local
SQLite file. The illustrated walkthrough still uses the dashboard backend.

![Cross-host document synchronization diagram](docs/images/cross-host-document-synchronization.png)

## Hosts

Run the default lightweight .NET desktop host:

```bash
npm run start:host:dotnet-desktop
```

Run the Electron desktop host after installing its local dependencies:

```bash
cd apps/hosts/electron
npm install
npm start
```

By default the Electron host talks to `http://localhost:3400`. Set
`DZONE_BACKEND_URL` to point it at another compatible backend.

The optional .NET MAUI host is not required for a default clone. Install it only
when you want to build the MAUI desktop/mobile path:

```bash
npm run setup:host:maui
```

The Admin console also exposes this as an explicit `Install MAUI` setup action.
It runs the same helper script and does not install anything until clicked. Use
`Setup Status` on the same card to see the last installer output.

Check the optional workload without installing:

```bash
npm run check:host:maui
```

Run the optional MAUI desktop host after the workload is installed:

```bash
npm run start:host:maui
```

Example:

```bash
curl http://localhost:3400/health
curl http://localhost:3400/workspaces
```

To use a different database file:

```bash
DZONE_SHARED_SQLITE_PATH=/path/to/platform.sqlite npm start
```

## Architecture

```text
Application Host
      |
      v
OpenAPI Contract
      |
      v
Backend Runtime
      |
      v
Application Services
      |
      v
Repository Abstractions + Worker Protocols
```

The default local implementation persists document metadata in shared SQLite. In-memory repositories remain available for isolated tests. Other database technologies require explicit repository adapters and contract tests.

