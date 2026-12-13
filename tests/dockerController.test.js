import test from "node:test";
import assert from "node:assert/strict";
import {dockerArgs,createDockerController} from "../apps/backends/node/src/dockerController.js";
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
