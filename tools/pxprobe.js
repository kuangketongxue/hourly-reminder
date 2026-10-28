/* tools/_pxprobe.js —— 读一张图几个像素的 RGBA（判断「透明」是不是画上去的棋盘格） */
const { spawn } = require('child_process'); const http = require('http'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SRC = path.resolve(process.argv[2]); const PORT = 9666;
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const profile = path.join(process.env.TEMP || '/tmp', 'hr_px_' + Date.now());
  const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port='+PORT,'--user-data-dir='+profile,'about:blank'], { stdio: 'ignore' });
  let t; for (let i=0;i<60;i++){ try{ t=await new Promise((res,rej)=>http.get({host:'127.0.0.1',port:PORT,path:'/json/list'},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)); if(t.length) break; }catch(e){} await sleep(250); }
  const ws = new WebSocket((t.find(x=>x.type==='page')||t[0]).webSocketDebuggerUrl, {perMessageDeflate:false});
  let id=0; const pend=new Map();
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method:m,params:p||{}}))});
  ws.on('message',m=>{const d=JSON.parse(m); if(d.id&&pend.has(d.id)){const p=pend.get(d.id);pend.delete(d.id); d.error?p.rej(new Error(d.error.message)):p.res(d.result)}});
  await new Promise(r=>ws.on('open',r));
  const b64 = fs.readFileSync(SRC).toString('base64');
  const expr = `(function(){ return new Promise(function(res){ var img=new Image(); img.onload=function(){
      var c=document.createElement('canvas'); c.width=img.width; c.height=img.height; var g=c.getContext('2d');
      g.drawImage(img,0,0); var pts=[[2,2],[20,20],[Math.floor(img.width/2),12],[Math.floor(img.width/2),Math.floor(img.height/2)],[Math.floor(img.width*0.32),Math.floor(img.height*0.32)],[img.width-3,img.height-3]];
      res(JSON.stringify({w:img.width,h:img.height,px:pts.map(function(p){var d=g.getImageData(p[0],p[1],1,1).data; return p.join(',')+' => rgba('+d[0]+','+d[1]+','+d[2]+','+d[3]+')';})}));
    }; img.onerror=function(){res('ERR')}; img.src='data:image/png;base64,${b64}'; }); })()`;
  const r = await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
  console.log(r.result.value);
  ws.close(); chrome.kill(); setTimeout(()=>process.exit(0),200);
})().catch(e=>{console.error(e);process.exit(1)});
