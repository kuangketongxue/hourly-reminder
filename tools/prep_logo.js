/* tools/prep_logo.js —— 把生成的 logo 裁掉水印、裁成正方形、降采样，**保留透明通道**
   用法：node tools/prep_logo.js <src.png> <out.png> [尺寸] [裁切: x,y,side]
   为什么不用 prep_bg.js：那边输出 JPEG（背景图不需要 alpha），logo 必须是 PNG。
   本机没有 ImageMagick / Pillow，浏览器 canvas 是现成的 PNG 编码器。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SRC = path.resolve(process.argv[2]);
const OUT = path.resolve(process.argv[3]);
const SIZE = Number(process.argv[4] || 256);
const FMT = (process.argv[6] || 'png').toLowerCase();   /* png | webp */
const Q = Number(process.argv[7] || 0.82);
const CROP = (process.argv[5] || '62,62,900').split(',').map(Number);
const PORT = 9620 + Math.floor(Math.random() * 180);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = path.join(process.env.TEMP || '/tmp', 'hr_logo_' + Date.now());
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
  /* --key：把「画上去的棋盘格白底」抠成真透明。
     生成的 logo 所谓 transparent 其实是把棋盘格**画进了图里**（alpha 全 255），
     直接用会在页头变成一个白方块。判据用「暖度」= r−b：黄铜色 r−b 通常 40~120，
     近中性浅灰底 r−b ≤ 6，alpha 按暖度线性映射，边缘不会硬切。
     ⚠️ 抠完必须**反预乘**（un-multiply）：只调 alpha 会在边缘留白边，
        公式 rgb' = (rgb − (1−a)·底色) / a。 */
  const KEY = process.argv[8] === 'key';
  const expr = `(function(){
    return new Promise(function(res){
      var img = new Image();
      img.onload = function(){
        var cx = ${CROP[0]}, cy = ${CROP[1]}, side = ${CROP[2]};
        side = Math.min(side, img.width - cx, img.height - cy);
        var c = document.createElement('canvas');
        c.width = ${SIZE}; c.height = ${SIZE};
        var g = c.getContext('2d');
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(img, cx, cy, side, side, 0, 0, ${SIZE}, ${SIZE});
        ${KEY ? `
        var im = g.getImageData(0, 0, c.width, c.height), d = im.data;
        var BG = [247, 246, 243], i, r, b, a;
        for(i = 0; i < d.length; i += 4){
          r = d[i]; b = d[i+2];
          a = (r - b - 6) / 26;
          /* 低 alpha 的灰边是棋盘格残渣（暖度刚好过阈值），直接丢掉；
             高 alpha 直接拉满，免得把黄铜渐变压成半透明。 */
          if(a <= 0.12){ d[i+3] = 0; continue; }
          if(a >= 0.88) a = 1;
          d[i]   = Math.max(0, Math.min(255, (r - (1-a)*BG[0]) / a));
          d[i+1] = Math.max(0, Math.min(255, (d[i+1] - (1-a)*BG[1]) / a));
          d[i+2] = Math.max(0, Math.min(255, (b - (1-a)*BG[2]) / a));
          d[i+3] = Math.round(a * 255);
        }
        g.putImageData(im, 0, 0);` : ''}
        res(${FMT === 'webp' ? 'c.toDataURL("image/webp", ' + Q + ')' : 'c.toDataURL("image/png")'});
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
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  console.log('wrote ' + OUT + '  ' + (buf.length / 1024).toFixed(1) + ' KB  ' + SIZE + 'x' + SIZE +
    '  ' + (isPng ? ('png alpha=' + (buf[25] === 6)) : (durl.slice(11, 21))));
  ws.close(); chrome.kill(); setTimeout(() => process.exit(0), 200);
})().catch(e => { console.error(e); process.exit(1); });
