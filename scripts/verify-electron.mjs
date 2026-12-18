import {qualifyElectron} from "../apps/backends/node/src/runtimeQualification.js";
import {fileURLToPath} from "node:url";
const hostRoot=fileURLToPath(new URL("../apps/hosts/electron/",import.meta.url));
const result=await qualifyElectron(hostRoot);
for(const step of result.steps) console.log("[electron] "+step.name+": "+(step.ok?"PASS":"FAIL")+" — "+step.detail);
if(result.state!=="ready"){
 console.error("[electron] Qualification failed: "+result.state);
 process.exitCode=1;
}
