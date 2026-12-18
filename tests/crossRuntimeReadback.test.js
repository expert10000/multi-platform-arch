import test from "node:test";
import assert from "node:assert/strict";
import {collection,verifyReadback,readbackEnvironment} from "../apps/hosts/admin/public/crossRuntimeReadback.js";
const reference={id:"document_test",workspaceId:"workspace_test",title:"Test",status:"archived",tags:["a"]};
function fixture(change=()=>({}),environment="native"){
 const calls=[];
 const createApi=({baseUrl})=>{
 const backend=readbackEnvironment(environment).backends.find(x=>x.baseUrl===baseUrl);
 const overrides=change(backend.key);
 return {getHealth:async()=>({ok:true,runtime:backend.runtime,...overrides.health}),getDocument:async id=>{calls.push([backend.key,id]);if(overrides.error)throw Error(overrides.error);return {...reference,...overrides.doc};}};
 };
 return {calls,createApi};
}
test("readback checks identical IDs and metadata on four native backends",async()=>{
 const f=fixture();const report=await verifyReadback({createApi:f.createApi,reference});
 assert.equal(report.outcome,"passed");assert.equal(f.calls.length,4);assert.ok(f.calls.every(([,id])=>id===reference.id));
 assert.ok(report.results.every(r=>r.outcome==="pass"&&r.readMs>=0));
});
test("wrong identity fails without issuing document read; others continue",async()=>{
 const f=fixture(key=>key==="spring"?{health:{runtime:"node"}}:{});
 const report=await verifyReadback({createApi:f.createApi,reference});assert.equal(report.outcome,"failed");assert.equal(f.calls.length,3);assert.equal(report.results[1].checks.runtime,false);
});
test("metadata mismatch and unavailable backend are separately reported",async()=>{
 const f=fixture(key=>key==="python"?{doc:{status:"review"}}:key==="aspnet"?{error:"offline"}:{});
 const report=await verifyReadback({createApi:f.createApi,reference});
 assert.equal(report.results[3].checks.status,false);assert.equal(report.results[2].error,"offline");assert.equal(report.outcome,"failed");
});
test("supports wrapped collections and rejects unexpected payload",()=>{
 assert.deepEqual(collection({value:[reference]}),[reference]);assert.deepEqual(collection([reference]),[reference]);assert.throws(()=>collection({}));
});

test("Docker verification uses only published Docker ports and labels the evidence",async()=>{
 const f=fixture(()=>({}),"docker");
 const report=await verifyReadback({createApi:f.createApi,reference,environment:"docker"});
 assert.equal(report.environment,"docker");
 assert.equal(report.outcome,"passed");
 assert.deepEqual(report.results.map(r=>r.baseUrl),[13400,13200,13300,13100].map(port=>"http://127.0.0.1:"+port));
 assert.equal(f.calls.length,4);
});
test("native remains the default and environment selection cannot use arbitrary URLs",async()=>{
 const f=fixture();const report=await verifyReadback({createApi:f.createApi,reference});
 assert.equal(report.environment,"native");
 assert.deepEqual(report.results.map(r=>r.baseUrl),[3400,3200,3300,3100].map(port=>"http://127.0.0.1:"+port));
 let calls=0;
 await assert.rejects(verifyReadback({createApi:()=>{calls++;},reference,environment:"http://example.org"}),/Unsupported/);
 assert.equal(calls,0);
});
test("Docker mismatch does not fall back to a native endpoint",async()=>{
 const f=fixture(key=>key==="python"?{error:"not found"}:{},"docker");
 const report=await verifyReadback({createApi:f.createApi,reference,environment:"docker"});
 assert.equal(report.outcome,"failed");
 assert.equal(report.results[3].error,"not found");
 assert.equal(report.results[3].baseUrl,"http://127.0.0.1:13100");
});

test("switching environment clears evidence and reloads documents only from selected Node",async()=>{
 const {mountCrossRuntimePanel}=await import("../apps/hosts/admin/public/crossRuntimePanel.js");
 class Element {
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(){}
  addEventListener(type,fn){this.handlers[type]=fn;}
 }
 const saved=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 try {
  const root=new Element("div"), evidence=[], requests=[];
  const createApi=({baseUrl})=>{
   const backend=[...readbackEnvironment("native").backends,...readbackEnvironment("docker").backends].find(b=>b.baseUrl===baseUrl);
   const doc={...reference,id:baseUrl.endsWith("3400")&&!baseUrl.endsWith("13400")?"native-doc":"docker-doc"};
   return {listWorkspaces:async()=>{requests.push(baseUrl);return [{id:reference.workspaceId,name:"Workspace"}];},listDocuments:async()=>[doc],getDocument:async()=>({...doc,id:baseUrl.endsWith(":3400")||["3200","3300","3100"].some(p=>baseUrl.endsWith(":"+p))?"native-doc":"docker-doc"}),getHealth:async()=>({ok:true,runtime:backend.runtime})};
  };
  const walk=(n)=>[n,...n.children.flatMap(walk)];
  const button=text=>walk(root).find(n=>n.tag==="button"&&n.textContent===text);
  const control=()=>walk(root).find(n=>n.tag==="select");
  const panel=mountCrossRuntimePanel(root,{createApi,onEvidence:r=>evidence.push(r)});
  await panel.load();
  await button("Verify across all four runtimes").handlers.click();
  assert.equal(evidence[0].environment,"native");
  assert.equal(evidence[0].outcome,"passed");
  assert.equal(button("Export JSON").disabled,false);
  const env=control();env.value="docker";env.handlers.change();
  assert.equal(button("Export JSON").disabled,true);
  assert.equal(button("Verify across all four runtimes").disabled,true);
  assert.ok(!walk(root).some(n=>n.textContent==="native-doc"));
  await panel.load();
  await button("Verify across all four runtimes").handlers.click();
  assert.equal(evidence[1].environment,"docker");
  assert.equal(evidence[1].outcome,"passed");
  assert.deepEqual(requests,["http://127.0.0.1:3400","http://127.0.0.1:13400"]);
 }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});
