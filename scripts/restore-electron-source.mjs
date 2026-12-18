import {execFileSync} from "node:child_process";
import {lstatSync,mkdirSync,writeFileSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const prefix="apps/hosts/electron/";
const git=(args)=>execFileSync("git",["-C",root,...args],{maxBuffer:32*1024*1024,windowsHide:true,timeout:30000});
const exists=(path)=>{try{return lstatSync(path);}catch(e){if(e.code==="ENOENT")return null;throw e;}};
try{
 const entries=git(["ls-tree","-r","-z","HEAD","--",prefix]).toString("utf8").split("\0").filter(Boolean);
 if(!entries.length)throw Error("No Electron source in local HEAD.");
 let restored=0;
 for(const entry of entries){
  const match=/^(100644|100755) blob ([a-f0-9]+)\t(.+)$/.exec(entry);
  if(!match)continue;
  const [,mode,oid,path]=match;
  if(!path.startsWith(prefix)||path.split("/").some(part=>!part||part===".."||part==="."||part.includes("\\")))throw Error("Invalid tracked path");
  let parent=root;
  for(const part of path.split("/").slice(0,-1)){
   parent=join(parent,part);
   const item=exists(parent);
   if(item&&(!item.isDirectory()||item.isSymbolicLink()))throw Error("Unsafe directory: "+parent);
   if(!item)mkdirSync(parent);
  }
  const target=join(root,path);
  if(exists(target))continue;
  const bytes=git(["cat-file","blob",oid]);
  writeFileSync(target,bytes,{flag:"wx",mode:mode==="100755"?0o755:0o644});
  console.log("[source] Restored "+path);
  restored++;
 }
 console.log("[source] Restored "+restored+" missing files; existing files and Git index unchanged.");
}catch(e){console.error("[source] "+e.message);process.exitCode=1;}
