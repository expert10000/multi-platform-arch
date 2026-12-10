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
Independent prototype on .NET 10 with GTK >=4.12 (Ubuntu 24.04 or compatible). Scaffold with `dotnet new install Microsoft.Maui.Platforms.Linux.Gtk4.Templates --prerelease` then `dotnet new maui-linux-gtk4 -n DzoneMauiLinux`. Reuse MainPage XAML and HTTP client behavior from existing MAUI host only after handler compatibility check. Pin resolved prerelease package versions. Do not alter native MAUI targets.
Reference: https://learn.microsoft.com/en-us/dotnet/maui/developer-tools/platform-backends/linux-gtk4

## Uno
Independent Skia Desktop prototype targeting net10.0-desktop with X11. Scaffold using the current Uno templates and verify the desktop head uses UseX11(). Port the shared HTTP client/DTO logic, not MAUI-specific XAML or handlers. Pin SDK and packages. Reference: https://platform.uno/docs/articles/features/using-skia-desktop.html

## Acceptance
For each host: build, non-root startup, visible window, actual GUI connects to Node and Spring, matching document ID/status across APIs, restart recovery, screenshot and logs. A build or HTTP-only check is not a GUI pass. MAUI and Uno are not yet implemented containers.
