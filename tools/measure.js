/* tools/measure.js —— 量几个关键元素的盒子（截图看不出「差 8px」这种东西）
   用法：node tools/measure.js <url> <宽> <高> [场景] */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ROOT = path.resolve(__dirname, '..', 'public');
const PORT = 9700 + Math.floor(Math.random() * 200);
const CDP = PORT + 400;
const MIME = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const url = process.argv[2] || '';
  const W = Number(process.argv[3] || 430), H = Number(process.argv[4] || 932);
  const srv = http.createServer((req, rq) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) { rq.writeHead(404); return rq.end(); }
    rq.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rq);
  });
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));

  const profile = path.join(process.env.TEMP || '/tmp', 'hr_m_' + Date.now());
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + CDP, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port: CDP, path: '/json/list' }, r => {
        let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
      }).on('error', rej));
      if (targets.length) break;
    } catch (e) { }
    await sleep(250);
  }
  const ws = new WebSocket((targets.find(t => t.type === 'page') || targets[0]).webSocketDebuggerUrl, { perMessageDeflate: false });
  let id = 0; const pend = new Map();
  const send = (m, p) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } });
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  await send('Page.navigate', { url: url || ('http://127.0.0.1:' + PORT + '/') });
  await sleep(2200);
  if (process.argv[5]) {
    const extra = await send('Runtime.evaluate', { expression: process.argv[5], returnByValue: true });
    console.log('[expr] ' + JSON.stringify(extra.result && extra.result.value));
    await sleep(300);
  }

  const expr = `(function(){
    function box(sel){
      var e = document.querySelector(sel); if(!e) return sel + ' = (none)';
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return sel + ' x=' + r.x.toFixed(1) + ' y=' + r.y.toFixed(1) + ' w=' + r.width.toFixed(1) +
             ' h=' + r.height.toFixed(1) + ' z=' + cs.zIndex + ' color=' + cs.color +
             ' fs=' + cs.fontSize + ' bg=' + cs.backgroundColor;
    }
    var out = [
      'viewport ' + innerWidth + 'x' + innerHeight + ' scrollY=' + scrollY,
      'docH ' + document.documentElement.scrollHeight,
      box('.wrap'), box('.hdr'), box('.console'), box('.now'), box('.work'),
      box('.tasks'), box('.log'), box('.foot'),
      box('#dayStrip'), box('#workBar'), box('#chartBars'), box('#pill'), box('#toast')
    ];
    /* 对比度：把「实际合成出来的颜色」算出来，而不是看 CSS 写了什么 */
    function lin(c){ c/=255; return c<=0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055,2.4); }
    function lum(r,g,b){ return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b); }
    function parse(s){ var m=s.match(/[\\d.]+/g); return m?m.map(Number):[0,0,0]; }
    function over(fg,bg,a){ return [fg[0]*a+bg[0]*(1-a), fg[1]*a+bg[1]*(1-a), fg[2]*a+bg[2]*(1-a)]; }
    /* 卡片实际底色近似：取 body 背景 + 卡片渐变下沿（这里只做粗算，用来发现「明显不够」） */
    var cvs = [22,17,12];
    function ratio(sel){
      var e = document.querySelector(sel); if(!e) return sel + ' n/a';
      var c = parse(getComputedStyle(e).color);
      var a = 1; var m = getComputedStyle(e).color.match(/rgba\\([^)]*,\\s*([\\d.]+)\\)/); if(m) a = Number(m[1]);
      var fg = over(c, cvs, a);
      var L1 = lum(fg[0],fg[1],fg[2]), L2 = lum(cvs[0],cvs[1],cvs[2]);
      var r = (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
      return sel + ' contrast≈' + r.toFixed(2) + ' (color ' + getComputedStyle(e).color + ')';
    }
    ['.eb', '.nr-note', '.sub', '.wait', '.foot', '.stats span', '.small-note', '.chart-labels span',
     '.trow .tt', '.now-next', '.seg.paused', '.logrow', '.drow'].forEach(function(s){ out.push(ratio(s)); });
    return out.join('\\n');
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(r.result.value);
  ws.close(); chrome.kill(); srv.close(); setTimeout(() => process.exit(0), 200);
})().catch(e => { console.error(e); process.exit(1); });
