/* v4.6.0 决定性实测：隐藏标签页里，Worker 补拍能否把 tick 拉回秒级。
   A/B 对照：同一探针分别跑 未改动 v4.5.0 与 补丁 v4.6.0。
   判据：
     ① 隐藏期 #clock 更新频率（tick 驱动活跃度的诚实代理）
     ② B 组端到端：隐藏期内把假时钟钉在下一个休息档 → 档到即弹（restAsk 打开）
        ——「不点回页面也弹」正是用户报障的体感。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const HTTP_PORT = 9353;
const CDP_PORT = 9354;

const TARGET = process.argv[2];
const IS_URL = /^https?:/.test(TARGET);
const HTML = IS_URL ? '' : fs.readFileSync(TARGET, 'utf8');
const LABEL = process.argv[3] || 'A';

function httpGet(port, pathname) {
  return new Promise(res => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname, proxy: false, timeout: 3000 }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(d));
    });
    req.on('error', e => res('ERR:' + e.message));
    req.on('timeout', () => { req.destroy(); res('TIMEOUT'); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let srv = null;
  if (!IS_URL) {
    srv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(HTML);
    });
    await new Promise(r => srv.listen(HTTP_PORT, '127.0.0.1', r));
  }

  const dir = path.join(os.tmpdir(), 'hrv460_' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + dir,
    '--enable-features=IntensiveWakeUpThrottling:grace_period_seconds/10,OptOutZeroTimeoutTimersFromThrottling,AllowAggressiveThrottlingWithWebSocket',
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let cerr = '';
  chrome.stderr.on('data', d => { cerr += d; });
  const shutdown = () => { try { chrome.kill(); } catch (e) {} try { srv && srv.close(); } catch (e) {} };
  process.on('exit', shutdown);

  let ver = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const r = await httpGet(CDP_PORT, '/json/version');
    if (!/ERR|TIMEOUT/.test(r)) { ver = JSON.parse(r); break; }
  }
  if (!ver) { console.log('!! Chrome 没起来\n' + cerr.slice(-400)); shutdown(); process.exit(1); }

  const ws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 268435456 });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const pend = new Map();
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  });
  const send = (method, params, sessionId) => new Promise(res => {
    const mid = ++id; pend.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {}, sessionId }));
  });

  const { result: { targetInfos } } = await send('Target.getTargets');
  const pg = targetInfos.find(t => t.type === 'page');
  const { result: { sessionId: S } } = await send('Target.attachToTarget', { targetId: pg.targetId, flatten: true });
  await send('Page.enable', {}, S);
  await send('Runtime.enable', {}, S);
  await send('Page.navigate', { url: IS_URL ? TARGET : `http://127.0.0.1:${HTTP_PORT}/index.html` }, S);
  await sleep(4000);

  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, S);
    if (r.exceptionDetails) return { __err: r.exceptionDetails.exception && r.exceptionDetails.exception.description || 'eval err' };
    return r.result && r.result.result ? r.result.result.value : null;
  };

  /* 注入观测器 + 把假时钟钉到下一个休息档 */
  const arm = await ev(`(function(){
    try{
      var h = window.__hr4; if(!h) return 'no __hr4';
      window.__clockChanges = 0;
      var c = document.getElementById('sHand');
      if(!c) return 'no #sHand';
      new MutationObserver(function(){ window.__clockChanges++; })
        .observe(c, {attributes:true, attributeFilter:['transform']});
      var now = new Date();
      var rn = now.getHours()*60 + now.getMinutes();
      /* 🔴 v5.9.25：这里原来手算 rn-((rn-from)%step) —— 那是「整点也算一档」的旧公式。
         新语义里整点不是休息档（isRestMinute 加 rn%60!==0 那条），手算会挑中 18:00 这种整点，
         探针等 80 秒也等不到弹窗 ⇒ 门禁报「休息弹窗弹出 否」，是探针过时不是页面坏。
         改走页面导出的 nextRestSlot()（唯一真源），并要求严格未来（+1 分钟起）。 */
      var slot = h.nextRestSlot(rn + 1, h.restWindow(h.now()));
      if(slot < 0) return 'no slot (窗口内已排完)';
      var ts = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime() + slot*60000;
      window.__slotTs = ts;
      h.setNow(ts);
      return 'armed slotMin=' + slot + ' vis=' + document.visibilityState;
    }catch(e){ return 'ERR ' + e.message; }
  })()`);
  console.log('[%s] %s', LABEL, arm);

  /* 切后台 */
  const { result: { targetId: other } } = await send('Target.createTarget', { url: 'about:blank' });
  await send('Target.activateTarget', { targetId: other });
  await sleep(1500);
  console.log('[%s] 隐藏后 vis=%s', LABEL, await ev('document.visibilityState'));

  const HIDE_MS = 90000, STEP = 20000;
  for (let s = STEP; s <= HIDE_MS; s += STEP) {
    await sleep(STEP);
    /* v5.7.0：休息到点弹的是 #restAsk（浮条只由「开始休息」开出），判据跟着换。 */
    const n = await ev('({c:window.__clockChanges, p:!document.getElementById("restAsk").hidden, w:!!window.__hbAlive})');
    console.log('[' + LABEL + '] 第 ' + s + ' 秒  秒针更新 ' + (n && n.c) + ' 次  休息弹窗弹出 ' + (n && n.p ? '是' : '否'));
  }

  const R = await ev(`(function(){
    var h = window.__hr4;
    return {clockChanges: window.__clockChanges, restAskShown: !document.getElementById('restAsk').hidden,
            vis: document.visibilityState, slotTs: window.__slotTs,
            lastRest: h && h.st.lastRest, alertTask: h && h.st.alertTask && h.st.alertTask.id,
            now: h && h.now(), pillEnd: h && h.st.pillEnd,
            hand: document.getElementById('sHand').getAttribute('transform'),
            restOn: h && h.st.cfg.restOn};
  })()`);
  console.log('[%s] 终态: %s', LABEL, JSON.stringify(R));

  shutdown();
  /* 确认杀干净 */
  await sleep(800);
  process.exit(R && R.clockChanges > 30 ? 0 : 2);
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
