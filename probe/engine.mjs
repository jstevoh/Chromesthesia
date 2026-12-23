// What this WebKit is, what its audio does, and whether a worker outlives its revoked blob address.
import { createRequire } from 'node:module';
const { webkit, chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const eng=process.argv[2]==='chromium'?chromium:webkit;
const js=`
const src='setInterval(()=>postMessage(0),25)';
const make=how=>{let n=0,err=null;const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));const w=new Worker(url);
 w.onerror=e=>{err='error '+e.message};
 if(how==='now')URL.revokeObjectURL(url); if(how==='task')setTimeout(()=>URL.revokeObjectURL(url),0); if(how==='first')w.addEventListener('message',()=>URL.revokeObjectURL(url),{once:true});
 w.addEventListener('message',()=>n++);return()=>({n,err})};
window.workers=how=>new Promise(d=>{const all=Array.from({length:8},()=>make(how));setTimeout(()=>d(all.map(f=>f())),1500)});
window.go=()=>{const c=new AudioContext(),o=c.createOscillator(),an=c.createAnalyser();o.connect(c.destination);o.connect(an);o.start();
const look=()=>{const f=new Float32Array(2048);an.getFloatTimeDomainData(f);return [c.state,+c.currentTime.toFixed(2),+Math.max(...f).toFixed(2)]};
document.addEventListener('pointerup',()=>c.resume());window.log=[];setInterval(()=>log.push(look()),500)};go();`;
const srv=http.createServer((q,s)=>{const isJs=q.url==='/a.js';s.setHeader('content-type',isJs?'text/javascript':'text/html');s.end(isJs?js:'<!doctype html><body style="height:900px">x<script src="/a.js"></script>')}).listen(0);
const b=await eng.launch();
const phone={viewport:{width:393,height:660},isMobile:true,hasTouch:true};
const pg=await (await b.newContext(phone)).newPage(); pg.on('pageerror',e=>console.log('pageerror',e.message));
await pg.goto(`http://localhost:${srv.address().port}/`);
await pg.waitForTimeout(2100); await pg.touchscreen.tap(100,100); await pg.waitForTimeout(2500);
console.log(b.version(),'audio, tap at 2 s:',JSON.stringify(await pg.evaluate(()=>log)));
for(const how of ['now','task','first','never'])console.log('worker, address revoked',how,JSON.stringify(await pg.evaluate(h=>workers(h),how)));
srv.close();
// Frames a second in the app, playing.
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const app=http.createServer((q,s)=>{let p=path.join('dist-new',decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p='dist-new/index.html';s.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(s)}).listen(0);
for(const [n,o] of Object.entries({phone,desktop:{viewport:{width:1440,height:900}}})){
 const p=await (await b.newContext(o)).newPage(); p.on('pageerror',e=>console.log(n,'pageerror',e.message));
 await p.goto(`http://localhost:${app.address().port}/`); await p.waitForTimeout(2500);
 const f=()=>p.evaluate(()=>new Promise(d=>{let k=0;const t=performance.now(),l=()=>{k++;performance.now()-t>4000?d(k/4):requestAnimationFrame(l)};l()}));
 const idle=await f();
 await p.evaluate(()=>{const t0=window.__t0=performance.now();window.__gaps=[];window.__arcs=0;let l=t0;const k=()=>{const n=performance.now();if(n-l>300)__gaps.push([Math.round(l-t0),Math.round(n-l)]);l=n;requestAnimationFrame(k)};requestAnimationFrame(k);
  const a=CanvasRenderingContext2D.prototype.arc;CanvasRenderingContext2D.prototype.arc=function(...x){if(!__arcs++)__gaps.push(['first point drawn',Math.round(performance.now()-t0)]);return a.apply(this,x)}});
 await p.mouse.click(o.viewport.width/2,o.viewport.height/2); await p.waitForTimeout(8000);
 console.log(n,'after the tap: gaps [at, ms]',JSON.stringify(await p.evaluate(()=>__gaps.slice(0,40))),'loaded',JSON.stringify(await p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.startTime>__t0).map(e=>[e.name.split('/').pop(),Math.round(e.startTime-__t0),Math.round(e.duration)]))));
 console.log(n,'frames a second idle',idle,'playing',await f()); await p.context().close();
}
await b.close(); app.close();
