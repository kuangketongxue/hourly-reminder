/* ⚠️ 本文件的选择器是按 **v4.3.0 的 DOM** 写的（.console/.work/.tasks/.log/.trow…）。
   改布局后它可能报「0 问题」而实际全都没测到 —— 这正是 v3 版 cdp_audit.js 烂掉的方式。
   **每次改 DOM 结构，先跑一遍并确认它真的量到了东西**（比如故意把某个元素撑宽，看它报不报）。 */
/* v4 量化审计（只跑 Runtime.evaluate，不截图，快）
   维度：① 横向溢出（12 档宽度）② 触控目标 <24px ③ 字号 <8.5px ④ 对比度（像素采样，仅在 430/1280 各一次）
   判据纪律（skill §3m）：溢出看「元素 right 是否超出裁剪祖先 right」，不看 scrollWidth-clientWidth。 */
const fs = require('fs'), path = require('path'), http = require('http');
const zlib = require('zlib');
const { spawn } = require('child_process');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9291, TMP = process.env.TEMP;
const FILE = process.argv[2] || 'public/index.html';
function httpJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = path.join(TMP, 'cdpaudit4_' + Date.now());
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1280,1200', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await httpJSON('/json/version'); break; } catch (e) { await sleep(500); } }
  const list = await httpJSON('/json/list');
  const pg = list.find(t => t.type === 'page');
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', m => { const o = JSON.parse(m.data); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  const send = (me, pa) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa || {} })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (!r.result || !r.result.result) return null;
    return r.result.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable');
  const url = 'file:///' + path.resolve(FILE).replace(/\\/g, '/');

  const HIDE = `(function(){
    var s=document.createElement('style');
    s.textContent='*{transition:none!important;animation:none!important}';
    document.head.appendChild(s);
    ['alert','mask','pill','sheet'].forEach(function(i){var e=document.getElementById(i); if(e) e.hidden=true;});
    /* v6.16.0：眼操面板是**常驻**的交互面，默认 hidden 会让它整块从「触控目标」这项里消失
       —— 那正是本仓反复踩过的「0 问题 = 什么都没量到」。这里主动把它打开再量。 */
    var ed=document.getElementById('eyeDock'); if(ed) ed.hidden=false;
    document.body.classList.remove('lock');
    return 1;})()`;

  /* ---------- ① 横向溢出 ---------- */
  const WIDTHS = [320, 341, 360, 380, 390, 412, 430, 460, 480, 768, 1024, 1280];
  const SEL = ['.wrap', '.console', '.card', '.now', '.now-txt', '.work', '.wact', '.adj', '.wrow',
    '.daystrip', '.tasks', '.tlist', '.trow', '.log', '.chart-bars', '.chart-labels', '.rows', '.row',
    '.detail', '.drow', '.hdr', '.foot', '.pill', '.alert', '.sheet', '.toast', '.permbar',
    '.eyedock', '.eyedock .edhd', '.eyedock .edacts', '.eyedock .edft'];
  const overflowAll = [];
  for (const w of WIDTHS) {
    await send('Page.navigate', { url }); await sleep(1600);
    await send('Runtime.evaluate', { expression: HIDE });
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
    await sleep(420);
    const bad = await ev(`(function(){
      var sels=${JSON.stringify(SEL)}.join(',');
      var out=[];
      function clipRight(el){
        var p=el.parentElement;
        while(p){ var o=getComputedStyle(p); if(o.overflowX!=='visible') return p.getBoundingClientRect().right; p=p.parentElement; }
        return document.documentElement.clientWidth;
      }
      document.querySelectorAll(sels).forEach(function(el){
        var cs=getComputedStyle(el);
        if(cs.visibility==='hidden'||cs.display==='none'||el.hidden) return;
        var r=el.getBoundingClientRect();
        if(r.width<=0||r.height<=0) return;
        var cr=clipRight(el);
        if(r.right - cr > 1) out.push((el.className||el.tagName)+' +'+Math.round(r.right-cr));
      });
      var doc=document.documentElement;
      if(doc.scrollWidth - doc.clientWidth > 1) out.push('DOC +'+(doc.scrollWidth-doc.clientWidth));
      return out;
    })()`);
    if (bad && bad.length) overflowAll.push({ w, bad });
    else if (bad === null) overflowAll.push({ w, bad: ['EVAL_NULL'] });
  }

  /* ---------- ② 触控目标 ③ 字号（只在 430 与 1280） ---------- */
  async function measure(w) {
    await send('Page.navigate', { url }); await sleep(1600);
    await send('Runtime.evaluate', { expression: HIDE });
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 1000, deviceScaleFactor: 1, mobile: w < 600 });
    await sleep(420);
    return await ev(`(function(){
      var small=[], tiny=[];
      document.querySelectorAll('button,a[href],input,[role=button],[role=switch],[tabindex]:not([tabindex="-1"])').forEach(function(el){
        var cs=getComputedStyle(el);
        if(cs.display==='none'||cs.visibility==='hidden'||el.hidden) return;
        var r=el.getBoundingClientRect();
        if(r.width<=0||r.height<=0) return;
        if(Math.min(r.width,r.height) < 24) small.push((el.id||el.className||el.tagName)+' '+Math.round(r.width)+'x'+Math.round(r.height));
        var fs=parseFloat(cs.fontSize);
        if(fs && fs < 8.5 && el.textContent.trim()) tiny.push((el.id||el.className||el.tagName)+' '+fs+'px');
      });
      return { small: small, tiny: tiny };
    })()`);
  }
  const m430 = await measure(430);
  const m1280 = await measure(1280);

  /* ---------- ④ 对比度（像素采样：逐元素截自己的 rect） ---------- */
  function decodePNG(buf) {
    let p = 8, w = 0, h = 0, ct = 6, idat = [];
    while (p < buf.length) {
      const len = buf.readUInt32BE(p); const type = buf.toString('ascii', p + 4, p + 8);
      const data = buf.slice(p + 8, p + 8 + len);
      if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
      else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      p += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const bpp = ct === 6 ? 4 : 3, stride = w * bpp;
    const out = Buffer.alloc(h * stride);
    let prev = Buffer.alloc(stride);
    for (let y = 0; y < h; y++) {
      const ft = raw[y * (stride + 1)];
      const line = raw.slice(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
      const cur = Buffer.alloc(stride);
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0, v = line[x];
        let val;
        if (ft === 0) val = v; else if (ft === 1) val = v + a; else if (ft === 2) val = v + b;
        else if (ft === 3) val = v + ((a + b) >> 1);
        else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); val = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        cur[x] = val & 255;
      }
      cur.copy(out, y * stride); prev = cur;
    }
    return { w, h, bpp, data: out };
  }
  function lin(c) { c = c / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lum(r, g, b) { return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); }
  function ratio(l1, l2) { const a = Math.max(l1, l2), b = Math.min(l1, l2); return (a + 0.05) / (b + 0.05); }

  async function contrastAt(w, targets) {
    await send('Page.navigate', { url }); await sleep(1800);
    await send('Runtime.evaluate', { expression: HIDE });
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 1200, deviceScaleFactor: 1, mobile: w < 600 });
    await sleep(500);
    const res = [];
    for (const t of targets) {
      const rect = await ev(`(function(){var e=document.querySelector(${JSON.stringify(t.sel)});if(!e)return null;
        var r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,
        color:getComputedStyle(e).color};})()`);
      if (!rect || rect.w < 2 || rect.h < 2) { res.push({ sel: t.sel, skip: 'not-found' }); continue; }
      const shot = await send('Page.captureScreenshot', {
        format: 'png',
        clip: { x: Math.max(0, rect.x), y: Math.max(0, rect.y), width: Math.min(rect.w, 400), height: Math.min(rect.h, 200), scale: 1 }
      });
      if (!shot.result) { res.push({ sel: t.sel, skip: 'no-shot' }); continue; }
      const img = decodePNG(Buffer.from(shot.result.data, 'base64'));
      const m = rect.color.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
      if (!m) { res.push({ sel: t.sel, skip: 'color-parse' }); continue; }
      const fg = [+m[1], +m[2], +m[3]];
      const hist = new Map();
      for (let i = 0; i < img.data.length; i += img.bpp) {
        const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
        const d = Math.abs(r - fg[0]) + Math.abs(g - fg[1]) + Math.abs(b - fg[2]);
        if (d <= 90) continue;
        const k = r + ',' + g + ',' + b;
        hist.set(k, (hist.get(k) || 0) + 1);
      }
      let best = null, bestN = -1;
      hist.forEach((n, k) => { if (n > bestN) { bestN = n; best = k; } });
      if (!best) { res.push({ sel: t.sel, skip: 'no-bg' }); continue; }
      const bg = best.split(',').map(Number);
      res.push({ sel: t.sel, ratio: +ratio(lum(fg[0], fg[1], fg[2]), lum(bg[0], bg[1], bg[2])).toFixed(2), fg: fg.join(','), bg: bg.join(',') });
    }
    return res;
  }
  /* 🔴 选择器必须当场量得到东西：原来第一条是 `.lbl`，产物里 0 个匹配，
     脚本只打一行「SKIP not-found」就继续报「0 问题」—— 一条永不生效的检查。
     换成默认视图里真实可见、且字号最小颜色最淡的两处（.eb 10px / .tag 9.5px，
     都用 --muted-2），它们此前根本没被测过。 */
  const TARGETS = [
    { sel: '.eb' }, { sel: '.tag' }, { sel: '.card .sub' }, { sel: '.now-name' }, { sel: '.now-next' },
    { sel: '.nr-note' }, { sel: '.wpct span' }, { sel: '#workPct' }, { sel: '.seg' },
    { sel: '.trow .tn' }, { sel: '.trow .tt' }, { sel: '.chart-labels span' }, { sel: '.row span' },
    { sel: '.foot span' }, { sel: '#chartNote' }
  ];
  const c430 = await contrastAt(430, TARGETS);
  const c1280 = await contrastAt(1280, TARGETS);

  console.log('=== 溢出 ===');
  if (!overflowAll.length) console.log('12 档宽度全部 0 溢出');
  else overflowAll.forEach(o => console.log(o.w + 'px: ' + o.bad.join(' | ')));
  console.log('\n=== 触控目标 <24px ===');
  console.log('430:', JSON.stringify(m430 && m430.small));
  console.log('1280:', JSON.stringify(m1280 && m1280.small));
  console.log('\n=== 字号 <8.5px ===');
  console.log('430:', JSON.stringify(m430 && m430.tiny));
  console.log('\n=== 对比度 430 ===');
  c430.forEach(c => console.log(' ', c.sel, c.skip ? ('SKIP ' + c.skip) : (c.ratio + '  fg=' + c.fg + ' bg=' + c.bg + (c.ratio < 4.5 ? '  ← <4.5' : ''))));
  console.log('\n=== 对比度 1280 ===');
  c1280.forEach(c => console.log(' ', c.sel, c.skip ? ('SKIP ' + c.skip) : (c.ratio + (c.ratio < 4.5 ? '  ← <4.5' : ''))));

  ws.close(); proc.kill(); process.exit(0);
})();
