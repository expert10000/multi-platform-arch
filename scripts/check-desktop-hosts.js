// Read-only evidence collector. GUI observations must be entered separately.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const id=process.argv[2];
if(!id) throw Error("Usage: node scripts/check-desktop-hosts.js <document-id>");
const report={timestamp:new Date().toISOString(),documentId:id,checks:[],guiVerified:false};
async function check(name,fn){try{report.checks.push({name,result:"PASS",data:await fn()});}catch(e){report.checks.push({name,result:"FAIL",error:String(e)});}}
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(10000)});assert.ok(r.ok,url+" "+r.status);return r;}
let node,spring;
await check("Node document",async()=>{node=await (await get("http://127.0.0.1:13400/documents/"+encodeURIComponent(id))).json();assert.equal(node.id,id);return node;});
await check("Spring document",async()=>{spring=await (await get("http://127.0.0.1:13200/documents/"+encodeURIComponent(id))).json();assert.equal(spring.id,id);return spring;});
await check("Cross-backend identity and status",()=>{assert.ok(node&&spring);for(const key of ["id","workspaceId","title","status"])assert.equal(node[key],spring[key]);assert.equal(node.status,"review");return {id,status:node.status};});
for(const [name,port,path] of [["Electron",16081,"/vnc.html"],["MAUI",16082,"/vnc.html"],["Uno Desktop",16084,"/vnc.html"],["Uno WASM",16083,"/"]]) await check(name+" HTTP readiness",async()=>{const r=await get("http://127.0.0.1:"+port+path);assert.ok((await r.text()).length>0);return {status:r.status};});
report.result=report.checks.every(c=>c.result==="PASS")?"PASS":"FAIL";
await mkdir("data/runtime",{recursive:true});await writeFile("data/runtime/desktop-host-evidence.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));if(report.result!=="PASS")process.exitCode=1;
