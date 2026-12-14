import test from "node:test";
import assert from "node:assert/strict";
import {dashboardContext,nativeBackendRows} from "../apps/hosts/admin/public/runtimeDashboard.js";
import {createLocalManagementSecurity} from "../apps/backends/node/src/localManagementSecurity.js";
test("dashboard separates native Docker and portable backend location",()=>{
 assert.equal(dashboardContext({environment:"native",backendSource:"docker"}).backendSource,"native");
 assert.equal(dashboardContext({environment:"docker",backendSource:"native"}).backendSource,"docker");
 assert.deepEqual(dashboardContext({environment:"portable",backendSource:"native"}),{environment:"portable",backendSource:"native",portable:true});
 assert.equal(dashboardContext({environment:"portable",backendSource:"docker"}).backendSource,"docker");
});
test("native cards use native ports and distinguish managed and unknown",()=>{
 const rows=nativeBackendRows({ok:true,runtime:"node"},[{key:"spring",state:"running",managed:false,canStop:false},{key:"python",state:"starting",managed:true,canStop:true}]);
 assert.deepEqual(rows.map(x=>x.port),[3400,3200,3300,3100]);
 assert.deepEqual(rows.map(x=>x.state),["connected","connected","unknown","starting"]);
 assert.equal(rows[1].canStop,false);
 assert.equal(rows[3].canStop,true);
 assert.equal(nativeBackendRows({ok:true,runtime:"python"},[])[0].state,"unknown");
});
test("Electron observation and removal are allowlisted but removal requires local token",()=>{
 const security=createLocalManagementSecurity();
 const request={headers:{host:"127.0.0.1:3400"},socket:{remoteAddress:"127.0.0.1"}};
 assert.equal(security.authorize(request,"GET","/runtime/hosts/electron/status").ok,true);
 assert.equal(security.authorize(request,"POST","/runtime/setup/electron-deps/remove").status,401);
 request.headers["x-dzone-admin-token"]=security.token;
 assert.equal(security.authorize(request,"POST","/runtime/setup/electron-deps/remove").ok,true);
 request.headers.origin="https://example.com";
 assert.equal(security.authorize(request,"POST","/runtime/setup/electron-deps/remove").status,403);
});
