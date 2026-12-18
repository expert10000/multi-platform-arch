import test from "node:test";
import assert from "node:assert/strict";
import {createHostStatusRegistry,nativeBackendIdentity} from "../apps/backends/node/src/hostStatusRegistry.js";
import {createLocalManagementSecurity} from "../apps/backends/node/src/localManagementSecurity.js";
const valid={pid:123,backendUrl:"http://127.0.0.1:3200",ok:true,runtime:"spring-boot",visible:true};
test("fresh native health evidence expires and cannot survive closure",()=>{
 let now=100;const registry=createHostStatusRegistry({now:()=>now,ttl:15000});
 const token=registry.begin();assert.equal(registry.authorize(token),true);
 assert.equal(registry.accept(valid,123),true);
 assert.equal(registry.status().connected,true);
 now+=15001;assert.equal(registry.status(),null);
 registry.accept(valid,123);registry.clear();
 assert.equal(registry.status(),null);assert.equal(registry.authorize(token),false);
});
test("identity mismatch and unsuccessful health never qualify",()=>{
 const registry=createHostStatusRegistry();registry.begin();
 assert.equal(registry.accept({...valid,runtime:"node"},123),true);
 assert.equal(registry.status().connected,false);
 assert.equal(registry.status().runtime,"node");
 assert.equal(registry.status().expectedRuntime,"spring-boot");
 registry.accept({...valid,ok:false},123);assert.equal(registry.status().connected,false);
 assert.equal(registry.accept(valid,999),false);
});
test("unsupported backend invalidates old report",()=>{
 const registry=createHostStatusRegistry();registry.begin();registry.accept(valid,123);
 assert.equal(registry.accept({...valid,backendUrl:"https://example.com"},123),false);
 assert.equal(registry.status(),null);
 for(const url of ["http://localhost:3200/path","http://127.0.0.1:9999","http://user@localhost:3200","http://localhost:3200?x=1"])assert.equal(nativeBackendIdentity(url),null);
 assert.deepEqual(nativeBackendIdentity("http://localhost:3400"),{port:3400,runtime:"node"});
});
test("heartbeat token cannot authorize administrative mutations",()=>{
 const registry=createHostStatusRegistry();const token=registry.begin();
 const security=createLocalManagementSecurity({authorizeHostReport:t=>registry.authorize(t)});
 const req={headers:{host:"127.0.0.1:3400","x-dzone-host-token":token},socket:{remoteAddress:"127.0.0.1"}};
 assert.equal(security.authorize(req,"POST","/runtime/hosts/electron/report").ok,true);
 req.headers["x-dzone-admin-token"]=token;
 assert.equal(security.authorize(req,"POST","/runtime/hosts/electron/close").ok,false);
 req.headers.origin="https://example.com";
 assert.equal(security.authorize(req,"POST","/runtime/hosts/electron/report").status,403);
 delete req.headers.origin;registry.clear();
 assert.equal(security.authorize(req,"POST","/runtime/hosts/electron/report").status,401);
});

test("portable host reports recognize published Docker ports without expanding native reports",()=>{
 const native=createHostStatusRegistry();native.begin();
 const portable=createHostStatusRegistry({allowDocker:true});portable.begin();
 const input={...valid,backendUrl:"http://127.0.0.1:13200"};
 assert.equal(native.accept(input,123),false);
 assert.equal(portable.accept(input,123),true);
 assert.equal(portable.status().connected,true);
 assert.equal(portable.status().backendUrl,input.backendUrl);
 assert.equal(portable.accept({...input,backendUrl:"http://127.0.0.1:13200/other"},123),false);
 assert.equal(portable.status(),null);
});
test("host reporting credentials are scoped to individual report routes",()=>{
 const registries=new Map([["/runtime/hosts/maui/report",createHostStatusRegistry()],["/runtime/deployments/portable/uno/report",createHostStatusRegistry()]]);
 const token=registries.get("/runtime/hosts/maui/report").begin();
 registries.get("/runtime/deployments/portable/uno/report").begin();
 const security=createLocalManagementSecurity({authorizeHostReport:(value,path)=>registries.get(path)?.authorize(value)===true});
 const req={headers:{host:"127.0.0.1:3400","x-dzone-host-token":token},socket:{remoteAddress:"127.0.0.1"}};
 assert.equal(security.authorize(req,"POST","/runtime/hosts/maui/report").ok,true);
 assert.equal(security.authorize(req,"POST","/runtime/deployments/portable/uno/report").ok,false);
 assert.equal(security.authorize(req,"POST","/runtime/hosts/electron/report").ok,false);
});
