import {technologyIcon} from "./technologyIcons.js";
const backends=[
 ["node","Node.js",13400],["spring","Spring Boot",13200],["aspnet","ASP.NET Core",13300],["python","Python",13100]
];
const hosts=[
 ["web","Web"],["electron","Electron",16081],["maui","MAUI GTK4",16082],["uno","Uno Desktop",16084],["uno-wasm","Uno WASM",16083]
];
const groups=[
 ["Docker backend status","backend",backends],
 ["Docker application hosts","host",hosts]
];
export function mountDockerDeployment(root,{evidenceRoot=null,request=fetch,confirmAction=message=>window.confirm(message),initialRoute={}}={}){
 if(!root)return;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn)=>{const n=el("button",label,"ghost");n.type="button";n.onclick=fn;return n;};
 let busy=false,observed=null,auto=true,last="",message="",logs=[],route=initialRoute;
 const cards=el("div",undefined,"dashboard-runtime-groups");
 const status=el("p","Checking Docker status…","dashboard-observation");
 status.setAttribute("role","status");
 const toggle=el("input");toggle.type="checkbox";toggle.checked=true;toggle.onchange=()=>{auto=toggle.checked;};
 const toggleLabel=el("label","Auto refresh ","dashboard-auto");toggleLabel.append(toggle);
 const header=el("div",undefined,"dashboard-section-header");header.append(el("h2","Docker deployment"),toggleLabel,button("Refresh",()=>refresh()));
 const evidence=el("div",undefined,"dashboard-log-list");
 const evidencePanel=el("section",undefined,"panel dashboard-evidence");evidencePanel.append(el("h3","Logs & evidence"),el("p","Observed lifecycle commands and selected container logs. HTTP/GUI qualification is separate.","dashboard-observation"),evidence);
 const listLogs=()=>{if(root.hidden)return;if(evidenceRoot){evidenceRoot.replaceChildren(el("h3","Logs & evidence"),el("p","Docker lifecycle requests and container logs.","dashboard-observation"),evidence);}evidence.replaceChildren();if(!logs.length)evidence.append(el("p","No lifecycle activity recorded in this session.","dashboard-observation"));for(const item of logs.slice(-5).reverse()){const row=el("div",undefined,"dashboard-log-row");row.append(el("small",item.time),el("strong",item.title));if(item.output){const detail=el("details");detail.append(el("summary","Details"),el("pre",item.output));row.append(detail);}evidence.append(row);}};
 async function call(action,service){
  if(action==="status"){const res=await request("/runtime/docker/status");const data=await res.json();if(!res.ok)throw Error(data.error||"Status unavailable");return data;}
  const session=await request("/runtime/admin-session");if(!session.ok)throw Error("Use native Central Admin");
  const {token}=await session.json();
  const res=await request("/runtime/docker/action",{method:"POST",headers:{"content-type":"application/json","x-dzone-admin-token":token},body:JSON.stringify({action,service})});const data=await res.json();if(!res.ok)throw Error(data.error||"Docker command failed");return data;
 }
 function render(){
  cards.replaceChildren();
  const webBackend=backends.find(([key])=>key===route.backend)??backends[0];
  for(const [heading,kind,targets] of groups){
   const panel=el("section",undefined,"panel dashboard-runtime-panel");panel.append(el("h3",heading));
   const grid=el("div",undefined,"dashboard-runtime-grid");
   grid.setAttribute("data-card-count",String(targets.length));
   for(const [key,name,servicePort] of targets){
    const web=key==="web";
    const port=web?webBackend[2]:servicePort;
    const selected=route[kind]===key;
    const item=el("article",undefined,"dashboard-runtime-card"+(selected?" route-selected":""));
    if(selected)item.setAttribute("aria-label",name+" — selected route");
    const row=observed?.find(service=>service.service===(web?webBackend[0]:key));
    const running=row?.state==="running";
    const state=!observed?"Unknown":!row?"Not created":running?(row.health==="healthy"?"Healthy":row.health==="unhealthy"?"Unhealthy":row.health==="starting"?"Starting":web?"Available":"Running"):row.state==="exited"?"Not running":row.state||"Unknown";
    const title=el("div",undefined,"dashboard-runtime-title");
    title.append(technologyIcon(key),el("strong",name));
    item.append(title,el("span",state,"dashboard-state "+(["Healthy","Running","Available"].includes(state)?"online":state==="Unhealthy"?"error":"neutral")),el("small","Port "+port));
    if(web)item.append(el("small","Served by "+webBackend[1],"dashboard-card-detail"));
    const actions=el("div",undefined,"dashboard-runtime-actions");
    if(!web){
     for(const [action,label] of [[running?"stop":"start",running?"Stop":"Start"],["restart","Restart"],["logs","Logs"]]){
      const control=button(label,()=>run(action,key));
      control.disabled=busy||!observed||(!row&&action!=="start");
      actions.append(control);
     }
    }
    if(running){
     const link=el("a",kind==="backend"?"Health ↗":"Open ↗","dashboard-open");
     link.href="http://127.0.0.1:"+port+(web?"/web/":kind==="backend"?"/health":"/");
     link.target="_blank";
     link.rel="noopener noreferrer";
     actions.append(link);
    }
    item.append(actions);grid.append(item);
   }
   panel.append(grid);cards.append(panel);
  }
  status.textContent=message||(last?"Observed "+last:"Checking Docker status…");
  listLogs();
 }
 async function refresh(){
  if(busy)return;busy=true;
  try{const result=await call("status");observed=result.services;last=new Date().toLocaleTimeString();message="";}
  catch(e){observed=null;message=e.message;}
  finally{busy=false;render();}
 }
 async function run(action,key){
  if(busy)return;if(action!=="logs"&&!confirmAction(action+" "+key+" in the Paper 5 Docker project?"))return;
  busy=true;message="Working: "+action+" "+key;render();
  try{const result=await call(action,key);logs.push({time:new Date().toLocaleTimeString(),title:action+" "+key+" · command completed",output:result.output});}
  catch(e){logs.push({time:new Date().toLocaleTimeString(),title:action+" "+key+" · failed",output:e.message});}
  finally{busy=false;await refresh();}
 }
 root.append(header,status,cards);if(!evidenceRoot)root.append(evidencePanel);render();refresh();
 const timer=window.setInterval(()=>{if(auto&&root.isConnected&&root.getClientRects().length)refresh();},8000);
 return {refresh,setRoute(next){route={...next};render();},dispose:()=>window.clearInterval(timer)};
}
