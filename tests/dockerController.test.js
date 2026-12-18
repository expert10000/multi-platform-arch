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

test("checkout Docker status and lifecycle share the checkout project and Compose files", async () => {
  const project = "paper5-shared-platform-checkout";
  const calls = [];
  const controller = createDockerController({
    cwd: ".",
    project,
    execute: async (file, args) => {
      calls.push({ file, args });
      const rows = [
        { Project: project, Service: "node", State: "running" },
        { Project: "paper5-shared-platform", Service: "spring", State: "running" },
        { Project: project, Service: "uno", State: "running", Labels: "com.docker.compose.oneoff=True" }
      ];
      return { stdout: rows.map(row => JSON.stringify(row)).join("\n") };
    },
    wait: async () => {}
  });

  const status = await controller("status");
  assert.equal(status.project, project);
  assert.equal(status.available, true);
  assert.deepEqual(status.services.map(row => row.service), ["node"]);
  for (const action of ["start", "stop", "restart", "logs"]) await controller(action, "python");
  await controller("launch", "uno", "aspnet");

  assert.equal(calls.length, 7);
  const prefix = [
    "compose", "--project-name", project,
    "-f", "deploy/docker/compose.yaml",
    "-f", "deploy/docker/desktop.compose.yaml",
    "-f", "deploy/docker/extended.compose.yaml",
    "-f", "deploy/docker/checkout.compose.yaml",
    "-f", "deploy/docker/checkout-extended.compose.yaml",
    "--profile", "*"
  ];
  for (const { file, args } of calls) {
    assert.equal(file, "docker");
    assert.deepEqual(args.slice(0, prefix.length), prefix);
  }
  const defaultArgs = dockerArgs("status", undefined, "unrelated-compose-project");
  assert.deepEqual(defaultArgs.slice(0, 3), ["compose", "--project-name", "paper5-shared-platform"]);
  assert.equal(defaultArgs.includes("deploy/docker/checkout.compose.yaml"), false);
});
