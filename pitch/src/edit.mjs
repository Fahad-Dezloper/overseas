// Local editor for screen 2: node edit.mjs <work folder>, then open http://localhost:4777
import { createServer } from "node:http"; import { readFile, writeFile, copyFile } from "node:fs/promises"; import { execFile } from "node:child_process"; import { homedir } from "node:os"; import path from "node:path";
const here=import.meta.dirname, root=path.join(here,"../.."), work=process.argv[2], PORT=4777;
const open=[path.join(root,"pitch"),path.join(root,"apps/web/public/tokens"),path.join(root,"apps/web/app/fonts")].map(d=>d+path.sep);
const type={".html":"text/html; charset=utf-8",".js":"text/javascript",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".woff2":"font/woff2"};
const env={...process.env,CHROME:process.env.CHROME||homedir()+"/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"};
const draw=()=>new Promise((ok,no)=>execFile("node",[path.join(here,"render.mjs"),work,"35.4"],{env,timeout:60000},e=>e?no(e):ok()));
const clean=d=>{const o={};for(const[k,v]of Object.entries(d)){if(!/^[a-z-]{1,20}$/.test(k))throw Error("Unknown item");const x=+v.x,y=+v.y,s=+(v.s??1);if(![x,y,s].every(Number.isFinite)||s<.3||s>4)throw Error("Bad position");o[k]={x:Math.round(x),y:Math.round(y),s:Math.round(s*100)/100,...(v.gone?{gone:true}:{})};}return o;};
let busy=Promise.resolve();
createServer(async(q,r)=>{const say=(c,m)=>{r.writeHead(c,{"content-type":"application/json"});r.end(JSON.stringify(m));};
 try{if(!["localhost:"+PORT,"127.0.0.1:"+PORT].includes(q.headers.host))return say(403,{error:"Local only"});
  if(q.method==="POST"&&q.url==="/save"){if(q.headers["content-type"]!=="application/json")return say(415,{error:"Wrong type"});
   let b="";for await(const c of q){b+=c;if(b.length>20000)return say(413,{error:"Too large"});}
   const L=clean(JSON.parse(b));busy=busy.catch(()=>{}).then(async()=>{await writeFile(path.join(here,"layout.js"),"window.LAYOUT="+JSON.stringify(L,null,1)+";\n");await draw();await copyFile(work+"/still-35.4.jpg",path.join(here,"../screens/02.jpg"));});
   await busy;return say(200,{ok:true});}
  const u=decodeURIComponent(new URL(q.url,"http://x").pathname),f=path.join(root,u==="/"?"pitch/src/edit.html":u);
  if(!open.some(d=>f.startsWith(d)))return say(404,{error:"Not found"});
  const d=await readFile(f);r.writeHead(200,{"content-type":type[path.extname(f)]||"application/octet-stream","cache-control":"no-store"});r.end(d);
 }catch(e){say(e.code==="ENOENT"?404:500,{error:e.message});}
}).listen(PORT,"127.0.0.1",()=>console.log("Editor on http://localhost:"+PORT));
