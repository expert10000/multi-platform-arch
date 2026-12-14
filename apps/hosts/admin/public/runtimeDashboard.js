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
export function mountRuntimeDashboard(root,{api,onNative,request=fetch,confirmAction=message=>window.confirm(message)}){
 if(!root)return {setRoute(){}};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn)=>{const n=el("button",label,"ghost");n.type="button";n.onclick=fn;return n;};
 const local=el("div"),docker=el("div");root.append(local,docker);docker.hidden=true;
 let route={environment:"native",host:"electron",backend:"spring",backendSource:"docker"},epoch=0,controller=null,busy=false,checking=false,snapshot=null,notice="";
 const labels={connected:"HTTP connected",running:"Process observed",stopped:"Not running / not tracked",starting:"Starting",failed:"Failed",available:"Package found",missing:"Missing",unknown:"Unknown",unsupported:"Unsupported",unavailable:"Unavailable"};
 function card(row,actions=[]){
  const n=el("article",undefined,"dashboard-runtime-card");
  const title=el("div",undefined,"dashboard-runtime-title");title.append(el("span",row.icon||"▣","dashboard-tech-icon"),el("strong",row.name));n.append(title,el("span",labels[row.state]||row.state,"dashboard-state "+(["connected","running"].includes(row.state)?"online":row.state==="failed"?"error":"neutral")));
  if(row.port)n.append(el("small","Port "+row.port));
  if(row.detail)n.append(el("small",row.detail));
  const controls=el("div",undefined,"dashboard-runtime-actions");for(const a of actions)controls.append(a);n.append(controls);return n;
 }
 function panel(title,rows,actions){const p=el("section",undefined,"panel dashboard-runtime-panel");p.append(el("h3",title));const g=el("div",undefined,"dashboard-runtime-grid");for(const row of rows)g.append(card(row,actions(row)));p.append(g);return p;}
 async function stop(method,name){
  if(busy||!confirmAction("Stop managed "+name+"? Save edits and finish requests first."))return;
  busy=true;render();
  try{const result=await api[method]();notice=name+": "+(result.status||"requested");}catch(e){notice=e.message;}
  finally{busy=false;await refresh();}
 }
 function render(){
  if(route.environment==="docker")return;
  local.replaceChildren();
  const context=dashboardContext(route), header=el("div",undefined,"dashboard-section-header");
  header.append(el("h3",context.portable?"Portable deployment":"Native Windows deployment"),button("Refresh",refresh));local.append(header);
  if(notice)local.append(el("p",notice,"dashboard-observation"));
  local.append(el("p",snapshot?"Observed "+snapshot.time:"Checking selected environment…","dashboard-observation"));
  const rows=context.backendSource==="docker"?nativeBackends.map(([key,name,,icon])=>{
    const row=snapshot?.docker?.find(x=>x.service===key);return {key,name,port:dockerPorts[key],icon,state:snapshot?.docker?(row?.state||"Not created"):"unknown",detail:"Container state; HTTP identity not verified here"};
  }):nativeBackendRows(snapshot?.node,snapshot?.managed).map(row=>({...row,detail:row.key==="node"?"Central Admin":row.managed?"Managed by this session":row.state==="connected"?"External or untracked backend":"HTTP status"}));
  local.append(panel(context.backendSource==="docker"?"Docker backend status":"Native backend status",rows,row=>{
   if(context.backendSource==="docker")return [];
   const a=[];
   if(row.key!=="node"&&row.state==="stopped")a.push(button("Configure",()=>onNative({host:"web",backend:row.key})));
   if(row.canStop){const control=button("Stop",()=>stop({spring:"closeSpringBackend",aspnet:"closeAspNetCoreBackend",python:"closePythonBackend"}[row.key],row.name));control.disabled=busy;a.push(control);}
   return a;
  }));
  if(context.portable){
   const hosts=[["uno","Uno Desktop"],["maui","MAUI Windows"]].map(([key,name])=>{const h=snapshot?.portable?.find(x=>x.key===key);return {key,name,state:h?.state||"unknown",detail:h?.detail||"Package and process not checked"};});
   local.append(panel("Portable application hosts",hosts,()=>[]));
  }else{
   const h=snapshot?.electron;
   const hosts=[{key:"web",name:"Web",icon:"◎",state:snapshot?.node?.ok===true&&snapshot.node.runtime==="node"?"available":"unknown",detail:"Browser window not monitored"},{key:"electron",name:"Electron",state:h?.state||"unknown",detail:h?.error||(h?.managed?"Managed process; GUI not verified":"No managed process confirmed")},{key:"maui",name:"MAUI Windows",state:"unknown",detail:"Native window observation unavailable"}];
   local.append(panel("Native application hosts",hosts,row=>{
    const actions=[button("Configure",()=>onNative({host:row.key,backend:route.backend}))];
    if(row.key==="electron"&&h?.managed){const control=button("Close",()=>stop("closeElectronHost","Electron"));control.disabled=busy;actions.push(control);}
    return actions;
   }));
  }
  local.append(el("p","Process state, HTTP connection and graphical verification are independent.","dashboard-observation"));
 }
 async function refresh(){
  if(route.environment==="docker"||checking||busy)return;
  checking=true;const version=epoch,context=dashboardContext(route);
  const safely=fn=>Promise.resolve().then(fn).catch(()=>null);
  try{
   const [node,managed,electron,portable,dockerStatus]=await Promise.all([
    context.backendSource==="native"?safely(()=>api.getHealth()):null,
    context.backendSource==="native"?safely(()=>api.getManagedBackendStatus()):null,
    !context.portable?safely(()=>api.getElectronHostStatus()):null,
    context.portable?safely(()=>api.getPortableStatus()):null,
    context.backendSource==="docker"?safely(async()=>{const res=await request("/runtime/docker/status");if(!res.ok)throw Error("Docker status unavailable");return res.json();}):null
   ]);
   if(version===epoch){snapshot={node,managed:managed?.backends,electron,portable:portable?.hosts,docker:dockerStatus?.services,time:new Date().toLocaleTimeString()};render();}
  }finally{checking=false;if(version!==epoch&&route.environment!=="docker")refresh();}
 }
 function setRoute(next){
  const previous=dashboardContext(route),current=dashboardContext(next);
  route={...next};const changed=previous.environment!==current.environment||previous.backendSource!==current.backendSource;
  if(changed){epoch++;snapshot=null;notice="";}
  docker.hidden=route.environment!=="docker";local.hidden=!docker.hidden;
  if(route.environment==="docker"){if(!controller)controller=mountDockerDeployment(docker);else if(changed)controller.refresh();}
  else{render();if(changed||!snapshot)refresh();}
 }
 const timer=window.setInterval(()=>{if(root.isConnected&&root.getClientRects().length)refresh();},4000);
 render();refresh();
 return {setRoute,refresh,dispose(){window.clearInterval(timer);controller?.dispose();}};
}
