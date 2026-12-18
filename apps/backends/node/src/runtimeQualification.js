import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
const execute=promisify(execFile);
export async function qualifyElectron(hostRoot,{platform=process.platform,exists=existsSync,read=readFile,run=execute}={}){
 const root=join(hostRoot,"node_modules","electron");
 const relative=platform==="win32"?"electron.exe":platform==="darwin"?"Electron.app/Contents/MacOS/Electron":"electron";
 const executable=join(root,"dist",relative);
 const steps=[];
 const record=(name,ok,detail)=>steps.push({name,ok,detail});
 const finish=(state)=>({state,steps,executable});
 const missingSource=["package.json","main.cjs","preload.cjs","renderer/index.html"].filter(file=>!exists(join(hostRoot,file)));
 record("Application source",missingSource.length===0,missingSource.length?"Missing: "+missingSource.join(", ")+". Restore tracked Electron source from Git.":"Required host source files present");
 if(missingSource.length)return finish("source-missing");
 const found=exists(join(root,"package.json"));
 record("Package",found,"Electron package metadata");
 if(!found)return finish("missing");
 const binary=exists(executable);
 record("Binary",binary,executable);
 if(!binary)return finish("incomplete");
 try{
 const actual=(await read(join(root,"path.txt"),"utf8")).trim();
 record("Binary registration",actual===relative,actual);
 if(actual!==relative)return finish("incomplete");
 const expected=JSON.parse(await read(join(root,"package.json"),"utf8")).version;
 // Run the embedded interpreter deliberately and query Electron, not Node.
 const {stdout}=await run(executable,["-p","process.versions.electron"],{timeout:8000,windowsHide:true,env:{...process.env,ELECTRON_RUN_AS_NODE:"1"}});
 const version=String(stdout).trim();
 record("Executable version",version===expected,version);
 return finish(version===expected?"ready":"error");
 }catch(e){record("Execution",false,String(e.message).slice(0,500));return finish("error");}
}
