const targets={node:["Node.js",13400],spring:["Spring Boot",13200],python:["Python",13100],aspnet:["ASP.NET Core",13300],electron:["Electron",16081],maui:["MAUI GTK4",16082],uno:["Uno Desktop",16084],"uno-wasm":["Uno WebAssembly",16083]};
export function mountDockerDeployment(root){
 if(!root)return;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const status=el("p","Docker status not checked"), output=el("pre"), grid=el("div");grid.className="implementation-grid";
 output.style.whiteSpace="pre-wrap";output.style.maxHeight="280px";output.style.overflow="auto";
 const button=(label,fn)=>{const n=el("button",label);n.type="button";n.className="ghost";n.onclick=fn;return n;};
 let busy=false;
 async function request(action,service){
  if(action==="status"){
   const response=await fetch("/runtime/docker/status");const body=await response.json();if(!response.ok)throw Error(body.error);return body;
  }
  const session=await fetch("/runtime/admin-session");if(!session.ok)throw Error("Use native Central Admin");
  const {token}=await session.json();
  const response=await fetch("/runtime/docker/action",{method:"POST",headers:{"content-type":"application/json","x-dzone-admin-token":token},body:JSON.stringify({action,service})});
  const body=await response.json();if(!response.ok)throw Error(body.error);return body;
 }
 async function refresh(){
  const result=await request("status");grid.replaceChildren();
  for(const [key,[name,port]] of Object.entries(targets)){
   const item=el("section");item.className="panel";const observed=result.services.find(x=>x.service===key);
   item.append(el("h3",name),el("p",observed?observed.state+" · "+(observed.health||observed.status):"Not created"));
   for(const action of ["start","stop","restart","logs"]){
    const control=button(action,()=>run(action,key));control.disabled=busy;item.append(control);
   }
   const link=el("a"," Open ");link.href="http://127.0.0.1:"+port+(port<16000?"/health":"/");link.target="_blank";link.rel="noopener noreferrer";item.append(link);grid.append(item);
  }
  status.textContent="Docker status observed · "+new Date().toLocaleTimeString();
 }
 async function run(action,service){
  if(busy)return;if(action!=="status"&&action!=="logs"&&!window.confirm(action+" "+service+" in the Paper 5 Compose project?"))return;
  busy=true;status.textContent="Working…";
  try{if(action!=="status"){const result=await request(action,service);output.textContent=result.output||"Command completed";}}
  catch(e){output.textContent=e.message;}
  finally{busy=false;try{await refresh();}catch(e){status.textContent=e.message;}}
 }
 root.append(el("h2","Docker deployment"),el("p","Native Central Admin controls the fixed Compose project. Shared SQLite metadata; build images from the terminal before starting. No volume deletion or arbitrary commands."),button("Refresh status",()=>run("status")),status,grid,output);
}
