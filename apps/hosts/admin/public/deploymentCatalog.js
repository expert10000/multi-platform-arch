// Capability is source-backed. Availability never implies a running application.
export const ENVIRONMENTS = [
  { key: "native", name: "Native", note: "Local source builds and installed runtimes" },
  { key: "docker", name: "Docker", note: "Partial support · Compose backends and optional desktop profiles" },
  { key: "portable", name: "Portable", note: "Windows x64 packages for Uno Desktop and MAUI Windows" }
];

export const HOSTS = [
  { key: "web", name: "Web", icon: "web", native: "Browser host", docker: "Served by Node", portable: "Browser assets need a bundled server" },
  { key: "electron", name: "Electron", icon: "desktop", native: "Source launch", docker: "Desktop profile", port: 16081 },
  { key: "dotnet-desktop", name: ".NET Desktop", icon: "desktop", native: "Windows WPF source", windows: true },
  { key: "maui", name: "MAUI Windows", icon: "grid", native: "Optional Windows workload", windows: true, portable: "Self-contained MAUI Windows package", portableBuild: "maui" },
  { key: "maui-gtk4", name: "MAUI GTK4", icon: "grid", docker: "Experimental Linux profile", service: "maui", port: 16082 },
  { key: "uno", name: "Uno Desktop", icon: "desktop", docker: "Skia desktop profile", port: 16084, portable: "Self-contained Uno Skia package", portableBuild: "uno" },
  { key: "uno-wasm", name: "Uno WASM", icon: "web", docker: "WebAssembly profile", port: 16083 }
];

export const BACKENDS = [
  { key: "node", name: "Node.js", icon: "node", port: 3400, dockerPort: 13400, runtime: "node" },
  { key: "spring", name: "Spring Boot", icon: "leaf", port: 3200, dockerPort: 13200, runtime: "spring-boot" },
  { key: "aspnet", name: "ASP.NET Core", icon: "dotnet", port: 3300, runtime: "aspnet-core" },
  { key: "python", name: "Python", icon: "code", port: 3100, runtime: "python" }
];

export const ADMIN_APPS = [
  ["Node admin", "/node-admin/"], ["Spring admin", "/spring-admin/"],
  ["ASP.NET admin", "/aspnet-admin/"], ["Python admin", "/python-admin/"],
  ["Document worker", "/document-worker-admin/"], ["Python worker", "/python-worker-admin/"],
  ["Search worker", "/search-worker-admin/"]
];

export function capability(item, environment) {
  if (environment === "portable") {
    if (item.portableBuild) return { supported: true, label: "Windows x64 package", detail: item.portable };
    if (item.runtime) return { supported: true, label: "Native backend", detail: "Uses the existing native backend" };
    if (item.storage) return { supported: true, label: "Backend storage", detail: item.native };
    return { supported: false, label: "Planned package", detail: item.portable || "No portable package configured" };
  }
  if (environment === "docker") {
    const supported = Boolean(item.docker || item.dockerPort);
    return { supported, label: supported ? "Compose defined" : "Not configured", detail: item.docker || (item.dockerPort ? "Backend service" : "No Compose service in this repository") };
  }
  const supported = Boolean(item.native || item.runtime);
  return { supported, label: supported ? "Source available" : "Not configured", detail: item.native || (item.runtime ? "Local backend" : "No native project or launcher in this repository") };
}

export function routeAvailability({ environment, host, backend, storage }) {
  const hostItem = HOSTS.find(item => item.key === host);
  const backendItem = BACKENDS.find(item => item.key === backend);
  if (!hostItem || !backendItem) return { supported: false, reason: "Choose a host and backend." };
  if (!capability(hostItem, environment).supported) return { supported: false, reason: capability(hostItem, environment).detail };
  if (!capability(backendItem, environment).supported) return { supported: false, reason: capability(backendItem, environment).detail };
  if (environment === "portable") return { supported: true, reason: "The Windows package connects to the selected native backend and uses its existing storage." };
  if (environment === "native" && host === "dotnet-desktop" && backend !== "node") return { supported: false, reason: "The current .NET Desktop launch controls connect to Central Admin's Node backend only." };
  if (environment === "docker" && storage !== "shared") return { supported: false, reason: "The current Compose file defines shared SQLite only." };
  if (environment === "docker" && host !== "web") return { supported: true, reason: "Open the running desktop profile, then select the backend inside the application." };
  return { supported: true, reason: environment === "native" ? "Configure and verify this route before launch." : "Web host uses the selected Docker backend through its mapped port." };
}

export function dockerServiceState(item, snapshot) {
  const service = snapshot?.services?.find(service => service.key === (item.service || item.key));
  if (!snapshot?.available) return "Not checked";
  if (!service) return "Not created";
  return service.state === "running" ? "Container running" : service.state || "Unknown";
}

