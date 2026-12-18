import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const services = new Set(["node", "spring", "python", "aspnet", "electron", "maui", "uno", "uno-wasm"]);
const defaultProject = "paper5-shared-platform";
const checkoutProject = "paper5-shared-platform-checkout";

export function parseDockerStatus(stdout, project = defaultProject) {
  return stdout.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)).flatMap(container => {
    const labels = Object.fromEntries(String(container.Labels || "").split(",").map(label => {
      const index = label.indexOf("=");
      return [label.slice(0, index), label.slice(index + 1)];
    }));
    const key = labels["com.docker.compose.service"];
    if (labels["com.docker.compose.project"] !== project || !services.has(key)) return [];
    if (String(labels["com.docker.compose.oneoff"]).toLowerCase() === "true") return [];
    return [{ key, state: String(container.State || "unknown"), status: String(container.Status || ""), ports: String(container.Ports || "") }];
  });
}

export async function getDockerStatus(execute = run) {
  const project = process.env.DZONE_DOCKER_PROJECT === checkoutProject ? checkoutProject : defaultProject;
  try {
    const { stdout } = await execute("docker", ["ps", "--all", "--filter", `label=com.docker.compose.project=${project}`, "--format", "{{json .}}"], {
      timeout: 5000, maxBuffer: 256 * 1024, windowsHide: true, shell: false
    });
    return { available: true, project, services: parseDockerStatus(stdout, project), checkedAt: new Date().toISOString() };
  } catch {
    return { available: false, project, services: [], message: "Docker status unavailable. Check Docker Desktop and CLI access on the Central Admin machine.", checkedAt: new Date().toISOString() };
  }
}

