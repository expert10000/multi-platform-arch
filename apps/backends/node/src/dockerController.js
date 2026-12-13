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
export function createDockerController({cwd,execute=exec}){
 let active=false;
 return async (action,service)=>{
  const args=dockerArgs(action,service);
  if(active)throw new Error("Docker operation already in progress");
  active=true;
  try{
   const {stdout}=await execute("docker",args,{cwd,windowsHide:true,timeout:90000,maxBuffer:512*1024,shell:false});
   if(action==="status"){
    const raw=stdout.trim();
    const rows=raw.startsWith("[")?JSON.parse(raw):raw.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
    return {services:rows.filter(row=>services.includes(row.Service)).map(row=>({service:row.Service,state:row.State,health:row.Health||"",status:row.Status||""}))};
   }
   return {action,service,output:stdout.slice(-16000)};
  }finally{active=false;}
 };
}
