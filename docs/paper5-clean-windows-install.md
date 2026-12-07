# Paper 5 — Clean Windows 11 installation and reproduction

This guide is the *manual counterpart* to Central Admin's Guided Setup. It describes a clean VM, the development tools installed **once**, the **build and run** commands used repeatedly, and the evidence to collect before publication. Run commands in **PowerShell**. A request to install software is not an observed successful installation.

## 0. VM baseline and evidence folder

Use a clean Windows 11 x64 VM with network access and enough free space for .NET MAUI workloads and Maven/Node caches. Start PowerShell, check Windows and WinGet, and create a log folder.

```powershell
$PSVersionTable.PSVersion
Get-ComputerInfo | Select-Object WindowsProductName, WindowsVersion, OsBuildNumber
winget --version
New-Item -ItemType Directory -Force C:\DZONE\evidence
```

Record Windows and PowerShell versions, VM snapshot identity, CPU/RAM, installation time, and whether virtualization or elevated permissions were used. A clean snapshot before tools and another after prerequisites are useful.

## 1. One-time Git and Node prerequisites

```powershell
winget install --id Git.Git --exact --accept-package-agreements --accept-source-agreements
winget install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements
```

Reopen PowerShell after installers update PATH.

```powershell
git --version
node --version
npm --version
```

Node.js is needed to start Central Admin. The Spring Boot backend itself is independently runnable with Java/Maven.

## 2. Clone and initialize the application

```powershell
New-Item -ItemType Directory -Force C:\DZONE
git clone https://github.com/expert10000/multi-platform-arch.git C:\DZONE\multi-platform-arch
cd C:\DZONE\multi-platform-arch
git rev-parse HEAD
npm install
npm run check:local
```

Use the specific Git commit SHA in a published experiment log. Re-running these steps in an already populated directory requires `git pull`, not another clone. The repository provides `scripts/setup-local.ps1` for guided installation; the following manual alternatives deliberately make each dependency explicit.

## 3. Spring Boot backend — Java and Maven

### Install prerequisites once

```powershell
winget install --id Microsoft.OpenJDK.17 --exact --accept-package-agreements --accept-source-agreements
winget search --id Apache.Maven --exact
winget install --id Apache.Maven --exact --accept-package-agreements --accept-source-agreements
```

**Maven availability varies across WinGet sources.** If the Maven package cannot be resolved, use the repository's official-archive fallback, which performs checksum verification and configures the environment:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-spring-tooling.ps1
```

After reopening PowerShell:

```powershell
java -version
javac -version
mvn -version
```

### Build and run — two Maven commands

```powershell
mvn -B -f apps/backends/spring/pom.xml clean package
mvn -f apps/backends/spring/pom.xml spring-boot:run
```

In another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:3200/health
```

The expected JSON fields are `ok: true` and `runtime: "spring-boot"`. The development start command also exists as `npm run start:backend:spring`.

For a reproducible build output file:

```powershell
mvn -B -f apps/backends/spring/pom.xml clean package 2>&1 |
  Tee-Object -FilePath C:\DZONE\evidence\spring-build.log
```

## 4. Node.js backend and Central Admin

After the one-time `npm install` in the repository root:

```powershell
npm run start:admin
```

Open `http://127.0.0.1:3400/` in a browser. This launches the managed Node backend and the local Architecture Explorer. On a separate test where the Admin supervisor is **not** already running:

```powershell
npm run start:backend:node
```

Do not start two processes using port 3400. The backend verification endpoint is:

```powershell
Invoke-RestMethod http://127.0.0.1:3400/health
```

## 5. ASP.NET Core backend

Install .NET SDK 10 and reopen PowerShell:

```powershell
winget install --id Microsoft.DotNet.SDK.10 --exact --accept-package-agreements --accept-source-agreements
dotnet --version
dotnet --list-sdks
```

Build and run:

```powershell
dotnet build apps/backends/aspnet-core/DzoneAspNetCoreBackend.csproj --configuration Release
npm run start:backend:aspnet
```

Verify `http://127.0.0.1:3300/health`. The start script runs the ASP.NET Core backend, not MAUI.

## 6. Python backend

Install Python 3.11 and reopen PowerShell:

```powershell
winget install --id Python.Python.3.11 --exact --accept-package-agreements --accept-source-agreements
python --version
npm run start:backend:python
```

Verify `http://127.0.0.1:3100/health`. The repository's Python backend uses the standard-library HTTP server; its local start does not require a separate Python web framework installation.

## 7. Electron desktop host (optional)

From the repository root:

```powershell
npm --prefix apps/hosts/electron install
npm run start:host:electron
```

Start a compatible backend first. Verify the Electron window is visible and its reported backend URL matches the chosen runtime. **Starting Electron is not proof of successfully reading a document through its UI.**

## 8. .NET MAUI Windows host (optional)

Install the .NET SDK 10 from Section 5, then:

```powershell
dotnet workload install maui
dotnet workload list
dotnet build apps/hosts/maui/DzoneMauiHost/DzoneMauiHost.csproj -f net10.0-windows10.0.19041.0
npm run start:host:maui
```

The MAUI workload may need additional Windows build components, workload packs, and restarts in a minimal VM. The repo provides `scripts/install-maui-workload.ps1` for inventory checking and installation. MAUI is an **application host**, not a document backend; run Node or Spring first.

Verify the native window itself, connect it to the correct backend, and read the expected document in the UI. Do not equate the HTTP-only Guided Document Demo with a native-window acceptance test.

## 9. Shared SQLite: no server installation

The default same-machine metadata database is `data/platform.sqlite`. It is created and accessed by runtime-specific SQLite adapters; you do **not** install a SQLite database server, Docker, or PostgreSQL.

Verify the chosen storage mode and the database path in Central Admin. A useful cross-runtime check is to create/update a document through Spring, read the same document ID from Node or Python, and verify identical title and status. This is stronger evidence than observing only `GET /health`.

If backends target different files or isolated storage, the cross-runtime readback **must not be claimed successful**. In shared mode, worker processing is paused pending cross-process job-claim safeguards; an accepted processing job does not prove extraction completed.

The repository includes:

```powershell
npm run demo:storage:all
```

Run it only after all four backends' prerequisites are available.

## 10. Run the interactive Explorer and Guided Document Demo

With Central Admin running, open `http://127.0.0.1:3400/`. On Architecture Explorer select, for example, **Host: Web** and **Backend: Spring Boot**. The compact overlay shows readiness and any missing tool/launch action; each installation and process launch requires explicit approval.

After readiness, **Run Document Demo** offers three modes: Reuse/overwrite the dedicated fixture, Create new, and Temporary (verify then delete). Record the selected host, **Central Admin as the actual HTTP caller**, selected backend and URL, document ID, workspace ID, returned status, processing job ID and cleanup outcome.

For a native UI acceptance test, separately show the selected document in Electron or MAUI.

## 11. Evidence for the DZone paper

Save a table with: VM state/commit, command, expected result, observed result, exit code, log path, and PASS/FAIL. Capture these figures from real executions:

1. Clean Windows baseline and tool versions.
2. Spring Maven build with a successful return and `/health` runtime identity.
3. Architecture Explorer route selection and the small setup overlay.
4. Guided Document Demo result displaying selected host, actual API caller and backend.
5. Native MAUI readback and cross-runtime SQLite readback (only when actually verified).

**Publication gate:** these instructions are derived from repository code; VM-specific results are not claimed until the clean VM has actually completed them.
