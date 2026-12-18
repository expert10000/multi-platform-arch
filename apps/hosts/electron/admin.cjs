const {app,BrowserWindow,shell}=require("electron");
const adminUrl="http://127.0.0.1:3400/admin/";
const origin=new URL(adminUrl).origin;
let window;
function localLaunch(url){
 try{
  const u=new URL(url);
  return u.protocol==="http:"&&u.hostname==="127.0.0.1"&&["3400","3100","3200","3300","13100","13200","13300","13400","16081","16082","16083","16084"].includes(u.port);
 }catch{return false;}
}
function create(){
 window=new BrowserWindow({title:"DZONE / Shared Platform Explorer — Central Admin",width:1600,height:1000,minWidth:1000,minHeight:700,backgroundColor:"#f3f6fa",webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
 const contents=window.webContents;
 contents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 contents.on("will-navigate",(event,url)=>{if(new URL(url).origin!==origin){event.preventDefault();if(localLaunch(url))shell.openExternal(url).catch(console.error);}});
 contents.setWindowOpenHandler(({url})=>{
  if(url==="about:blank")return {action:"deny"}; // Selector retains a direct link after launch.
  if(localLaunch(url)||(/^https:\/\/github\.com\/expert10000\/multi-platform-arch(?:\/|$)/.test(url)))shell.openExternal(url).catch(console.error);
  return {action:"deny"};
 });
 window.maximize();
 window.loadURL(adminUrl).catch(error=>{console.error("Start npm run start:admin before opening the desktop dashboard.",error.message);});
 window.on("closed",()=>{window=null;});
}
app.whenReady().then(create);
app.on("activate",()=>{if(!window)create();});
app.on("window-all-closed",()=>app.quit());
