/* tools/shot.js —— 截图探针（CDP，无 puppeteer 依赖）
   用法：node tools/shot.js <url> <out.png> [宽] [高] [dpr] [场景]
   场景：empty（默认，清空数据）| live（注入计时会话 + 打勾）| sheet | alert | pill | hold
   为什么不用 chrome --headless --screenshot：本机 DPI 125%、最小窗口 504px，
   那条路会得到「布局 504 / 截图 430」的半张图（CLAUDE.md §6 的教训）。CDP 的
   Emulation.setDeviceMetricsOverride 才是真的改视口。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ROOT = path.resolve(__dirname, '..', 'public');
const PORT = 9500 + Math.floor(Math.random() * 300);
const CDP_PORT = PORT + 400;

const MIME = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png',
  '.css': 'text/css', '.js': 'application/javascript', '.webm': 'audio/webm', '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

function serve() {
  return new Promise(res => {
    const s = http.createServer((req, rq) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rq.writeHead(404); return rq.end('nf'); }
      rq.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rq);
    });
    s.listen(PORT, '127.0.0.1', () => res(s));
  });
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: CDP_PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const url = process.argv[2];
  const out = process.argv[3];
  const W = Number(process.argv[4] || 430);
  const H = Number(process.argv[5] || 932);
  const DPR = Number(process.argv[6] || 2);
  const scene = process.argv[7] || 'empty';

  const srv = await serve();
  const profile = path.join(process.env.TEMP || '/tmp', 'hr_shot_' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--allow-file-access-from-files', 'about:blank'
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 60; i++) {
    try { targets = await getJSON('/json/list'); if (targets.length) break; } catch (e) { }
    await sleep(250);
  }
  if (!targets) { console.error('chrome 没起来'); process.exit(1); }
  const page = targets.find(t => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });

  let id = 0; const pend = new Map();
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  ws.on('message', m => {
    const d = JSON.parse(m);
    if (d.id && pend.has(d.id)) {
      const p = pend.get(d.id); pend.delete(d.id);
      if (d.error) p.rej(new Error(d.error.message)); else p.res(d.result);
    }
  });
  await new Promise(r => ws.on('open', r));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W, height: H, deviceScaleFactor: DPR, mobile: W < 700
  });

  /* 只认真正的 http(s) 地址；占位参数（x / 空串）一律回落到本地静态服务器，
     否则 CDP 会以 "Cannot navigate to invalid URL" 直接失败（v5.9.28 实撞）。 */
  const target = (url && /^https?:\/\//i.test(url)) ? url : ('http://127.0.0.1:' + PORT + '/');
  await send('Page.navigate', { url: target });
  await sleep(1600);

  const SEED = {
    empty: `localStorage.clear(); location.reload();`,
    /* 学习日（周四 15:26）的真实形状：五段计时、最后一段在跑、09 点那组 3 个类型已勾 2 个 */
    live: `(function(){
      var FAKE = new Date(2026,9,29,15,26,0).getTime();
      var d = new Date(FAKE); d.setHours(0,0,0,0); var t0 = d.getTime();
      var segs = [];
      function seg(a,b){ segs.push([t0+a*60000, b===null?null:t0+b*60000, b===null?FAKE:t0+b*60000]); }
      seg(9*60+4, 9*60+52); seg(10*60+6, 10*60+58); seg(11*60+12, 12*60+3);
      seg(13*60+8, 13*60+55); segs.push([t0+(14*60+2)*60000, null, Date.now()]);
      localStorage.setItem('hr4_sess', JSON.stringify(segs));
      var dk = '2026-10-29', done = {};
      done[dk+'|en540-1']=1; done[dk+'|en540-2']=1; done[dk+'|en780']=1; done[dk+'|en900']=1;
      localStorage.setItem('hr4_done', JSON.stringify(done));
      localStorage.setItem('hr4_cfg', JSON.stringify({goalH:12,restOn:true,step:20,sec:20,sound:true}));
      location.reload();
    })()`,
    /* 固定成学习日 15:26。⚠️ 必须在页面内部的 st 上重建会话：
       走 localStorage 播种再 reload 的话，加载时那一拍 normalizeSess 会按**真实时钟**
       处理这条「未来」的会话，把心跳判成跨夜并收口 —— 截图里就会出现「已暂停 1297 分钟」。 */
    livefix: `(function(){
      var FAKE = new Date(2026,9,29,15,26,0).getTime();
      var h = window.__hr4; if(!h) return 'no';
      var d = new Date(FAKE); d.setHours(0,0,0,0); var t0 = d.getTime();
      var dk = '2026-10-29';
      function seg(a,b){ return [t0+a*60000, b===null?null:t0+b*60000, b===null?FAKE:t0+b*60000]; }
      h.setNow(FAKE);
      h.st.sess = [seg(544,592), seg(606,658), seg(672,723), seg(788,835), seg(842,null)];
      h.st.done = {}; ['en540-1','en540-2','en780','en900'].forEach(function(id){ h.st.done[dk+'|'+id]=1; });
      h.TASKS.forEach(function(t){ h.st.fired[dk+'|'+t.gid] = 1; });
      h.st.lastRest = dk + '|' + (15*60+20);
      h.closeAlert(); h.tick();
      return 'ok';
    })()`,
    sheet: `document.getElementById('setBtn').click();`,
    alert: `window.__hr4.fireTask(window.__hr4.TASKS[1], window.__hr4.now());`,
    pill: `window.__hr4.fireRest(window.__hr4.now());`,
    seg: `window.__hr4.openSegSheet(document.getElementById('dayStrip'));`,
    week: `document.getElementById('weekRow').click(); document.getElementById('monthRow').click();`,
    /* v5.9.28：整点弹窗（挂起待办 / 现在做） */
    plan: `(function(){ var h=window.__hr4; var m=new Date(h.now()).getHours()*60;
      h.firePlan(h.now(), h.CFG.routineText, m); return 1; })()`,
    /* v5.9.28：待办栏的两条整点档（一条已打勾 + 一条没做） */
    planhold: `(function(){ var h=window.__hr4; var m=new Date(h.now()).getHours()*60;
      h.addHoldPlan(m, h.CFG.routineText, false);
      h.addHoldPlan(m + 60, h.CFG.routineText, false);
      h.finishHold('plan@' + m);
      if(!document.getElementById('planAsk').hidden) h.closePlanAsk(false);
      h.renderHold(h.now()); return 1; })()`,
    /* v6.0.0：只看版面 —— 关掉所有弹窗与浮条（截图里不该有遮罩糊住页头） */
    /* v6.0.0：只看版面 —— 把弹窗 / 浮条全部按住（页面自己的 tick 会再把它们打开，所以挂一个
       MutationObserver 持续压制），否则截图里永远是一张模糊遮罩 */
    plain: `(function(){ var h=window.__hr4;
      function hide(){
        Array.prototype.forEach.call(document.querySelectorAll('.mask,.alert,.pill,#planAsk,#restAsk,[role="alertdialog"]'),
          function(el){ if(!el.hidden) el.hidden = true; });
        document.body.classList.remove('lock');
      }
      try{ h.closeAlert(); }catch(e){}
      try{ if(h.closePlanAsk) h.closePlanAsk(false); }catch(e){}
      hide();
      new MutationObserver(hide).observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden'], childList:true});
      return 1; })()`,
    /* v6.16.0：眼操视频常驻右侧 —— 面板在放 + 休息弹窗同时开着。
       为什么要两个一起拍：这一版的核心主张就是「视频不再依赖弹窗」，截图必须能同时看到两者。 */
    eyedock: `(function(){ var h=window.__hr4;
      h.setNow(new Date(2026,9,29,15,0,0).getTime());
      /* 先把页面自己 tick 弹出来的整点弹窗收掉，否则两张 .alert 叠在一起，
         拍出来像「产品会同时开两个弹窗」—— 那是场景的错，不是应用的错。 */
      try{ h.closePlanAsk(false); }catch(e){}
      try{ h.closeAlert(); }catch(e){}
      try{ h.closeRestAsk(false); }catch(e){}
      h.playEyeVideo();
      h.fireRest(h.now());
      return 1; })()`,
    /* v6.16.0：只有面板、没有弹窗（证明它自己站得住） */
    eyedockonly: `(function(){ var h=window.__hr4;
      h.setNow(new Date(2026,9,29,15,0,0).getTime());
      h.playEyeVideo(); return 1; })()`,
    /* v6.17.0：效率本面板（一行八列，对齐飞书《「时间负债」时间日志记录》） */
    effsheet: `(function(){ var h=window.__hr4;
      var b=document.getElementById('effBtn'); if(b) b.click();
      var s=document.getElementById('efStart'), e=document.getElementById('efEnd');
      if(s) s.value='2026-12-29T10:00:00';
      if(e) e.value='2026-12-29T11:30:00';
      if(h && h.effCalc) h.effCalc();
      /* 把页面自己 tick 弹出来的整点弹窗按住，否则它盖在效率本正中间 */
      function hide(){
        Array.prototype.forEach.call(document.querySelectorAll('.mask,.alert,.pill,[role="alertdialog"]'),
          function(el){ if(!el.hidden) el.hidden = true; });
        document.body.classList.remove('lock');
      }
      hide();
      new MutationObserver(hide).observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden'], childList:true});
      return 1; })()`,
    /* v6.16.0：只有面板 + 页头（把弹窗全按住）—— 用来看顶栏那颗眼睛按钮有没有被挤掉 */
    eyedockplain: `(function(){ var h=window.__hr4;
      h.setNow(new Date(2026,9,29,15,0,0).getTime());
      h.playEyeVideo();
      function hide(){
        Array.prototype.forEach.call(document.querySelectorAll('.mask,.alert,.pill,[role="alertdialog"]'),
          function(el){ if(!el.hidden) el.hidden = true; });
        document.body.classList.remove('lock');
      }
      hide();
      new MutationObserver(hide).observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden'], childList:true});
      return 1; })()`,
    /* v6.16.0：全屏态（⤢ 那一颗按下去之后） */
    eyedockfull: `(function(){ var h=window.__hr4;
      h.playEyeVideo(); h.toggleEyeFull(); return 1; })()`,
    /* v5.9.13：挂起待办栏（一条已打勾 + 一条未做，两种行样式一起看） */
    hold: `(function(){ var h=window.__hr4;
      h.st.done={}; h.st.fired={}; h.st.hold={day:'',items:[]};
      h.addHold(h.TASKS[0]); if(h.TASKS[2]) h.addHold(h.TASKS[2]);
      h.finishHold(h.TASKS[0].id); return 1; })()`
  };

  if (scene !== 'raw') {
    /* 顺序：先播种（live 会 reload）→ 再把假时钟和数据打进页面内部 →
       最后才摆出要拍的那个状态。状态必须最后做，否则被 livefix 里的 closeAlert() 清掉。 */
    if (scene !== 'empty') {
      await send('Runtime.evaluate', { expression: SEED.live });
      /* 种子里的 location.reload() 是异步的：等太短会在**旧文档**上执行下一步，
         然后 reload 把一切清掉 —— 表现就是「假时钟没生效、数据却进来了」。 */
      await sleep(2800);
      await send('Runtime.evaluate', { expression: SEED.livefix });
      await sleep(700);
    } else {
      await send('Runtime.evaluate', { expression: SEED.empty });
      await sleep(2800);
    }
    if (scene !== 'live' && scene !== 'empty') {
      await send('Runtime.evaluate', { expression: SEED[scene] || '1' });
      /* v6.16.0：眼操面板里是 B 站播放器，首帧要等它自己拉流 —— 800ms 只会拍到一片黑。 */
      await sleep(scene.indexOf('eyedock') === 0 ? 6000 : 800);
    }
  }
  await sleep(500);

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('wrote ' + out);

  ws.close(); chrome.kill(); srv.close();
  setTimeout(() => process.exit(0), 300);
})().catch(e => { console.error(e); process.exit(1); });
