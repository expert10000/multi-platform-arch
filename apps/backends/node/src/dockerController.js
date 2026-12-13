import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec=promisify(execFile);
export const services=Object.freeze(["node","spring","python","aspnet","electron","maui","uno","uno-wasm"]);
const prefix=["compose","-f","deploy/docker/compose.yaml","-f","deploy/docker/desktop.compose.yaml","-f","deploy/docker/extended.compose.yaml","--profile","*"];
export function dockerArgs(action,service){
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
async function waitForHttp(url,expectedRuntime,request=fetch){
 const deadline=Date.now()+30000;
 do{
  try{
   const response=await request(url,{signal:AbortSignal.timeout(1500),redirect:"error"});
   if(response.ok){
    if(!expectedRuntime){await response.body?.cancel();return;}
    const value=await response.json();
    if(value.ok===true&&value.runtime===expectedRuntime)return;
   }else{await response.body?.cancel();}
  }catch{}
  await new Promise(resolve=>setTimeout(resolve,500));
 }while(Date.now()<deadline);
 throw new Error("Readiness check failed: "+url);
}
export function createDockerController({cwd,execute=exec,wait=waitForHttp}){
 let active=false;
 return async (action,service,backend)=>{
  const plan=action==="launch"?deploymentPlan(service,backend):null;
  const args=plan?null:dockerArgs(action,service);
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
    return {services:rows.filter(row=>services.includes(row.Service)).map(row=>({service:row.Service,state:row.State,health:row.Health||"",status:row.Status||""}))};
   }
   return {action,service,output:stdout.slice(-16000)};
  }finally{active=false;}
 };
}
