# One logical Shared Platform; four interchangeable implementations

## Terminology for DZone Paper 5

The application's **Shared Platform** is a single *logical* system:
a stable HTTP document/workspace/job contract, documented business behaviors,
compatible document-service responsibilities, and acceptance experiments.
OpenAPI is one part of that platform; OpenAPI alone is **not** the complete
shared platform.

Four runtime implementations satisfy its contract:

| Runtime | DocumentService | Repository port | Default storage | Optional isolated storage |
|---|---|---|---|---|
| Node.js | Reuses JavaScript platform source | JS repository contracts | Shared SQLite | Dedicated SQLite |
| Spring Boot | Java implementation | PlatformRepository | Shared SQLite | In-memory |
| ASP.NET Core | C# implementation | IPlatformRepository | In-memory | Shared SQLite |
| Python | Python implementation | PlatformRepository protocol | In-memory | Shared SQLite |

The **default local system uses one `data/platform.sqlite` file**. A normal
user may run only the Node backend and UI hosts; additional language-local
backends are optional and, when launched with the same shared path, can see
the same committed metadata. There is no requirement to install four runtimes
for everyday document work.

The **four-runtime interoperability experiment** now exercises the default
local storage topology. SQLite's shared file gives read-after-commit visibility
across the same machine; it is not a distributed database, replication service,
or a recommended multi-host production topology. It does not share executable
source, uploaded file bytes, or worker claims. UI clients refresh periodically.

### What would a single physical application service mean?

A different design could centralize all domain and document-service logic
in one Node service and make Java/C#/Python HTTP adapters forward every
operation to it. That would give one physical shared service, but these
would be proxies/integration facades, **not** independent implementations
of document business behavior. It would answer a different research
question, better suited to Paper 2's API facade versus orchestration
comparison.

Therefore, keep the genuine language-local services in Paper 5 and use
precise wording: **one logical platform, four compatible implementations,
one shared metadata store by default, optional additional backend runtimes**.

## Central Admin lifecycle controls

On Central Admin → Architecture → Backends, Spring Boot, ASP.NET Core and
Python now each expose Start and Stop. Stops require a user confirmation,
call the existing loopback-only token-protected runtime endpoint, and
refresh health. Stop actions apply to a process **launched and tracked by
this Central Admin**, not unrelated externally launched processes. A stop
request does not by itself prove the port is closed.

Mode changes in the advanced Shared Data Configuration panel refuse to proceed while any of these
backends is still listening. That protects users from accidentally running
independent and shared storage concurrently.

**Node itself** is the Central Admin host and is not stopped from within
its own web page. Stop it with Ctrl+C in the terminal running
`npm run start:admin`.

## Paper figures

- The implementation overview now labels one *logical* Shared Platform
  and distinguishes Node direct code reuse from three contract-equivalent
  language-local service implementations.
- The [storage-mode comparison](figures/storage-modes.svg) distinguishes
  Mode A independent stores from Mode B shared SQLite.
- Neither diagram claims that Java/C#/Python import the JavaScript
  `DocumentService`, nor that the production setup normally needs four
  running backends.
