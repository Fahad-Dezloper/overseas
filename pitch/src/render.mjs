// Draws deck.html into a silent 1080p video, or a few still pictures: node render.mjs <work folder> [seconds,... | pdf | video] [from,to,fps]
import { createRequire } from "node:module"; import { mkdirSync, writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import path from "node:path";
const work=process.argv[2], stills=process.argv[3], [FROM,TO,FPS]=(process.argv[4]??"0,232.5,30").split(",").map(Number); const { chromium }=createRequire(work+"/rec/x.js")("playwright-core");
const exe=process.env.CHROME; const N=Math.round((TO-FROM)*FPS), WORKERS=5, out=work+"/frames/out"; mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:exe}); const deck=pathToFileURL(path.join(import.meta.dirname,"deck.html")).href;
const page=async()=>{const p=await b.newPage({viewport:{width:1920,height:1080}});p.on("pageerror",e=>console.log("error",e.message));await p.goto(deck);await p.evaluate(async u=>{setFrames(u);await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode()))},pathToFileURL(work+"/frames/src").href);return p;};
if(stills==="pdf"){const { PDFDocument }=createRequire(work+"/rec/x.js")("pdf-lib");const p=await page(),all=await PDFDocument.create();all.setTitle("Overseas pitch deck");
 for(const t of [9.4,36.0,54.6,76.6,104.4,150.0,179.9,189.7,202.3,225.9,240,232.4]){await p.evaluate(t=>seek(t),t);const d=await PDFDocument.load(await p.pdf({preferCSSPageSize:true,printBackground:true}));if(d.getPageCount()!==1)console.log("extra pages at",t);all.addPage((await all.copyPages(d,[0]))[0]);}
 writeFileSync(path.join(import.meta.dirname,"../Overseas-pitch-deck.pdf"),await all.save());}
else if(stills&&stills!=="video"){const p=await page();for(const t of stills.split(",")){await p.evaluate(t=>seek(t),+t);await p.screenshot({path:`${work}/still-${t}.jpg`,type:"jpeg",quality:90});}}
else{const CH=60;let next=0;const list=new Array(N);
 await Promise.all(Array.from({length:WORKERS},async()=>{const p=await page();while(next<N){const a=next;next+=CH;let last="",file="";for(let i=a;i<Math.min(a+CH,N);i++){const k=await p.evaluate(t=>seek(t),FROM+i/FPS);if(k!==last){file=`${out}/${i}.jpg`;await p.screenshot({path:file,type:"jpeg",quality:94});last=k;}list[i]=file;}}}));
 writeFileSync(work+"/frames/list.txt",list.map(f=>`file '${f}'\nduration ${1/FPS}`).join("\n")+`\nfile '${list[N-1]}'\n`);console.log(new Set(list).size,"pictures for",N,"frames");}
await b.close();
