import test from "node:test";
import assert from "node:assert/strict";
import {dockerArgs,createDockerController,deploymentPlan} from "../apps/backends/node/src/dockerController.js";
test("fixed service and action allowlist",()=>{
 assert.throws(()=>dockerArgs("start","--privileged"));
 assert.throws(()=>dockerArgs("down","node"));
 assert.deepEqual(dockerArgs("start","uno").slice(-4),["up","-d","--no-build","uno"]);
});
test("status only exposes known project services",async()=>{
 const control=createDockerController({cwd:".",execute:async(file,args,options)=>{
 assert.equal(file,"docker");assert.equal(options.shell,false);
 return {stdout:JSON.stringify([{Service:"node",State:"running"},{Service:"volume-init",State:"exited"}])};
 }});
 assert.deepEqual((await control("status")).services.map(s=>s.service),["node"]);
});

test("deployment launch uses exact backend and host with fixed endpoints",async()=>{
 const calls=[],checks=[];
 const controller=createDockerController({cwd:".",execute:async(file,args,options)=>{calls.push({file,args,options});return {stdout:""};},wait:async(...args)=>checks.push(args)});
 const result=await controller("launch","uno","spring");
 assert.equal(result.url,"http://127.0.0.1:16084/");
 assert.equal(result.guiVerified,false);
 assert.deepEqual(calls[0].args.slice(-4),["up","-d","--no-build","spring"]);
 assert.deepEqual(calls[1].args.slice(-5),["up","-d","--no-build","--no-deps","uno"]);
 assert.equal(calls[1].options.env.DZONE_SELECTED_BACKEND_URL,"http://spring:3200");
 assert.deepEqual(checks,[["http://127.0.0.1:13200/health","spring-boot"],["http://127.0.0.1:16084/"]]);
 assert.equal(deploymentPlan("web","python").url,"http://127.0.0.1:13100/web/");
 assert.throws(()=>deploymentPlan("uno","http://evil.example"));
});
test("backend readiness failure prevents host launch",async()=>{
 let calls=0;
 const controller=createDockerController({cwd:".",execute:async()=>{calls++;return {stdout:""};},wait:async()=>{throw Error("not ready");}});
 await assert.rejects(controller("launch","maui","node"),/not ready/);
 assert.equal(calls,1);
});
