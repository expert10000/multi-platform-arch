// The launch card is an interactive entry point, not a static diagram.
export const CHOICES=Object.freeze({
 environment:[["native","Native Windows","▣"],["docker","Docker Desktop","▦"]],
 host:[["web","Web","◎"],["electron","Electron","▱"],["maui","MAUI GTK4","▧"],["uno","Uno Desktop","▣"],["uno-wasm","Uno WASM","◎"]],
 backend:[["node","Node.js","JS"],["spring","Spring Boot","♧"],["aspnet","ASP.NET Core",".NET"],["python","Python","Py"]],
 storage:[["shared","Shared SQLite","▤"],["independent","Isolated SQLite","▤"]]
});
export function routeIssue(route){
 if(Object.keys(CHOICES).some(k=>!CHOICES[k].some(([id])=>id===route[k])))return "Unknown configuration.";
 if(route.storage!=="shared")return "Isolated persistent SQLite is not available across all four runtimes. Use Shared SQLite.";
 if(route.environment==="native"&&["uno","uno-wasm"].includes(route.host))return "This native Uno route is not implemented. Select Docker Desktop.";
 return "";
}
export function mountDeploymentSelector(root,{onNative,api,request=fetch,confirmLaunch=message=>window.confirm(message),openWindow=()=>window.open("about:blank","_blank")}){
 if(!root)return;
 const route={environment:"native",host:"electron",backend:"spring",storage:"shared"};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 let busy=false,feedback="",launchUrl="";
 const label=(key)=>CHOICES[key].find(([id])=>id===route[key])[1];
 function section(key,title){
  const block=el("section","deployment-layer");block.append(el("h3","",title));
  const grid=el("div","deployment-choices deployment-"+key);
  for(const [id,name,icon] of CHOICES[key]){
   const active=route[key]===id;
   const btn=el("button","deployment-choice"+(active?" selected":""));btn.type="button";
   btn.disabled=busy;btn.setAttribute("aria-pressed",String(active));
   const visibleName=key==="host"&&id==="maui"&&route.environment==="native"?".NET MAUI (Windows)":name;
   btn.append(el("span","deployment-icon",icon),el("strong","",visibleName));
   if(active)btn.append(el("small","deployment-selected","✓ Selected"));
   if(key==="storage"&&id==="independent")btn.append(el("small","","Planned across runtimes"));
   if(key==="host"&&route.environment==="native"&&["uno","uno-wasm"].includes(id))btn.append(el("small","","Docker only for now"));
   btn.onclick=()=>{route[key]=id;feedback="";launchUrl="";render();};
   grid.append(btn);
  }
  block.append(grid);return block;
 }
 async function launch(){
  if(busy||routeIssue(route))return;
  const chosen={...route};
  if(chosen.environment==="native"){
   busy=true;render();
   try{
    const storage=await api.getStorageMode();
    if(storage.mode!=="shared")throw Error("Switch native storage to Shared SQLite in Setup & Runtimes first.");
    onNative({host:chosen.host,backend:chosen.backend});
   }catch(e){feedback=e.message;}
   finally{busy=false;render();}
   return;
  }
  if(!confirmLaunch("Launch the selected Docker host and backend? Changing the backend can recreate the host container; save unsaved edits first. Images must already be built."))return;
  const tab=openWindow();if(tab)tab.opener=null;
  busy=true;feedback="Starting selected backend and host…";launchUrl="";render();
  try{
   const session=await request("/runtime/admin-session");if(!session.ok)throw Error("Open native Central Admin.");
   const {token}=await session.json();
   const result=await request("/runtime/docker/action",{method:"POST",headers:{"content-type":"application/json","x-dzone-admin-token":token},body:JSON.stringify({action:"launch",service:chosen.host,backend:chosen.backend,storage:chosen.storage})});
   const data=await result.json();if(!result.ok)throw Error(data.error||"Launch failed");
   launchUrl=data.url;
   if(typeof launchUrl!=="string"||!/^http:\/\/127\.0\.0\.1:(13100|13200|13300|13400|16081|16082|16083|16084)\/(web\/)?$/.test(launchUrl))throw Error("Invalid local launch address");
   if(tab)tab.location.href=launchUrl;
   feedback="Launch requested. Open the application and verify its runtime indicator.";
  }catch(e){if(tab)tab.close();launchUrl="";feedback=e.message;}
  finally{busy=false;render();}
 }
 function render(){
  root.replaceChildren();
  root.append(el("p","eyebrow","DZONE / SHARED PLATFORM EXPLORER"),el("h2","","Application deployment"),
    section("environment","01 / Deployment environment"),section("host","02 / Application host"),
    el("div","deployment-contract","▤  Shared OpenAPI contract"),section("backend","03 / Backend runtime"),section("storage","04 / Storage"));
  const summary=el("div","deployment-summary");summary.append(el("small","","Selected configuration"),el("strong","",Object.keys(CHOICES).map(key=>key==="host"&&route.host==="maui"&&route.environment==="native"?".NET MAUI (Windows)":label(key)).join(" → ")));root.append(summary);
  const issue=routeIssue(route);const button=el("button","primary deployment-launch",route.environment==="native"?"Configure & launch":"Launch application");button.type="button";button.disabled=busy||!!issue;button.onclick=launch;root.append(button);
  const message=el("p","deployment-message",issue||feedback||"Select a route, then launch. Docker images must be built before first use.");message.setAttribute("role","status");root.append(message);
  if(launchUrl){const link=el("a","","Open launched application");link.href=launchUrl;link.target="_blank";link.rel="noopener noreferrer";root.append(link);}
 }
 render();
}
