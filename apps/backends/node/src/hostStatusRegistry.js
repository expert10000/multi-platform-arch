import {randomBytes,timingSafeEqual} from "node:crypto";
const identities=new Map([[3400,"node"],[3200,"spring-boot"],[3300,"aspnet-core"],[3100,"python"]]);
export function nativeBackendIdentity(value){
 try{const u=new URL(value);if(u.protocol!=="http:"||!["localhost","127.0.0.1"].includes(u.hostname)||u.username||u.password||u.pathname!=="/"||u.search||u.hash)return null;
 const port=Number(u.port);const runtime=identities.get(port);return runtime?{port,runtime}:null;}catch{return null;}
}
export function createHostStatusRegistry({now=Date.now,ttl=15000}={}){
 let token=null,report=null;
 return {
  begin(){token=randomBytes(32).toString("hex");report=null;return token;},
  clear(){token=null;report=null;},
  invalidate(){report=null;},
  authorize(value){return !!token&&typeof value==="string"&&/^[a-f0-9]{64}$/.test(value)&&timingSafeEqual(Buffer.from(token,"hex"),Buffer.from(value,"hex"));},
  accept(input,pid){
   if(!input||input.pid!==pid||!Number.isInteger(pid)||typeof input.visible!=="boolean")return false;
   const identity=nativeBackendIdentity(input.backendUrl);
   if(!identity){report=null;return false;}
   const connected=input.ok===true&&input.runtime===identity.runtime;
   report={backendUrl:"http://127.0.0.1:"+identity.port,runtime:typeof input.runtime==="string"&&[...identities.values()].includes(input.runtime)?input.runtime:null,expectedRuntime:identity.runtime,connected,visible:input.visible,observedAt:now()};
   return true;
  },
  status(){return report&&now()-report.observedAt<=ttl?{...report}:null;}
 };
}
