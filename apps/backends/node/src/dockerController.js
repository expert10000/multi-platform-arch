import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec=promisify(execFile);
export const services=Object.freeze(["node","spring","python","aspnet","electron","maui","uno","uno-wasm"]);
const defaultProject = "paper5-shared-platform";
const checkoutProject = "paper5-shared-platform-checkout";
const baseFiles = ["compose.yaml", "desktop.compose.yaml", "extended.compose.yaml"];
const checkoutFiles = ["checkout.compose.yaml", "checkout-extended.compose.yaml"];

function dockerProjectName(value = process.env.DZONE_DOCKER_PROJECT) {
  return value === checkoutProject ? checkoutProject : defaultProject;
}

function composeArgs(project) {
  const files = project === checkoutProject ? [...baseFiles, ...checkoutFiles] : baseFiles;
  return ["compose", "--project-name", project, ...files.flatMap(file => ["-f", "deploy/docker/" + file]), "--profile", "*"];
}

export function dockerArgs(action, service, project) {
 const prefix = composeArgs(dockerProjectName(project));
 if(action==="status")return [...prefix,"ps","-a","--format","json"];
 if(!services.includes(service))throw new Error("Unknown Docker service");
 switch(action){
 case "start":return [...prefix,"up","-d","--no-build",service];
 case "stop":return [...prefix,"stop",service];
 case "restart":return [...prefix,"restart",service];
 case "logs":return [...prefix,"logs","--no-color","--tail","80",service];
 default:throw new Error("Unknown Docker action");
 }
}
export const backendTargets=Object.freeze({node:"http://node:3400",spring:"http://spring:3200",python:"http://python:3100",aspnet:"http://aspnet:3300"});
export const backendPorts=Object.freeze({node:13400,spring:13200,python:13100,aspnet:13300});
export const hostPorts=Object.freeze({electron:16081,maui:16082,uno:16084,"uno-wasm":16083});
export function deploymentPlan(host,backend){
 if(!Object.hasOwn(backendTargets,backend)||!(host==="web"||Object.hasOwn(hostPorts,host)))throw new Error("Unsupported deployment route");
 return {host,backend,backendUrl:backendTargets[backend],url:host==="web"?`http://127.0.0.1:${backendPorts[backend]}/web/`:`http://127.0.0.1:${hostPorts[host]}/`};
}
const runtimeNames=Object.freeze({node:"node",spring:"spring-boot",python:"python",aspnet:"aspnet-core"});

export function publishedDockerBackend(backend) {
  if (!Object.hasOwn(backendPorts, backend)) throw new Error("Unsupported Docker backend");
  return { url: `http://127.0.0.1:${backendPorts[backend]}`, runtime: runtimeNames[backend] };
}

async function checkHttp(url, expectedRuntime, request) {
  try {
    const response = await request(url, { signal: AbortSignal.timeout(1500), redirect: "error" });
    if (response.ok && expectedRuntime) {
      const value = await response.json();
      return value?.ok === true && value.runtime === expectedRuntime;
    }
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export function isPublishedDockerBackendReady(backend, request = fetch) {
  const { url, runtime } = publishedDockerBackend(backend);
  return checkHttp(`${url}/health`, runtime, request);
}

async function waitForHttp(url,expectedRuntime,request=fetch){
 const deadline=Date.now()+30000;
 do{
  if (await checkHttp(url, expectedRuntime, request)) return;
  await new Promise(resolve=>setTimeout(resolve,500));
 }while(Date.now()<deadline);
 throw new Error("Readiness check failed: "+url);
}
export function createDockerController({ cwd, execute = exec, wait = waitForHttp, project: requestedProject }) {
 const project = dockerProjectName(requestedProject);
 const prefix = composeArgs(project);
 let active=false;
 return async (action,service,backend)=>{
  const plan=action==="launch"?deploymentPlan(service,backend):null;
  const args = plan ? null : dockerArgs(action, service, project);
  if(active)throw new Error("Docker operation already in progress");
  active=true;
  try{
   const opts={cwd,windowsHide:true,timeout:90000,maxBuffer:512*1024,shell:false};
   if(plan){
    await execute("docker",[...prefix,"up","-d","--no-build",plan.backend],opts);
    await wait("http://127.0.0.1:"+backendPorts[plan.backend]+"/health",runtimeNames[plan.backend]);
    if(plan.host!=="web")await execute("docker",[...prefix,"up","-d","--no-build","--no-deps",plan.host],{...opts,env:{...process.env,DZONE_SELECTED_BACKEND:plan.backend,DZONE_SELECTED_BACKEND_URL:plan.backendUrl}});
    await wait(plan.url);
    return {...plan,requested:true,backendHealthy:true,httpReady:true,guiVerified:false};
   }
   const {stdout}=await execute("docker",args,opts);
   if(action==="status"){
    const raw=stdout.trim();
    const rows=raw.startsWith("[")?JSON.parse(raw):raw.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
    const visible = rows.filter(row => services.includes(row.Service) &&
      (!row.Project || row.Project === project) && !/(?:^|,)com\.docker\.compose\.oneoff=true(?:,|$)/i.test(row.Labels || ""));
    return {
      project,
      available: true,
      checkedAt: new Date().toISOString(),
      services: visible.map(row => ({ service: row.Service, state: row.State, health: row.Health || "", status: row.Status || "", ports: row.Ports || "" }))
    };
   }
   return {action,service,output:stdout.slice(-16000)};
  }finally{active=false;}
 };
}
