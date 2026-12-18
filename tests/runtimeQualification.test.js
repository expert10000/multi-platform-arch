import test from "node:test";
import assert from "node:assert/strict";
import {qualifyElectron} from "../apps/backends/node/src/runtimeQualification.js";

function fixture({missing="",version="31.7.7",registration="electron.exe",error=false}={}){
 let calls=0;
 const options={platform:"win32",exists:path=>!missing||!path.replaceAll("\\","/").endsWith(missing),
 read:async path=>path.endsWith("path.txt")?registration:JSON.stringify({version:"31.7.7"}),
 run:async(file,args,opts)=>{calls++;assert.ok(file.endsWith("electron.exe"));assert.deepEqual(args,["-p","process.versions.electron"]);assert.equal(opts.env.ELECTRON_RUN_AS_NODE,"1");if(error)throw Error("execution failed");return {stdout:version+"\n"};}};
 return {options,calls:()=>calls};
}
test("missing source does not execute binary",async()=>{const f=fixture({missing:"main.cjs"});assert.equal((await qualifyElectron("D:/project with spaces",f.options)).state,"source-missing");assert.equal(f.calls(),0);});
test("missing package does not execute binary",async()=>{const f=fixture({missing:"node_modules/electron/package.json"});assert.equal((await qualifyElectron("D:/project",f.options)).state,"missing");assert.equal(f.calls(),0);});
test("partial installation is not ready",async()=>{const f=fixture({missing:"dist/electron.exe"});assert.equal((await qualifyElectron("D:/project",f.options)).state,"incomplete");assert.equal(f.calls(),0);});
test("wrong registration is not ready",async()=>{const f=fixture({registration:"wrong.exe"});assert.equal((await qualifyElectron("D:/project",f.options)).state,"incomplete");assert.equal(f.calls(),0);});
test("embedded Node version cannot qualify Electron",async()=>{const f=fixture({version:"20.18.0"});assert.equal((await qualifyElectron("D:/project",f.options)).state,"error");});
test("failed execution is not ready",async()=>{const f=fixture({error:true});assert.equal((await qualifyElectron("D:/project",f.options)).state,"error");});
test("correct executable version qualifies",async()=>{const f=fixture();assert.equal((await qualifyElectron("D:/project with spaces",f.options)).state,"ready");});
