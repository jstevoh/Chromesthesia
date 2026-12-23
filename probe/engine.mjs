// What this WebKit is and what its audio does.
import { createRequire } from 'node:module';
const { webkit } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
const srv=http.createServer((q,s)=>{s.setHeader('content-type','text/html');s.end('<body style="height:900px">x')}).listen(0);
const b=await webkit.launch();
const pg=await (await b.newContext({viewport:{width:393,height:660},isMobile:true,hasTouch:true})).newPage();
await pg.goto(`http://localhost:${srv.address().port}/`);
console.log(b.version(), await pg.evaluate(()=>({ua:navigator.userAgent,audioSession:navigator.audioSession?.type??null,worklet:!!window.AudioWorkletNode,mr:!!window.MediaRecorder,types:window.MediaRecorder?['audio/mp4','video/mp4','video/webm','audio/webm'].filter(t=>MediaRecorder.isTypeSupported(t)):[],sw:!!navigator.serviceWorker,gum:!!navigator.mediaDevices?.getUserMedia,webm:document.createElement('video').canPlayType('video/webm; codecs="vp8, opus"')})));
// script tags, not evaluate, so no activation is given
await pg.addScriptTag({content:`window.c=new AudioContext();const o=c.createOscillator();o.connect(c.destination);o.start();const an=c.createAnalyser();o.connect(an);
window.look=()=>{const f=new Float32Array(2048);an.getFloatTimeDomainData(f);return {state:c.state,t:c.currentTime,rate:c.sampleRate,peak:Math.max(...f)}};
document.addEventListener('pointerup',()=>c.resume());
let k=0;window.log=[];setInterval(()=>log.push(look()),500)`});
await pg.waitForTimeout(2100); await pg.touchscreen.tap(100,100); await pg.waitForTimeout(3000);
console.log(JSON.stringify(await pg.evaluate(()=>log),null,0));
await b.close(); srv.close();
