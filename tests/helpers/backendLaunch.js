import { join } from "node:path";

/**
 * Fixed-command process launcher for the contract tests.
 * Windows .cmd shims cannot be spawned directly with shell:false on recent
 * Node versions (EINVAL). Invoke cmd.exe explicitly for Maven only.
 *
 * Arguments are fixed test flags, never untrusted user input. Other runtimes
 * remain direct executable launches with shell:false.
 */
export function backendLaunch(kind, port, root, options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const nodeExecutable = options.nodeExecutable ?? process.execPath;

  switch (kind) {
    case "node":
      return { file: nodeExecutable, args: ["apps/backends/node/src/index.js"] };
    case "python":
      return {
        file: env.PYTHON || (platform === "win32" ? "python.exe" : "python3"),
        args: ["apps/backends/python/app.py", "--port", String(port),
          "--file-root", join(root, "python-files")]
      };
    case "spring":
      if (platform === "win32") {
        // Only these literal, fixed Maven arguments may pass through cmd.exe.
        return {
          file: env.ComSpec || env.COMSPEC || "cmd.exe",
          args: ["/d", "/s", "/c",
            "mvn.cmd -f apps/backends/spring/pom.xml spring-boot:run"]
        };
      }
      return { file: "mvn", args: ["-f", "apps/backends/spring/pom.xml", "spring-boot:run"] };
    case "aspnet":
      return {
        file: "dotnet",
        args: ["run", "--project", "apps/backends/aspnet-core/DzoneAspNetCoreBackend.csproj",
          "--urls", "http://127.0.0.1:" + port]
      };
    default:
      throw new Error("Unsupported demo backend: " + kind);
  }
}
