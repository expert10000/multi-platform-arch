// Node Central Admin-only runtime controls; deliberately excluded from the
// runtime-independent OpenAPI document-operation contract.
export const localAdminOperations = Object.freeze({
  getDockerStatus: "GET /runtime/docker/status",
  getLegacyDockerStatus: "GET /runtime/deployments/docker/status",
  getPortableStatus: "GET /runtime/deployments/portable/status",
  launchPortableHost: "POST /runtime/deployments/portable/{host}/open",
  getManagedBackendStatus: "GET /runtime/backends/status",
  getStorageMode: "GET /runtime/storage-mode",
  configureStorageMode: "POST /runtime/storage-mode",
  launchPythonBackend: "POST /runtime/backends/python/open",
  closePythonBackend: "POST /runtime/backends/python/close"
});

export const apiOperations = Object.freeze({
  getHealth: "GET /health",
  listWorkspaces: "GET /workspaces",
  createWorkspace: "POST /workspaces",
  getWorkspace: "GET /workspaces/{id}",
  listDocuments: "GET /documents",
  createDocument: "POST /documents",
  getDocument: "GET /documents/{id}",
  updateDocument: "PUT /documents/{id}",
  deleteDocument: "DELETE /documents/{id}",
  processDocument: "POST /documents/{id}/process",
  uploadDocumentFile: "POST /documents/{id}/file",
  listJobs: "GET /jobs",
  getJob: "GET /jobs/{id}",
  launchElectronHost: "POST /runtime/hosts/electron/open",
  closeElectronHost: "POST /runtime/hosts/electron/close",
  launchDotnetDesktopHost: "POST /runtime/hosts/dotnet-desktop/open",
  closeDotnetDesktopHost: "POST /runtime/hosts/dotnet-desktop/close",
  launchMauiHost: "POST /runtime/hosts/maui/open",
  closeMauiHost: "POST /runtime/hosts/maui/close",
  launchSpringBackend: "POST /runtime/backends/spring/open",
  closeSpringBackend: "POST /runtime/backends/spring/close",
  setupMauiHost: "POST /runtime/hosts/maui/setup",
  getMauiSetupStatus: "GET /runtime/hosts/maui/setup",
  setupSpringBackend: "POST /runtime/backends/spring/setup",
  getSpringSetupStatus: "GET /runtime/backends/spring/setup",
  launchAspNetCoreBackend: "POST /runtime/backends/aspnet-core/open",
  closeAspNetCoreBackend: "POST /runtime/backends/aspnet-core/close",
  setupPythonTooling: "POST /runtime/setup/python",
  getPythonToolingStatus: "GET /runtime/setup/python",
  setupDotnetTooling: "POST /runtime/setup/dotnet",
  getDotnetToolingStatus: "GET /runtime/setup/dotnet",
  setupElectronDependencies: "POST /runtime/setup/electron-deps",
  getElectronDependenciesStatus: "GET /runtime/setup/electron-deps"
});

export const platformApi = createPlatformApi();

export function createPlatformApi({ baseUrl = "" } = {}) {
  return {
    getDockerStatus() {
      return request(baseUrl, "/runtime/docker/status");
    },
    getLegacyDockerStatus() {
      return request(baseUrl, "/runtime/deployments/docker/status");
    },
    getPortableStatus() {
      return request(baseUrl, "/runtime/deployments/portable/status");
    },
    async launchPortableHost(host, backend, backendSource = "native") {
      if (host !== "uno" && host !== "maui") throw new Error("Select a supported portable desktop host.");
      return request(baseUrl, "/runtime/deployments/portable/" + host + "/open", {
        method: "POST",
        body: { backend, backendSource }
      });
    },
    getHealth() {
      return request(baseUrl, "/health");
    },
    getManagedBackendStatus() {
      return request(baseUrl, "/runtime/backends/status");
    },
    getStorageMode() {
      return request(baseUrl, "/runtime/storage-mode");
    },
    configureStorageMode(input) {
      return request(baseUrl, "/runtime/storage-mode", {
        method: "POST",
        body: input
      });
    },
    launchPythonBackend() {
      return request(baseUrl, "/runtime/backends/python/open", { method: "POST" });
    },
    closePythonBackend() {
      return request(baseUrl, "/runtime/backends/python/close", { method: "POST" });
    },

    listWorkspaces() {
      return request(baseUrl, "/workspaces");
    },

    createWorkspace(input) {
      return request(baseUrl, "/workspaces", {
        method: "POST",
        body: input
      });
    },

    getWorkspace(id) {
      return request(baseUrl, `/workspaces/${encodeId(id)}`);
    },

    listDocuments(workspaceId) {
      return request(baseUrl, `/documents?workspaceId=${encodeId(workspaceId)}`);
    },

    createDocument(input) {
      return request(baseUrl, "/documents", {
        method: "POST",
        body: input
      });
    },

    getDocument(id) {
      return request(baseUrl, `/documents/${encodeId(id)}`);
    },

    updateDocument(id, input) {
      return request(baseUrl, `/documents/${encodeId(id)}`, {
        method: "PUT",
        body: input
      });
    },

    deleteDocument(id) {
      return request(baseUrl, `/documents/${encodeId(id)}`, {
        method: "DELETE"
      });
    },

    processDocument(id, input = {}) {
      return request(baseUrl, `/documents/${encodeId(id)}/process`, {
        method: "POST",
        body: input
      });
    },

    uploadDocumentFile(id, file) {
      return requestFile(baseUrl, `/documents/${encodeId(id)}/file`, file);
    },

    listJobs(documentId) {
      const query = documentId ? `?documentId=${encodeId(documentId)}` : "";
      return request(baseUrl, `/jobs${query}`);
    },

    getJob(id) {
      return request(baseUrl, `/jobs/${encodeId(id)}`);
    },

    launchElectronHost(backend) {
      return request(baseUrl, "/runtime/hosts/electron/open", {
        method: "POST", ...(backend === undefined ? {} : { body: { backend } })
      });
    },

    getMauiHostStatus() { return request(baseUrl, "/runtime/hosts/maui/status"); },
    getElectronHostStatus() { return request(baseUrl, "/runtime/hosts/electron/status"); },
    removeElectronDependencies() { return request(baseUrl, "/runtime/setup/electron-deps/remove", {method:"POST"}); },
    closeElectronHost() {
      return request(baseUrl, "/runtime/hosts/electron/close", {
        method: "POST"
      });
    },

    launchDotnetDesktopHost() {
      return request(baseUrl, "/runtime/hosts/dotnet-desktop/open", {
        method: "POST"
      });
    },

    closeDotnetDesktopHost() {
      return request(baseUrl, "/runtime/hosts/dotnet-desktop/close", {
        method: "POST"
      });
    },

    launchMauiHost(backend) {
      return request(baseUrl, "/runtime/hosts/maui/open", {
        method: "POST", ...(backend === undefined ? {} : { body: { backend } })
      });
    },

    closeMauiHost() {
      return request(baseUrl, "/runtime/hosts/maui/close", {
        method: "POST"
      });
    },

    launchSpringBackend() {
      return request(baseUrl, "/runtime/backends/spring/open", {
        method: "POST"
      });
    },

    closeSpringBackend() {
      return request(baseUrl, "/runtime/backends/spring/close", {
        method: "POST"
      });
    },

    setupMauiHost() {
      return request(baseUrl, "/runtime/hosts/maui/setup", {
        method: "POST"
      });
    },

    getMauiSetupStatus() {
      return request(baseUrl, "/runtime/hosts/maui/setup");
    },

    setupSpringBackend() {
      return request(baseUrl, "/runtime/backends/spring/setup", {
        method: "POST"
      });
    },

    getSpringSetupStatus() {
      return request(baseUrl, "/runtime/backends/spring/setup");
    },

    launchAspNetCoreBackend() {
      return request(baseUrl, "/runtime/backends/aspnet-core/open", {
        method: "POST"
      });
    },

    closeAspNetCoreBackend() {
      return request(baseUrl, "/runtime/backends/aspnet-core/close", {
        method: "POST"
      });
    },

    setupPythonTooling() {
      return request(baseUrl, "/runtime/setup/python", {
        method: "POST"
      });
    },

    getPythonToolingStatus() {
      return request(baseUrl, "/runtime/setup/python");
    },

    setupDotnetTooling() {
      return request(baseUrl, "/runtime/setup/dotnet", {
        method: "POST"
      });
    },

    getDotnetToolingStatus() {
      return request(baseUrl, "/runtime/setup/dotnet");
    },

    setupElectronDependencies() {
      return request(baseUrl, "/runtime/setup/electron-deps", {
        method: "POST"
      });
    },

    getElectronDependenciesStatus() {
      return request(baseUrl, "/runtime/setup/electron-deps");
    }
  };
}

// Runtime control is a local-only API. Other supported backend implementations
// do not yet expose this Node-specific session endpoint.
const runtimeSessions = new Map();

async function runtimeSessionToken(baseUrl, refresh = false) {
  if (!refresh && runtimeSessions.has(baseUrl)) {
    return runtimeSessions.get(baseUrl);
  }

  let response;
  try {
    response = await fetch(`${baseUrl}/runtime/admin-session`);
  } catch {
    // Other backend runtimes may not implement the local Node management API.
    // The secured Node backend will still reject any mutation without a token.
    return null;
  }

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error("Local runtime control is only available from the Node admin console on loopback.");
  }

  const session = await response.json();
  if (typeof session.token !== "string" || !/^[0-9a-f]{64}$/i.test(session.token)) {
    throw new Error("Invalid local runtime authorization session.");
  }
  runtimeSessions.set(baseUrl, session.token);
  return session.token;
}

async function request(baseUrl, path, options = {}) {
  const method = options.method ?? "GET";
  const managesRuntime = method === "POST" && path.startsWith("/runtime/");
  const headers = options.body ? { "content-type": "application/json" } : {};

  if (managesRuntime) {
    const token = await runtimeSessionToken(baseUrl);
    if (token) {
      headers["x-dzone-admin-token"] = token;
    }
  }

  const send = () => fetch(`${baseUrl}${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  let response = await send();

  // A restarted Node server generates a new token; refresh once on 401.
  if (managesRuntime && response.status === 401 && headers["x-dzone-admin-token"]) {
    runtimeSessions.delete(baseUrl);
    const refreshedToken = await runtimeSessionToken(baseUrl, true);
    if (refreshedToken) {
      headers["x-dzone-admin-token"] = refreshedToken;
      response = await send();
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed." }));
    throw new Error(typeof error.error === "string" ? error.error : "Request failed.");
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

async function requestFile(baseUrl, path, file) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": file.type || "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name || "upload.bin")
    },
    body: file
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed." }));
    throw new Error(error.error);
  }

  return response.json();
}

function encodeId(id) {
  return encodeURIComponent(id);
}

