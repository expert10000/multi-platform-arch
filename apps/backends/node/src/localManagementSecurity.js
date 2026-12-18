import { randomBytes, timingSafeEqual } from "node:crypto";

// Local process-control endpoints are deliberately separate from the public document API.
// Do not extend this list with arbitrary shell commands or user-supplied script paths.
const runtimeMethods = new Map([
  ["/runtime/docker/status", new Set(["GET"])],
  ["/runtime/docker/action", new Set(["POST"])],
  ["/runtime/admin-session", new Set(["GET"])],
  ["/runtime/hosts/maui/status", new Set(["GET"])],
  ["/runtime/hosts/maui/report", new Set(["POST"])],
  ["/runtime/deployments/portable/uno/report", new Set(["POST"])],
  ["/runtime/deployments/portable/maui/report", new Set(["POST"])],
  ["/runtime/hosts/electron/report", new Set(["POST"])],
  ["/runtime/hosts/electron/status", new Set(["GET"])],
  ["/runtime/setup/electron-deps/remove", new Set(["POST"])],
  ["/runtime/hosts/electron/open", new Set(["POST"])],
  ["/runtime/hosts/electron/close", new Set(["POST"])],
  ["/runtime/hosts/dotnet-desktop/open", new Set(["POST"])],
  ["/runtime/hosts/dotnet-desktop/close", new Set(["POST"])],
  ["/runtime/hosts/maui/open", new Set(["POST"])],
  ["/runtime/hosts/maui/close", new Set(["POST"])],
  ["/runtime/hosts/maui/setup", new Set(["GET", "POST"])],
  ["/runtime/backends/spring/open", new Set(["POST"])],
  ["/runtime/backends/spring/close", new Set(["POST"])],
  ["/runtime/backends/spring/setup", new Set(["GET", "POST"])],
  ["/runtime/backends/status", new Set(["GET"])],
  ["/runtime/deployments/docker/status", new Set(["GET"])],
  ["/runtime/deployments/portable/status", new Set(["GET"])],
  ["/runtime/deployments/portable/uno/open", new Set(["POST"])],
  ["/runtime/deployments/portable/maui/open", new Set(["POST"])],
  ["/runtime/backends/python/open", new Set(["POST"])],
  ["/runtime/backends/python/close", new Set(["POST"])],
  ["/runtime/storage-mode", new Set(["GET", "POST"])],
  ["/runtime/backends/aspnet-core/open", new Set(["POST"])],
  ["/runtime/backends/aspnet-core/close", new Set(["POST"])],
  ["/runtime/setup/python", new Set(["GET", "POST"])],
  ["/runtime/setup/dotnet", new Set(["GET", "POST"])],
  ["/runtime/setup/electron-deps", new Set(["GET", "POST"])]
]);

function scalarHeader(header) {
  return typeof header === "string" ? header : null;
}

function isLoopbackPeer(address) {
  return address === "::1" || address === "127.0.0.1" ||
    (typeof address === "string" && /^::ffff:127\.0\.0\.1$/i.test(address));
}

function permittedHost(host) {
  return typeof host === "string" &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/i.test(host);
}

function correctOrigin(origin, expectedOrigin) {
  return !origin || origin === expectedOrigin;
}

function correctReferer(referer, expectedOrigin) {
  if (!referer) return true;
  try {
    return new URL(referer).origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function createLocalManagementSecurity({authorizeHostReport=()=>false}={}) {
  // A new token is created at each server start; it is never persisted or logged.
  const token = randomBytes(32).toString("hex");
  const tokenBytes = Buffer.from(token, "hex");

  function authorize(request, method, path) {
    const methods = runtimeMethods.get(path);
    if (!methods || !methods.has(method)) {
      return { ok: false, status: 404, error: "Runtime action not found." };
    }

    const host = scalarHeader(request.headers.host);
    if (!permittedHost(host) || !isLoopbackPeer(request.socket?.remoteAddress)) {
      return { ok: false, status: 403, error: "Runtime actions require a loopback connection and hostname." };
    }

    const expectedOrigin = `http://${host}`;
    const origin = scalarHeader(request.headers.origin);
    const referer = scalarHeader(request.headers.referer);
    const fetchSite = scalarHeader(request.headers["sec-fetch-site"]);
    if (!correctOrigin(origin, expectedOrigin) ||
        !correctReferer(referer, expectedOrigin) ||
        (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")) {
      return { ok: false, status: 403, error: "Runtime actions require a same-origin request." };
    }

    if (method !== "POST") {
      return { ok: true };
    }

    if(path.endsWith("/report")) return authorizeHostReport(scalarHeader(request.headers["x-dzone-host-token"]),path) ? {ok:true} : {ok:false,status:401,error:"Host report authorization required."};
    const supplied = scalarHeader(request.headers["x-dzone-admin-token"]);
    if (!supplied || !/^[a-f0-9]{64}$/i.test(supplied)) {
      return { ok: false, status: 401, error: "Local runtime authorization token required." };
    }

    const suppliedBytes = Buffer.from(supplied, "hex");
    if (!timingSafeEqual(tokenBytes, suppliedBytes)) {
      return { ok: false, status: 401, error: "Invalid local runtime authorization token." };
    }
    return { ok: true };
  }

  return { authorize, token };
}

