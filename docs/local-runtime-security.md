# Local runtime management security

The Node Central Admin runtime can start local applications and run allowlisted
PowerShell setup scripts. Treat these endpoints as **local process control**, not
as public application APIs.

## First run

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
npm install
npm run start:backend:node
```

Open **http://127.0.0.1:3000/**. The default Node listener binds to
`127.0.0.1` via `DZONE_HOST` (defaults to loopback). Normal document endpoints
retain their existing separate-host CORS behavior.

The Central Admin client fetches `GET /runtime/admin-session` on the same
local origin before sending runtime-control POST requests, then sends the
`x-dzone-admin-token` header. The token is generated in memory on each
server start and is neither persisted nor logged.

## Controls

- Only explicitly enumerated `/runtime/` routes and methods are accepted.
- Every runtime-control request requires a loopback peer, a loopback `Host`,
  and same-origin browser context when Origin/Referer/Sec-Fetch-Site are sent.
- Mutating `POST /runtime/` calls require a valid per-process token.
- Runtime responses are `no-store` and do not use wildcard CORS.
- The Node server listens on loopback by default. Changing `DZONE_HOST` does
  **not** authorize nonlocal clients to use the runtime-control endpoints.
- An install requires an explicit action in the local UI. Arbitrary shell
  commands, script paths and package names are not accepted by the endpoint.

## Threat boundary and limitations

The token is a same-origin CSRF and browser-origin guard, not user-account
authentication. An already-compromised local process or browser extension
with access to the local origin may still operate with the user's privileges.
Do not reverse-proxy the installer interface, expose the local admin UI on
a public hostname, or treat it as a multi-user management service.

The Node service's ordinary document APIs still support cross-origin clients.
The Spring Boot, Python and ASP.NET Core demo runtimes are separate
implementations; they are **not** covered by the Node-specific security gate.
Review any runtime capable of installing software or starting host processes
before enabling its control endpoints outside a trusted local environment.

Run the focused checks:

```bash
node --test tests/localRuntimeSecurity.test.js tests/server.test.js tests/contractCoverage.test.js
```
