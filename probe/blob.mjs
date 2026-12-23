// Which blob address fails to load, who made it, when; and whether worker ticks reach a busy page under the live policy.
import { createRequire } from 'node:module';
const { webkit, chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const dir=process.argv[2];
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const srv=http.createServer((q,s)=>{let p=path.join(dir,decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p=dir+'/index.html';s.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(s)}).listen(0);
const b=await (process.argv[3]==='chromium'?chromium:webkit).launch(); const t0=Date.now(), log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1),...a);
const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await ctx.addInitScript(()=>{const c=URL.createObjectURL,r=URL.revokeObjectURL;URL.createObjectURL=function(o){const u=c.call(URL,o);console.log('made',u.slice(-12),o.type,o.size,new Error().stack.split('\n').slice(0,4).join(' < ').replace(/http:..localhost:\d+.assets./g,''));return u};
 URL.revokeObjectURL=u=>{console.log('revoked',u.slice(-12));r.call(URL,u)};
 const W=Worker;let k=0;window.__w=[];window.Worker=function(u){const w=new W(u),i=k++,s=__w[i]={at:performance.now()|0,first:null,n:0};console.log('worker',i,String(u).slice(-12));w.addEventListener('message',()=>{s.n++;s.first??=performance.now()|0});w.addEventListener('error',e=>console.log('worker error',i,e.message));const t=w.terminate;w.terminate=()=>{console.log('terminated',i,'ticks',s.n);t.call(w)};return w}});
const pg=await ctx.newPage(); pg.on('console',m=>/made|revoked|worker|terminated/.test(m.text())&&log(m.text())); pg.on('pageerror',e=>log('PAGEERROR',e.message)); pg.on('requestfailed',r=>log('request failed',r.url().slice(-60),r.failure()?.errorText));
await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForTimeout(2500);
log('tap'); await pg.touchscreen.tap(195,400); await pg.waitForTimeout(6000); log('workers',JSON.stringify(await pg.evaluate(()=>__w)));
log('sequencer on'); await pg.evaluate(()=>document.querySelector('button[title="Toggle Sequencer"]')?.click()); await pg.waitForTimeout(6000); log('workers',JSON.stringify(await pg.evaluate(()=>__w)));
log('own picture'); await pg.setInputFiles('[data-testid="first-hints"] input[type=file]',{name:'m.png',mimeType:'image/png',buffer:fs.readFileSync('public/icon-512.png')}).catch(e=>log(e.message.slice(0,90))); await pg.waitForTimeout(4000);
log('reload'); await pg.reload(); await pg.waitForTimeout(3000); log('end'); await b.close(); srv.close();
