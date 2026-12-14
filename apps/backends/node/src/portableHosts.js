import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = fileURLToPath(new URL("../../../../dist/portable/win-x64/", import.meta.url));
const executables = new Map([
  ["uno", "DzoneUno.exe"],
  ["maui", "DzoneMauiHost.exe"]
]);

export function createPortableHostController({
  root = process.env.DZONE_PORTABLE_ROOT || defaultRoot,
  platform = process.platform,
  architecture = process.arch,
  spawnProcess = spawn
} = {}) {
  const packageRoot = resolve(root);
  const supported = platform === "win32" && architecture === "x64";
  const processes = new Map();

  async function checkPackage(key) {
    if (!supported) {
      return { key, state: "unsupported", detail: "Portable desktop packages require Windows x64." };
    }

    const executable = executables.get(key);
    try {
      const file = await stat(join(packageRoot, key, executable));
      if (file.isFile()) {
        return { key, state: "available", detail: "Package executable found. Launch it from Central Admin to track the process." };
      }
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") {
        return { key, state: "unavailable", detail: "Unable to read the package executable. Check access to the package directory." };
      }
    }
    return { key, state: "missing", detail: `Place the built package in the portable root with ${key}/${executable}.` };
  }

  function isActive(record) {
    return record?.state === "starting" || record?.state === "running";
  }

  async function getStatus() {
    const hosts = await Promise.all([...executables.keys()].map(async key => {
      const packageStatus = await checkPackage(key);
      const processStatus = processes.get(key);
      if (isActive(processStatus) || (processStatus && packageStatus.state === "available")) {
        return { ...processStatus };
      }
      return packageStatus;
    }));
    return { supported, hosts, checkedAt: new Date().toISOString() };
  }

  async function open(key, { backend, backendSource = "native", backendUrl }) {
    if (!executables.has(key)) {
      return { key, state: "unsupported", detail: "Select a supported portable desktop host." };
    }

    const packageStatus = await checkPackage(key);
    const previous = processes.get(key);
    if (isActive(previous)) {
      if (previous.backend === backend && previous.backendSource === backendSource && previous.backendUrl === backendUrl) return { ...previous };
      return { ...previous, state: "conflict", detail: "Close the tracked window before launching it with another backend." };
    }
    if (packageStatus.state !== "available") return packageStatus;

    const record = { key, state: "starting", detail: "Starting the portable process.", backend, backendSource, backendUrl };
    processes.set(key, record);

    const executablePath = join(packageRoot, key, executables.get(key));
    const markLaunchError = () => {
      record.state = "failed";
      record.detail = "Windows could not start the package executable. Check the published files and Windows requirements.";
    };
    try {
      const child = spawnProcess(executablePath, [], {
        cwd: dirname(executablePath),
        env: { ...process.env, DZONE_BACKEND_URL: backendUrl },
        shell: false,
        stdio: "ignore",
        windowsHide: false
      });
      await new Promise(resolveLaunch => {
        child.once("spawn", () => {
          record.state = "running";
          record.detail = "Central Admin is tracking the portable process. Check the window and backend in the application.";
          resolveLaunch();
        });
        child.once("error", () => {
          markLaunchError();
          resolveLaunch();
        });
        child.once("exit", (code, signal) => {
          if (processes.get(key) !== record) return;
          if (code === 0) {
            processes.delete(key);
          } else {
            record.state = "failed";
            record.detail = `The portable process exited with ${signal ? `signal ${signal}` : `code ${code}`}.`;
          }
        });
        child.unref();
      });
    } catch {
      markLaunchError();
    }
    return { ...record };
  }

  return { getStatus, open };
}
