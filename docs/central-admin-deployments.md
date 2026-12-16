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

Open [Central Admin](http://127.0.0.1:3400/). Choose **Native**, **Docker** or
**Portable**, then select an application host, backend and storage mode. The
selected configuration shows the available action. **Refresh status** checks the
available runtime status in the selected environment. Use the launch action or
the storage configuration panel to apply changes.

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
document API experiments.

## Docker

The base Compose project publishes Node on `13400` and Spring Boot on `13200`.
Both use `/data/platform.sqlite` in the same Docker named volume. Compose
defines shared storage for these two backends. ASP.NET Core, Python and isolated
storage have no Compose configuration in this checkout.

Run from the repository root with Docker Engine or Docker Desktop and Compose.

```powershell
docker compose -f deploy/docker/compose.yaml up --build -d
```

For checkout-local Docker data, use the Windows bootstrap with `-Docker`.
Optionally add `-DockerProfile uno`, `-DockerProfile maui`, or another profile
listed below. The bootstrap includes `deploy/docker/checkout.compose.yaml` and
stores the Docker database and uploads in `data/docker/` in this clone. An
existing clone using the original named volume keeps its data under that Compose
project. Both projects publish the same host ports, so run one at a time.
Docker Desktop and its engine-managed image cache are machine prerequisites.

Open the [Docker Web workspace with Node](http://127.0.0.1:13400/web/) or
[with Spring Boot](http://127.0.0.1:13400/web/?backend=spring). To start an optional
desktop profile, use its command from the dashboard. For example, to start
Electron along with the base services, run:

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

## Portable

Portable mode launches **Uno Desktop** and **MAUI Windows** from self-contained,
unpackaged Windows x64 folders. The runtime files travel with the application.
Each app connects to a native backend using the address selected in the dashboard.
Run the backend separately as needed. Its existing storage configuration controls
where documents are saved. Selecting Node.js uses the Central Admin backend that
the bootstrap starts. Backend changes made inside a portable app last for that
session.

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

Open the native Central Admin, choose **Portable**, select Uno Desktop or MAUI
Windows and the backend, then use **Launch**. The host cards distinguish the
presence of package files from a process observed after launch. Confirm the
connection and document workflow in the app window. Use **Refresh status** to
check process state after closing an app. Other portable host and backend
packages remain outside this release.

For the separate, SDK-free target-machine experiment, see the
[Paper 5 clean Windows portable client acceptance protocol](paper5-portable-windows-acceptance.md).
