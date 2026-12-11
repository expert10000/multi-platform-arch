# Desktop containers — exploratory track

Status: unbuilt / unverified. Keep the accepted Node/Spring compose baseline unchanged.
Use synthetic demo data only. The optional noVNC endpoint is unauthenticated and bound to host loopback; do not expose it remotely or use it for sensitive data.

## Electron
```powershell
docker compose -f deploy/docker/compose.yaml -f deploy/docker/desktop.compose.yaml --profile electron up --build -d
docker compose -f deploy/docker/compose.yaml -f deploy/docker/desktop.compose.yaml --profile electron logs electron
```
Open http://127.0.0.1:16081/vnc.html and connect. Verify actual renderer, Node health and document listing, then connect to http://spring:3200 and compare IDs. If Chromium sandbox or API CORS fails, record the error rather than disabling security. Do not mount Docker socket.
Stop using the same two Compose files and profile with down (never down -v for retained data).

## MAUI GTK4
Independent prototype on .NET 11 with GTK >=4.12 (Ubuntu 24.04 or compatible). Scaffold with `dotnet new install Microsoft.Maui.Platforms.Linux.Gtk4.Templates@0.1.0-preview.16.26607.2` then `dotnet new maui-linux-gtk4 -n DzoneMauiLinux`. Reuse MainPage XAML and HTTP client behavior from existing MAUI host only after handler compatibility check. Pin resolved prerelease package versions. Do not alter native MAUI targets.
Reference: https://learn.microsoft.com/en-us/dotnet/maui/developer-tools/platform-backends/linux-gtk4

## Uno
Independent Skia Desktop prototype targeting net10.0-desktop with X11. Scaffold using the current Uno templates and verify the desktop head uses UseX11(). Port the shared HTTP client/DTO logic, not MAUI-specific XAML or handlers. Pin SDK and packages. Reference: https://platform.uno/docs/articles/features/using-skia-desktop.html

## Acceptance
For each host: build, non-root startup, visible window, actual GUI connects to Node and Spring, matching document ID/status across APIs, restart recovery, screenshot and logs. A build or HTTP-only check is not a GUI pass. MAUI and Uno containers have been implemented; current upgraded builds require qualification.

## EXP-01–08 execution matrix (prototypes committed, runtime results pending)

| ID | Action | Required evidence |
|---|---|---|
| EXP-01 | Launch electron profile and open port 16081/vnc.html | Actual Electron window |
| EXP-02 | Connect Electron to http://node:3400 and http://spring:3200 | Both runtime indicators and document data |
| EXP-03 | Launch maui profile, open 16082/vnc.html | GTK4 probe page (not full native MAUI page) |
| EXP-04 | Click Node and Spring in MAUI probe | Both health responses and matching document IDs |
| EXP-05 | Launch uno profile, open 16084/vnc.html | Skia desktop probe window |
| EXP-06 | Click Node and Spring in Uno probe | Both health responses and matching document IDs |
| EXP-07 | Create a uniquely titled synthetic document in Electron, update to review, then compare full ID and status in MAUI and Uno (and API) | Screenshots plus API readback |
| EXP-08 | Launch uno-wasm profile, open 16083/ | Actual WebAssembly probe and same readback |

Run from repo root in PowerShell:
```powershell
$compose = @("-f","deploy/docker/compose.yaml","-f","deploy/docker/desktop.compose.yaml")
docker compose @compose --profile electron up --build -d
docker compose @compose --profile maui up --build -d
docker compose @compose --profile uno up --build -d
docker compose @compose --profile uno-wasm up --build -d
docker compose @compose --profile "*" ps
docker compose @compose --profile "*" logs --no-color > desktop-experiment.log
```
Historically the .NET profiles generated templates at startup. The upgraded images pin templates and publish during image construction; record resolved versions. The MAUI prototype uses MAUI controls and the existing contract but does not port the entire Windows host. Uno desktop and WASM share the same probe source. WASM uses a bounded same-origin document API proxy; no management endpoints are exposed. These are development containers, not production deployments. No experiment is marked PASS until real GUI evidence is recorded.

## Workspace UI upgrade
User-observed graphical launches: Electron, MAUI GTK4, Uno Desktop; user reports Uno API and WASM working. Full cross-backend document identity acceptance remains pending. New MAUI/Uno interfaces share PlatformClient.cs and provide backend selection, counts, workspace creation, document creation/editing, tags, status and explicit refresh. Uno desktop uses Release mode. WASM proxy now allows bounded same-origin synthetic document writes; no runtime admin routes. Retest each upgraded host before claiming acceptance. Use a single synthetic workspace and document; create with Electron, read with MAUI through Spring, edit with Uno Desktop through Node, refresh Uno WASM through Spring and compare full IDs/status. Capture screenshots and API readbacks. No automatic synchronization or file upload/worker completion claimed.

## EXP-07–12 qualification gates (new implementation, not yet accepted)

| Gate | Implementation | Acceptance evidence |
|---|---|---|
| 07 | Shared document workflow and check-desktop-hosts.js | Same ID, title, workspace and review state in all four real UIs plus API evidence |
| 08 | Uno WASM read/write proxy | Browser create/edit/read; forbidden admin path rejected |
| 09 | Four-second automatic read refresh on MAUI and Uno while not editing | External update appears without click; entered text is not overwritten; New document clears editor and resumes refresh |
| 10 | Styled workspace panels, document cards, selection, editing and connection timestamps | Screenshots of all four hosts at normal desktop size |
| 11 | Precompiled launches, stale X11 cleanup, init and HTTP healthchecks | Restart each host without NuGet downloads; HTTP healthy and real GUI reconnects |
| 12 | Multi-stage .NET runtime images | Successful builds, no SDK in runtime, record image size before/after |

From repository root, build one host at a time, checking exit codes before recreating its container. The healthchecks only establish HTTP readiness, not GUI functionality. Run `node scripts/check-desktop-hosts.js <document-id>` after the manual cross-host workflow; its JSON explicitly records guiVerified:false. Keep screenshots separately. Refresh is paused while an editor is selected or text is entered; this is polling, not push synchronization. The experimental images retain loopback-only exposure and the Electron sandbox. No production readiness claim.
