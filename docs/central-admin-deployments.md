# Central Admin deployment dashboard

From a Windows x64 clone, run this command from the repository root:

```powershell
powershell -NoProfile -File scripts/setup-portable-windows.ps1
```

The bootstrap downloads a private Node and .NET SDK, installs the MAUI Windows
workload, builds the Windows packages and starts Central Admin. Everything the
bootstrap installs stays inside the clone. The first run needs internet access.
Use `-SetupOnly` to build and install without starting Central Admin, or
`-Rebuild` to replace the application packages after a source update. Close any
running portable app before rebuilding it.

If you already have Node.js 22 or later and want to run the native console
directly, use:

```powershell
npm install
npm run start:admin
```

Open [Central Admin](http://127.0.0.1:3400/). Choose **Native Windows**,
**Docker Desktop**, or **Portable Windows**, then select an application host,
backend and storage mode. Use the launch action or the storage configuration
panel to apply changes. The **Architecture Explorer** tab is separate from
the deployment dashboard; **Experiment Lab** contains contract scenarios and
cross-runtime readback.

| Application host | Native source launch | Docker Compose |
| --- | --- | --- |
| Web | Browser workspace served by the local Node process | Browser workspace served by the Node container |
| Electron | Desktop application with local Electron dependencies | `electron` profile, [noVNC on port 16081](http://127.0.0.1:16081/vnc.html) |
| .NET Desktop | WPF application on Windows | No service defined |
| MAUI Windows | Windows application with the optional .NET MAUI workload | No service defined |
| MAUI GTK4 | No native launcher in the checkout | Experimental `maui` profile, [noVNC on port 16082](http://127.0.0.1:16082/vnc.html) |
| Uno Desktop | No native launcher in the checkout | Skia probe in the `uno` profile, [noVNC on port 16084](http://127.0.0.1:16084/vnc.html) |
| Uno WASM | No native launcher in the checkout | Browser probe in the `uno-wasm` profile, [port 16083](http://127.0.0.1:16083/) |

## Native

Node.js (`3400`), Spring Boot (`3200`), ASP.NET Core (`3300`) and Python (`3100`)
have local launch paths. Use **Configure & launch application** for the selected
Web, Electron or MAUI Windows route. The dashboard's .NET Desktop launch action
uses the local Node backend. The WPF project also accepts `DZONE_BACKEND_URL`
when launched from the command line. [WPF launch instructions](../apps/hosts/dotnet-desktop/README.md).

By default the native runtimes share `data/platform.sqlite`. In isolated mode,
Node uses `data/isolated-node.sqlite` and the other runtimes use individual
in-memory stores. Use **Setup & Runtimes** to install prerequisites, apply a
storage change and manage locally started backends. [Local onboarding and storage instructions](central-admin-one-command.md).

The dashboard uses local backend status and HTTP health to report observed
runtime state. Confirm a desktop window and its backend connection in the
application. The **Experiment Lab** targets the native backend ports for
document API experiments. The **Cross-runtime readback** panel separately supports
Native Windows and Docker Desktop.

## Docker

The base Compose project publishes Node on `13400` and Spring Boot on `13200`.
Both use `/data/platform.sqlite`. The base project mounts a named volume.
The optional `python` and `aspnet` profiles publish ports `13100` and `13300`
and use the same shared SQLite database. Docker uses shared storage.

Run from the repository root with Docker Engine or Docker Desktop and Compose.

```powershell
docker compose -f deploy/docker/compose.yaml up --build -d
```

For checkout-local Docker data, use the Windows bootstrap with `-Docker`.
Optionally add `-DockerProfile uno`, `-DockerProfile maui`, `-DockerProfile python`,
or `-DockerProfile aspnet` for the extra services. The bootstrap includes the
checkout Compose override and stores the Docker database and uploads in
`data/docker/` in this clone. An
existing clone using the original named volume keeps its data under that Compose
project. Both projects publish the same host ports, so run one at a time.
Docker Desktop and its engine-managed image cache are machine prerequisites.

Open the [Docker Web workspace with Node](http://127.0.0.1:13400/web/). Select a
Docker route in Central Admin to open a configured application. To start
Electron along with the original base services from the command line, run:

```powershell
docker compose -f deploy/docker/compose.yaml -f deploy/docker/desktop.compose.yaml --profile electron up --build -d
```

In Electron, use `http://node:3400` or `http://spring:3200` in the backend field.
The MAUI GTK4 and Uno probes provide Node.js and Spring Boot controls inside the
application. Treat these profiles as exploratory local builds. Their loopback
noVNC endpoints are unauthenticated and intended for synthetic demo data.
[Desktop profile and GUI qualification guide](experiments/docker-desktop-hosts.md).

Check container state from [native Central Admin](http://127.0.0.1:3400/) with the
Docker CLI using the local engine. Central Admin launched by the bootstrap checks
the checkout Compose project. The direct `npm` launch checks the original project.
The containerized dashboard on port `13400` can't query that status through the Docker
bridge. The Node image has no Docker CLI or Docker socket mount.

A running container confirms a running container process. Use `/health` on
published backend ports to confirm runtime identity and open each supported host
to verify its UI. To exercise shared metadata and persistence, follow the
[Compose API and restart checks](paper5-docker-experiment.md).

### Cross-runtime readback

From native Central Admin, open **Experiment Lab → Cross-runtime readback**,
choose **Docker Desktop** and load documents. All four services must be running
for a 4/4 result. Create a synthetic demo document via the Docker Web workspace
if the Docker database is empty. Select that document and verify across all four
runtimes. Export JSON to preserve the environment, endpoints, observed metadata
and per-request timings. Switching environments clears the current selection and
report; export evidence first. The panel never changes documents, starts containers
or falls back to native endpoints. Matching metadata alone does not establish physical
database identity or prove desktop GUI qualification. Single timings are not benchmarks.

For the Paper 5 host/backend matrix and separate HTTP and window checks, see
[Docker interoperability qualification](paper5-docker-interoperability-matrix.md).

## Portable

Portable mode launches **Uno Desktop** and **MAUI Windows** from self-contained,
unpackaged Windows x64 folders. The runtime files travel with the application.
Choose the backend location and runtime in Central Admin. **Docker Desktop** is
the default location. Start the selected service in **Docker deployment** or run
the checkout bootstrap with `-Docker` for Node.js and Spring Boot. Central Admin
checks the selected service and passes its published address to the app on launch.
Choose **Native Windows** to use a native backend, including the Node.js backend
that runs Central Admin. The selected backend controls where documents are saved.

The checkout bootstrap builds both packages automatically. To publish manually
with an existing .NET 10 SDK, install its `maui-windows` workload and run the
publisher from the repository root:

```powershell
dotnet workload install maui-windows
powershell -NoProfile -File scripts/publish-portable-windows.ps1
```

Use `-HostApp uno` or `-HostApp maui` to build one app. Use `-DotnetPath` to select
the SDK executable, including the executable used to install the MAUI workload.
The publisher writes these folders and archives under `dist/portable/win-x64`:

| Host | Executable | Archive |
| --- | --- | --- |
| Uno Desktop | `uno/DzoneUno.exe` | `uno-win-x64.zip` |
| MAUI Windows | `maui/DzoneMauiHost.exe` | `maui-win-x64.zip` |

To run from ZIP, extract both complete folders under the same directory. To use
that directory from Central Admin, set `DZONE_PORTABLE_ROOT` to its absolute
path before starting `npm run start:admin`. The default path is
`dist/portable/win-x64` in the checkout.

Open the native Central Admin, choose **Portable Windows**, select Uno Desktop or MAUI
Windows and the backend location and runtime, then use **Launch**. The host cards distinguish the
presence of package files from a process observed after launch. Confirm the
connection and document workflow in the app window. Use **Refresh packages** to
check process state after closing an app. Other portable host and backend
packages remain outside this release.

For the separate, SDK-free target-machine experiment, see the
[Paper 5 clean Windows portable client acceptance protocol](paper5-portable-windows-acceptance.md).
