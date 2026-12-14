import test from "node:test";
import assert from "node:assert/strict";
import {collection,verifyReadback} from "../apps/hosts/admin/public/crossRuntimeReadback.js";
import {EXPERIMENT_BACKENDS} from "../apps/hosts/admin/public/runtimeExperimentCore.js";
const reference={id:"document_test",workspaceId:"workspace_test",title:"Test",status:"archived",tags:["a"]};
function fixture(change=()=>({})){
 const calls=[];
 const createApi=({baseUrl})=>{
 const backend=EXPERIMENT_BACKENDS.find(x=>x.baseUrl===baseUrl);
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
