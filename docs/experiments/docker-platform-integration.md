# EXP-14 / EXP-15 first integration slice
Use native Central Admin (npm run start:admin, http://127.0.0.1:3400/admin/). Architecture Explorer now has a Docker deployment panel. Refresh status; start, stop, restart and view logs for fixed service names. Commands run only behind existing loopback, same-origin and token checks. No socket mount, arbitrary shell, build, volume removal or remote management. Build images explicitly in terminal. Existing two-backend Compose file unchanged.

From repository root (PowerShell):
```powershell
$c = @("-f","deploy/docker/compose.yaml","-f","deploy/docker/desktop.compose.yaml","-f","deploy/docker/extended.compose.yaml")
docker compose @c --profile python build python
docker compose @c --profile aspnet build aspnet
docker compose @c --profile python --profile aspnet up -d python aspnet
Invoke-RestMethod http://127.0.0.1:13100/health
Invoke-RestMethod http://127.0.0.1:13300/health
```
Shared metadata path /data/platform.sqlite on existing named volume; workers paused. Native independent Python and ASP.NET modes are in-memory, not isolated persistent SQLite. Docker isolated mode is not implemented. File payload directories are separate. Host selection for new backends remains manual where supported; MAUI and Uno still need additional selectors and WASM proxy routing. No claim of GUI compatibility or completed processing. Acceptance: verify both health identities, create/update/read the same synthetic ID across four backends, verify restart durability, and test local admin authorization and lifecycle. Runtime validation pending.
