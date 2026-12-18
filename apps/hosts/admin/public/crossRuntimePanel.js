import {collection,documentFields,verifyReadback,READBACK_ENVIRONMENTS,readbackEnvironment} from "./crossRuntimeReadback.js";
export function mountCrossRuntimePanel(root,{createApi,clipboard=value=>navigator.clipboard.writeText(value),onEvidence=()=>{}}){
 if(!root)return;
 let environment="native";
 const nodeApi=()=>createApi({baseUrl:readbackEnvironment(environment).backends.find(backend=>backend.key==="node").baseUrl});
 let workspaces=[],docs=[],workspaceId="",documentId="",report=null,rows=[],busy=false,message="";
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,action,disabled=false)=>{const n=el("button",label,"experiment-button secondary");n.type="button";n.disabled=disabled;n.addEventListener("click",action);return n;};
 function changeEnvironment(id){
  if(busy||id===environment)return;
  readbackEnvironment(id);environment=id;workspaces=[];docs=[];workspaceId="";documentId="";report=null;rows=[];message="Load documents from "+readbackEnvironment(environment).name+".";
  render();
 }
 async function load(){
  if(busy)return;busy=true;message="Loading workspaces…";report=null;rows=[];render();
  try{workspaces=collection(await nodeApi().listWorkspaces());workspaceId=workspaces.some(w=>w.id===workspaceId)?workspaceId:workspaces[0]?.id||"";await loadDocs();message=workspaces.length?"Choose an existing document.":"No workspaces found.";}catch(e){workspaces=[];docs=[];workspaceId="";documentId="";message=e.message;}finally{busy=false;render();}
 }
 async function loadDocs(){
  docs=workspaceId?collection(await nodeApi().listDocuments(workspaceId)):[];
  documentId=docs.some(d=>d.id===documentId)?documentId:docs[0]?.id||"";
 }
 async function changeWorkspace(id){
  if(busy)return;workspaceId=id;documentId="";docs=[];report=null;rows=[];busy=true;render();
  try{await loadDocs();message=docs.length?"Choose a document.":"No documents in this workspace.";}catch(e){message=e.message;}finally{busy=false;render();}
 }
 async function run(){
  if(busy||!documentId)return;busy=true;report=null;rows=[];message="Reading reference from Node.js…";render();
  try{
   const reference=documentFields(await nodeApi().getDocument(documentId));
   if(reference.id!==documentId||reference.workspaceId!==workspaceId)throw Error("Reference identity mismatch.");
   report=await verifyReadback({createApi,reference,environment,onResult:row=>{rows.push(row);message="Checking "+readbackEnvironment(environment).name+" runtimes…";render();}});
   message=report.outcome.toUpperCase()+" · "+rows.filter(r=>r.outcome==="pass").length+"/4 matching runtimes";
   onEvidence(report);
  }catch(e){message=e.message;}finally{busy=false;render();}
 }
 function picker(label,items,value,change){
  const field=el("label",undefined,"readback-field");field.append(el("strong",label));const select=el("select");select.disabled=busy||!items.length;
  for(const item of items){const option=el("option",item.name??(item.title+" · "+item.status));option.value=item.id;option.selected=item.id===value;select.append(option);}
  select.addEventListener("change",()=>change(select.value));field.append(select);return field;
 }
 function render(){
  root.replaceChildren();
  const head=el("div",undefined,"experiment-section-title");head.append(el("h3","Cross-runtime readback"),button("Load / refresh documents",load,busy));root.append(head,el("p","Read-only verification of the same document ID and metadata across four backends in the selected environment.","experiment-small"));
  root.append(picker("Backend environment",READBACK_ENVIRONMENTS,environment,changeEnvironment));
  const fields=el("div",undefined,"readback-fields");fields.append(picker("Workspace",workspaces,workspaceId,changeWorkspace),picker("Document",docs,documentId,id=>{documentId=id;report=null;rows=[];message="Ready to verify.";render();}));root.append(fields);
  if(documentId)root.append(el("code",documentId,"readback-id"));
  const actions=el("div",undefined,"experiment-actions");const runButton=button(busy?"Working…":"Verify across all four runtimes",run,busy||!documentId);runButton.className="experiment-button";actions.append(runButton);
  actions.append(button("Copy JSON",async()=>{try{await clipboard(JSON.stringify(report,null,2));message="Evidence copied.";}catch{message="Clipboard unavailable; use Export JSON.";}render();},busy||!report),button("Export JSON",()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));const a=el("a");a.href=url;a.download="four-runtime-readback-"+report.environment+"-"+report.startedAt.replace(/[:.]/g,"-")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},busy||!report));root.append(actions);
  const status=el("p",message||"Load existing documents to begin.","experiment-small");status.setAttribute("role","status");root.append(status);
  const table=el("table",undefined,"experiment-table");const header=el("tr");for(const label of ["Backend","Identity / metadata","Status","Health","Read","Total"])header.append(el("th",label));const thead=el("thead");thead.append(header);table.append(thead);const body=el("tbody");
  for(const target of readbackEnvironment(environment).backends){const result=rows.find(r=>r.backend===target.key);const row=el("tr");const backendCell=el("td",target.name);backendCell.append(el("div",new URL(target.baseUrl).port,"experiment-small"));row.append(backendCell);const cell=el("td");cell.append(el("span",result?result.outcome.toUpperCase():"PENDING","experiment-status "+(result?.outcome||"not-checked")));row.append(cell,el("td",result?.observed?.status||"—"),el("td",result?.healthMs==null?"—":result.healthMs+" ms"),el("td",result?.readMs==null?"—":result.readMs+" ms"),el("td",result?result.totalMs+" ms":"—"));body.append(row);}
  table.append(body);const scroll=el("div",undefined,"experiment-table-scroll");scroll.append(table);root.append(scroll);
  for(const row of rows.filter(r=>r.outcome==="fail"))root.append(el("p",row.name+": "+(row.error||Object.entries(row.checks).filter(([,v])=>!v).map(([k])=>k).join(", ")+" mismatch"),"experiment-warning"));
  root.append(el("p","Timing is one sequential observation per backend, not a normalized benchmark. No documents, jobs or runtime processes are changed.","experiment-small"));
 }
 render();return {load};
}
