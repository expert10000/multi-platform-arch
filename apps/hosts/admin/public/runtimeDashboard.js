import {technologyIcon} from "./technologyIcons.js";
import {mountDockerDeployment} from "./dockerDeployment.js";
const nativeBackends=[["node","Node.js",3400,"JS"],["spring","Spring Boot",3200,"Java"],["aspnet","ASP.NET Core",3300,".NET"],["python","Python",3100,"Py"]];
const dockerPorts={node:13400,spring:13200,aspnet:13300,python:13100};
export function dashboardContext(route){
 const portable=route.environment==="portable";
 return {environment:route.environment,backendSource:portable?route.backendSource:route.environment,portable};
}
export function nativeBackendRows(node,managed){
 return nativeBackends.map(([key,name,port,icon])=>{
  const record=managed?.find(item=>item.key===key);
  const state=key==="node"?(node?.ok===true&&node.runtime==="node"?"connected":"unknown"):(record?.state==="running"?"connected":record?.state||"unknown");
  return {key,name,port,icon,state,managed:key==="node"?false:record?.managed===true,canStop:key!=="node"&&record?.canStop===true};
 });
}
export function mountRuntimeDashboard(root,{api,onNative,onSelectHost,evidenceRoot=null,request=fetch,confirmAction=message=>window.confirm(message)}){
 if(!root)return {setRoute(){}};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn)=>{const n=el("button",label,"ghost");n.type="button";n.onclick=fn;return n;};
 const local=el("div",undefined,"dashboard-runtime-view dashboard-native-runtime");
 const docker=el("div",undefined,"dashboard-runtime-view");
 docker.hidden=true;
 root.append(local,docker);
 let route={environment:"native",host:"electron",backend:"spring",backendSource:"docker"},epoch=0,controller=null,busy=false,checking=false,snapshot=null,notice="",events=[];
 const record=(message)=>{events.unshift({time:new Date().toLocaleTimeString(),message,environment:route.environment});events=events.slice(0,30);renderEvidence();};
 function renderEvidence(){if(!evidenceRoot)return;evidenceRoot.replaceChildren(el("h3","Logs & evidence"),el("p","Observed status changes and lifecycle requests in this session.","dashboard-observation"));const relevant=events.filter(e=>e.environment===route.environment);if(!relevant.length)evidenceRoot.append(el("p","No changes observed yet.","dashboard-observation"));for(const event of relevant.slice(0,5)){const line=el("div",undefined,"dashboard-log-row");line.append(el("small",event.time),el("strong",event.message));evidenceRoot.append(line);}}
 const labels={connected:"HTTP connected",running:"Process observed",stopped:"Not running",starting:"Starting",failed:"Failed",available:"Package found",webReady:"Available",missing:"Missing",unknown:"Unknown",unsupported:"Unsupported",unavailable:"Unavailable"};
 function connectionLabel(connection){return connection?.connected===true?connection.runtime+" :"+new URL(connection.backendUrl).port:connection?"Not connected":"Not verified";}
 function card(row,actions=[]){
  const n=el("article",undefined,"dashboard-runtime-card"+(row.selected?" route-selected":""));
  const title=el("div",undefined,"dashboard-runtime-title");title.append(technologyIcon(row.key),el("strong",row.name));const state=el("span",labels[row.state]||row.state,"dashboard-state "+(["connected","running"].includes(row.state)?"online":row.state==="failed"?"error":"neutral"));if(row.state==="stopped")state.title="Not running or not tracked by this Central Admin";n.append(title,state);
  if(row.selected){n.setAttribute("aria-label",row.name+" — selected route");title.title="Selected route";}
  if(row.port)n.append(el("small","Port "+row.port));
  if(row.detail){const detail=el("small",row.detail,"dashboard-card-detail");detail.title=row.detail;n.append(detail);}
  for(const [label,value] of row.checks||[]){const line=el("div",undefined,"dashboard-check");line.append(el("small",label),el("strong",value));line.title=label+": "+value;n.append(line);}
  const controls=el("div",undefined,"dashboard-runtime-actions");for(const a of actions)controls.append(a);n.append(controls);return n;
 }
 function panel(title,rows,actions,kind){const p=el("section",undefined,"panel dashboard-runtime-panel");p.append(el("h3",title));const g=el("div",undefined,"dashboard-runtime-grid");g.setAttribute("data-card-count",String(rows.length));for(const row of rows)g.append(card({...row,selected:row.key===route[kind]},actions(row)));p.append(g);return p;}
 async function stop(method,name){
  if(busy||!confirmAction("Stop managed "+name+"? Save edits and finish requests first."))return;
  busy=true;render();
  try{const result=await api[method]();notice=name+": "+(result.status||"requested");record(notice);}catch(e){notice=e.message;record(name+": "+notice);}
  finally{busy=false;await refresh();}
 }
 function render(){
  if(route.environment==="docker")return;
  local.replaceChildren();
  const context=dashboardContext(route), header=el("div",undefined,"dashboard-section-header");
  header.append(el("h2",context.portable?"Portable deployment":"Native Windows deployment"),button("Refresh",refresh));local.append(header);
  if(notice)local.append(el("p",notice,"dashboard-observation"));
  local.append(el("p",snapshot?"Observed "+snapshot.time:"Checking selected environment…","dashboard-observation"));
  const rows=context.backendSource==="docker"?nativeBackends.map(([key,name,,icon])=>{
    const row=snapshot?.docker?.find(x=>x.service===key);return {key,name,port:dockerPorts[key],icon,state:snapshot?.docker?(row?.state||"Not created"):"unknown",detail:"Container state; HTTP identity not verified here"};
  }):nativeBackendRows(snapshot?.node,snapshot?.managed).map(row=>({...row,detail:row.key==="node"?"Central Admin":row.managed?"Managed by this session":row.state==="connected"?"External / untracked":"HTTP status"}));
  local.append(panel(context.backendSource==="docker"?"Docker backend status":"Native backend status",rows,row=>{
   if(context.backendSource==="docker")return [];
   const a=[];
   if(row.key!=="node"&&row.state==="stopped")a.push(button("Configure",()=>onNative({host:"web",backend:row.key})));
   if(row.canStop){const control=button("Stop",()=>stop({spring:"closeSpringBackend",aspnet:"closeAspNetCoreBackend",python:"closePythonBackend"}[row.key],row.name));control.disabled=busy;a.push(control);}
   return a;
  },"backend"));
  if(context.portable){
   const hosts=[["uno","Uno Desktop"],["maui","MAUI Windows"]].map(([key,name])=>{const h=snapshot?.portable?.find(x=>x.key===key);return {key,name,state:h?.state||"unknown",detail:h?.detail||"Package and process not checked",checks:[["Connection",connectionLabel(h?.connection)]]};});
   local.append(panel("Portable application hosts",hosts,()=>[],"host"));
  }else{
   const h=snapshot?.electron;
   const uno=snapshot?.portable?.find(item=>item.key==="uno");
   const hosts=[{key:"web",name:"Web",icon:"◎",state:snapshot?.node?.ok===true&&snapshot.node.runtime==="node"?"webReady":"unknown",detail:"Browser window not monitored"},{key:"electron",name:"Electron",state:h?.state||"unknown",detail:h?.error||(h?.managed?"Managed process":"Not tracked by Admin"),checks:[["Installed",snapshot?.electronInstall?.qualification?.state==="ready"?"Verified":snapshot?.electronInstall?.qualification?.state||"Unknown"],["Connection",h?.connection?.connected===true?h.connection.runtime+" :"+new URL(h.connection.backendUrl).port:h?.connection?"Not connected":"Not verified"]]},{key:"maui",name:"MAUI Windows",state:snapshot?.maui?.state||"unknown",detail:snapshot?.maui?.error||(snapshot?.maui?.managed?"Managed launcher":"Not tracked by Admin"),checks:[["Connection",connectionLabel(snapshot?.maui?.connection)]]},
    {key:"uno",name:"Uno Desktop",state:uno?.state||"unknown",detail:uno?.state==="running"&&uno.backendSource==="docker"?"Docker backend selected":undefined,checks:[["Connection",connectionLabel(uno?.connection)]]}];
   local.append(panel("Native application hosts",hosts,row=>{
    if(row.key==="uno")return [button("Select",()=>onSelectHost("uno"))];
    const actions=[button("Configure",()=>onNative({host:row.key,backend:route.backend}))];
    if(row.key==="electron"&&h?.managed){const control=button("Close",()=>stop("closeElectronHost","Electron"));control.disabled=busy;actions.push(control);}
    return actions;
   },"host"));
  }
  local.append(el("p","Process state, HTTP connection and graphical verification are independent.","dashboard-observation"));
 }
 async function refresh(){
  if(route.environment==="docker"||checking||busy)return;
  checking=true;const version=epoch,context=dashboardContext(route);
  const safely=fn=>Promise.resolve().then(fn).catch(()=>null);
  try{
   const [node,managed,electron,portable,dockerStatus,electronInstall,maui]=await Promise.all([
    context.backendSource==="native"?safely(()=>api.getHealth()):null,
    context.backendSource==="native"?safely(()=>api.getManagedBackendStatus()):null,
    !context.portable?safely(()=>api.getElectronHostStatus()):null,
    safely(()=>api.getPortableStatus()),
    context.backendSource==="docker"?safely(async()=>{const res=await request("/runtime/docker/status");if(!res.ok)throw Error("Docker status unavailable");return res.json();}):null,
    !context.portable?safely(()=>api.getElectronDependenciesStatus()):null,
    !context.portable?safely(()=>api.getMauiHostStatus()):null
   ]);
   if(version===epoch){
    const previous=snapshot;
    snapshot={node,managed:managed?.backends,electron,electronInstall,maui,portable:portable?.hosts,docker:dockerStatus?.services,time:new Date().toLocaleTimeString()};
    if(!context.portable&&electron?.state&&previous?.electron?.state!==electron.state)record("Electron process: "+electron.state);
    const signature=c=>c?`${c.connected}:${c.backendUrl}`:"unverified";
    if(!context.portable&&signature(previous?.electron?.connection)!==signature(electron?.connection))record("Electron connection: "+(electron?.connection?.connected?electron.connection.runtime+" "+electron.connection.backendUrl:electron?.connection?"Not connected":"Not verified"));
    if(!context.portable&&signature(previous?.maui?.connection)!==signature(maui?.connection))record("MAUI connection: "+connectionLabel(maui?.connection));
    if(context.portable)for(const h of portable?.hosts||[]){const old=previous?.portable?.find(x=>x.key===h.key);if(old?.state!==h.state)record(h.key+" process/package: "+h.state);if(signature(old?.connection)!==signature(h.connection))record(h.key+" connection: "+connectionLabel(h.connection));}
    if(context.backendSource==="native")for(const row of nativeBackendRows(node,managed?.backends)){
      const old=previous&&nativeBackendRows(previous.node,previous.managed).find(x=>x.key===row.key);
      if(row.state!=="unknown"&&old?.state!==row.state)record(row.name+": "+row.state);
    }
    render();renderEvidence();
   }
  }finally{checking=false;if(version!==epoch&&route.environment!=="docker")refresh();}
 }
 function setRoute(next){
  const previous=dashboardContext(route),current=dashboardContext(next);
  route={...next};const changed=previous.environment!==current.environment||previous.backendSource!==current.backendSource;
  if(changed){epoch++;snapshot=null;notice="";}
  docker.hidden=route.environment!=="docker";local.hidden=!docker.hidden;
  if(route.environment==="docker"){
   if(!controller)controller=mountDockerDeployment(docker,{evidenceRoot,request,confirmAction,initialRoute:route});
   else{
    controller.setRoute(route);
    if(changed)controller.refresh();
   }
  }
  else{render();renderEvidence();if(changed||!snapshot)refresh();}
 }
 const timer=window.setInterval(()=>{if(root.isConnected&&root.getClientRects().length)refresh();},4000);
 render();refresh();
 return {
  setRoute,
  refresh:()=>route.environment==="docker"?controller?.refresh():refresh(),
  dispose(){window.clearInterval(timer);controller?.dispose();}
 };
}
