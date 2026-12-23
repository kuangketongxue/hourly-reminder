'use strict';
/* 生成静态快照：jsdom 跑完页面脚本 → 关掉弹窗 → 序列化 DOM → 交给 Chrome 截图。
   为什么不用 Chrome 直接截：页面加载时会按真实时钟弹休息/整点窗，挡住网格。 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const OUT = process.argv[2] || path.join(__dirname, '_snapshot.html');
const W = Number(process.argv[3] || 1440);

const dom = new JSDOM(HTML, {
  runScripts: 'dangerously', pretendToBeVisual: true,
  url: 'https://hourly-reminder.pages.dev/',
  beforeParse(w) {
    /* 窄屏分支靠 window.innerWidth 判定（isNarrowScreen），jsdom 默认 1024 ⇒ 必须改掉，
       否则快照里永远渲染桌面网格。 */
    try { Object.defineProperty(w, 'innerWidth', { value: W, writable: true, configurable: true }); } catch (e) {}
  }
});
const w = dom.window, hr = w.__hr4;

/* 关掉所有遮挡：休息窗 / 整点窗 / 提示条 */
try { hr.closeRestAsk(false); } catch (e) {}
try { hr.closePlanAsk(false); } catch (e) {}
try { hr.closeAlert(); } catch (e) {}
try { hr.renderRoutine(new Date()); } catch (e) {}

const doc = w.document;
/* 弹窗在快照里必须真隐藏：jsdom 里 closeRestAsk 只改状态，DOM 上可能还留着；
   而快照里的 <script> 一旦在 Chrome 里重跑，又会按真实时钟弹一次。
   ⇒ 双管齐下：① 给三个弹窗补 hidden；② 序列化后剥掉全部 <script>。 */
['alert', 'restAsk', 'planAsk', 'pill'].forEach(function (id) {
  var el = doc.getElementById(id);
  if (el) { el.hidden = true; el.setAttribute('hidden', ''); el.style.display = 'none'; }
});
let html = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
fs.writeFileSync(OUT, html, 'utf8');
console.log('snapshot ->', OUT, fs.statSync(OUT).size, 'bytes');
try { w.close(); } catch (e) {}
process.exit(0);
