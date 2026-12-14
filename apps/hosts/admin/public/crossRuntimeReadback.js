import { EXPERIMENT_BACKENDS } from "./runtimeExperimentCore.js";

export function collection(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.value)) return value.value;
  throw new Error("Unexpected collection response.");
}
export function documentFields(doc) {
  if (!doc || typeof doc.id !== "string" || !doc.id || typeof doc.workspaceId !== "string" || typeof doc.title !== "string" || typeof doc.status !== "string") throw new Error("Invalid document reference.");
  return {id:doc.id,workspaceId:doc.workspaceId,title:doc.title,status:doc.status,tags:Array.isArray(doc.tags)?[...doc.tags]:null};
}
export async function verifyReadback({createApi,reference,clock=()=>performance.now(),timestamp=()=>new Date().toISOString(),onResult=()=>{}}) {
  const expected=documentFields(reference);
  const startedAt=timestamp(), results=[];
  for(const backend of EXPERIMENT_BACKENDS){
    const start=clock();
    const row={backend:backend.key,name:backend.name,baseUrl:backend.baseUrl,expectedRuntime:backend.runtime,runtime:null,outcome:"fail",checks:{},observed:null,error:null,healthMs:null,readMs:null};
    try{
      const api=createApi({baseUrl:backend.baseUrl});
      const health=await api.getHealth();row.healthMs=Math.max(0,Math.round(clock()-start));
      row.runtime=health?.runtime??null;
      row.checks.health=health?.ok===true;
      row.checks.runtime=row.runtime===backend.runtime;
      if(!row.checks.health||!row.checks.runtime)throw Error("Backend health or runtime identity mismatch.");
      const readStart=clock();
      const item=await api.getDocument(expected.id);
      row.readMs=Math.max(0,Math.round(clock()-readStart));
      row.observed=documentFields(item);
      for(const field of ["id","workspaceId","title","status"])row.checks[field]=row.observed[field]===expected[field];
      row.checks.tags=JSON.stringify(row.observed.tags)===JSON.stringify(expected.tags);
      row.outcome=Object.values(row.checks).every(Boolean)?"pass":"fail";
    }catch(error){row.error=String(error?.message||error).slice(0,300);}
    row.totalMs=Math.max(0,Math.round(clock()-start));
    results.push(row);onResult(row);
  }
  return {schema:"dzone-cross-runtime-readback/v1",startedAt,finishedAt:timestamp(),reference:expected,results,outcome:results.every(r=>r.outcome==="pass")?"passed":"failed",interpretation:"Read-only sequential HTTP observations against native endpoints. Matching document metadata does not independently prove physical database identity, GUI interaction, or write qualification. Single observations are not a benchmark."};
}
