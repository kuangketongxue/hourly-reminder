/* tools/prep_bg.js —— 把生成的原图裁掉水印、降采样、压成 JPEG
   为什么走浏览器：本机没有 ImageMagick / Pillow，而 Chrome 的 canvas 是现成的 JPEG 编码器。
   用法：node tools/prep_bg.js <src.png> <out.jpg> [宽] [高] [质量] [裁掉底部像素] */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SRC = path.resolve(process.argv[2]);
const OUT = path.resolve(process.argv[3]);
const W = Number(process.argv[4] || 1440);
const H = Number(process.argv[5] || 810);
const Q = Number(process.argv[6] || 0.72);
const CUT = Number(process.argv[7] || 160);
const PORT = 9900 + Math.floor(Math.random() * 200);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = path.join(process.env.TEMP || '/tmp', 'hr_bg_' + Date.now());
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await new Promise((res, rej) => {
        http.get({ host: '127.0.0.1', port: PORT, path: '/json/list' }, r => {
          let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
        }).on('error', rej);
      });
      if (targets.length) break;
    } catch (e) { }
    await sleep(250);
  }
  const page = targets.find(t => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  let id = 0; const pend = new Map();
  const send = (m, p) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } });
  await new Promise(r => ws.on('open', r));
  await send('Runtime.enable');

  const b64 = fs.readFileSync(SRC).toString('base64');
  const expr = `(function(){
    return new Promise(function(res){
      var img = new Image();
      img.onload = function(){
        var sw = img.width, sh = Math.max(1, img.height - ${CUT});
        var c = document.createElement('canvas');
        c.width = ${W}; c.height = ${H};
        var g = c.getContext('2d');
        /* 源裁切按目标比例居中取，保证不变形 */
        var tr = ${W} / ${H}, sr = sw / sh, cw, ch;
        if (sr > tr) { ch = sh; cw = sh * tr; } else { cw = sw; ch = sw / tr; }
        g.drawImage(img, (sw - cw) / 2, 0, cw, ch, 0, 0, ${W}, ${H});
        res(c.toDataURL('image/jpeg', ${Q}));
      };
      img.onerror = function(){ res('ERR'); };
      img.src = 'data:image/png;base64,${b64}';
    });
  })()`;

  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  const durl = r.result && r.result.value;
  if (!durl || durl === 'ERR') { console.error('canvas 失败', JSON.stringify(r).slice(0, 300)); process.exit(1); }
  const buf = Buffer.from(durl.split(',')[1], 'base64');
  fs.writeFileSync(OUT, buf);
  console.log('wrote ' + OUT + '  ' + (buf.length / 1024).toFixed(1) + ' KB  ' + W + 'x' + H);
  ws.close(); chrome.kill(); setTimeout(() => process.exit(0), 200);
})().catch(e => { console.error(e); process.exit(1); });
