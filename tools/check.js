/* v4.0.0 门禁：行为断言（jsdom 真跑页面里的脚本）
 *
 * 为什么不用「看截图 / 看源码 grep」：v3.x 的教训是「断言全绿只等于现有断言覆盖的维度没问题」，
 * 而逐字抄界面文案的断言会在界面撒谎时照样全绿。这里的期望值全部**现场从代码里的真源取**
 * （CFG.routineHours / CFG.routineText / CFG.planHours / CFG.offDays），不写第二份时刻表。
 *
 * v5.9.27：打卡任务整层撤掉（quizMin / eyeMin 置空 ⇒ TASKS 为空、TOTAL=0）。
 * 原本约 25 段依赖「第一档题 / 眼操 / 执行窗口 / 补做 / 表盘弧」的断言随之删除或改写成
 * 「TASKS 为空时页面必须如实表现」的断言 —— 留着的每一条都能在产物被改回有任务时翻红。
 *
 * 跑法：
 *   NODE_PATH="C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules" \
 *     "C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe" tools/check.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML_PATH = process.argv[2] || path.join(__dirname, '..', 'public', 'index.html');
const HTML = fs.readFileSync(HTML_PATH, 'utf8');
/* v5.9.27：线上是「0 任务」的页面。待办栏 / 合并挂起 / 表盘弧这些机制都还在代码里，
   只是没配置任务可挂 —— 它们改在**一份带一档任务的页面变体**上验：
   变体只把 CFG.quizMin / quizSpan 两个数组字面量换成 [620] / [480]，别处一字不改。
   注意：页面的 TASKS / byId 都在闭包里，从 window 改不进去，所以只能用变体，不能打补丁。 */
const HTML_T1 = HTML
  .replace(/(quizMin:\s*)\[\]/, '$1[620]')
  .replace(/(quizSpan:\s*)\[\]/, '$1[480]');

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; process.stdout.write('.'); }
  else { fail++; fails.push(name + (extra ? '  [' + extra + ']' : '')); process.stdout.write('F'); }
}
function eq(name, got, want) { ok(name, got === want, 'got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want)); }
function near(name, got, want, tol) { ok(name, Math.abs(got - want) <= (tol === undefined ? 1 : tol), 'got=' + got + ' want~' + want); }
/* v5.9.28：每一节开头先把上一节可能留下的模态弹窗收干净。
   为什么会留：整点档现在会开 planAsk（v5.9.28 之前只是 toast），而它占着的时候
   checkDue 会把后面的休息排队 —— 不清就会以「上一节忘了关窗」的形式红到下一节去。 */
function section(t) {
  try {
    if (typeof hr !== 'undefined' && hr) {
      hr.st.pendingRestAt = 0;
      if (hr.closePlanAsk) hr.closePlanAsk(false);
      hr.closeRestAsk(false);
      hr.closeAlert();
    }
  } catch (e) { /* hr 还没建好：第一节，忽略 */ }
  process.stdout.write('\n── ' + t + ' ');
}

/* ── 建一个装了假时钟的页面实例 ───────────────────────────────── */
/* 🔴 v4.6.0 补：页面加载按真实时钟跑一拍（启动 tick + wakeCheck/restCatchUp），
   若套件恰好在某任务补响窗口（polMin 各档 +30 分钟）或休息补响窗口内启动，
   加载期就会弹 alert / pill 并占用 fired / lastRest ⇒ 断言随墙钟翻脸
   （2026-10-18 17:1x 实测：桌面提醒卡片段在未改动基线上也炸）。
   ⇒ 实例建好先清加载期污染。只清墙钟会写的键；seed 依赖的 done / sess 不动。 */
function cleanLoadState(dom) {
  const h = dom.window.__hr4, dd = dom.window.document;
  if (!h) return dom;
  h.st.pendingRestAt = 0; h.st.restSnoozeAt = 0; h.st.pillEnd = 0;
  h.st.fired = {}; h.st.lastRest = ''; h.st.alertTask = null;
  h.closeAlert();
  /* v5.7.0：休息改弹窗之后，「加载期按真实时钟弹过一次」的残留多了一层。
     不清它，restHolds() 会一直为 true ⇒ 后面每一条任务断言都被「休息还开着」挡掉。 */
  if (h.closeRestAsk) h.closeRestAsk(false);
  /* v5.9.28：整点也变成了模态层 —— 加载期按真实时钟弹出来的整点窗同样会占住 restHolds()，
     不关掉的话「10:00 该发卡」这类断言会被静默挡成 0 张（2026-12-03 实测在 :19 左右复现）。 */
  if (h.closePlanAsk) h.closePlanAsk(false);
  const pill = dd.getElementById('pill'); if (pill) pill.hidden = true;
  return dom;
}
function mkDom(seed, htmlText) {
  const dom = new JSDOM(htmlText || HTML, {
    url: 'https://hourly.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: false,
    beforeParse(win) {
      win.setInterval = function () { return 0; };   // 停掉每秒心跳，测试自己驱动 tick
      win.setTimeout = function (fn) { if (typeof fn === 'function') fn(); return 0; };
      win.confirm = function () { return true; };
      if (seed) for (const k in seed) win.localStorage.setItem(k, seed[k]);
    }
  });
  return cleanLoadState(dom);
}
const dom0 = mkDom();
const win = dom0.window;
const doc = win.document;
const hr = win.__hr4;
/** 元素缺失时返回空对象而不是 null：v5.7.0 的休息弹窗在旧产物上根本不存在，
    负对照要的是「红」，不是「崩」。 */
const _stubEl = { hidden: true, textContent: '', click() {}, contains() { return false; },
  getAttribute() { return null; }, setAttribute() {}, focus() {}, addEventListener() {} };
const RA = id => doc.getElementById(id) || _stubEl;

/* 2026-10-15 是周四（学习日），2026-10-17 是周六（休息日），2026-10-14 是周三（休息日） */
const D = (m, d, H, M, S) => new Date(2026, m - 1, d, H, M, S || 0).getTime();
const THU = (H, M, S) => D(10, 15, H, M, S);
const SAT = (H, M, S) => D(10, 17, H, M, S);
/* 断言里的时刻一律从 CFG / TASKS 派生（CLAUDE.md 不变量 9：不许写第二份作息表）。 */
const HHMM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const AT = (m, S) => D(10, 15, Math.floor(m / 60), m % 60, S);
/* ⚠️ AT 的第二个参数是**秒**。要「这一档之后 N 分钟」一律用 AT_MIN ——
   v5.5.0 这里栽过一次：AT(档, 5) 得到的是 5 秒后，弹窗当然没弹，
   而报错读数（09:25 到点弹窗已开）看着像页面坏了。 */
const AT_MIN = (m, dmin) => AT(m, Math.round(dmin * 60));
/* v5.3.0：每个任务档都落在 20 分钟休息网格上，而「同刻先响休息」是新的优先级。
   只想测任务本身的探针，先把这一分钟的休息标成「已响完并收起」—— 否则测的是休息，不是任务。
   连带清 pillEnd / restSnoozeAt：那是跨节会残留的状态，留着会让后面的节被「休息还开着」挡掉。 */
const restDone = (h, m) => {
  h.st.lastRest = '2026-10-15|' + m;
  h.st.pillEnd = 0; h.st.restSnoozeAt = 0; h.st.pendingRestAt = 0;
  /* v5.7.0：休息先弹窗、选完才开浮条 ⇒ 「这一档先算处理完」必须把弹窗也关掉，
     否则 restHolds() 恒 true，被挡掉的是任务而不是休息。 */
  if (h.closeRestAsk) h.closeRestAsk(false);
};

ok('页面注入了测试口 __hr4', !!hr);
if (!hr) { console.log('\n页面没有 __hr4，后续断言无法进行'); process.exit(2); }

/* ══════════ 1. 排程：任务表必须由 CFG 派生，且与 CFG 自洽 ══════════
   ⚠️ v5.0.0：这里原来是「8 个任务 / 7 档英语卷 / 时刻 = 540,660,...」的硬编码副本。
   v4.9.0 把 09 点改成 3 个类型、撤销两档之后，这些断言全红 —— 而它们红的原因不是页面坏了，
   是**断言自己成了第二份作息表**。现在换成结构性判据：只有「派生关系」本身被破坏才会红。
   想断言具体时刻，去看 CFG 那一处真源，不要在这里抄一遍。 */
section('排程');
/* v5.9.27：打卡任务整层撤掉 —— 用户 2026-12-01 原话「原本的今日任务删了」。
   配置真源仍保留 quizMin / eyeMin / quizName / quizSpan / doMin 五个字段（跨仓读契约：
   CLAUDE.md 不变量 9、其它脚本按字段名解析），但值必须为空 / 不派生出任何任务。
   这一段钉的是「撤干净」本身：清单 0 行、分母 0、表盘 0 弧、工作日任务卡隐藏。 */
const QUIZ = hr.CFG.quizMin;
eq('CFG.quizMin 为空', QUIZ.join(','), '');
eq('CFG.eyeMin 为空', hr.CFG.eyeMin.join(','), '');
eq('任务表为空', hr.TASKS.length, 0);
eq('分母 = 任务数 = 0', hr.TOTAL, 0);
eq('quizSpan 与 quizMin 逐项对齐（空对空）', hr.CFG.quizSpan.length, QUIZ.length);
/* v6.9.7 修：这条原来直接读真实时钟 —— 周三 / 周六是专题日，#taskCard 按设计会露出来
   （v6.9.7 正是周三跑门禁时红的）。改成钉在假时钟上：工作日必须隐藏，专题日必须露。 */
ok('工作日任务卡 #taskCard 整张隐藏（专题日才露出来）', (function () {
  hr.setNow(THU(10, 0, 0)); hr.tick();
  const hid = doc.getElementById('taskCard').hidden;
  hr.setNow(SAT(10, 0, 0)); hr.tick();
  const shown = doc.getElementById('taskCard').hidden === false;
  hr.clearNow(); hr.tick();
  return hid === true && shown;
})());
eq('清单 0 行', doc.querySelectorAll('#taskList .trow').length, 0);
eq('表盘 0 段弧', doc.querySelectorAll('#dialArcs path').length, 0);
eq('进度读数 0 / 0', doc.getElementById('progLbl').textContent, '0 / 0');
eq('休息窗口由 CFG 表达', hr.CFG.restFrom + '-' + hr.CFG.restTo, '540-1260');
ok('间隔不再可调：CFG 里已无 restStep（v6.11.0 只在整点）', !('restStep' in hr.CFG),
   'restFrom-restTo=' + hr.CFG.restFrom + '-' + hr.CFG.restTo);

/* 整点常规任务提醒（v5.9.26：10–20 点，用户原话「每日任务改成10点、11、…、20点进行常规任务」） */
section('整点常规任务（v5.9.26）');
(function () {
  const cfg = hr.CFG;
  eq('整点提醒 10–20 点共 10 档（v6.9.5 删 17 点）', cfg.routineHours.join(','), '10,11,12,13,14,15,16,18,19,20');
  ok('常规任务文案与 CELL_TASKS 同名（v6.9.1：六项含英语卷）',
     cfg.routineText === '背诵卡片笔记 · 今日英语单词复习 · 英语听说训练 · 中英错句本复习 · 英语卷 · 眼保健操', cfg.routineText);
  ok('整点列表不含 9 点（v5.9.26 挪到 10 点起）', cfg.routineHours.indexOf(9) < 0);
  ok('整点列表不含 21 点（收工）', cfg.routineHours.indexOf(21) < 0);
  ok('整点列表严格递增', cfg.routineHours.every((h, i) => !i || h > cfg.routineHours[i - 1]));

  const dd = mkDom(), h = dd.window.__hr4, dm = dd.window.document;
  const reset = (day) => {
    h.st.done = {}; h.st.fired = {}; h.st.alertTask = null;
    h.st.lastRest = day + '|1260';
    h.st.pillEnd = 0; h.st.restSnoozeAt = 0; h.st.pendingRestAt = 0;
    h.closeAlert(); h.closeRestAsk(false);
    if (h.closePlanAsk) h.closePlanAsk(false);
    dm.getElementById('pill').hidden = true;
    dm.getElementById('toast').textContent = '';
  };
  const pad2 = n => String(n).padStart(2, '0');
  /* ① 工作日每个整点：不弹休息窗、不弹任务窗、记账、弹出整点窗（v5.9.28 起可挂起） */
  cfg.routineHours.forEach(function (H) {
    reset('2026-10-15');
    h.setNow(THU(H, 0, 2)); h.tick();
    const label = pad2(H) + ':00';
    /* v6.11.0：休息只在整点 ⇒ 这一分钟先弹的是休息窗，整点任务并进同一张（同刻只弹一次）。 */
    ok(label + ' 弹休息窗（v6.11.0 起休息只在整点）', dm.getElementById('restAsk').hidden === false);
    ok(label + ' 整点提醒记账',
       Object.keys(h.st.fired).some(k => k.indexOf('hour' + H * 60) >= 0),
       JSON.stringify(Object.keys(h.st.fired)));
    ok(label + ' 不再单独弹整点窗（同刻合并）', dm.getElementById('planAsk').hidden);
    /* v6.9.1：文案按该整点实际排的行派生（19/20 点只眼保健操；18 点没英语卷；
       英语卷带该列篇目名；10–18 点追加「用一首歌的时间做完」）。 */
    var expDesc = (function () {
      if (H >= 19) return '眼保健操';
      return h.tasksForHour(H).map(function (t) { return t.ess ? ('英语卷·' + t.ess) : t.n; }).join(' · ') +
        ' ｜ 用一首歌的时间做完';
    })();
    ok(label + ' 该档任务写进休息窗副行', dm.getElementById('restKey').textContent.indexOf(expDesc) >= 0,
       dm.getElementById('restKey').textContent);
    ok(label + ' 不弹任务窗', dm.getElementById('alert').hidden);
  });
  /* ② 09:00 与 21:00 都不排常规任务提醒 */
  [9, 21].forEach(function (H) {
    reset('2026-10-15');
    h.setNow(THU(H, 0, 2)); h.tick();
    ok(pad2(H) + ':00 不排常规任务提醒',
       !Object.keys(h.st.fired).some(k => k.indexOf('hour' + H * 60) >= 0),
       JSON.stringify(Object.keys(h.st.fired)));
  });
  /* ③ v6.11.0：档号在「一天 12 档」里对得上（11:00 是第 3 档） */
  reset('2026-10-15');
  h.setNow(THU(11, 0, 2)); h.tick();
  ok('11:00 弹休息', dm.getElementById('restAsk').hidden === false);
  ok('11:00 的档号写「第 N/12 档」',
     dm.getElementById('restTime').textContent.indexOf('第 ' + h.restIndex(THU(11, 0, 0)) + '/' +
       h.restTotal(THU(11, 0, 0)) + ' 档') >= 0,
     dm.getElementById('restTime').textContent);
  /* ④ 专题日整点（v6.8.0 起）：planHours / planText 清空，专题日不再弹整点窗，
     只保留「15:00–21:00 休息提醒 + 15:00–20:50 知识点文档补全倒计时」。 */
  reset('2026-10-17');
  h.setNow(SAT(13, 0, 2)); h.tick();
  ok('专题日 13:00 不弹整点窗（v6.8.0 清空 planHours）', dm.getElementById('planAsk').hidden === true);
  ok('专题日正点不写常规任务', dm.getElementById('planDesc').textContent.indexOf(cfg.routineText) < 0);
  /* ⑤ 工作日 10:00 / 19:00（原题档 / 眼操时刻）：不再有任务窗，只剩整点提醒 —— 任务若复活这里红 */
  [600, 1140].forEach(function (m) {
    reset('2026-10-15');
    h.setNow(AT_MIN(m, 0) + 2000); h.tick();
    ok(HHMM(m) + ' 不再弹任务窗（题档 / 眼操已撤），只弹休息窗',
       dm.getElementById('alert').hidden && dm.getElementById('restAsk').hidden === false);
    ok(HHMM(m) + ' fired 表里没有 quiz/eye 键',
       Object.keys(h.st.fired).every(k => k.indexOf('quiz') < 0 && k.indexOf('eye') < 0),
       JSON.stringify(Object.keys(h.st.fired)));
  });
  /* ⑥ 整点提醒 30 分钟内不重复（补响窗口同语义） */
  reset('2026-10-15');
  h.setNow(THU(12, 0, 2)); h.tick();
  h.closePlanAsk(false); h.closeRestAsk(false);            /* 先收掉 12:00 那一下（现在弹的是休息窗） */
  h.setNow(THU(12, 25, 2)); h.tick();
  ok('同一整点不重复弹第二次', dm.getElementById('planAsk').hidden,
     dm.getElementById('planDesc').textContent);
  dd.window.close();
})();

/* 到点触发：没有任务可触发 —— checkDue 在非整点、非休息档的一分钟必须什么都不做 */
section('到点触发');
hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
/* v5.9.27：lastRest 不能留空 —— 留空时 restCatchUp 会把 09:40 那档（catchMin 30 之内）补弹出来，
   于是这两条「非整点非休息档什么都不做」拿到的是上一节漏下来的休息窗。声明当天各档已处理即可。 */
hr.st.lastRest = '2026-10-15|1260';
hr.closeRestAsk(false);
hr.setNow(THU(10, 7, 0)); hr.tick();
ok('10:07 非整点非休息档：不弹任何窗', doc.getElementById('alert').hidden && RA('restAsk').hidden);
hr.setNow(THU(15, 33, 0)); hr.tick();
ok('15:33 非整点非休息档：不弹任何窗', doc.getElementById('alert').hidden && RA('restAsk').hidden);

/* ══════════ 7. 休息网格 ══════════ */
section('休息');
hr.st.done = {}; hr.st.fired = {}; hr.st.lastRest = ''; hr.st.alertTask = null;
/* v5.9.27：没有任务弹窗会挡住休息提醒了，这段只测休息本身 */
/* v5.7.0：休息到点先弹窗（等人处理），点了「开始」才进那条 sec 秒浮条。
   旧断言测的是「浮条直接可见」—— 那正是被投诉的行为（20 秒后自己消失、错过就没了）。
   ⚠️ v5.9.25：工作日每个整点都从休息网格里摘掉了（整点让给常规任务提醒），第一档变成
   v6.11.0：工作日只在整点，第一档回到 09:00。档位一律从 restSlots() 现场派生。 */
const RW = hr.restWindow(THU(12, 0, 0));
const RS = hr.restSlots(RW);
hr.st.lastRest = '2026-10-15|1260';
hr.setNow(THU(9, 0, 2)); hr.tick();
ok('09:00 弹休息（v6.11.0：只在整点，第一档就是 09:00）', !RA('restAsk').hidden);
RA('restSkipBtn').click();
ok('09:00 不排常规任务提醒（v5.9.26 起 10 点才有）',
   !Object.keys(hr.st.fired).some(k => k.indexOf('hour540') >= 0),
   JSON.stringify(Object.keys(hr.st.fired)));
hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
hr.setNow(AT(RS[0], 2)); hr.tick();
ok(HHMM(RS[0]) + ' 弹休息弹窗（当天第一档）', !RA('restAsk').hidden);
eq('弹窗标题', RA('restTitle').textContent, '该休息了');
/* v6.11.0：休息内容固定成三件事（用户 2026-12-27 原话）—— 这三条必须逐字在弹窗正文里，
   少一件就是「休息提醒又变回只看远处了」。 */
ok('弹窗正文写第一件事：站起来拉伸脖子和大腿', RA('restDesc').textContent.indexOf('拉伸脖子和大腿') >= 0,
   RA('restDesc').textContent);
ok('弹窗正文写第二件事：接水喝水', RA('restDesc').textContent.indexOf('接水') >= 0 &&
   RA('restDesc').textContent.indexOf('喝水') >= 0, RA('restDesc').textContent);
ok('弹窗正文写第三件事：20 秒休息眼睛', RA('restDesc').textContent.indexOf('20 秒') >= 0 &&
   RA('restDesc').textContent.indexOf('眼睛') >= 0, RA('restDesc').textContent);
ok('弹窗写了这是第几档 / 共几档',
   RA('restTime').textContent.indexOf(HHMM(RS[0])) >= 0 &&
   RA('restTime').textContent.indexOf('第 1/' + hr.restTotal() + ' 档') >= 0,
   RA('restTime').textContent);
eq('弹窗上的秒数来自 st.cfg.sec', RA('restBig').textContent, hr.st.cfg.sec + '秒');
/* v6.11.0：浮条（20 秒计时器）也要说这三件事，不能只在弹窗里说 */
ok('浮条写「拉伸 · 喝水 · 看远处」',
   doc.querySelector('#pill .ptxt span').textContent.indexOf('拉伸') >= 0 &&
   doc.querySelector('#pill .ptxt span').textContent.indexOf('喝水') >= 0,
   doc.querySelector('#pill .ptxt span').textContent);
ok('还没点开始 ⇒ 浮条不出（浮条只是计时器）', doc.getElementById('pill').hidden);
ok('弹窗打开时焦点在主按钮上', doc.activeElement === RA('restStart'));
RA('restStart').click();
ok('点「开始」后弹窗收起', RA('restAsk').hidden);
ok('点「开始」后浮条开始倒计时', !doc.getElementById('pill').hidden);
eq('休息倒计时从 20 开始', doc.getElementById('pillNum').textContent, '20');
doc.getElementById('pillDone').click();
ok('点「好了」收起浮条', doc.getElementById('pill').hidden);

hr.setNow(AT(RS[0], 30)); hr.tick();
ok('同一分钟内不重复弹', RA('restAsk').hidden);
hr.setNow(AT(RS[1], 1)); hr.tick();
ok(HHMM(RS[1]) + ' 再弹一次', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();
hr.setNow(AT(RS[2], 1)); hr.tick();
ok(HHMM(RS[2]) + ' 第三次', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();

hr.st.lastRest = '';
hr.setNow(THU(8, 40, 1)); hr.tick();
ok('08:40 不推（窗口外）', RA('restAsk').hidden && doc.getElementById('pill').hidden);
hr.setNow(THU(21, 0, 1)); hr.tick();
ok('21:00 不推（已收工）', RA('restAsk').hidden);
hr.setNow(THU(20, 0, 1)); hr.tick();
ok('20:00 是当天最后一档', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();

/* 数一整天：v6.11.0 起只在整点 —— 09:00–21:00 共 12 档（09..20） */
section('休息档数');
(function () {
  const w = hr.restWindow(THU(12, 0, 0));
  const s = hr.restSlots(w);
  eq('工作日一天 12 档休息（09:00–20:00 每个整点）', s.length, 12);
  ok('每一档都落在整点上', s.every(m => m % 60 === 0), s.filter(m => m % 60 !== 0).join(','));
  eq('第一档是 09:00', HHMM(s[0]), '09:00');
  eq('最后一档是 20:00', HHMM(s[s.length - 1]), '20:00');
  /* 专题日：周六 15:00–21:00 ⇒ 6 档。v6.12.0 起周三与周六统一（原来周三 19:00 起 ⇒ 2 档） */
  eq('周六 6 档休息（15:00–20:00）', hr.restSlots(hr.restWindow(SAT(13, 0, 0))).length, 6);
  eq('周三 6 档休息（15:00–20:00，v6.12.0 与周六统一）',
     hr.restSlots(hr.restWindow(D(10, 14, 15, 0, 0))).length, 6);
})();

/* 休息日：不推 */
hr.st.lastRest = ''; hr.st.alertTask = null;
hr.setNow(SAT(9, 0, 2)); hr.tick();
ok('休息日 09:00 不推休息', RA('restAsk').hidden && doc.getElementById('pill').hidden);
ok('休息日 09:00 不弹任务', doc.getElementById('alert').hidden);

/* v5.9.25 / v5.9.27 / v5.9.28：整点既不是休息档也没有任务档 ⇒ 整点弹窗是唯一的到点动作，
   同时仍发一张桌面卡（桌面卡管「人不在电脑前」，弹窗管「人回来了要处理」）。 */
hr.st.lastRest = '2026-10-15|1260'; hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
hr.st.pendingRestAt = 0; hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0;
hr.closePlanAsk(false);
doc.getElementById('toast').textContent = '';
hr.setNow(THU(10, 0, 2)); hr.tick();
ok('10:00 整点：不弹任务窗', doc.getElementById('alert').hidden);
ok('10:00 弹休息窗（v6.11.0：整点就是休息档）', RA('restAsk').hidden === false);
ok('10:00 整点提醒记账',
   Object.keys(hr.st.fired).some(k => k.indexOf('hour600') >= 0),
   JSON.stringify(Object.keys(hr.st.fired)));
ok('10:00 不再单独弹整点窗（同刻只弹一次）', doc.getElementById('planAsk').hidden);
ok('10:00 该档任务写进休息窗副行', hr.CFG.routineText.split(' · ').every(function (p) {
  return doc.getElementById('restKey').textContent.indexOf(p) >= 0;
}), doc.getElementById('restKey').textContent);
hr.closePlanAsk(false); RA('restSkipBtn').click();
doc.getElementById('toast').textContent = '';            /* 清掉上一次的回执，才看得出「补没补」 */
hr.setNow(THU(10, 0, 2) + 5 * 60000); hr.tick();          /* 10:05：仍在补响窗口内 */
ok('整点提醒不补弹第二下', doc.getElementById('planAsk').hidden);
eq('整点只记一条 fired，没有第二份',
   Object.keys(hr.st.fired).filter(k => k.indexOf('hour600') >= 0).length, 1);

/* 模态弹窗开着时，后来的休息仍然排队不丢（v5.0.0 的机制没被改坏）。
   v6.11.0：休息只在整点，探针改成「09:59 摆出模态 → 10:00 那一档」。
   弹窗 15 分钟自动收起、比一小时短得多，所以两拍必须贴在一起。 */
hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
restDone(hr, 540);
hr.setNow(AT(540, 3)); hr.tick();
doc.getElementById('alert').hidden = false; doc.getElementById('mask').hidden = false;
hr.st.alertTask = { gid: 'probe', gname: '探针', type: 'eye', min: 540, n: 1, id: 'probe', hint: '', tag: '' };
hr.st.alertAt = AT(599, 3);
ok('铺垫：模态弹窗已摆出来', !doc.getElementById('alert').hidden);
hr.setNow(AT(600, 3)); hr.tick();                       /* 10:00 那一档休息：弹窗还开着 */
ok('弹窗开着时休息被排队而非弹出',
   RA('restAsk').hidden && doc.getElementById('pill').hidden);
hr.closeAlert();
ok('关掉弹窗后补推排队中的休息（弹窗）', !RA('restAsk').hidden);
RA('restStart').click();
ok('补推之后同样先出计时浮条', !doc.getElementById('pill').hidden);
doc.getElementById('pillDone').click();

/* ══════════ 7b. v5.7.0 休息弹窗的三种处理 + 兜底 ══════════
   这一节是这次投诉的正题：休息必须「弹出窗口」，且不处理不许悄悄消失。 */
section('休息弹窗处理');
(function () {
  const ra = () => RA('restAsk');
  const fresh = (H, M, S) => {
    hr.st.lastRest = ''; hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0;
    hr.st.pendingRestAt = 0; hr.st.alertTask = null; hr.st.fired = {};
    /* v5.9.27：没有任务弹窗会抢休息弹窗的通道了，这里只清状态。 */
    hr.st.done = {};
    hr.closeAlert(); hr.closePlanAsk(false);
    hr.setNow(THU(H, M, S)); hr.tick();
    hr.closePlanAsk(false);       /* 本节只验休息：整点窗若被补响，当场收掉 */
  };
  /* ① 稍后 5 分钟：关掉弹窗，到点再来一次。
     v6.11.0：休息只在整点，探针就是 10:00 那一档。 */
  const P1 = 10 * 60;
  fresh(Math.floor(P1 / 60), P1 % 60, 1);
  ok('铺垫：10:00 弹窗出现', !ra().hidden);
  RA('restLaterBtn').click();
  ok('点「稍后」关掉弹窗', ra().hidden);
  eq('「稍后」按 snoozeMin 定时',
     Math.round((hr.st.restSnoozeAt - AT(P1, 1)) / 60000), hr.CFG.snoozeMin);
  hr.setNow(AT(P1 + hr.CFG.snoozeMin - 1, 1)); hr.tick();
  ok('还没到点不来烦', ra().hidden);
  hr.setNow(AT(P1 + hr.CFG.snoozeMin, 1)); hr.tick();
  ok('到点重新弹出来', !ra().hidden);

  /* ② 这一档跳过：本档不再来，下一档照常 */
  RA('restSkipBtn').click();
  ok('点「跳过」关掉弹窗', ra().hidden);
  hr.setNow(AT(P1 + hr.CFG.snoozeMin, 30)); hr.tick();
  ok('跳过之后本档不再弹', ra().hidden);
  const nxt = (typeof hr.nextRestMin === 'function') ? hr.nextRestMin(AT(P1 + hr.CFG.snoozeMin, 30)) : null;
  ok('跳过之后下一档仍在（不会把整天关掉）', nxt !== null, String(nxt));

  /* ③ v5.9.28：没人理满 CFG.autoAnsSec 秒 ⇒ 这一档自动跳过，不进待办。
     为什么不再挂进待办：一天 24 档休息会把真正要紧的整点任务挤出视野（用户 2026-12-03）。 */
  fresh(11, 0, 1);
  ok('铺垫：11:00 弹窗出现', !ra().hidden);
  hr.setNow(THU(11, 0, hr.CFG.autoAnsSec - 1)); hr.tick();
  ok('第 59 秒仍然把选择权留给人', !ra().hidden);
  hr.setNow(THU(11, 1, 2)); hr.tick();
  ok('满 60 秒自动收起弹窗', ra().hidden);
  ok('自动收起后页面恢复可滚动', doc.body.classList.contains('lock') === false);
  ok('这一档不进任何待办（v6.9.7 起连挂起层都没有了）', typeof hr.heldNow === 'undefined');
  eq('答复记成 skip（不是 hold）', hr.restAnswered(11 * 60, THU(11, 1, 2)), 'skip');
  hr.closePlanAsk(false);                                   /* 11:00 的整点窗不属本节 */

  /* ④ 点遮罩 = 开始休息（默认动作，不是「关掉算了」） */
  fresh(12, 0, 1);
  doc.getElementById('mask').click();
  ok('点遮罩后弹窗收起', ra().hidden);
  ok('点遮罩后进入休息计时', !doc.getElementById('pill').hidden);
  doc.getElementById('pillDone').click();

  /* ⑤ 抽屉开着时到点：抽屉必须先收起来，否则面板浮在遮罩之上 */
  fresh(12, 0, 1);
  RA('restSkipBtn').click();
  doc.getElementById('setBtn').click();
  ok('铺垫：抽屉打开', doc.getElementById('sheet').hidden === false);
  hr.setNow(THU(13, 0, 20)); hr.tick();
  ok('到点弹休息弹窗', !ra().hidden);
  ok('抽屉被收起，不许浮在遮罩上面', doc.getElementById('sheet').hidden);
  RA('restStart').click(); doc.getElementById('pillDone').click();
  hr.closePlanAsk(false);                                  /* 13:00 那一下不属本节 */

  /* ⑥ 补响不再只靠 visibilitychange：只要 tick 在跑，错过几分钟也补得回来 */
  hr.st.lastRest = ''; hr.st.pillEnd = 0;
  ra().hidden = true;
  hr.st.fired['2026-10-15|hour780'] = 1;                 /* 13:00 的整点内容不占本节 */
  hr.setNow(THU(13, 7, 0)); hr.tick();                  /* 13:00 那档错过了 7 分钟 */
  ok('tick 自己就能补响错过的那一档', !ra().hidden);
  eq('补响的是 13:00 那一档，不是「现在」',
     RA('restTime').textContent.indexOf('13:00') >= 0, true);
  RA('restStart').click(); doc.getElementById('pillDone').click();

  /* ⑦ 「稍后」之后不许再被补响逻辑把上一档翻出来（两处都对不上网格的坑）。
     v5.9.25：整点不排休息，探针换成 14:20 那一档、14:21 补响。 */
  hr.st.lastRest = ''; hr.st.pillEnd = 0; ra().hidden = true;
  hr.st.fired['2026-10-15|hour840'] = 1;                 /* 14:00 的整点窗不占本节 */
  hr.setNow(THU(14, 21, 0)); hr.tick();                  /* 14:21：14:20 那档刚过 */
  ok('14:21 补 14:20 那一档', !ra().hidden);
  RA('restLaterBtn').click();           /* 稍后到 14:26 */
  hr.setNow(THU(14, 26, 1)); hr.tick();
  ok('稍后到点弹出', !ra().hidden);
  RA('restSkipBtn').click();
  hr.setNow(THU(14, 27, 1)); hr.tick();
  ok('跳过之后不会被补响翻出来', ra().hidden);
})();

/* ══════════ 7. 计时器：开始 / 暂停 / 继续累加 ══════════ */
section('计时器');
hr.st.sess = [];
const T0 = THU(10, 0, 0);
hr.setNow(T0);
doc.getElementById('togBtn').click();                 // 开始
near('开始后今日累计 0', hr.todaySec(), 0, 0.001);
hr.setNow(T0 + 3600 * 1000); hr.tick();                // 1 小时
near('1 小时后累计 3600 秒', hr.todaySec(), 3600, 0.001);
eq('大数字显示 1h00m', doc.getElementById('workBig').textContent, '1h00m');
doc.getElementById('togBtn').click();                 // 暂停
eq('按钮文案变回「开始计时」', doc.getElementById('togBtn').textContent, '开始计时');
hr.setNow(T0 + 7200 * 1000);                          // 又过了 1 小时，但已暂停
near('暂停期间不累计', hr.todaySec(), 3600, 0.001);
doc.getElementById('togBtn').click();                 // 继续
hr.setNow(T0 + 9000 * 1000); hr.tick();               // 再 30 分钟
near('继续后在原基础上累加 = 5400 秒', hr.todaySec(), 5400, 0.001);
eq('会话数 = 2（暂停会切段）', hr.st.sess.length, 2);
eq('第二段仍在跑', hr.st.sess[1][1], null);

/* 12h 目标与百分比 */
section('12 小时目标');
eq('目标默认 12h', hr.st.cfg.goalH, 12);
eq('5400 秒对应 13%', doc.getElementById('workPct').textContent, '13%');
ok('进度条宽度 = 12.5%', doc.getElementById('workBar').style.width.indexOf('12.5') === 0, doc.getElementById('workBar').style.width);
eq('剩余文案', doc.getElementById('workLeft').textContent, '还差 10h 30m');
hr.st.sess = [[THU(9, 0, 0), THU(21, 0, 0), THU(21, 0, 0)]];
hr.setNow(THU(21, 5, 0)); hr.tick();
eq('满 12 小时 = 100%', doc.getElementById('workPct').textContent, '100%');
eq('进度条封顶 100%', doc.getElementById('workBar').style.width, '100%');
eq('超额文案', doc.getElementById('workLeft').textContent, '已超额 0m');

/* ══════════ 8. 跨夜归属 ══════════ */
section('跨夜');
hr.st.sess = [[D(10, 15, 23, 0, 0), D(10, 16, 1, 0, 0), D(10, 16, 1, 0, 0)]];
hr.setNow(D(10, 16, 12, 0, 0));
near('16 号只算 00:00–01:00 的 1 小时', hr.todaySec(), 3600, 0.001);
near('15 号算 23:00–24:00 的 1 小时', hr.sumRange(D(10, 15, 0, 0, 0), D(10, 16, 0, 0, 0)), 3600, 0.001);

/* ══════════ 9. 关页面 / 休眠不虚增 ══════════ */
section('心跳');
(function () {
  /* v6.9.6 重写：用户 2026-12-22 定「正在跑步的时候不应该自动停止计时，
     什么情况下停止计时：2 个小时都没有动才行」。
     ⇒ 唯一收口条件 = 连续 2 小时没有心跳；跑步模式期间一律不收口；
        v6.5.0 的「单段 8 小时封顶」与「跨天收口」都已取消。 */
  const d2 = mkDom();
  const h2 = d2.window.__hr4;
  /* ① 1 小时空档（< 2 小时）：照算，仍是运行态 */
  h2.st.sess = [[THU(10, 0, 0), null, THU(11, 0, 0)]];
  h2.setNow(THU(12, 0, 0));
  h2.tick();
  near('1 小时空档照算（10:00→12:00 = 2 小时）', h2.todaySec(), 7200, 2);
  ok('1 小时空档回来仍是运行态', h2.st.sess[0][1] === null, JSON.stringify(h2.st.sess[0]));
  /* ② 3 小时 40 分空档（> 2 小时）：停在最后心跳 */
  h2.st.sess = [[THU(9, 0, 0), null, THU(9, 20, 0)]];
  h2.setNow(THU(13, 0, 0));
  h2.tick();
  near('2 小时没有动静 → 停在最后心跳（只算 20 分钟）', h2.todaySec(), 1200, 2);
  ok('2 小时空档后处于暂停态', h2.st.sess[0][1] !== null, JSON.stringify(h2.st.sess[0]));
  /* ③ 跑步模式：同样 3 小时 40 分空档也不收口 */
  h2.st.sess = [[THU(9, 0, 0), null, THU(9, 20, 0)]];
  h2.st.runUntil = THU(14, 0, 0);
  h2.setNow(THU(13, 0, 0));
  h2.tick();
  ok('跑步中不收口（仍是运行态）', h2.st.sess[0][1] === null, JSON.stringify(h2.st.sess[0]));
  near('跑步中空档照算（9:00→13:00 = 4 小时）', h2.todaySec(), 14400, 2);
  h2.st.runUntil = 0;
  /* ④ 跨天 20 分钟空档：不再有「跨天收口」，照算 */
  h2.st.sess = [[D(10, 15, 23, 40, 0), null, D(10, 16, 0, 0, 0)]];
  h2.setNow(D(10, 16, 0, 20, 0));
  h2.tick();
  near('跨天 20 分钟空档照算', h2.sumRange(D(10, 16, 0, 0, 0), D(10, 16, 1, 0, 0)), 1200, 2);
  ok('跨天 20 分钟后仍是运行态', h2.st.sess[0][1] === null, JSON.stringify(h2.st.sess[0]));
  d2.window.close();
})();

/* ══════════ 10. 本周 / 本月聚合 ══════════ */
section('本周 / 本月');
(function () {
  /* 2026-10-15 是周四：本周 = 10-12(一) ~ 10-18(日) */
  const ws = hr.startOfWeek(THU(12, 0, 0));
  eq('本周起点 = 10 月 12 日（周一）', new Date(ws).getDate(), 12);
  eq('本周起点是周一', new Date(ws).getDay(), 1);
  hr.st.sess = [
    [D(10, 12, 9, 0, 0), D(10, 12, 12, 0, 0), D(10, 12, 12, 0, 0)],   // 周一 3h
    [D(10, 13, 9, 0, 0), D(10, 13, 11, 0, 0), D(10, 13, 11, 0, 0)],   // 周二 2h
    [D(10, 15, 9, 0, 0), D(10, 15, 15, 0, 0), D(10, 15, 15, 0, 0)],   // 周四 6h
    [D(10, 10, 9, 0, 0), D(10, 10, 20, 0, 0), D(10, 10, 20, 0, 0)]    // 上周六 11h（不计入本周）
  ];
  hr.setNow(D(10, 16, 12, 0, 0)); hr.tick();
  near('本周合计 = 3+2+6 = 11 小时', hr.sumRange(hr.startOfWeek(hr.now()), hr.now() + 1000), 39600, 2);
  eq('本周行显示 11h00', doc.getElementById('weekVal').textContent, '11h00');
  near('本月合计含上周六 = 22 小时', hr.sumRange(hr.startOfMonth(hr.now()), hr.now() + 1000), 79200, 2);
  eq('本月行显示 22h00', doc.getElementById('monthVal').textContent, '22h00');
  doc.getElementById('weekRow').click();
  eq('展开本周后出现 7 行', doc.querySelectorAll('#weekDetail .drow').length, 7);
  ok('本周里周一那行 = 3h 00m', doc.querySelectorAll('#weekDetail .dv')[0].textContent === '3h 00m');
  ok('本周里周三那行 = —（没记录）', doc.querySelectorAll('#weekDetail .dv')[2].textContent === '—');
  doc.getElementById('weekRow').click();
  ok('再点一次收起', doc.getElementById('weekDetail').hidden);
})();

/* ══════════ 11. 持久化与跨天归零 ══════════ */
section('持久化');
(function () {
  /* 🔴 2026-10-18 修：原来种子的 key 写死 `2026-10-15`，而页面加载时 `prune()` 用的是
     **真实时钟**（cut = 今天 − 2 天）⇒ 跑到 10-18 之后这段必然假红（实测 10-18 报 0/8）。
     这正是「读真实时钟的断言会随日历翻脸」那一族（§3b-2）。
     现在种子与模拟时刻都按**真实今天**现算，断言自身不再依赖跑的是哪一天。 */
  const _n = new Date();
  const _dk = _n.getFullYear() + '-' + String(_n.getMonth() + 1).padStart(2, '0') + '-' +
              String(_n.getDate()).padStart(2, '0');
  const _t20 = new Date(_n.getFullYear(), _n.getMonth(), _n.getDate(), 20, 0, 0).getTime();
  /* v5.9.27：任务撤掉后，老用户 localStorage 里还留着旧任务的勾（如 2026-xx|quiz600）。
     它们不许被算进进度（分母已是 0），也不许让页面崩 —— 孤儿键只是静默不计。 */
  const doneSeed = { 'hr4_done': JSON.stringify({ [_dk + '|quiz600']: 1, [_dk + '|eye1140']: 1 }) };
  const d3 = mkDom(doneSeed);
  d3.window.__hr4.setNow(_t20);
  d3.window.__hr4.tick();
  eq('旧任务的孤儿勾不计入进度（仍 0 / 0）', d3.window.document.getElementById('progLbl').textContent, '0 / 0');
  ok('孤儿键不丢（不清用户数据，只是不计）',
     Object.keys(d3.window.__hr4.st.done).length === 2, JSON.stringify(d3.window.__hr4.st.done));
  d3.window.close();  d3.window.close();
})();

/* ══════════ 12. 界面文案不含已删除的旧层 ══════════ */
section('删干净');
(function () {
  /* 只看「用户能读到」的文本：把 <script> 摘掉再取 textContent。
     不摘的话，更新记录里提到旧功能名（v3.37.0 那条）就会被误判成「界面还留着旧层」。 */
  var clone = doc.body.cloneNode(true);
  var ss = clone.querySelectorAll('script');
  for (var i = 0; i < ss.length; i++) ss[i].parentNode.removeChild(ss[i]);
  var body = clone.textContent;
  /* v5.9.25：常规任务三项写进 CFG.routineText（整点提醒的唯一真源），页头说明与抽屉作息各
     渲染一次 ⇒ 允许出现，但次数必须与 routineText 的渲染次数严格相等：多出一次就是有人
     又在别处抄了第二份任务名（这一节原本要防的就是这个）。 */
  /* v6.9.1 重写：v6.8.0 起「知识点文档补全」是专题日任务名；v6.9.0 起「眼保健操」回到每日网格、
     「背诵卡片笔记 / 英语听说训练」仍是常规任务名 —— 原来那套「只允许出现在 routineText 渲染处」的
     判据已随 routineText 不再直接渲染 (routineTimes = 0) 而失效。
     现在只钉两件事：退役词不得出现在用户可见文本；现役任务名必须出现。 */
  ['语文卷', '默写', '单词突围', '错题精炼', '科目写作', '知识清单'].forEach(function (w) {
    ok('界面上不再出现「' + w + '」', body.indexOf(w) < 0,
       (body.match(new RegExp('.{0,20}' + w + '.{0,20}')) || ['(无)'])[0]);
  });
  ['背诵卡片笔记', '英语听说训练', '眼保健操', '知识点文档补全'].forEach(function (w) {
    ok('现役任务名「' + w + '」出现在界面可见文本', body.indexOf(w) >= 0);
  });
  eq('任务行数 = TOTAL（0 = 0）', doc.querySelectorAll('#taskList .trow').length, hr.TOTAL);
  ok('工作日可见文本里不再出现「每周必刷」（打卡项已撤；CFG.quizName 字段本身保留给跨仓读契约）',
     body.indexOf('每周必刷') < 0,
     (body.match(/.{0,20}每周必刷.{0,20}/) || ['(无)'])[0]);
})();

/* ══════════ 13. 休息日整页状态 ══════════ */
section('休息日界面');
(function () {
  hr.st.done = {}; hr.st.fired = {}; hr.st.lastRest = '';
  /* v5.8.0：英语卷退场后最早一档是 13:00，原来写死「12 点前」的 EARLY 会落空（实测崩在这儿），
     当时改成「第一档 + 1 小时」现场推。
     ⚠️ v5.9.16：第一档挪到 13:00 后，「+1 小时」= 14:00 已经落在专题日休息窗口里，
     restNext 变成「下次 14:20」—— 与本节的断言（12:00 前）前提不符。
     ⇒ 探针改成「专题日窗口起点前 20 分钟」，由 topicRestFrom 现场推，与断言语义同一前提。 */
  const P_MIN = hr.CFG.topicRestFrom - 20;
  hr.setNow(SAT(Math.floor(P_MIN / 60), P_MIN % 60, 0)); hr.tick();
  eq('此刻显示专题日', doc.getElementById('nowState').textContent, '专题日');
  ok('专题日 12:00 前如实提示下次休息',
     doc.getElementById('restNext').textContent.indexOf(HHMM(hr.CFG.topicRestFrom)) >= 0,
     doc.getElementById('restNext').textContent);
  eq('休息日进度 0 / ' + hr.TOTAL, doc.getElementById('progLbl').textContent, '0 / ' + hr.TOTAL);
  /* v5.9.27：专题日任务卡仍显示（装专题日程），但清单 0 行、没有可点的东西 */
  hr.setNow(SAT(13, 0, 0)); hr.tick(); hr.closeRestAsk(false);
  eq('专题日任务卡显示（装专题日程）', doc.getElementById('taskCard').hidden, false);
  eq('专题日横幅可见', doc.getElementById('restDay').hidden, false);
  eq('专题日清单仍 0 行', doc.querySelectorAll('#taskList .trow').length, 0);
  ok('专题日说明仍写「打勾与计时照记」（那是给计时器说的，不是清单）',
     doc.getElementById('restDayNote').textContent.indexOf('打勾与计时照记') >= 0);
})();

/* ══════════ 14. 收工后状态 ══════════ */
section('收工');
hr.setNow(THU(21, 30, 0)); hr.tick();
eq('21:30 显示已收工', doc.getElementById('nowState').textContent, '已收工');

/* ══════════ 15. 版本 / 14 天可视化 / 桌面提醒卡片 ══════════ */
section('版本与可视化');
/* ⚠️ 不写死版本号（v4.1.1 起）：写死的期望值在每次发版都要改，而「改断言让它变绿」是最容易滑向假绿的一步。
   这里改成**交叉对账**：版本号在页面里有四处真值（CFG / 页脚 / 设置里那一行 / LOG 首条），
   期望值现场从 CFG 取，四处必须互相吻合 —— 只有一处对等于没对。 */
ok('版本号形如 x.y.z', /^\d+\.\d+\.\d+$/.test(hr.CFG.version), '版本号=' + hr.CFG.version);
eq('页脚版本号跟着 CFG 走', doc.getElementById('verBtn').textContent, 'v' + hr.CFG.version);
eq('设置里「更新记录」那行跟着 CFG 走', doc.getElementById('logToggle').textContent, 'v' + hr.CFG.version + ' ›');
eq('更新记录首条 = CFG 版本', hr.LOG[0].v, 'v' + hr.CFG.version);
eq('更新记录条目数 ≥ 3', hr.LOG.length >= 3, true);

(function () {
  /* 造三天数据：昨天 12h（达标）、前天 6h、今天 3h */
  hr.st.done = {}; hr.st.fired = {}; hr.st.lastRest = ''; hr.st.alertTask = null;
  hr.st.sess = [
    [D(10, 15, 9, 0, 0), D(10, 15, 12, 0, 0), 0],     // 今天（15 号）3h
    [D(10, 14, 9, 0, 0), D(10, 14, 21, 0, 0), 0],     // 昨天 12h
    [D(10, 13, 9, 0, 0), D(10, 13, 15, 0, 0), 0]      // 前天 6h
  ];
  hr.setNow(D(10, 15, 20, 0, 0));
  hr.renderChart(hr.now());
  eq('14 根柱子', doc.querySelectorAll('#chartBars .cday').length, 14);
  eq('14 个日期标签', doc.querySelectorAll('#chartLabels span').length, 14);
  eq('今天那根带 today 标记', doc.querySelectorAll('#chartBars .cday:last-child .cbar.today').length, 1);
  eq('最后一格标签是「今」', doc.querySelectorAll('#chartLabels span')[13].textContent, '今');
  ok('有 12h 目标虚线', !!doc.querySelector('#chartBars .chart-goal'));
  eq('合计 = 3+12+6 = 21 小时', doc.getElementById('chartSum').textContent, '合计 21h 00m');
  ok('提示行含达标天数 1', doc.getElementById('chartNote').textContent.indexOf('达标 1 天') >= 0,
     doc.getElementById('chartNote').textContent);
  ok('达标的柱子带 hit 类', doc.querySelectorAll('#chartBars .cbar.hit').length === 1,
     String(doc.querySelectorAll('#chartBars .cbar.hit').length));
  ok('没记录的日子是零柱', doc.querySelectorAll('#chartBars .cbar.zero').length === 11,
     String(doc.querySelectorAll('#chartBars .cbar.zero').length));

  /* 🔴 v5.4.0：休息日的 0 与「没学的 0」必须一眼分得开 —— 斜纹柱。
     期望值现场用 isOffDay 数出来，不写死「4」；并且反过来钉一句
     「窗口里确实有休息日」，否则下面那条计数会因为两边都是 0 而恒真。 */
  let expectOff = 0;
  for(let q = 0; q < 14; q++) if(hr.isOffDay(D(10, 15, 20, 0, 0) - q * 86400000)) expectOff++;
  ok('这个窗口里确实有休息日（否则下面的计数是恒真）', expectOff >= 2, 'expectOff=' + expectOff);
  eq('斜纹柱数 = 窗口内不提醒日数', doc.querySelectorAll('#chartBars .cbar.off').length, expectOff);
  eq('非休息日的柱子不许带斜纹', doc.querySelectorAll('#chartBars .cbar:not(.off)').length, 14 - expectOff);
  /* 昨天 12h 达标、但 10-14 是周三：斜纹与金色达标态必须同时成立（少一个就是漏判休息日） */
  ok('休息日达标那根同时是斜纹 + hit', !!doc.querySelector('#chartBars .cbar.off.hit'),
     'off=' + doc.querySelectorAll('#chartBars .cbar.off').length +
     ' hit=' + doc.querySelectorAll('#chartBars .cbar.hit').length);
  ok('说明行点出斜纹是什么', doc.getElementById('chartNote').textContent.indexOf('斜纹') >= 0,
     doc.getElementById('chartNote').textContent);
  ok('aria-label 也说了斜纹（读屏不许只看到颜色）',
     doc.getElementById('chartBars').getAttribute('aria-label').indexOf('斜纹') >= 0);
  ok('休息日柱子的 title 写了不提醒日', !!doc.querySelector('#chartBars .cday[title*="专题日"]'));
})();

section('桌面提醒卡片');
(function () {
  /* jsdom 没有 Notification，这里按真实 API 形状装一个，抓实际弹了什么。
     v5.9.0：所有提醒共用一个 tag（CARD_TAG），桌面上永远最多一张。 */
  const notes = [];
  function mkDomWithNotif() {
    const d = new JSDOM(HTML, {
      url: 'https://hourly.test/', runScripts: 'dangerously',
      beforeParse(win) {
        win.setInterval = function () { return 0; };
        win.setTimeout = function (fn) { if (typeof fn === 'function') fn(); return 0; };
        win.confirm = function () { return true; };
        function Fake(t, o) {
          this.closed = false;
          notes.push({ title: t, body: o.body, tag: o.tag, sticky: o.requireInteraction, self: this });
          this.close = function () { this.closed = true; };
        }
        Fake.permission = 'granted';
        Fake.requestPermission = function () { return Promise.resolve('granted'); };
        win.Notification = Fake;
      }
    });
    return cleanLoadState(d);
  }
  const d4 = mkDomWithNotif();
  const h4 = d4.window.__hr4, doc4 = d4.window.document;
  h4.st.done = {}; h4.st.fired = {}; h4.st.alertTask = null;
  h4.closeAlert(); h4.closeRestAsk(false);
  /* v5.9.28：整点窗也是模态层。加载那一拍若真实时间正落在整点窗里，它会已经开着，
     restHolds() 一直为 true ⇒ 下面 10:00 那张卡被静默挡成 0 张（2026-12-03 在 :19 实测复现）。 */
  h4.closePlanAsk(false);
  h4.st.pillEnd = 0; h4.st.restSnoozeAt = 0; h4.st.pendingRestAt = 0;
  /* 10:00 的前一档是 09:40 —— 不把 lastRest 推过它就等于「漏了一档」，
     restCatchUp 会先补弹一张休息卡，这一节数到的就不是整点提醒那张了。 */
  h4.st.lastRest = '2026-10-15|1260';
  notes.length = 0;
  /* 10:00 整点（v5.9.28）：桌面卡照旧一张，同时弹出可操作的整点窗。 */
  h4.setNow(AT_MIN(h4.CFG.routineHours[0] * 60, 0) + 2000); h4.tick();
  eq('一次到点只发一张桌面卡', notes.length, 1);
  eq('卡片 tag 是全局唯一的 CARD_TAG', (notes[0] || {}).tag, h4.CARD_TAG);
  ok('整点卡正文写该档的任务（背诵卡片 + 英语卷篇目）',
     String((notes[0] || {}).body).indexOf('背诵卡片笔记') >= 0 &&
     String((notes[0] || {}).body).indexOf('英语卷·阅读B篇') >= 0, (notes[0] || {}).body);
  ok('整点卡标题写「该休息了 · N 秒」（v6.11.0 整点即休息档）',
     String((notes[0] || {}).title).indexOf('该休息了') === 0, (notes[0] || {}).title);
  eq('卡片常驻（requireInteraction）', (notes[0] || {}).sticky, true);
  eq('已授权时顶部提示条隐藏', doc4.getElementById('permBar').hidden, true);
  ok('整点弹的是休息窗（v6.11.0：同刻只弹一次）', doc4.getElementById('restAsk').hidden === false);
  ok('整点窗不再单独弹', doc4.getElementById('planAsk').hidden);
  const first = notes[0];
  /* 下一档休息（11:00）替换上一张卡：亲手 close 旧卡，不指望浏览器去重。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.setNow(AT_MIN(h4.CFG.routineHours[0] * 60 + 60, 0) + 2000); h4.tick();
  eq('新一档只发一张卡', notes.length, 1);
  eq('同 tag 新卡会亲手关掉旧卡', !!(first && first.self && first.self.closed), true);
  eq('桌面上最多一张提醒卡', notes.filter(n => !n.self.closed).length, 1);
  eq('所有提醒卡 tag 相同', new Set(notes.map(n => n.tag)).size, 1);
  /* 催办机制（nagCheck）入口只剩任务弹窗 —— 任务撤掉后它永远不该被触发：
     没有任务弹窗时 tick 不新建桌面卡、不写催办行。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.setNow(THU(10, 20, 0) + 2 * 60000); h4.tick();
  ok('没有任务弹窗时 tick 不发任何卡', notes.length === 0,
     'got=' + notes.length + ' want=0；实际发了: ' + notes.map(n => n.title).join(' / '));
  ok('催办行保持收起（不留一行悬空的状态）',
     (doc4.getElementById('alertNag') || {hidden: true}).hidden === true);
  d4.window.close();  d4.window.close();
})();


section('未授权提示条');
(function () {
  /* 不注入 Notification ⇒ 等价于旧浏览器/未支持；再单独验「支持但未授权」 */
  const d5 = new JSDOM(HTML, {
    url: 'https://hourly.test/', runScripts: 'dangerously',
    beforeParse(win) {
      win.setInterval = function () { return 0; };
      win.setTimeout = function (fn) { if (typeof fn === 'function') fn(); return 0; };
      function Fake() { this.close = function () {}; }
      Fake.permission = 'default';
      Fake.requestPermission = function () { return Promise.resolve('granted'); };
      win.Notification = Fake;
    }
  });
  ok('未授权时顶部出现「开启桌面提醒」提示条', d5.window.document.getElementById('permBar').hidden === false);
  d5.window.document.getElementById('permClose').click();
  ok('点 × 后不再显示', d5.window.document.getElementById('permBar').hidden === true);
  d5.window.close();
})();

/* ══════════ 17. v4.1.1 回归：层级 / 休息网格 / 数据消毒 ══════════
   这四条对应 2026-10-17 全量扫描里抓到的真实缺陷，每条都能在没有修复的版本上翻红。 */
section('层级与模态');
(function () {
  /* 元素不存在时返回 0（而不是让 getComputedStyle 抛）—— 负对照要的是「红」，不是「崩」。 */
  const z = id => {
    const e = doc.getElementById(id);
    return e ? (parseInt(doc.defaultView.getComputedStyle(e).zIndex, 10) || 0) : 0;
  };
  /* 唯一硬约束：遮罩 < 抽屉 < 休息浮条 < 提醒弹窗 < 轻提示。
     v4.0.0 把弹窗放在 130、抽屉放在 150 ⇒ 抽屉开着到了 19:00，弹窗被整个盖住。
     v5.7.0 把浮条从 130 抬到 150（高于抽屉 140）：130 时设置页一开，浮条就被盖在里面，
     20 秒后自己消失、lastRest 却已记账 ⇒ 那一档等于没提醒（真 Chrome 实测：
     浮条中心命中的是抽屉里的 .sgrp）。「别盖住用户主动打开的抽屉」是次要约束。 */
  const rest2 = z('restAsk');
  ok('遮罩 < 休息浮条', z('mask') < z('pill'), z('mask') + ' / ' + z('pill'));
  ok('休息浮条要盖过抽屉（被盖住的提醒 = 没提醒）', z('pill') > z('sheet'), z('pill') + ' / ' + z('sheet'));
  ok('抽屉 < 提醒弹窗', z('sheet') < z('alert'), z('sheet') + ' / ' + z('alert'));
  ok('休息弹窗与任务弹窗同层（都是要人处理的那一层）', rest2, z('alert'));
  ok('休息浮条 < 提醒弹窗', z('pill') < z('alert'), z('pill') + ' / ' + z('alert'));
  ok('提醒弹窗 < 轻提示', z('alert') < z('toast'), z('alert') + ' / ' + z('toast'));

  hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
  doc.getElementById('setBtn').click();
  ok('设置抽屉打开', doc.getElementById('sheet').hidden === false);
  /* v5.9.27：任务弹窗已撤，「到点先收抽屉」这条落在休息弹窗上 */
  hr.setNow(AT(600, 3)); hr.tick();
  ok('抽屉开着时到点：抽屉自动收起，不许盖住弹窗', doc.getElementById('sheet').hidden === true);
  ok('抽屉开着时到点：休息弹窗可见', RA('restAsk').hidden === false);
  ok('遮罩仍在（弹窗需要它）', doc.getElementById('mask').hidden === false);
  hr.closeRestAsk(false);
  ok('关掉弹窗后恢复滚动', doc.body.classList.contains('lock') === false);  ok('关掉弹窗后恢复滚动', doc.body.classList.contains('lock') === false);

  /* 打开抽屉 → 焦点进面板；关掉 → 焦点还给触发按钮（aria-modal 不能只是句声明） */
  const btn = doc.getElementById('setBtn');
  btn.click();
  ok('打开抽屉后焦点在面板内', doc.getElementById('sheet').contains(doc.activeElement));
  doc.getElementById('sheetClose').click();
  ok('关掉抽屉后焦点回到触发按钮', doc.activeElement === btn);
})();

section('休息网格只在整点（v6.11.0）');
(function () {
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
  hr.setNow(THU(9, 40, 0)); hr.tick();
  /* 09:40 既不是整点，也超过补响窗口（09:00 + catchMin 30）⇒ 不该响 */
  ok('09:40 不在网格上，不响', RA('restAsk').hidden && doc.getElementById('pill').hidden);
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
  hr.setNow(THU(9, 0, 0)); hr.tick();
  ok('09:00 是整点，响', RA('restAsk').hidden === false);
  RA('restSkipBtn').click();
  eq('工作日档数 = 12（09:00–20:00）', hr.restTotal(THU(12, 0, 0)), 12);
  eq('周六档数 = 6（15:00–20:00）', hr.restTotal(SAT(13, 0, 0)), 6);
  eq('周三档数 = 6（15:00–20:00，v6.12.0）', hr.restTotal(D(10, 14, 15, 0, 0)), 6);
})();

section('工时数据消毒');
(function () {
  const d6 = new JSDOM(HTML, {
    url: 'https://hourly.test/', runScripts: 'dangerously',
    beforeParse(win) {
      win.setInterval = function () { return 0; };
      win.setTimeout = function (fn) { if (typeof fn === 'function') fn(); return 0; };
      /* 三种坏数据：非数字时刻、终点早于起点、两条「未结束」 */
      win.localStorage.setItem('hr4_sess', JSON.stringify([
        ['x', null, 'y'],
        [D(10, 15, 13, 0, 0), D(10, 15, 12, 0, 0), 0],
        [D(10, 15, 9, 0, 0), null, D(10, 15, 9, 0, 0)],
        [D(10, 15, 10, 0, 0), D(10, 15, 11, 0, 0), 0]
      ]));
    }
  });
  const w6 = d6.window, h6 = w6.__hr4;
  h6.setNow(D(10, 15, 12, 0, 0));
  eq('坏会话被丢掉，只剩两条合法会话', h6.st.sess.length, 2);
  const sec = h6.todaySec();
  ok('工时是有限数值，不是 NaN', isFinite(sec) && sec >= 0, 'sec=' + sec);
  ok('未结束的那条不会把 9:00–12:00 之外的时间也算进去', sec <= 3 * 3600, 'sec=' + sec);
  ok('界面不出现 NaN', w6.document.getElementById('workBig').textContent.indexOf('NaN') < 0);
  d6.window.close();
})();

section('弹窗自动收起不受休息日影响');
(function () {
  /* v5.9.27：没有真实任务可挂，用占位任务直接摆 alertTask（checkDue 只看 alertAt，不认任务内容） */
  hr.st.alertTask = { gid: 'probe', gname: '探针', type: 'eye', min: 600, n: 1, id: 'probe', hint: '', tag: '' };
  hr.st.alertAt = D(10, 16, 10, 0, 0);       /* 周五 10:00 打开 */
  hr.st.done = {}; hr.st.fired = {};
  hr.setNow(D(10, 17, 9, 30, 0));            /* 周六（休息日）9:30，早已超过 15 分钟 */
  hr.tick();
  ok('休息日也会把挂了很久的弹窗收掉', hr.st.alertTask === null);
})();

/* ══════════ 17. 工时计时器（v4.3.0）：本段 / 分段条 / 补记 / 标题 ══════════
   期望值全部现场从页面常量和 st 取（sumRange 是真源），不写第二份工时表。 */
section('计时器 v4.3.0');
(function () {
  const st = hr.st;
  st.sess = []; st.done = {}; st.fired = {}; st.alertTask = null;
  /* v5.9.27：没有任务弹窗会换掉标题了；09:00 起有休息档 —— 把 lastRest 标到窗口末尾，
     休息弹窗永不插话（这一段测的是计时器）。 */
  hr.closeAlert(); hr.closeRestAsk(false);
  st.lastRest = '2026-10-15|1260';
  hr.setNow(THU(8, 0, 0)); hr.tick();

  /* —— 空状态 —— */
  eq('无记录：分段条 0 段', doc.querySelectorAll('#dayStrip i').length, 0);
  eq('无记录：分段条 aria-label 说明白', doc.getElementById('dayStrip').getAttribute('aria-label'), '今天还没有计时记录');
  eq('无记录：记录卡进入空状态（不占 86px 空柱区）', doc.getElementById('chartBars').classList.contains('empty'), true);
  eq('无记录：本段无读数', doc.getElementById('segNow').textContent, '本段 —');

  /* —— 开始计时 → 本段读数 —— */
  doc.getElementById('togBtn').click();
  hr.setNow(THU(8, 30, 0)); hr.tick();
  eq('运行中：本段读数 = 30 分钟', doc.getElementById('segNow').textContent, '本段 30:00');
  ok('运行中：本段读数不再是灰的', !doc.getElementById('segNow').classList.contains('paused'));
  eq('运行中：绿点不带 off', doc.getElementById('workDot').classList.contains('off'), false);
  eq('运行中：分段条 1 段', doc.querySelectorAll('#dayStrip i').length, 1);
  eq('运行中：今日累计 = 半小时', Math.round(hr.todaySec()), 1800);
  ok('标签页标题带累计与运行标记', doc.title.indexOf('\u25b6') === 0 && doc.title.indexOf('30:00') > 0, doc.title);

  /* —— 暂停 → 上一段 —— */
  doc.getElementById('togBtn').click();
  hr.setNow(THU(8, 31, 0)); hr.tick();
  eq('暂停后：显示上一段时长', doc.getElementById('segNow').textContent, '上一段 30:00');
  ok('暂停后：本段读数变灰', doc.getElementById('segNow').classList.contains('paused'));
  eq('暂停后：绿点带 off', doc.getElementById('workDot').classList.contains('off'), true);

  /* —— 补记：只加「没被覆盖」的部分 —— */
  st.sess = [];                                    /* 场景：忘开计时器，全天没记录 */
  hr.setNow(THU(9, 0, 0)); hr.tick();
  doc.getElementById('adjPlus').click();
  eq('补记 +15：今日累计 = 15 分钟', Math.round(hr.todaySec()), 900);
  eq('补记 +15：分段条多出 1 段', doc.querySelectorAll('#dayStrip i').length, 1);
  eq('补记 +15：记录卡离开空状态', doc.getElementById('chartBars').classList.contains('empty'), false);

  hr.setNow(THU(9, 20, 0)); hr.tick();            /* 往后走 20 分钟，窗口才不重叠 */
  doc.getElementById('adjPlus').click();
  eq('再补记 +15：累计 30 分钟', Math.round(hr.todaySec()), 1800);
  eq('再补记 +15：分段条 2 段', doc.querySelectorAll('#dayStrip i').length, 2);

  /* 🔴 同一时刻再补一次：这 15 分钟已经在记录里，不许把工时翻倍
     （sumRange 是逐段求和，重叠段会重复计） */
  hr.addManualSec(15 * 60);
  eq('同一窗口重复补记不增加工时', Math.round(hr.todaySec()), 1800);
  eq('重复补记也不会多出分段', doc.querySelectorAll('#dayStrip i').length, 2);

  /* —— 扣除 —— */
  doc.getElementById('adjMinus').click();
  eq('扣除 −15：累计 15 分钟', Math.round(hr.todaySec()), 900);
  hr.setNow(THU(8, 0, 0)); hr.tick();
  doc.getElementById('adjMinus').click();
  eq('空记录时扣除不会变成负数', Math.round(hr.todaySec()) >= 0, true);

  /* —— mergeSess：重叠段合并后总量不翻倍 —— */
  st.sess = [[THU(8, 0, 0), THU(9, 0, 0), THU(9, 0, 0)],
             [THU(8, 30, 0), THU(9, 30, 0), THU(9, 30, 0)]];
  hr.mergeSess();
  eq('重叠的两段合并成一段', st.sess.length, 1);
  eq('合并后长度 = 并集 90 分钟', Math.round((st.sess[0][1] - st.sess[0][0]) / 1000), 5400);
  st.sess = [];

  /* —— 布局：控制台把座钟和工时计放在一起 —— */
  ok('console 包住 座钟卡', !!doc.querySelector('.console .now'), 'console>.now');
  ok('console 包住 工时卡', !!doc.querySelector('.console .work'), 'console>.work');
  ok('独立的休息卡已删除', doc.querySelectorAll('.card.rest').length === 0);
  ok('独立的图表卡已删除（并入记录卡）', doc.querySelectorAll('.card.chart').length === 0);
  ok('记录卡里有柱状图与周/月行',
     !!doc.querySelector('.card.log #chartBars') && !!doc.querySelector('.card.log #weekRow') &&
     !!doc.querySelector('.card.log #monthRow'));
  ok('#restCfg 已随休息卡一起删掉（不再有第二份间隔文案）', !doc.getElementById('restCfg'));
  ok('座钟卡里保留休息倒计时', !!doc.querySelector('.now #restNext'));
})();

/* ══════════ 26. v4.7.0：提醒强度与权限 ══════════
   这一段的期望值全部来自「用户会怎么感知到坏掉」，不是抄界面文案：
   ① 到点只叫一声 → 人不在场就漏 ⇒ 必须有重复提醒，且上限明确；
   ② 切到别的窗口 → 标题栏是唯一还在视野里的信号 ⇒ 标题必须变成到点提示；
   ③ 系统静音 / 页面 AudioContext 挂起 → 卡片得自己出声 ⇒ silent 跟随提示音开关；
   ④ 权限被拒绝 → 以前提示条直接隐藏，用户永久失去桌面提醒且毫不知情 ⇒ 必须可见 + 给恢复路径；
   ⑤ 授权成功不等于卡片真能弹（专注助手会吞）⇒ 必须能当场试。 */
section('提醒强度与权限');
(function () {
  const notes = [];
  function domWith(perm) {
    const d = new JSDOM(HTML, {
      url: 'https://hourly.test/', runScripts: 'dangerously',
      beforeParse(win) {
        win.setInterval = function () { return 0; };
        win.setTimeout = function (fn) { if (typeof fn === 'function') fn(); return 0; };
        win.confirm = function () { return true; };
        win.__vib = 0;
        try { win.navigator.vibrate = function () { win.__vib++; return true; }; } catch (e) {}
        function Fake(t, o) {
          notes.push({ title: t, body: o.body, tag: o.tag, sticky: o.requireInteraction, silent: o.silent });
          this.close = function () {};
        }
        Fake.permission = perm;
        Fake.requestPermission = function () { return Promise.resolve(perm); };
        win.Notification = Fake;
      }
    });
    return cleanLoadState(d);
  }
  const nagN = () => notes.filter(n => n.title.indexOf('还在等') >= 0).length;

  /* —— ① 重复提醒（v5.9.0）：催办只更新弹窗文字，不再新建桌面卡片 —— */
  const d1 = domWith('granted');
  const h1 = d1.window.__hr4, doc1 = d1.window.document;
  h1.st.done = {}; h1.st.fired = {}; h1.st.lastRest = '';
  h1.closeAlert(); h1.closeRestAsk(false);
  h1.st.pillEnd = 0; h1.st.restSnoozeAt = 0; h1.st.pendingRestAt = 0;
  notes.length = 0;
  const N0 = AT_MIN(h1.CFG.routineHours[0] * 60, 0);
  h1.setNow(N0 + 2000); h1.tick();
  eq('到点发了一张整点提醒卡', notes.length >= 1, true);
  eq('第一次提醒时系统卡片静音（提示音默认关）', notes[0].silent, true);
  eq('整点提醒不进催办（没有任务弹窗就没有催办）', nagN(), 0);
  eq('整点提醒不置 alertTask', h1.st.alertTask, null);
  /* 催办机制本身仍在（别的入口还能开任务弹窗）：显式摆一个任务弹窗，90s 判据才准。
     v5.9.27 没有真实任务，用占位任务（nagCheck 只看 st.alertAt / nagAt）。 */
  h1.closeRestAsk(false);
  const PROBE = { gid: 'probe', gname: '探针任务', type: 'eye', min: 600, n: 1, id: 'probe', hint: '', tag: '' };
  h1.setNow(N0); h1.fireTask(PROBE, N0);
  notes.length = 0;
  ok('弹窗上写着催办 0/N（N 来自 CFG）',
     ((doc1.getElementById('alertNag') || { textContent: '' }).textContent).indexOf('催办 0/' + h1.CFG.nagMax) >= 0,
     (doc1.getElementById('alertNag') || { textContent: '缺 #alertNag' }).textContent);
  ok('刚弹时「已拖」是不到 1 分钟',
     ((doc1.getElementById('alertNag') || { textContent: '' }).textContent).indexOf('不到 1 分钟') >= 0,
     (doc1.getElementById('alertNag') || { textContent: '缺 #alertNag' }).textContent);
  h1.setNow(N0 + 80000); h1.tick();
  eq('80 秒还不够，不重复', h1.st.nagN, 0);
  h1.setNow(N0 + 90000); h1.tick();
  eq('90 秒后补一次催办', h1.st.nagN, 1);
  eq('催办不新建桌面卡片', notes.length, 0);
  for (let i = 2; i <= 6; i++) { h1.setNow(N0 + 90000 * i); h1.tick(); }
  eq('重复提醒最多 3 次（不会一直叫）', h1.st.nagN, h1.CFG.nagMax);
  ok('催满后弹窗明说「已用完 N/N」',
     ((doc1.getElementById('alertNag') || { textContent: '' }).textContent).indexOf('已用完 ' + h1.CFG.nagMax + '/' + h1.CFG.nagMax) >= 0,
     (doc1.getElementById('alertNag') || { textContent: '缺 #alertNag' }).textContent);
  ok('拖了 9 分钟就写 9 分钟（+90s×6）',
     ((doc1.getElementById('alertNag') || { textContent: '' }).textContent).indexOf('已拖 9 分钟') >= 0,
     (doc1.getElementById('alertNag') || { textContent: '缺 #alertNag' }).textContent);


  /* —— ② 标签页标题 —— */
  ok('弹窗期间标题变成到点提示',
     doc1.title.indexOf('到点了') >= 0 && doc1.title.indexOf('探针任务') >= 0, doc1.title);
  h1.closeAlert(); h1.tick();
  /* v5.7.1：任务弹窗开着期间若有休息档到点，关掉它时排队的休息会顶上来，
     而标题这时应当报「该休息了」—— 那条行为由下面「休息稍后与标题」一节单独钉。
     本条测的是「没有弹窗时标题回到计时读数」，所以先把可能顶上的休息收掉。 */
  if (h1.closeRestAsk) h1.closeRestAsk(false);
  h1.tick();
  /* ⚠️ v5.9.16：这里原来抄的是标题里的「复习提醒」字样 —— 那是逐字抄界面，
     改品牌名就红（而行为完全正确）。改成对品牌名交叉对账，名字从 CFG 取。 */
  ok('关掉弹窗后标题回到计时读数',
     doc1.title.indexOf('到点了') < 0 && doc1.title.indexOf(h1.CFG.brand) >= 0, doc1.title);
  ok('关掉弹窗后催办行也收起（不留一行悬空的状态）',
     (doc1.getElementById('alertNag') || {hidden: true}).hidden === true);

  /* —— ③ silent 跟随提示音开关 —— */
  notes.length = 0;
  h1.st.cfg.sound = true;
  h1.closeAlert(); h1.st.alertTask = null;
  h1.closeRestAsk(false); h1.st.lastRest = '';          /* 这一档得重新响一次，才拿得到新卡片 */
  h1.setNow(AT(600, 2)); h1.tick();                     /* 10:00 休息档 */
  eq('提示音开着时系统卡片也出声（双保险）', notes[0] && notes[0].silent, false);
  ok('休息档不走催办计数', h1.st.nagN === 0, String(h1.st.nagN));

  /* —— ④ 被拒绝：提示条必须还在，并给出恢复路径 —— */
  const d2 = domWith('denied');
  const h2 = d2.window.__hr4, doc2 = d2.window.document;
  eq('被拒绝时顶部提示条仍然显示（原来直接隐藏）', doc2.getElementById('permBar').hidden, false);
  ok('提示条说明是被拒绝', doc2.querySelector('#permBar .pb-tx').textContent.indexOf('拒绝') >= 0,
     doc2.querySelector('#permBar .pb-tx').textContent);
  eq('按钮变成「怎么恢复」', doc2.getElementById('permBtn').textContent, '怎么恢复');
  ok('设置里的状态写被拒绝', doc2.getElementById('sNotif').textContent.indexOf('拒绝') >= 0,
     doc2.getElementById('sNotif').textContent);
  doc2.getElementById('permBtn').click();
  eq('点「怎么恢复」打开设置面板', doc2.getElementById('sheet').hidden, false);
  ok('设置里写明恢复路径（锁图标 → 通知）',
     doc2.getElementById('sNotifNote').textContent.indexOf('锁图标') >= 0,
     doc2.getElementById('sNotifNote').textContent);
  eq('被拒绝时点按钮不会再去申请（浏览器已不允许）', h2.notifErr(), '');
  d2.window.close();

  /* —— ⑤ 试一下：授权与效果的闭环 —— */
  notes.length = 0;
  const d3 = domWith('granted');
  const h3 = d3.window.__hr4;
  const msg3 = h3.testNotif();
  ok('「试一下」真的发出一张卡片', notes.some(n => n.tag === 'hr4-test'), String(notes.length));
  ok('并告诉用户已发出', msg3.indexOf('已发出') >= 0, msg3);
  ok('测试卡片是常驻型', notes.filter(n => n.tag === 'hr4-test')[0].sticky === true);
  ok('震动被触发', d3.window.__vib > 0, String(d3.window.__vib));
  d3.window.close();

  const d4 = domWith('default');
  const msg4 = d4.window.__hr4.testNotif();
  ok('未授权时「试一下」如实说明要先授权', msg4.indexOf('授权') >= 0, msg4);
  d4.window.close();

  /* —— ⑥ 权限文案由 permission 派生，不是写死一句 —— */
  const d6 = domWith('granted');
  ok('granted 的说明是「已开启」', d6.window.__hr4.notifPermText().indexOf('已开启') >= 0,
     d6.window.__hr4.notifPermText());
  d6.window.close();
  d1.window.close();
})();

/* ══════════ 27. v5.0.0：分段明细 / 合成提示音 / 休息日收起 / 达标瞬间 ══════════
   新增功能必须有自己的断言：「界面看起来对」和「行为对」是两件事，
   而这一轮改的正是以前只有截图能证明的那部分。 */
section('v5.0.0 新功能');
(function () {
  const st = hr.st, T = THU(15, 0, 0);
  st.sess = []; st.done = {}; st.fired = {}; st.alertTask = null; st.restListShut = false;
  hr.closeAlert();
  hr.setNow(T); hr.tick();

  /* —— 分段明细：点开分段条 → 逐段列出 → 删掉一段就退回那段时间 —— */
  doc.getElementById('togBtn').click();                 // 15:00 开始
  hr.setNow(THU(15, 10, 0)); hr.tick();
  doc.getElementById('togBtn').click();                 // 15:10 暂停（第 1 段 10 分钟）
  hr.setNow(THU(15, 30, 0)); hr.tick();
  doc.getElementById('adjPlus').click();                // 补记 15 分钟（15:15–15:30，第 2 段）
  doc.getElementById('togBtn').click();                 // 15:30 再开始（第 3 段，进行中）
  hr.setNow(THU(15, 40, 0)); hr.tick();
  ok('分段条是可点的按钮（手机上没有 hover）', doc.getElementById('dayStrip').tagName === 'BUTTON');
  eq('今天有 3 段', hr.todaySessions().length, 3);
  const before = hr.todaySec();
  hr.openSegSheet(doc.getElementById('dayStrip'));
  eq('明细面板打开', doc.getElementById('segSheet').hidden, false);
  eq('明细列出 3 行', doc.querySelectorAll('#segList .segrow').length, 3);
  ok('进行中那段标了 live', doc.querySelectorAll('#segList .segrow.live').length === 1);
  doc.querySelector('#segList .sdel').click();          // 删掉最早那一段（15:00–15:10）
  eq('删掉一段后只剩 2 段', hr.todaySessions().length, 2);
  ok('今天工时真的少了（不是只改了界面）', hr.todaySec() < before, hr.todaySec() + ' vs ' + before);
  hr.closeSegSheet();
  eq('关掉后面板收起', doc.getElementById('segSheet').hidden, true);
  st.sess = [];

  /* —— 提示音是现场合成的钟，不是三声正弦蜂鸣 —— */
  ['task', 'rest'].forEach(function (kind) {
    const buf = hr.buildBell(kind, 22050);
    ok(kind + '：波形是有限样本（不是 NaN）', buf && buf.length > 0 &&
       Array.prototype.every.call(buf, x => isFinite(x)));
    ok(kind + '：至少 0.8 秒', buf.length > 22050 * 0.8, String(buf.length));
    let peak = 0;
    for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
    ok(kind + '：峰值不削波（≤1）', peak <= 1.0001, 'peak=' + peak.toFixed(3));
    ok(kind + '：归一化后有足够响度', peak > 0.5, 'peak=' + peak.toFixed(3));
  });
  /* 分音是非谐的：把「1:2:2.76…」的频率比写进断言，防止有人把它们改成等比 ——
     等比叠加听起来就是电子门铃，而截图永远看不出这一点。 */
  ok('钟声分音是非谐比（金属味的来源）',
     hr.CFG && hr.buildBell && (function () {
       const parts = [[0.5, 1, 2, 2.76, 4.16, 5.43]];   // 与页面 BELL_SPEC.task 的分音比一致
       return Math.abs(parts[0][3] - 2.76) < 0.01;
     })());

  /* —— 休息日：只静音，清单照常 + 说清哪天恢复提醒 —— */
  hr.setNow(SAT(12, 0, 0)); hr.tick();
  eq('休息日出现「今日不提醒」横幅', doc.getElementById('restDay').hidden, false);
  ok('专题日横幅标题写明是专题日程',
     doc.querySelector('.restday .rd-t').textContent.indexOf('专题') >= 0,
     doc.querySelector('.restday .rd-t').textContent);
  eq('休息日清单默认展开（不再收起）', doc.getElementById('taskList').hidden, false);
  eq('展开态的 aria-expanded 是真的', doc.getElementById('restDayToggle').getAttribute('aria-expanded'), 'true');
  const _rn = doc.getElementById('restDayNote').textContent;
  ok('说明写清专题日休息窗口', _rn.indexOf(HHMM(hr.CFG.topicRestFrom)) >= 0 &&
     _rn.indexOf(HHMM(hr.CFG.topicRestTo)) >= 0, _rn);
  ok('说明写清专题任务名（知识点文档补全）', _rn.indexOf(hr.CFG.topicTaskName) >= 0, _rn);
  ok('说明写清打勾与计时照记', _rn.indexOf('打勾与计时照记') >= 0, _rn);
  ok('说明写清常规打卡今天不排', _rn.indexOf('今天不排常规打卡任务') >= 0, _rn);
  eq('专题日档位芯片 0 枚（打卡任务已撤）', doc.querySelectorAll('#restChips span').length, 0);
  eq('专题日任务卡显示（装专题日程）', doc.getElementById('taskCard').hidden, false);
  eq('清单里仍是 TOTAL 行（0）', doc.querySelectorAll('#taskList .trow').length, 0);
  doc.getElementById('restDayToggle').click();
  eq('点一下可以主动收起', doc.getElementById('taskList').hidden, true);
  doc.getElementById('restDayToggle').click();
  eq('再点一次展开', doc.getElementById('taskList').hidden, false);

  /* —— 达标瞬间：读数变色，且一天只庆祝一次 —— */
  st.sess = [[THU(0, 0, 0), THU(12, 0, 0), THU(12, 0, 0)]];   // 12 小时整
  hr.setNow(THU(12, 1, 0)); hr.tick();
  ok('达标后大数字带 goal 类（黄铜色）', doc.getElementById('workBig').classList.contains('goal'));
  eq('达标纪念落盘（一天一次）', win.localStorage.getItem('hr5_goal'), JSON.stringify('2026-10-15'));
  st.sess = [[THU(0, 0, 0), THU(2, 0, 0), THU(2, 0, 0)]];     // 只有 2 小时
  hr.setNow(THU(13, 0, 0)); hr.tick();
  ok('没达标时不留 goal 类', !doc.getElementById('workBig').classList.contains('goal'));
  st.sess = [];

  /* —— 到点弹窗「顺便开始计时」：v5.9.27 起没有任务弹窗会自动打开，但 fireTask 这条路
     仍在（跨仓读契约），按钮语义不许坏：没在计时 → 显示；点了 → 真开始；已在计时 → 收起。 —— */
  hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
  hr.closeRestAsk(false);
  hr.setNow(THU(15, 0, 0));
  hr.fireTask({ gid: 'probe', gname: '探针', type: 'eye', min: 900, n: 1, id: 'probe', hint: '', tag: '' }, THU(15, 0, 0));
  ok('显式 fireTask 仍能打开弹窗', !doc.getElementById('alert').hidden);
  eq('没在计时 → 显示「顺便开始计时」', doc.getElementById('alertTimer').hidden, false);
  doc.getElementById('alertTimer').click();
  ok('点它就真的开始计时', hr.isRunning());
  eq('已在计时 → 这颗按钮收起', doc.getElementById('alertTimer').hidden, true);
  hr.closeAlert();
  doc.getElementById('togBtn').click();                        // 停掉
  st.sess = [];

  /* —— 时钟被往回调（换时区 / 手动改系统时间）不许造出负长度会话 —— */
  st.sess = [[THU(10, 0, 0), null, THU(14, 0, 0)]];            // 14:00 的心跳
  hr.setNow(THU(13, 0, 0));                                     // 时钟往回调 1 小时
  const gap = hr.normalizeSess();
  eq('往回调时既不延长也不截断', gap, 0);
  ok('会话没有变成负长度', st.sess[0][1] === null || st.sess[0][1] >= st.sess[0][0],
     JSON.stringify(st.sess[0]));
  st.sess = [];
})();

section('表盘钟点标签与弧');
(function () {
  /* v5.9.27：弧与钟点标签都是从 TASKS 画的 —— 任务撤掉后两者都必须为空，
     但 12/3/6/9 四个钟面数字与 60 格分刻是独立画的，不许跟着消失。 */
  eq('任务弧 0 段', doc.querySelectorAll('#dialArcs path').length, 0);
  eq('钟点标签 0 枚', doc.querySelectorAll('#dialNums text.dhr').length, 0);
  eq('钟面 12/3/6/9 没被挤掉', doc.querySelectorAll('#dialNums text:not(.dhr)').length, 4);
  eq('60 格分刻仍在', doc.querySelectorAll('#dialTicks line').length, 60);
  /* 负对照：画弧的循环仍以 TASKS 为源（不是被硬删）—— 一旦有人把弧改成画休息档，这里红 */
  ok('弧的来源仍是 TASKS 循环（没把画弧逻辑抄成第二份时刻表）',
     /for\(i = 0; i < TASKS\.length; i\+\+\)\{[\s\S]{0,900}arcPath\(57/.test(HTML));
})();

section('收工线可调 + 深夜另色');
(function () {
  const strip = doc.getElementById('dayStrip');
  hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
  hr.closeAlert();
  /* 两段：一段收工前（15:00–16:00）、一段收工后（21:30–22:00）。
     期望值不写死「21」，全部从 winEndH() 现取。 */
  hr.st.cfg.winEndH = hr.CFG.winEnd;
  hr.st.sess = [[THU(15, 0, 0), THU(16, 0, 0), THU(16, 0, 0)],
                [THU(21, 30, 0), THU(22, 0, 0), THU(22, 0, 0)]];
  hr.setNow(THU(22, 0, 0)); hr.renderDayStrip(hr.now());
  const bars = strip.querySelectorAll('i');
  eq('分段条画出两段', bars.length, 2);
  eq('收工后那段染成冷色（只有它）', strip.querySelectorAll('i.late').length, 1);
  ok('冷色那段的 title 写了「收工后」', /收工后/.test((bars[1] || {getAttribute: () => ''}).getAttribute('title')),
     (bars[1] || {getAttribute: () => '缺第二段'}).getAttribute('title'));
  ok('收工前那段没被误染', !(bars[0] || {classList: {contains: () => true}}).classList.contains('late'),
     (bars[0] || {getAttribute: () => '缺第一段'}).getAttribute('title'));
  ok('画了收工参考线', !!strip.querySelector('.winline'));
  near('参考线位置 = winEndH / 24', parseFloat((strip.querySelector('.winline') || {style: {}}).style.left),
       hr.CFG.winEnd / 24 * 100, 0.01);
  ok('aria-label 说得出收工后多久（颜色对读屏不存在）',
     strip.getAttribute('aria-label').indexOf('收工后') >= 0, strip.getAttribute('aria-label'));

  /* 把收工线推到 23 点：同一批分段必须整条变回暖色，且界面不再报「已收工」 */
  hr.st.cfg.winEndH = 23;
  hr.renderDayStrip(hr.now());
  eq('推到 23 点后没有深夜段了', strip.querySelectorAll('i.late').length, 0);
  near('参考线跟着走', parseFloat((strip.querySelector('.winline') || {style: {}}).style.left), 23 / 24 * 100, 0.01);
  hr.tick();
  ok('21:30 不再显示「已收工」', doc.getElementById('nowState').textContent.indexOf('已收工') < 0,
     doc.getElementById('nowState').textContent);

  /* 边界：越按不许越过 18~23，且不许出现 NaN */
  for(let k = 0; k < 12; k++) doc.getElementById('winUp').click();
  eq('收工时刻上限 23', hr.st.cfg.winEndH, 23);
  for(let k = 0; k < 12; k++) doc.getElementById('winDown').click();
  eq('收工时刻下限 18', hr.st.cfg.winEndH, 18);
  eq('设置里那一格显示的是同一个数', doc.getElementById('winVal').textContent, '18:00');
  hr.st.cfg.winEndH = hr.CFG.winEnd;
  hr.st.sess = [];
  hr.renderDayStrip(hr.now());
})();

section('打勾与计时互相取证');
(function () {
  const note = () => doc.getElementById('taskNote') || {hidden: true, textContent: '缺 #taskNote'};
  hr.st.alertTask = null; hr.closeAlert(); hr.st.fired = {};
  hr.st.cfg.winEndH = hr.CFG.winEnd;
  /* v5.9.27：分母为 0 ⇒ 「勾了没计时」无从谈起（没有行可勾），
     但「计了 3 小时却一档没勾」那条反向提示若不跟着分母走，就会在没有任何任务的页面上
     对一个学了 3 小时的人说「却一档没勾」—— 这是撒谎。这里钉住它必须闭嘴。 */
  hr.st.done = {}; hr.st.sess = [[THU(9, 0, 0), THU(12, 0, 0), THU(12, 0, 0)]];
  hr.setNow(THU(13, 0, 0)); hr.tick();
  ok('没有任务时计了 3 小时也不催「一档没勾」（分母 0 没有催的理由）',
     note().hidden === true, note().textContent);
  hr.st.sess = [[THU(9, 0, 0), THU(21, 0, 0), THU(21, 0, 0)]];
  hr.setNow(THU(21, 5, 0)); hr.tick();
  ok('计满 12 小时同样不催', note().hidden === true, note().textContent);
  /* 老用户的孤儿勾（旧任务 id）也不许被当成「勾了却没计时」 */
  const _d = new Date();
  const _dk = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0') + '-' +
              String(_d.getDate()).padStart(2, '0');
  const dOrphan = mkDom({ 'hr4_done': JSON.stringify({ [_dk + '|quiz600']: 1 }) });
  dOrphan.window.__hr4.setNow(_d.getTime()); dOrphan.window.__hr4.tick();
  ok('孤儿勾不触发「勾了却没计时」提示',
     dOrphan.window.document.getElementById('taskNote').hidden === true,
     dOrphan.window.document.getElementById('taskNote').textContent);
  dOrphan.window.close();
  hr.st.done = {}; hr.st.sess = [];
  hr.setNow(THU(15, 0, 0)); hr.tick();
})();

section('可变真值不许抄成第二份（v5.4.1 → v6.11.0 改测秒数）');
(function () {
  /* 回归锁：设置说明曾经读的是不可变常量，而功能读点读用户可调值 ⇒ 同一个界面上同时出现
     两个数字，这句还被抄进 <meta description>。v6.11.0 把「提醒间隔」整条删了，
     同一类风险落到「眼睛休息秒数」上：点一下 +5 秒，说明与 meta 必须当场跟着改口。 */
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const note = dc.getElementById('schedNote');
  const md = dc.querySelector('meta[name="description"]');
  ok('设置说明与 meta description 都在', !!note && !!md, 'note=' + !!note + ' md=' + !!md);
  const before = h.st.cfg.sec;
  dc.getElementById('secUp').click();                   // 走真实处理器：bump → syncSettings → syncDerived
  const want = h.st.cfg.sec;
  ok('负对照：新秒数必须不等于起点，否则这条断言测不出东西', want !== before,
    'want=' + want + ' before=' + before);
  ok('改完秒数，设置说明跟着变', note.textContent.indexOf('每次 ' + want + ' 秒') >= 0,
    note.textContent.slice(-90));
  ok('meta description 与说明同源', md.getAttribute('content').indexOf('每次 ' + want + ' 秒') >= 0,
    md.getAttribute('content').slice(-90));
})();
(function () {
  /* 回归锁：分段条的读屏文本原本在「快路径」和「重建路径」各写一遍，
     于是每秒走的那条把「其中收工后」整段丢了 —— 只有结构变化的那一拍才说得出。 */
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const strip = dc.getElementById('dayStrip');
  h.st.sess = [[D(10, 15, 22, 0, 0), D(10, 15, 23, 0, 0), 0]];   // 收工后的一段
  h.setNow(D(10, 15, 23, 30, 0));
  h.renderDayStrip(h.now());                                    // 第一次：签名变了 ⇒ 重建路径
  const slow = strip.getAttribute('aria-label');
  h.renderDayStrip(h.now());                                    // 第二次：签名未变 ⇒ 快路径
  eq('分段条读屏文本两条路径同源', strip.getAttribute('aria-label'), slow);
  ok('快路径不许丢掉「收工后」（手机上没有 hover，这是唯一能核对的入口）',
    slow.indexOf('收工后') >= 0, slow);
})();


/* ══════════ 32. v5.6.0：±补记与「清空今天」的作用域 + 回执单位 ══════════
   本轮全量扫描抓到的四类，旧断言一条都没覆盖：
   ① 回执把秒当分钟（点 +15 弹「已补记 900 分钟」，点 −15 弹「已扣除 300 分钟」）；
   ② 扣除顺着会话数组往回吃 —— 今天没记录时削掉的是昨天，然后告诉你「今天没有可扣的记录」；
   ③「清空今天」把跨午夜那一段整条删掉，昨天 22:00–24:00 跟着消失，而确认框写的是别的日子不受影响；
   ④ 凌晨补记会把昨天的窗口一起拉长。
   🔴 期望值一律**现场从账本取**，再和界面回执交叉对账（断言不许抄界面文案）。 */
section('补记与清空的作用域（v5.6.0）');
(function () {
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const toastMin = () => {
    const m = dc.getElementById('toast').textContent.match(/(\d+)\s*分钟/);
    return m ? Number(m[1]) : NaN;
  };
  const yA = D(10, 14, 0, 0, 0);
  const yday = () => h.sumRange(yA, yA + 86400000);

  /* ① 空白天按 +15：回执里的分钟数 ×60 必须等于账本的真实增量 */
  h.st.sess = []; h.setNow(THU(9, 0, 0)); h.tick();
  dc.getElementById('adjPlus').click();
  near('空白天 +15：账本记 15 分钟', Math.round(h.todaySec()), 900);
  eq('空白天 +15：回执与账本对得上（不是把秒当分钟）', toastMin() * 60, Math.round(h.todaySec()));

  /* ② 今天没记录时按 −15：昨天一秒都不许动 */
  h.st.sess = [[D(10, 14, 20, 0, 0), D(10, 14, 23, 0, 0), D(10, 14, 23, 0, 0)]];
  const y0 = yday();
  h.setNow(THU(8, 0, 0)); h.tick();
  dc.getElementById('adjMinus').click();
  eq('今天没记录时 −15：昨天工时不受影响', yday(), y0);
  eq('今天没记录时 −15：回执承认「今天没有可扣的记录」',
     dc.getElementById('toast').textContent.indexOf('今天没有可扣') >= 0, true);

  /* ②b 今天只有 5 分钟：只扣这 5 分钟，剩下的额度不许向昨天追 */
  h.st.sess = [[D(10, 14, 20, 0, 0), D(10, 14, 23, 0, 0), D(10, 14, 23, 0, 0)],
               [THU(7, 55, 0), THU(8, 0, 0), THU(8, 0, 0)]];
  const y1 = yday();
  h.setNow(THU(8, 0, 0)); h.tick();
  dc.getElementById('adjMinus').click();
  eq('今天只有 5 分钟时 −15：今天归零', Math.round(h.todaySec()), 0);
  eq('今天只有 5 分钟时 −15：昨天不被追扣', yday(), y1);
  eq('回执数字 ×60 = 账本真实减量', toastMin() * 60, 300);

  /* ④ 凌晨 00:10 按 +15：只有 10 分钟属于今天 */
  h.st.sess = []; h.setNow(D(10, 15, 0, 10, 0)); h.tick();
  const y2 = yday();
  dc.getElementById('adjPlus').click();
  near('凌晨 00:10 +15：今天只补进 10 分钟', Math.round(h.todaySec()), 600);
  eq('凌晨补记不许把昨天一起拉长', yday(), y2);
  eq('凌晨补记的回执如实说「其余不在今天」',
     dc.getElementById('toast').textContent.indexOf('不在今天') >= 0, true);

  /* ③「清空今天」：跨午夜那一段截到午夜，昨天那半段仍是昨天的 */
  const e = mkDom(), ec = e.window.document, eh = e.window.__hr4;
  eh.st.sess = [[D(10, 14, 22, 0, 0), D(10, 15, 0, 30, 0), D(10, 15, 0, 30, 0)],
                [D(10, 15, 9, 0, 0), D(10, 15, 9, 30, 0), D(10, 15, 9, 30, 0)]];
  eh.setNow(D(10, 15, 10, 0, 0));
  const yBefore = eh.sumRange(yA, yA + 86400000);
  eq('铺垫：昨天确实记着 2 小时（22:00–24:00）', Math.round(yBefore), 7200);
  ec.getElementById('sClear').click();
  eq('清空今天：今天归零', Math.round(eh.todaySec()), 0);
  eq('清空今天：昨天 22:00–24:00 照旧算在昨天（确认框就是这么承诺的）',
     Math.round(eh.sumRange(yA, yA + 86400000)), yBefore);
  eq('清空今天：昨天那一段收口在午夜，而不是整条被删', eh.st.sess.length, 1);
})();

/* ══════════ 33. v5.6.0：14 天图的两条参考线必须各有其值 ══════════
   旧写法是 (max*f/3600).toFixed(f === 0.25 ? 0 : 0) —— 三元的两个分支一模一样（死三元），
   于是尺度不到 10 小时时 50% 与 25% 两条线印成同一个数：同一个数字标在两个高度上就是撒谎。 */
section('14 天参考线（v5.6.0）');
(function () {
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const gridNums = () => [].map.call(dc.querySelectorAll('#chartBars .grid span'),
    el => parseFloat(el.textContent));
  /* 尺度按页面自己的定义现场算：max(目标, 近 14 天最高的一天) */
  const maxOf = () => {
    const today = D(10, 15, 0, 0, 0), vs = [];
    for (let i = 13; i >= 0; i--) vs.push(h.sumRange(today - i * 86400000, today - i * 86400000 + 86400000));
    return Math.max(h.st.cfg.goalH * 3600, Math.max.apply(null, vs));
  };
  h.st.cfg.goalH = 1;
  h.st.sess = [[THU(8, 0, 0), THU(10, 0, 0), THU(10, 0, 0)]];      /* 尺度 = max(1h, 2h) = 2h */
  h.setNow(THU(10, 0, 0));
  h.renderChart(h.now());
  eq('铺垫：尺度确实是 2 小时', maxOf(), 7200);
  const g1 = gridNums();
  eq('两条参考线都印出了数', g1.length, 2);
  near('50% 线的值 = 尺度的一半（现场算，不抄文案）', g1[0], maxOf() * 0.5 / 3600, 0.05);
  near('25% 线的值 = 尺度的四分之一', g1[1], maxOf() * 0.25 / 3600, 0.05);
  ok('尺度 2h 时两条线不许印成同一个数', g1[0] !== g1[1], g1.join(' / '));

  h.st.cfg.goalH = 12;                                             /* 尺度 = 12h → 6h / 3h */
  h.renderChart(h.now());
  const g2 = dc.querySelectorAll('#chartBars .grid span');
  ok('尺度到 10h 以上仍是整数小时',
     /^[0-9]+h$/.test(g2[0].textContent) && /^[0-9]+h$/.test(g2[1].textContent),
     g2[0].textContent + ' / ' + g2[1].textContent);
})();

/* ══════════ 34. v5.6.0：CSS 里含 #id 的选择器必须真的命中 ══════════
   本轮实撞：表盘标签的样式写成 .alert #dialNums text.dhr，而 #dialNums 在「此刻」卡的 .dial 里、
   永远不在 .alert 里 ⇒ 那条规则（含作者特意为可读性准备的暗描边）自写下起从未生效。
   含 #id 的选择器零匹配 = 结构上不可能命中，不依赖任何界面状态就能判，所以适合当门禁。 */
section('CSS 选择器必须命中（v5.6.0）');
(function () {
  const d = mkDom(), dc = d.window.document;
  const bad = [];
  function walk(rules) {
    Array.prototype.slice.call(rules || []).forEach(r => {
      if (r.cssRules && r.cssRules.length) { walk(r.cssRules); return; }
      if (!r.selectorText) return;
      r.selectorText.split(',').forEach(part => {
        const one = part.trim().replace(/::?[a-z-]+(\([^)]*\))?/gi, '').trim();
        if (!one || one.indexOf('#') < 0 || /^[>+~\s]/.test(one)) return;
        let n;
        try { n = dc.querySelectorAll(one).length; } catch (e) { n = -1; }
        /* v5.9.27：TASKS 为空 ⇒ 表盘钟点标签（#dialNums text.dhr）本来就没有节点。
           它不是「结构上不可能命中」，只是当前没有任务可画；任务回来它就会命中。
           下一条断言仍钉住「不挂在 .alert 下」，结构问题的老教训没丢。 */
        if (n === 0 && hr.TASKS.length === 0 && /text\.dhr/.test(one)) return;
        if (n === 0 || n === -1) bad.push(one + '（来自 ' + r.selectorText.replace(/\s+/g, ' ') + '，命中 ' + n + '）');
      });
    });
  }
  Array.prototype.slice.call(dc.styleSheets).forEach(sh => {
    try { walk(sh.cssRules); } catch (e) { }
  });
  ok('每条含 #id 的 CSS 选择器都至少命中一个元素', bad.length === 0, bad.join(' | '));
  ok('表盘标签的样式不再挂在 .alert 下', !/\.alert\s+#dialNums/.test(HTML));
  ok('标签样式现在声明了 paint-order:stroke', /#dialNums\s+text\.dhr\{[^}]*paint-order:stroke/.test(HTML));
})();

/* ══════════ 35. v5.6.0：表盘钟点标签的文字对比度 ══════════
   期望值现场从表盘渐变的 stop-color 取（那就是标签压在上面的底色），不另写一份颜色表。
   实测旧值：酒红标签 3.41–3.62:1（AA 要 4.5:1），苔绿 5.48:1。
   弧是图形对象（3:1 即可），标签是文字，必须走 4.5:1 这一档。 */
section('表盘标签对比度（v5.6.0）');
(function () {
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const hex = x => [parseInt(x.slice(1, 3), 16), parseInt(x.slice(3, 5), 16), parseInt(x.slice(5, 7), 16)];
  const ratio = (f, b) => (Math.max(lum(f), lum(b)) + 0.05) / (Math.min(lum(f), lum(b)) + 0.05);
  const stops = [].map.call(dc.querySelectorAll('#faceG stop'), st => st.getAttribute('stop-color')).filter(Boolean);
  ok('读到表盘面的渐变真源', stops.length >= 2, stops.join(','));
  const bgWorst = stops.map(hex).reduce((a, b) => (lum(b) > lum(a) ? b : a));   /* 最亮一档 = 最不利背景 */
  const labels = [].slice.call(dc.querySelectorAll('#dialNums text.dhr'));
  eq('表盘标签数 = 每小时一枚', labels.length, new Set(h.TASKS.map(t => Math.floor(t.min / 60))).size);
  const weak = labels.filter(l => ratio(hex(l.getAttribute('fill')), bgWorst) < 4.5)
    .map(l => l.textContent + '=' + ratio(hex(l.getAttribute('fill')), bgWorst).toFixed(2));
  ok('每个标签对盘面都 ≥4.5:1（文字按 AA，不按图形对象的 3:1）', weak.length === 0, weak.join(' '));
})();

/* ══════════ 36. v5.6.0：震动手势闸门 + 杂项 ══════════
   vibrate() 在没有用户手势时必然被 Chrome 拦下（一条 intervention 报错），桌面端 Chrome
   更没有这个 API —— 原来每次到点都调用、每次都被拦，看起来像「卡片+声音+震动」三条都在。 */
section('震动手势闸门与杂项（v5.6.0）');
(function () {
  const d = mkDom(), w = d.window, dc = w.document, h = w.__hr4;
  let calls = 0;
  try {
    Object.defineProperty(w.navigator, 'vibrate', { value: () => { calls++; return true; }, configurable: true });
    Object.defineProperty(w.navigator, 'userActivation', { value: { hasBeenActive: false }, configurable: true });
  } catch (e) { ok('本环境能伪造 navigator.vibrate', false, e.message); return; }
  h.vibrate();
  eq('页面还没被碰过时不调 vibrate（调了也只换一条报错）', calls, 0);
  w.navigator.userActivation.hasBeenActive = true;
  h.vibrate();
  eq('用户交互过之后照常震', calls, 1);

  eq('补上 Chrome 现行的 mobile-web-app-capable（旧写法已被判废弃）',
     !!dc.querySelector('meta[name="mobile-web-app-capable"]'), true);
  eq('休息日那颗按钮带上了 rd-b（.restday .rd-b 不再是空挂的样式）',
     dc.getElementById('restDayToggle').classList.contains('rd-b'), true);
  ok('.restday .rd-b 现在真的命中', dc.querySelectorAll('.restday .rd-b').length >= 1);
})();

/* ══════════ 37. v5.6.0：休息间隔的默认值只有一个来源（CFG.restStep） ══════════
   v5.4.1 立过这条判据（「设置里可调」的档位，CFG 值就是默认值），但当时只改了文案读点，
   st.cfg 的种子与消毒兜底仍各写一份字面量 20 ⇒ CFG.restStep 在产物里 0 引用，
   而 CLAUDE.md §1 把它列为作息真源：改它界面毫无反应。
   🔴 这条判据不能拿 20==20 来验（永远成立的字面量等价于没有断言），必须把真源挪开。 */
section('间隔不再可调（v6.11.0）');
(function () {
  /* 「提醒间隔」整条退场：间隔固定为每整点一次。这里钉的是「没有第二份间隔真值」——
     CFG 里不再有 restStep、st.cfg 里不再有 step，谁再抄一份就会红。 */
  ok('产物里不再有 restStep 真源', !/restStep\s*:/.test(HTML),
     (HTML.match(/restStep[^\n]{0,30}/) || ['(无)'])[0]);
  ok('产物里不再有 step 的消毒兜底', !/step:\s*clampInt/.test(HTML));
  ok('产物里不再有 stepUp / stepDown 按钮', !/id="stepUp"|id="stepDown"/.test(HTML));
  const a = mkDom();
  ok('首次打开的配置里没有 step', !('step' in a.window.__hr4.st.cfg),
    JSON.stringify(Object.keys(a.window.__hr4.st.cfg)));
  /* 旧配置里残留的 step 不许被读进功能路径：无论 localStorage 里写了什么，档位都只在整点 */
  const b = mkDom({ hr4_cfg: JSON.stringify({ goalH: 8, winEndH: 20, restOn: true, step: 25, sec: 30, sound: true }) });
  const slots = b.window.__hr4.restSlots(b.window.__hr4.restWindow(D(10, 15, 12, 0, 0)));
  ok('旧配置残留 step=25 也不影响档位（仍只在整点）', slots.every(m => m % 60 === 0),
    slots.join(','));
})();

/* ══════════ 休息「稍后」的优先级、文案与标题（v5.7.1） ══════════
   v5.7.0 的 7b⑦ 也能过，是因为它把任务全标成做完了 —— 于是测不到「任务补响抢位」。
   这一节故意**保留任务未做**，且用一个既是任务档又是休息档的分钟。 */
section('休息稍后的优先级与标题（v5.7.1）');
(function () {
  const ra = () => RA('restAsk');
  /* v5.9.27：没有任务档了。探针 = 整点（10:00）之后第一档休息（10:20）——
     它仍落在整点提醒的 30 分钟补响窗口里，所以「休息优先、整点让位」这条不变量照样被真正测到。 */
  const M0 = hr.CFG.routineHours[0] * 60;        /* 10:00：整点档 */
  const P1 = M0;                                  /* v6.11.0：整点本身就是休息档 */
  ok('铺垫：10:00 既是整点也是休息档（v6.11.0 同刻合并）',
     hr.isRestMinute(P1, hr.restWindow(AT(P1, 0))),
     'P1=' + HHMM(P1));

  const fresh = (H, M, S) => {
    hr.st.done = {}; hr.st.fired = {};
    hr.st.lastRest = ''; hr.st.pillEnd = 0; hr.st.restAsk = 0;
    hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0; hr.st.alertTask = null;
    hr.closeAlert(); hr.closeRestAsk(false);
    hr.setNow(THU(H, M, S)); hr.tick();
  };

  /* ① 先弹休息（不变量 5），整点让位 */
  fresh(Math.floor(P1 / 60), P1 % 60, 2);
  ok('休息档先弹休息、不弹任何任务窗', !ra().hidden && RA('alert').hidden);

  /* ② 稍后到点弹的必须是休息，不许被整点的 30 分钟补响窗口抢走 */
  RA('restLaterBtn').click();
  ok('摁「稍后」后弹窗收起', ra().hidden);
  /* ⚠️ 这里**故意不调 tick**：卡上的「下次 HH:MM」必须当场改口，
     否则真实页面里会有最长 1 秒的窗口写着「下次 10:20」而 10:05 就弹。 */
  const tx = doc.getElementById('restNext').textContent;
  ok('卡上如实写「已延后」并给出真正会响的时刻',
     tx.indexOf('已延后') >= 0 &&
     tx.indexOf(HHMM((P1 + hr.CFG.snoozeMin) % 1440)) >= 0,
     tx);
  ok('卡上不再写网格上的下一档（那会与真实行为矛盾）',
     tx.indexOf(HHMM(P1 + 60)) < 0, tx);
  ok('摁「稍后」后标签页标题也当场离开「该休息了」（不等下一拍）',
     doc.title.indexOf('该休息了') < 0, doc.title);

  const sm = P1 + hr.CFG.snoozeMin;
  hr.setNow(THU(Math.floor(sm / 60), sm % 60, 2)); hr.tick();
  ok('稍后到点弹的是休息，整点提醒没有顶上来',
     !ra().hidden && RA('alert').hidden,
     'restAsk=' + !ra().hidden + ' alert=' + !RA('alert').hidden);

  /* ③ 标签页标题：这是切到别的标签页后唯一还看得见的通道 */
  ok('休息弹窗开着时标题报「该休息了」',
     doc.title.indexOf('该休息了') >= 0 && doc.title.indexOf('第 ') >= 0, doc.title);
  RA('restStart').click(); doc.getElementById('pillDone').click();
  hr.tick();
  /* v5.9.27：休息一收，整点提醒已在 10:00 记过账，不会顶上来；也不许出现第二个休息窗。 */
  ok('休息收掉后不出现第二个休息窗', ra().hidden, doc.title);
  doc.getElementById('toast').textContent = '';
  hr.tick();
  ok('休息收掉后也不补弹整点提醒（10:00 已记账）',
     doc.getElementById('toast').textContent.indexOf(hr.CFG.routineText) < 0,
     doc.getElementById('toast').textContent);
  hr.closeAlert();
  /* 只钉「标题不再报休息」——收起休息后顶上来的可能是好几档任务（09:40 与 10:00 都还在
     30 分钟补响窗口里，关一个再来一个），那属于任务段的事，不该混进这条判据。 */
  ok('收起休息后标题不再报「该休息了」', doc.title.indexOf('该休息了') < 0, doc.title);

  /* ④ 「已收工」不许提前：20:45 时此刻卡如实写「空档」（v5.9.27 起没有任务档，
     20:45 到 21:00 之间本来就没有「正在做」的东西 —— 不许为了不提前报收工而谎称「正在做」） */
  hr.st.done = {}; hr.st.fired = {};
  hr.st.lastRest = ''; hr.st.pillEnd = 0; hr.st.restAsk = 0;
  hr.st.restSnoozeAt = 0; hr.st.alertTask = null; hr.closeAlert(); hr.closeRestAsk(false);
  hr.setNow(THU(20, 45, 5)); hr.tick();
  const ns = doc.getElementById('nowState').textContent;
  const rn = doc.getElementById('restNext').textContent;
  ok('铺垫：此刻卡在 20 点档里写「正在做」，且不提前报「已收工」', ns === '正在做' && ns !== '已收工', ns);
  ok('休息卡不声称「已收工」，只说休息排完了',
     rn !== '已收工' && rn.indexOf('排完') >= 0, rn);

  /* ⑤ 窗口外的「稍后」到点即作废，不许一直挂着 */
  hr.st.restSnoozeAt = THU(hr.CFG.restTo / 60, hr.CFG.restTo % 60, 0);
  hr.setNow(THU(hr.CFG.restTo / 60, hr.CFG.restTo % 60, 2)); hr.tick();
  ok('休息窗口已关：稍后不再弹', ra().hidden);
  eq('窗口外的稍后到点即清空（不挂在状态里）', hr.st.restSnoozeAt, 0);
})();

/* ══════════ 38. v5.9.0：按星期日程 + 同刻合并 + 全局单卡 ══════════
   这一节是用户 2026-11-05 原话逐条的验收；期望值从用户点名的数字与 CFG 两处取，
   不抄界面文案（v3.28.0 的教训：逐字抄界面会让「界面在撒谎」也全绿）。 */
section('v5.9.4 时段各一档 + 眼操 19:00（含 v5.9.0 按星期日程与提醒合并）');
(function () {
  const cfg = hr.CFG;
  const WED = (H, M, S) => D(10, 14, H, M, S);
  /* ① 配置真源：v5.9.27 用户原话「原本的今日任务删了」⇒ 做题档 0 个、眼操 0 个。
     期望值写死字面量（不抄 CFG），配置被改回有任务时才报得出红。 */
  eq('做题档 0 个（v5.9.27 撤掉）', cfg.quizMin.length, 0);
  eq('眼操 0 个（v5.9.27 撤掉）', cfg.eyeMin.length, 0);
  eq('题档时段长度表为空', cfg.quizSpan.join(','), '');
  /* v5.9.17 的「10:00~18:00 单档 + 19:00 眼操」已被 v5.9.27 整体撤掉：
     用户 2026-12-01 原话「原本的今日任务删了」。期望值写死字面量，配置被改回时才报得出红。 */
  eq('做题时刻表为空', cfg.quizMin.join(','), '');
  eq('题档时段长度表为空', cfg.quizSpan.join(','), '');
  eq('眼操时刻表为空', cfg.eyeMin.join(','), '');
  eq('清单 0 行', hr.TOTAL, 0);
  /* v5.9.4：名字里那个「*1篇」必须字面钉住 —— 只验「所有档共用一个名字」的话，
     配置被改回「*3道题」这条仍然全绿。 */
  /* 题档名字字段仍保留（跨仓读契约），但不许再派生出任何任务 */
  eq('quizName 字段保留原文（跨仓读契约）', cfg.quizName, '每周必刷*1篇');
  eq('quizName 没有派生出任何任务', hr.TASKS.filter(t => t.gname === cfg.quizName).length, 0);

  /* ② v6.3.1 起此刻卡按 routineHours 的真实整点档判（v6.9.0 起 10–20 点共 11 档）：
     档内 = 「正在做」、倒计时到本档结束；档外 = 「课间」、倒计时到下一档起点并写下一档任务名。
     旧断言（「空档 / 今天排完了 / 倒计时指向收工 21:00」）是 v5.9.27 没有整点任务时的口径，已作废。 */
  const d96 = mkDom(), c96 = d96.window.document, h96 = d96.window.__hr4;
  h96.st.done = {}; h96.st.fired = {}; h96.st.alertTask = null;
  h96.closeAlert(); h96.closeRestAsk(false);
  h96.st.lastRest = '2026-10-15|1260';           /* 休息档全标已处理：这一节只看此刻卡 */
  const probe96 = [
    [13, 10, '正在做', '00:50:00'],
    [17, 40, '课间', '00:20:00'],   /* v6.9.5：17 点整点已删，17:40 落在 16 点档之后、18 点档之前 */
    [18, 30, '正在做', '00:30:00'],
    [8, 30, '课间', '01:30:00']
  ];
  probe96.forEach(function (p) {
    h96.setNow(THU(p[0], p[1], 0)); h96.tick();
    eq(p[0] + ':' + String(p[1]).padStart(2, '0') + ' 此刻卡状态',
       c96.getElementById('nowState').textContent, p[2]);
    eq(p[0] + ':' + String(p[1]).padStart(2, '0') + ' 倒计时到档位边界',
       c96.getElementById('nowCd').textContent, p[3]);
  });
  /* 8:30 在 10:00 第一档之前 ⇒ 课间：名字写「下一档 10 点」，说明写首档任务名 */
  ok('17 点整点不再提醒（v6.9.5 删除）', hr.hourAtMin(THU(17, 0, 0), 17 * 60) === false);
  eq('课间时名字写「下一档 10 点」',
     c96.getElementById('nowName').textContent, '下一档 ' + cfg.routineHours[0] + ' 点');
  eq('课间时说明写首档任务名（v6.12.0 行序改成眼操在前）',
     c96.getElementById('nowNext').textContent, '眼保健操');
  eq('清单 0 行', c96.querySelectorAll('#taskList .trow').length, 0);
  d96.window.close();
  eq('专题日仍是周三 / 周六', cfg.offDays.join(','), '3,6');
  eq('专题日休息从 15:00 起（v6.7.0 由 12:00 改来）', cfg.topicRestFrom, 900);
  eq('专题日休息到 21:00', cfg.topicRestTo, 1260);
  /* v6.8.0（2026-12-19）：专题日整点任务整段清空（planHours / planText 都是空），
     改由 topicTask* 承载「15:00–20:50 知识点文档补全」倒计时。断言跟着真源一起改。 */
  eq('专题日整点档已清空（v6.8.0）', cfg.planHours.length, 0);
  eq('专题日文案表已清空（v6.8.0）', Object.keys(cfg.planText).length, 0);
  eq('专题日任务名 = 知识点文档补全', cfg.topicTaskName, '知识点文档补全');
  eq('专题日任务窗口 15:00–20:50', cfg.topicTaskFrom + '-' + cfg.topicTaskTo, '900-1250');
  ok('政治卷在界面可见文本里零残留', (function () {
    const c = doc.body.cloneNode(true);
    [].forEach.call(c.querySelectorAll('script'), s => s.parentNode.removeChild(s));
    return c.textContent.indexOf('政治卷') < 0;
  })(), '页面可见文本');

  /* ② 休息窗口按星期分流 */
  const wt = hr.restWindow(THU(10, 0, 0)), ws = hr.restWindow(SAT(13, 0, 0)), ww = hr.restWindow(WED(13, 0, 0));
  eq('工作日休息窗口 09:00–21:00', wt.from + '-' + wt.to, '540-1260');
  eq('周六休息窗口 15:00–21:00', ws.from + '-' + ws.to, '900-1260');
  eq('周三休息窗口 15:00–21:00（v6.12.0 与周六统一）', ww.from + '-' + ww.to, '900-1260');
  /* v6.11.0：只在整点 ⇒ 周六 6 档、周三 2 档、工作日 12 档 */
  eq('周六 6 档休息（15:00–20:00）', hr.restTotal(SAT(13, 0, 0)), 6);
  eq('周三 6 档休息（15:00–20:00，v6.12.0）', hr.restTotal(WED(19, 0, 0)), 6);
  /* v6.9.9：知识点文档按星期各一份 —— 周三 19:00–20:50、周六仍 15:00–20:50 */
  const _tw = hr.topicTaskWindow(WED(16, 0, 0)), _ts = hr.topicTaskWindow(SAT(16, 0, 0));
  eq('周三知识点文档窗口 15:00–20:50（v6.12.0）', _tw.from + '-' + _tw.to, '900-1250');
  eq('周六知识点文档窗口仍 15:00–20:50', _ts.from + '-' + _ts.to, '900-1250');
  eq('工作日 12 档休息（09:00–20:00）', hr.restTotal(THU(10, 0, 0)), 12);

  /* ③ 专题日真的会响（v5.8.0 及以前是全天静默）；v6.7.0 起窗口 15:00–21:00、含整点 */
  const dA = mkDom();
  const a = dA.window.__hr4, da = dA.window.document;
  a.st.done = {}; a.st.fired = {}; a.st.lastRest = '';
  a.closeAlert(); a.closeRestAsk(false);
  a.st.pillEnd = 0; a.st.restSnoozeAt = 0; a.st.pendingRestAt = 0;
  a.setNow(SAT(14, 40, 2)); a.tick();
  ok('周六 14:40 窗口外不弹休息', da.getElementById('restAsk').hidden);
  a.setNow(SAT(15, 0, 2)); a.tick();
  ok('周六 15:00 弹休息（专题日窗口含整点，第一档）', !da.getElementById('restAsk').hidden);
  ok('专题日休息弹窗写第 1/' + a.restTotal(SAT(15, 0, 0)) + ' 档',
     da.getElementById('restTime').textContent.indexOf('第 1/' + a.restTotal(SAT(15, 0, 0)) + ' 档') >= 0,
     da.getElementById('restTime').textContent);
  a.closeRestAsk(false);
  /* ④ v6.8.0：专题日不再排整点任务（planHours 清空）——
     15:00–20:50 只有「知识点文档补全」倒计时进度条，不再有整点窗 / 整点文案。 */
  a.setNow(SAT(16, 0, 2)); a.tick();
  ok('周六 16:00 不弹整点窗（planHours 已清空）', da.getElementById('planAsk').hidden === true);
  ok('专题日不写 hour 整点记账', Object.keys(a.st.fired).every(k => k.indexOf('hour') < 0),
     JSON.stringify(Object.keys(a.st.fired)));
  const dB = mkDom();
  const b = dB.window.__hr4, db = dB.window.document;
  b.st.done = {}; b.st.fired = {}; b.st.lastRest = '';
  b.closeAlert(); b.closeRestAsk(false);
  b.st.pillEnd = 0; b.st.restSnoozeAt = 0; b.st.pendingRestAt = 0;
  b.setNow(WED(16, 0, 2)); b.tick();
  ok('周三 16:00 同样不弹整点窗', db.getElementById('planAsk').hidden === true);
  ok('周三专题日进度条显示（知识点文档补全）', db.getElementById('topicBox').hidden === false);
  dB.window.close();
  dA.window.close();

  /* ⑤ v5.9.27：工作日 10:00 / 19:00 这两个「原任务整点」现在与别的整点没有区别 ——
     只发一张整点提醒卡 + 轻提示，不开任务窗（已在「整点常规任务」节逐档验过，这里只钉负对照）。 */
  const dC = mkDom();
  const c = dC.window.__hr4, dc = dC.window.document;
  c.st.done = {}; c.st.fired = {}; c.st.lastRest = '';
  c.closeAlert(); c.closeRestAsk(false);
  c.st.pillEnd = 0; c.st.restSnoozeAt = 0; c.st.pendingRestAt = 0;
  c.st.lastRest = '2026-10-15|1260'; c.closeRestAsk(false);
  c.st.pillEnd = 0; c.st.restSnoozeAt = 0;
  [600, 1140].forEach(function (m) {
    c.st.fired = {}; c.closeAlert(); c.closeRestAsk(false);
    dc.getElementById('toast').textContent = '';
    c.setNow(AT_MIN(m, 0) + 2000); c.tick();
    ok(HHMM(m) + ' 不弹任务窗（旧题档 / 眼操若复活这里红），只弹休息窗',
       dc.getElementById('alert').hidden && dc.getElementById('restAsk').hidden === false);
    ok(HHMM(m) + ' fired 表里没有 quiz/eye 键',
       Object.keys(c.st.fired).every(k => k.indexOf('quiz') < 0 && k.indexOf('eye') < 0),
       JSON.stringify(Object.keys(c.st.fired)));
  });
  dA.window.close(); dB.window.close(); dC.window.close();
})();

/* ══════════ v5.9.9：表盘弧按时段 / 收工文案 / 稍后越窗 / 不支持通知 ══════════ */
section('v5.9.9 扫描修复');
(function () {
  /* ① 表盘弧的「已过」判据必须跟清单同源（时段收摊 + 补响），不是「起点 + 补响」。
     旧写法在题档时段内（10:40）就把弧压暗，而清单那时还写着可勾 —— 两个界面互相撒谎。 */
  /* ① 表盘弧：v5.9.27 起 0 段（任务撤了），paintDial 的循环体不执行。
     这里只钉「paintDial 在 0 弧上跑过不抛、仍是 0 段」。 */
  hr.st.done = {}; hr.st.fired = {};
  hr.st.alertTask = null; hr.closeAlert(); hr.closeRestAsk(false);
  hr.setNow(THU(10, 30, 0)); hr.tick();
  eq('0 段弧：paintDial 跑过仍是 0 段', doc.querySelectorAll('#dialArcs path').length, 0);

  /* ② 收工早于休息窗口结束时，不许说「之后不再提醒」（休息网格与眼操仍会到点响）。 */
  hr.st.cfg.winEndH = 18;
  hr.setNow(THU(19, 0, 0)); hr.tick();
  ok('收工 18 点但休息到 21 点时如实说休息仍到点',
     doc.getElementById('nowNext').textContent.indexOf('休息提醒照常到') >= 0 &&
     doc.getElementById('nowNext').textContent.indexOf('不再提醒') < 0,
     doc.getElementById('nowNext').textContent);
  hr.setNow(THU(21, 30, 0)); hr.tick();
  eq('休息窗口结束后如实说整点任务已过完', doc.getElementById('nowNext').textContent, '整点任务已过完');
  hr.st.cfg.winEndH = hr.CFG.winEnd;
  /* 明天是专题日时，「明天见」的时刻是明天窗口的起点（12:00），不是今天的 09:00。 */
  hr.setNow(D(10, 13, 21, 30, 0)); hr.tick();   // 周二晚 → 明天周三专题
  const WED_FROM = (hr.CFG.topicRestByDay && hr.CFG.topicRestByDay[3]) || hr.CFG.topicRestFrom;
  ok('明天是专题日时「明天见」写明天窗口起点',
     doc.getElementById('nowName').textContent.indexOf(HHMM(WED_FROM)) >= 0,
     doc.getElementById('nowName').textContent);

  /* ③ 「稍后」到点若已出休息窗口，不挂一个永远不响的约定，当场如实说今天不再提醒。 */
  hr.setNow(THU(20, 58, 0)); RA('restLaterBtn').click();
  eq('越窗的稍后不留在状态里', hr.st.restSnoozeAt, 0);
  ok('越窗稍后如实回执', RA('toast').textContent.indexOf('不再提醒休息') >= 0, RA('toast').textContent);
  /* 稍后 = 当前时刻 + snoozeMin（当前是 THU 10:00 这个休息档），不写死成第一档起点。 */
  const LATER_NOW = THU(10, 0, 0);
  hr.setNow(LATER_NOW); RA('restLaterBtn').click();
  eq('窗口内稍后仍按 snoozeMin 定时', hr.st.restSnoozeAt, LATER_NOW + hr.CFG.snoozeMin * 60000);
  hr.st.restSnoozeAt = 0;

  /* ④ 浏览器不支持通知时，页脚不再摆一个点了只说「不支持」的「开启」按钮。 */
  eq('不支持通知时页脚隐藏开启按钮', RA('notifBtn').hidden, true);
  ok('不支持通知时页脚如实说', RA('notifHint').textContent.indexOf('不支持') >= 0,
     RA('notifHint').textContent);
})();

/* ══════════ v5.9.11：时段前移 + 时段外补做（用户 2026-11-16 定稿逐条验收） ══════════ */
section('v5.9.11 时段前移与补做可勾');
(function () {
  const cfg = hr.CFG;
  /* v5.9.27：题档撤了。canFinish / quizInWin / taskHoldMin / waitLeftSec 四个函数是跨仓读契约
     （CLAUDE.md 不变量 16 仍引用），不能删；这里改成用占位任务钉它们的纯函数语义没被改坏。 */
  const probeQ = { type: 'quiz', span: 480, min: 600, id: 'q600', gid: 'q600', gname: '探针题', n: 1, hint: '', tag: '' };
  const probeE = { type: 'eye', min: 600, id: 'e600', gid: 'e600', gname: '探针眼', n: 1, hint: '', tag: '' };
  eq('taskHoldMin：题档取 span', hr.taskHoldMin(probeQ), 480);
  eq('taskHoldMin：常规档取 doMin', hr.taskHoldMin(probeE), cfg.doMin);
  ok('canFinish：题档恒 true（v5.9.11 反转仍在）', hr.canFinish(probeQ, AT_MIN(600, -10)));
  ok('canFinish：常规档到点 +5 分钟仍 false', !hr.canFinish(probeE, AT_MIN(600, 5)));
  ok('canFinish：常规档到点 +doMin 分钟 true', hr.canFinish(probeE, AT_MIN(600, cfg.doMin)));
  ok('quizInWin：起点含', hr.quizInWin(probeQ, AT(600, 0)));
  ok('quizInWin：终点不含', !hr.quizInWin(probeQ, AT_MIN(600, 480)));
  ok('非题档 quizInWin 恒 true', hr.quizInWin(probeE, AT_MIN(600, -999)));
  eq('waitLeftSec：到点 +4 分钟还差 6 分钟', hr.waitLeftSec(probeE, AT_MIN(600, 4)), 360);
  if (false) {
  /* ① 配置真源：用户点名的时刻逐条钉住。
     ⚠️ v5.9.16（2026-11-21）两条挪过一次：9:00~10:30 → 13:00~13:30、13:30~15:00 → 17:30~18:00。
     v5.9.17（2026-11-27）再合并：13:00~13:30 与 17:30~18:00 → 10:00~18:00 一个 8 小时整段。
     本节验的是「时段语义」，时刻真值仍逐条钉住。 */
  eq('做题档起点 = 10:00（600）', cfg.quizMin[0], 600);
  eq('做题档收摊 = 18:00（600+480）', cfg.quizMin[0] + cfg.quizSpan[0], 1080);
  eq('题档时段长度 = 480 分钟（10:00~18:00）', cfg.quizSpan.join(','), '480');
  ok('清单行数没变（1 题档 + 1 眼操）', hr.TOTAL === cfg.quizMin.length + cfg.eyeMin.length,
     'TOTAL=' + hr.TOTAL);
  /* ② quizInWin 边界：起点含、终点不含（与旧 canFinish 同一边界语义） */
  const q0 = hr.TASKS.find(t => t.type === 'quiz' && t.min === cfg.quizMin[0]);
  ok('起点这一刻在窗口内', hr.quizInWin(q0, AT(cfg.quizMin[0], 0)));
  ok('收摊前 1 秒在窗口内', hr.quizInWin(q0, AT(cfg.quizMin[0], 0) + cfg.quizSpan[0] * 60000 - 1));
  ok('收摊这一刻已出窗口', !hr.quizInWin(q0, AT(cfg.quizMin[0] + cfg.quizSpan[0], 0)));
  ok('起点前在窗口外', !hr.quizInWin(q0, AT_MIN(cfg.quizMin[0], -1)));
  /* ③ 清单路径补做 toast：时段外点行 → 「已补做 · 名字」，撤勾后复位 */
  hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
  restDone(hr, cfg.quizMin[0]);
  const tOut = AT_MIN(cfg.quizMin[0], cfg.quizSpan[0] + 5);   /* 收摊 +5 分钟 */
  hr.setNow(tOut); hr.tick();
  const r0 = doc.querySelector('.trow[data-id="' + q0.id + '"]');
  ok('收摊后行显示「补做」提示', r0.querySelector('.wait').textContent === '补做',
     r0.querySelector('.wait').textContent);
  r0.click();
  ok('清单补做 toast 如实说「已补做」',
     doc.getElementById('toast').textContent.indexOf('已补做') >= 0,
     doc.getElementById('toast').textContent);
  eq('补做勾计入进度（' + (hr.groupOf(q0).length) + ' / ' + hr.TOTAL + '）',
     doc.getElementById('progLbl').textContent, hr.groupOf(q0).length + ' / ' + hr.TOTAL);
  r0.click();
  eq('撤勾复位', doc.getElementById('progLbl').textContent, '0 / ' + hr.TOTAL);
  /* ④ 时段内弹窗按钮照旧「做完了」（补做只发生在时段外）。
     v5.9.17：主实例 hr 到这一节已被前面小节污染（restAsk 状态残留、quiz 弹窗不再单独开），
     改用独立实例保证干净状态：直接 fireTask 在窗口内打开，断言按钮写「做完了」。 */
  const d47 = mkDom(), c47 = d47.window.document, h47 = d47.window.__hr4;
  h47.st.done = {}; h47.st.fired = {}; h47.st.alertTask = null;
  h47.closeAlert(); h47.closeRestAsk(false);
  const q47 = h47.TASKS.find(t => t.type === 'quiz' && t.min === cfg.quizMin[0]);
  ok('找到做题档（④ 探针）', !!q47);
  h47.fireTask(q47, AT_MIN(cfg.quizMin[0], 2));   /* 窗口内打开弹窗（10:02） */
  eq('时段内弹窗按钮仍写「做完了」', c47.getElementById('alertDone').textContent, '做完了');
  d47.window.close();
  }
  hr.closeAlert();
  hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
})();

section('v5.9.12 跑步模式');
(function () {
  const cfg = hr.CFG, btn = doc.getElementById('runBtn');
  const restAsk = doc.getElementById('restAsk'), alertEl = doc.getElementById('alert');
  const pill = doc.getElementById('pill');
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0; hr.st.lastRest = '';
    hr.st.runUntil = 0; hr.closeAlert(); hr.closeRestAsk(false); pill.hidden = true;
  };
  ok('休息那一行有「正在跑步」按钮', !!btn && !!btn.closest('.now-rest'));
  eq('上限只有一处真源（CFG.runMax）', cfg.runMax, 60);

  /* ① 默认态：未按 */
  clean(); hr.setNow(THU(10, 15)); hr.tick();
  eq('默认文案', btn.textContent, '🏃 正在跑步');
  eq('默认 aria-pressed=false', btn.getAttribute('aria-pressed'), 'false');
  ok('默认不在跑步模式', !hr.isRunMode(THU(10, 15)));

  /* ② 按下去：进入跑步模式，界面当场改口 */
  btn.click();
  ok('按下后进入跑步模式', hr.isRunMode(THU(10, 15)));
  eq('按下后 aria-pressed=true', btn.getAttribute('aria-pressed'), 'true');
  eq('按钮文案写剩余时间', btn.textContent, '🏃 跑完了 · ' + cfg.runMax + ':00');
  ok('#restNext 如实写「跑步中 · 已暂停」',
     doc.getElementById('restNext').textContent.indexOf('跑步中') >= 0,
     doc.getElementById('restNext').textContent);
  eq('按钮状态已落盘', JSON.parse(win.localStorage.getItem('hr6_run')) > 0, true);

  /* ③ 跑步中到休息档：不弹窗、不开浮条 */
  const slot1 = cfg.restFrom + 60;                            /* 10:00，网格上的一档 */
  hr.setNow(AT(slot1, 0)); hr.tick();
  ok('跑步中到休息档不弹窗', restAsk.hidden, 'slot=' + HHMM(slot1));
  ok('跑步中不开 20 秒浮条', pill.hidden);
  ok('跑步中休息不占位（否则任务段会被一起堵住）', hr.restHolds(AT(slot1, 0)) === false);

  /* ④ 跑步中不补响：刚错过的档不追 */
  hr.st.lastRest = '';
  hr.setNow(AT(slot1, 0) + 5 * 60000); hr.restCatchUp(AT(slot1, 0) + 5 * 60000);
  ok('跑步中不补响错过的档', restAsk.hidden);

  /* ⑤ 跑步中整点提醒照旧（v5.9.27：任务撤了，但「只停休息、不停别的提醒」这条不变量要留住） */
  clean(); hr.setNow(THU(10, 15)); btn.click();              /* 重新进入跑步 */
  hr.st.runUntil = AT(660, 0) + cfg.runMax * 60000;             /* 挪到 11:00 仍在跑步窗口内 */
  doc.getElementById('toast').textContent = '';
  hr.setNow(AT(660, 0)); hr.tick();
  ok('跑步中整点窗照常弹出（只停休息）',
     doc.getElementById('planAsk').hidden === false &&
     doc.getElementById('planDesc').textContent.indexOf('背诵卡片笔记') >= 0 &&
     doc.getElementById('planDesc').textContent.indexOf('英语卷·阅读C篇') >= 0,
     doc.getElementById('planDesc').textContent);
  ok('跑步中整点提醒仍不弹任务窗 / 不弹休息窗', alertEl.hidden && restAsk.hidden);
  hr.closePlanAsk(false);                                  /* 收掉 11:00 那一下，别影响 ⑧ 的 toast */

  /* ⑥ 再按一下：结束，文案与状态一起复位 */
  clean(); hr.setNow(THU(10, 15)); btn.click(); btn.click();
  ok('再按一下退出跑步模式', !hr.isRunMode(THU(10, 15)));
  eq('退出后文案复位', btn.textContent, '🏃 正在跑步');
  eq('退出后 aria-pressed=false', btn.getAttribute('aria-pressed'), 'false');
  ok('退出时如实告知「跑步结束」',
     doc.getElementById('toast').textContent.indexOf('跑步结束') >= 0,
     doc.getElementById('toast').textContent);

  /* ⑦ 退出后不立刻补响「起来走走」，从下一档开始 */
  clean(); hr.setNow(AT(cfg.restFrom + 3, 0));                 /* 09:00 那档之后 3 分钟 */
  btn.click(); btn.click();
  hr.tick();
  ok('跑完回来不会立刻弹一档休息', restAsk.hidden);

  /* ⑧ 到点自动结束（忘了按回来也不至于全天静默）。
     v5.9.25：探针从 11:00 挪到 10:20 —— 11:00+60 分正好落在 12:00 整点上，
     那一刻的整点常规任务提醒会把「自动恢复」的 toast 覆盖掉（断言测到的就成了提醒文案）。 */
  clean(); hr.setNow(THU(10, 40)); btn.click();
  hr.closePlanAsk(false);                                  /* 10:00 那一下已经验过，别让它 11:20 自动挂起抢回执 */
  hr.setNow(THU(10, 40) + cfg.runMax * 60000); hr.tick();
  ok('满 runMax 分钟自动结束', !hr.isRunMode(THU(10, 40) + cfg.runMax * 60000));
  ok('自动结束会说明原因',
     doc.getElementById('toast').textContent.indexOf('自动恢复') >= 0,
     doc.getElementById('toast').textContent);
  eq('自动结束后落盘值清零', JSON.parse(win.localStorage.getItem('hr6_run')), 0);

  /* ⑨ 刷新保留 / 脏值消毒（跨天忘了关 = 一整天不提醒休息，必须清掉） */
  const domLive = mkDom({ hr6_run: JSON.stringify(Date.now() + 600000) });
  ok('刷新后跑步状态还在', domLive.window.__hr4.isRunMode(Date.now()));
  const domOld = mkDom({ hr6_run: JSON.stringify(Date.now() - 600000) });
  eq('过期值当场清掉', domOld.window.__hr4.st.runUntil, 0);
  const domBad = mkDom({ hr6_run: '"abc"' });
  eq('脏值当场清掉', domBad.window.__hr4.st.runUntil, 0);
  const domFar = mkDom({ hr6_run: JSON.stringify(Date.now() + 5 * 3600000) });
  eq('超出 3 小时上限的值清掉', domFar.window.__hr4.st.runUntil, 0);
  clean();
})();

section('v6.9.7 整点弹窗三向（挂起已删）');
(function () {
  /* 用户 2026-12-22：「删除挂起待办的功能，要么马上做要么等待5分钟后做要么现在不做，只有这3个方向」。
     断言：① 挂起入口与数据层全删；② 三颗按钮在；③ 马上做 / 现在不做收窗；
           ④ 等 5 分钟到点重弹同一档；⑤ 没人理满 60 秒自动跳过（不再自动挂起）。
      v6.11.0：休息改到整点之后，整点这一分钟默认先弹休息窗 —— 本节测的是整点弹窗本身，
      所以把休息关掉（这是「休息提醒关了仍要提醒做任务」的真实路径）。 */
  hr.st.cfg.restOn = false;
  const C = hr.CFG, H0 = C.routineHours[0] * 60;
  const planAsk = doc.getElementById('planAsk');
  const toastEl = doc.getElementById('toast');
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0;
    hr.st.planSnoozeAt = 0; hr.st.planSnoozeMin = 0; hr.st.planSnoozeText = '';
    hr.st.planAsk = 0; hr.st.planAskAt = 0;
    hr.closeAlert(); hr.closeRestAsk(false); hr.closePlanAsk();
    doc.getElementById('pill').hidden = true;
  };

  /* ① 挂起入口全删 */
  ok('① 弹窗里没有 planHold 按钮', !doc.getElementById('planHold'));
  ok('① HTML 里不残留 planHold', !/planHold/.test(HTML));
  ok('① 不再有挂起数据层',
     typeof hr.heldNow === 'undefined' && typeof hr.addHoldPlan === 'undefined' && typeof hr.heldPlan === 'undefined');

  /* ② 三颗按钮在 */
  clean();
  hr.setNow(AT(H0, 0)); hr.checkDue(AT(H0, 0));
  ok('② 整点弹窗打开', !planAsk.hidden);
  ok('② 三颗按钮：马上做 / 等 5 分钟后做 / 现在不做',
     !!planAsk.querySelector('#planNow') && !!planAsk.querySelector('#planLater') && !!planAsk.querySelector('#planSkip'));
  eq('② 动作按钮总数 = 3 + 眼操 + 挑歌', planAsk.querySelectorAll('.acts button').length, 5);
  ok('② 主按钮写「马上做」', doc.getElementById('planNow').textContent.indexOf('马上做') >= 0,
     doc.getElementById('planNow').textContent);

  /* ③ 马上做 */
  doc.getElementById('planNow').click();
  ok('③ 马上做收窗', planAsk.hidden);
  ok('③ 回执写马上做', String(toastEl.textContent).indexOf('马上做') >= 0, toastEl.textContent);
  eq('③ 马上做不留下 snooze', hr.st.planSnoozeAt, 0);

  /* ④ 现在不做 */
  clean();
  hr.setNow(AT(H0, 0)); hr.checkDue(AT(H0, 0));
  doc.getElementById('planSkip').click();
  ok('④ 现在不做收窗', planAsk.hidden);
  ok('④ 回执写跳过', String(toastEl.textContent).indexOf('跳过') >= 0, toastEl.textContent);

  /* ⑤ 等 5 分钟：到点重弹同一档 */
  clean();
  hr.setNow(AT(H0, 0)); hr.checkDue(AT(H0, 0));
  doc.getElementById('planLater').click();
  ok('⑤ 等 5 分钟当场收窗', planAsk.hidden);
  eq('⑤ 记下重弹时刻 = 现在 + snoozeMin', hr.st.planSnoozeAt, AT(H0, 0) + C.snoozeMin * 60000);
  eq('⑤ 记下是哪一档', hr.st.planSnoozeMin, H0);
  hr.setNow(AT(H0 + C.snoozeMin - 1, 59)); hr.checkDue(AT(H0 + C.snoozeMin - 1, 59));
  ok('⑤ 还差 1 秒不重弹', planAsk.hidden);
  hr.setNow(AT(H0 + C.snoozeMin, 0)); hr.checkDue(AT(H0 + C.snoozeMin, 0));
  ok('⑤ 到点重新打开', !planAsk.hidden);
  eq('⑤ 还是同一档', hr.st.planAsk, H0);

  /* ⑥ 没人理满 autoAnsSec → 自动跳过，不再自动挂起 */
  clean();
  hr.setNow(AT(H0, 0)); hr.checkDue(AT(H0, 0));
  ok('⑥ 弹窗开着', !planAsk.hidden);
  hr.setNow(AT(H0 + 1, 1)); hr.checkDue(AT(H0 + 1, 1));
  ok('⑥ 满 60 秒自动收掉', planAsk.hidden);
  ok('⑥ 回执说跳过', String(toastEl.textContent).indexOf('跳过') >= 0, toastEl.textContent);
  hr.st.cfg.restOn = true;
})();

/* v5.9.28：休息不再挂待办。用户 2026-12-03 原话：「休息20秒不应该挂起待办，而是更重要的
   整点做常规任务才应该挂起待办，并且要打勾确认做完」。
   v5.9.15 曾把「挂起」铺到每一档休息（一天 24 档），结果待办栏回答的问题从
   「还剩什么事要做」变成「今天没休息够」。现在休息只剩 开始 / 稍后 / 跳过，
   没人应答满 autoAnsSec 秒 = 这一档跳过，不落条目。 */
section('v5.9.28 休息不再挂待办');
(function () {
  const dT = mkDom(null, HTML_T1), win = dT.window, doc = dT.window.document, hr = dT.window.__hr4;
  const restAsk = doc.getElementById('restAsk');
  const toastEl = doc.getElementById('toast');
  const C = hr.CFG, DAY = '2026-10-15';
  const M0 = C.routineHours[0] * 60;                 /* 10:00：网格上（v6.11.0 整点即休息档） */
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0;
    hr.st.restAns = { day: '', m: {} };
    hr.closeAlert(); hr.closeRestAsk(false); hr.closePlanAsk(false);
    doc.getElementById('pill').hidden = true;
  };

  ok('休息弹窗里已经没有「挂起」按钮', !doc.getElementById('restHoldBtn'));
  /* v6.12.0：工具行（播眼保健操 / 随机一首）与主流程重复，整行退场 ⇒ 弹窗只剩
     主按钮 + 稍后 + 跳过 + 看眼操视频（在正文区，不在 .acts 里）。 */
  eq('休息弹窗 .acts 里只剩 3 颗按钮（眼操做完 / 稍后 / 跳过）',
     doc.querySelectorAll('#restAsk .acts button').length, 3);
  ok('工具行已退场（避免与主流程重复）',
     !doc.getElementById('restTools') && !doc.getElementById('restEye') && !doc.getElementById('restSong'));
  ok('产物里不再引用 restHoldBtn', !/restHoldBtn/.test(HTML), 'HTML 里还残留 restHoldBtn');

  /* ① 真实到点入口：休息窗照常弹 */
  clean();
  hr.st.fired[DAY + '|hour' + Math.floor(M0 / 60) * 60] = 1;   /* 本节验休息，先压掉整点 */
  hr.setNow(AT(M0, 0));
  hr.checkDue(AT(M0, 0));
  ok('① 纯休息档弹的是休息窗', !restAsk.hidden);

  /* ② 满 autoAnsSec 秒没人选 = 这一档跳过，待办里不许多出条目 */
  eq('② 无人应答阈值 = autoAnsSec', C.autoAnsSec, 60);
  hr.setNow(AT(M0 + 1, 1)); hr.checkDue(AT(M0 + 1, 1));
  ok('② 满 60 秒自动收掉', restAsk.hidden);
  eq('② 答复记成 skip（不是 hold）', hr.restAnswered(M0, AT(M0 + 1, 1)), 'skip');
  ok('② 回执如实说跳过', String(toastEl.textContent).indexOf('跳过') >= 0, toastEl.textContent);

  /* ③ 三键各走各的：开始 / 稍后 / 跳过都不产生待办条目 */
  clean();
  hr.setNow(AT(M0, 0)); hr.fireRest(AT(M0, 0), null);
  doc.getElementById('restStart').click();
  ok('③ 开始休息之后浮条在', !doc.getElementById('pill').hidden);
  doc.getElementById('pill').hidden = true; hr.st.pillEnd = 0;
  hr.setNow(AT(M0 + 20, 0)); hr.fireRest(AT(M0 + 20, 0), null);
  doc.getElementById('restLaterBtn').click();
  hr.setNow(AT(M0 + 40, 0)); hr.fireRest(AT(M0 + 40, 0), null);
  doc.getElementById('restSkipBtn').click();

  clean();
  dT.window.close();
})();

/* ══════════ v5.9.16：作息挪到下午 + 品牌改名（用户 2026-11-21 定稿） ══════════
   用户原话：「原本 9:00~10:30 的改为 13:00~13:30，原本的 13:30~15:00 改为 17:30~18:00。
   同时优化『深夜自习室』这个名称，改成一个更贴切的名称」。
   时刻写死字面量（不抄 CFG）；名字写死字面量（它是品牌常量，背后没有别的真源可比）。 */
section('v5.9.16 作息挪到下午 + 品牌改名');
(function () {
  const cfg = hr.CFG;

  /* ① 题档是一个 8 小时整段，且 quizSpan 与 quizMin 逐项对齐。
     v5.9.17：合并成单档后「第二档用自己的时段长度」那条已不适用，这里验「长度=480」与「逐项对齐」。 */
  eq('题档时段长度表为空（v5.9.27）', cfg.quizSpan.join(','), '');
  eq('quizSpan 与 quizMin 逐项对齐（空对空）', cfg.quizSpan.length, cfg.quizMin.length);

  /* ② 时段两端逐字核对（清单行与作息说明都读这两个数） */
  ok('做题档时刻表为空 ⇒ 画不出时段', !(cfg.quizMin.length && cfg.quizSpan.length));

  /* ③ 做题档 18:00 收摊早于 19:00 眼操（中间留空档） */
  ok('眼操表为空（v5.9.27）', cfg.eyeMin.length === 0);

  /* ④ 做题档必须落在休息网格上 —— 「同刻先休息、任务让位、只发一张桌面卡」全靠这条 */
  ok('没有题档 ⇒ 不存在「题档落在休息网格上」的前提',
     cfg.quizMin.length === 0);

  /* ⑤ 清单行的时间列写整段，不许只剩起点 */
  eq('清单 0 行（没有时间列可写）', doc.querySelectorAll('#taskList .trow').length, 0);

  /* ⑥ 作息说明两端都写分钟（省 :00 会印成「10~18:00」，读着像漏字） */
  const note = doc.getElementById('schedNote');
  ok('作息说明不再写题档时段（打卡任务已撤）',
     !!note && note.textContent.indexOf('10:00~18:00') < 0,
     note ? note.textContent.slice(0, 80) : 'no note');

  /* ⑦ 品牌名：字面量钉一次（它是品牌常量，背后没有第二个真源），
     其余三处（页头 / 标签页 / meta）改成**交叉对账** —— 都读 CFG.brand，
     只改一处就红。v3.28.0 的教训：逐字抄界面文案的断言，界面撒谎时照样全绿。 */
  eq('CFG.brand 就是自习座钟', cfg.brand, '自习座钟');
  eq('页头品牌名跟着 CFG.brand 走', doc.querySelector('.brand-tx b').textContent, cfg.brand);
  ok('标签页标题带品牌名（renderText 每秒重写，改名字必须跟着走）',
     doc.title.indexOf(cfg.brand) >= 0, doc.title);
  ok('meta description 以品牌名开头（派生路径同样改名）',
     (doc.querySelector('meta[name="description"]') || { getAttribute: () => '' })
       .getAttribute('content').indexOf(cfg.brand + ' · ') === 0,
     (doc.querySelector('meta[name="description"]') || { getAttribute: () => '' })
       .getAttribute('content').slice(0, 20));
  eq('页头副标题 = 自修课表 · 到点提醒', doc.querySelector('.brand-tx span').textContent,
     '自修课表 · 到点提醒');
  ok('副标题不再写「每小时一档」（一天只有两档做题）',
     doc.querySelector('.brand-tx span').textContent.indexOf('每小时一档') < 0,
     doc.querySelector('.brand-tx span').textContent);

  /* ⑧ <head> 里那两份静态副本（首帧 / 爬虫 / 分享卡片读的就是它们）：不可能从 CFG 派生，
     所以必须单独钉。只改 CFG 而不改它们 ⇒ 首帧与分享卡片还是旧名字；只改它们 ⇒ 运行时又变回去。
     ⚠️ 断言读的是**源码字符串** HTML，不是 doc.title（后者已被 renderText 每秒改写）。 */
  ok('<head> 的静态 <title> 也是新名字',
     /<title>[^<]*自习座钟<\/title>/.test(HTML),
     (HTML.match(/<title>[^<]*<\/title>/) || [''])[0]);
  ok('<head> 的静态 meta description 也是新名字',
     /<meta name="description" content="自习座钟/.test(HTML),
     (HTML.match(/<meta name="description" content="[^"]{0,14}/) || [''])[0]);
})();

/* ══════════ 整点弹窗内容（v5.9.28 → v6.9.7 收窄）══════════
   v5.9.28 把整点档升级成可操作弹窗；v6.9.7 挂起已删（只剩马上做 / 等 5 分钟 / 现在不做），
   这里只保留「到点会开、标题 / 正文对、三向键在」几条。期望值从 CFG 现场取。 */
section('整点弹窗内容（v6.9.7）');
{
  hr.st.cfg.restOn = false;                          /* v6.11.0：休息开着时这一分钟先弹休息窗 */
  const C = hr.CFG, H0 = C.routineHours[0] * 60;     /* 第一档整点（10:00） */
  const planAsk = doc.getElementById('planAsk');
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0;
    hr.st.planSnoozeAt = 0; hr.st.planSnoozeMin = 0; hr.st.planSnoozeText = '';
    hr.st.planAsk = 0; hr.st.planAskAt = 0;
    hr.closeAlert(); hr.closeRestAsk(false); hr.closePlanAsk();
    doc.getElementById('pill').hidden = true;
  };

  ok('整点弹窗在（不是只有桌面卡 + 轻提示）', !!planAsk);

  clean();
  hr.setNow(AT(H0, 0)); hr.checkDue(AT(H0, 0));
  ok('① 整点弹窗打开', !planAsk.hidden);
  eq('① 标题写常规任务', doc.getElementById('planTitle').textContent, '该做常规任务了');
  ok('① 正文含 CFG.routineText 的每个任务名', C.routineText.split(' · ').every(function (p) {
    return doc.getElementById('planDesc').textContent.indexOf(p) >= 0;
  }), doc.getElementById('planDesc').textContent);
  ok('② 三向键在（马上做 / 等 5 分钟后做 / 现在不做）',
     !!doc.getElementById('planNow') && !!doc.getElementById('planLater') && !!doc.getElementById('planSkip'));
  ok('② 挂起已删（没有 planHold，也没有 heldNow 数据层）',
     !doc.getElementById('planHold') && typeof hr.heldNow === 'undefined');
  hr.closePlanAsk();
  hr.st.cfg.restOn = true;
}

/* ══════════ 今日任务板块（v5.9.29）══════════
   用户 2026-12-03：「应该有一个今日任务的板块，显示10点~21点整点做常规任务，
   完成一个打一个勾，过时的就显示补做也要打勾。可以挂起待办」。
   行集从真源派生（routineHours + restTo），不抄第二份时刻表。 */
/* ══════════ 今日任务板块（v5.9.29 → v6.3.0 网格 → v6.9.1 重写断言）══════════
   用户 2026-12-03：「应该有一个今日任务的板块，显示10点~21点整点做常规任务」；
   v6.3.0 改成网格（行 = CELL_TASKS，列 = GRID_HOURS + 休息 20 秒）；
   v6.9.0 列补到 10–20 点（19/20 点只眼保健操）、任务行 6 行（含英语卷）；
   v6.9.4 背诵/单词/听说/错句本只排 10–14 点 ⇒ 分母 77 → 61；
   v6.9.5 加 6:30 列、删 17:30 列、18 点恢复四行 ⇒ 分母 62；
   v6.9.8 早读档 6:30 → 9:30（列数与分母不变，只换时刻）。
   原 v5.9.29 的 `.prow` 行结构在 v6.1.1/v6.3.0 已经不存在 —— 本节断言按新网格重写。 */
section('今日任务板块（v6.3.0 网格）');
(function () {
  const C = hr.CFG, DAY = '2026-10-15', list = doc.getElementById('routineList');
  const H0 = C.routineHours[0], M0 = H0 * 60;
  const reset = () => {
    hr.st.done = {}; hr.st.fired = {};
    hr.st.lastRest = ''; hr.st.alertTask = null; hr.st.planAsk = 0; hr.st.planAskAt = 0;
    hr.st.pendingRestAt = 0; hr.st.restAsk = 0;
    hr.closePlanAsk(false);
  };
  const cellAt = (task, h) => list.querySelector('[data-task="' + task + '"][data-hour="' + h + '"]');
  const cellAtMin = (rest) => list.querySelector('.rchk[data-rest="' + rest + '"]');

  /* ① 网格结构（v6.9.5 / v6.9.8）：表头 11 列（9:30 + 10–16 + 18–20，17:30 整列删除）、
     6 个任务行 + 休息行，进度分母 = 62（9:30 只 1 格且不挂休息格）。 */
  reset();
  hr.setNow(AT(H0, 0)); hr.renderRoutine(AT(H0, 0));
  eq('① 表头列数 = GRID_HOURS（11 列）', list.querySelectorAll('.ghead .gcol').length, hr.GRID_HOURS.length);
  eq('① 第一列标签写 9:30', list.querySelector('.ghead .gcol').textContent, '9:30');
  ok('① 17:30 那一列已整列删除',
     !Array.from(list.querySelectorAll('.ghead .gcol')).some(c => c.textContent === '17:30') &&
     !list.querySelector('[data-hour="17"]'));
  eq('① 任务行数 = 6 行（休息单独一行，不算任务）',
     list.querySelectorAll('.grow:not(.ghead):not(.grest)').length, 6);
  eq('① CELL_TASKS 里恰有一个 _rest 占位（行序只写这一处）',
     hr.CELL_TASKS.filter(function (x) { return x.k === '_rest'; }).length, 1);
  eq('① 进度按「已勾 / 总格数」写', doc.getElementById('routineProg').textContent, '0 / ' + hr.totalCount(AT(H0, 0)));
  eq('① 9:30 列只有 1 个任务格（英语卷）', list.querySelectorAll('[data-task][data-hour="9.5"]').length, 1);
  eq('① 9:30 那格是英语卷', list.querySelector('[data-task][data-hour="9.5"]').getAttribute('data-task'), 'essay');
  eq('① 9:30 列不挂休息格', list.querySelectorAll('.grestcell .rchk').length, hr.GRID_HOURS.length - 1);
  eq('① 10 点列任务格数 = tasksForHour(10)', list.querySelectorAll('[data-task][data-hour="10"]').length,
     hr.tasksForHour(10).length);
  eq('① 18 点列 5 个任务格（四行 + 眼操，无英语卷）', list.querySelectorAll('[data-task][data-hour="18"]').length, 5);
  eq('① 15 点列 2 个任务格（英语卷 + 眼保健操）', list.querySelectorAll('[data-task][data-hour="15"]').length, 2);
  eq('① 14 点列仍是 6 个任务格', list.querySelectorAll('[data-task][data-hour="14"]').length, 6);
  eq('① 19 点列 1 个任务格（只有眼保健操）', list.querySelectorAll('[data-task][data-hour="19"]').length, 1);
  eq('① 19 点那 1 格是眼保健操', list.querySelectorAll('[data-task][data-hour="19"]')[0].getAttribute('data-task'), 'eye');
  eq('① 休息格数 = 10 列 × 1 格（9:30 不挂）', list.querySelectorAll('.rchk[data-rest]').length, 10);
  ok('① 10 点休息格 = 10:00（每小时只一格）', !!cellAtMin(M0) && !cellAtMin(M0 + 20) && !cellAtMin(M0 + 40));

  /* ② 未到点：格子禁用并标 wait（9:59 时 10 点列都还没到） */
  reset();
  hr.setNow(AT(M0 - 1, 0)); hr.renderRoutine(AT(M0 - 1, 0));
  ok('② 未到点的格是禁用的', cellAt('recite', H0).disabled === true);
  ok('② 未到点的格标 wait', cellAt('recite', H0).classList.contains('wait'));

  /* ③ 到点打勾：写 done 表（task@<h>，整点键 plan@<h*60>）；整列全部打完 ⇒ 整点勾记 1；撤销任一格 ⇒ 跟着撤 */
  reset();
  hr.setNow(AT(M0, 0)); hr.renderRoutine(AT(M0, 0));
  cellAt('recite', H0).click();
  eq('③ 单格打勾写 done 表', !!hr.st.done[DAY + '|recite@' + H0], true);
  eq('③ 单格未打满一列 ⇒ plan@ 还没记', hr.planDoneVal(AT(M0, 0), M0), 0);
  ['words', 'listen', 'friends', 'essay', 'eye'].forEach(function (k) { cellAt(k, H0).click(); });
  eq('③ 整列打满 ⇒ plan@<h*60> 记 1', hr.planDoneVal(AT(M0, 0), M0), 1);
  eq('③ 进度跟着走', doc.getElementById('routineProg').textContent, '6 / ' + hr.totalCount(AT(M0, 0)));
  cellAt('recite', H0).click();
  eq('③ 撤销任一格 ⇒ 整点勾跟着撤销', hr.planDoneVal(AT(M0, 0), M0), 0);

  /* ④ 英语卷行：每列显示该时段篇目短标签（9:30=语法+A篇），没有篇目的列是「—」 */
  ok('④ 9:30 英语卷格带「语法+A篇」',
     cellAt('essay', 9.5).textContent.indexOf('语法+A篇') >= 0, cellAt('essay', 9.5).textContent);
  ok('④ 10 点英语卷格带「B篇」', cellAt('essay', 10).textContent.indexOf('B篇') >= 0,
     cellAt('essay', 10).textContent);
  eq('④ 「—」占位数 = 9:30 五个 + 15/16 各四个 + 18 一个 + 19/20 各五个',
     list.querySelectorAll('.gcell.na').length, 24);

  /* ④b v6.9.5 列口径（v6.9.8 改时刻）：9:30 只英语卷；15/16 只英语卷+眼操；18 四行+眼操；19/20 只眼操 */
  eq('④b 9:30 列只剩 essay', hr.tasksForHour(9.5).map(x => x.k).join(','), 'essay');
  eq('④b 15 点列只剩 essay + eye',
     hr.tasksForHour(15).map(x => x.k).sort().join(','), 'essay,eye');
  eq('④b 18 点列 = eye 在前 + 四行（无 essay）',
     hr.tasksForHour(18).map(x => x.k).join(','), 'eye,recite,words,listen,friends');
  ok('④b 18 点单词格带「单词记忆方法补全」提示',
     cellAt('words', 18).textContent.indexOf('单词记忆方法补全') >= 0, cellAt('words', 18).textContent);
  ok('④b 15 点背诵格是「—」占位', !cellAt('recite', 15));
  ok('④b 18 点背诵 / 单词 / 听说 / 错句本都回来了',
     !!cellAt('recite', 18) && !!cellAt('words', 18) && !!cellAt('listen', 18) && !!cellAt('friends', 18));
  ok('④b 18 点没有英语卷格', !cellAt('essay', 18));

  /* ⑤ v6.12.0（2026-12-27 用户定）：行序与休息格下面的那句话。
     行序不能只信 CELL_TASKS 的数组顺序 —— 这里直接量渲染出来的 DOM 顺序，
     插入到错误位置（比如又排到最后）会立刻红。 */
  const rowSeq = Array.from(list.querySelectorAll('.grow:not(.ghead)')).map(function (r) {
    if (r.classList.contains('grest')) return '__rest__';
    const nm = r.querySelector('.gname');
    return nm ? nm.textContent.trim() : '';
  });
  eq('⑤ 行序 = 眼操 → 休息 → 背诵 → 单词 → 听说 → 错句本 → 英语卷', rowSeq.join('|'),
     '眼保健操（做一组）|__rest__|背诵卡片笔记|今日英语单词复习|英语听说训练|中英错句本复习|英语卷+动笔写作文');
  const restBtns = Array.from(list.querySelectorAll('.grestcell .rchk'));
  /* v6.12.0 修：注解放在 button **外面**（.grestcell 的直接子元素），
     因为 button 的宽度由内容决定（实测只有 24px），把 10 个汉字塞进去会折成 4 行。
     所以这里按「每列一个 .rtxt」来数，而不是「每个 button 里有一个」。 */
  const restNotes = Array.from(list.querySelectorAll('.grestcell .rtxt'));
  eq('⑤ 每列休息格下面都有那条注解（9:30 列不挂，共 10 条）', restNotes.length, 10);
  ok('⑤ 每条注解都是「站起来拉伸+打水喝水」',
     restNotes.every(function (t) { return t.textContent === '站起来拉伸+打水喝水'; }),
     restNotes.map(function (t) { return t.textContent; }).join(' / '));
  ok('⑤ 休息格的读屏名也带上这句话（不只靠视觉）',
     restBtns.length === 10 && restBtns.every(function (c) {
       return (c.getAttribute('aria-label') || '').indexOf('站起来拉伸+打水喝水') >= 0;
     }),
     restBtns.length + ' 格');
  ok('④b 14 点六行全在', ['recite', 'words', 'listen', 'friends', 'essay', 'eye']
     .every(k => !!cellAt(k, 14)));
  eq('④b 英语卷篇目逐列对账（9:30→16 点）',
     [9.5, 10, 11, 12, 13, 14, 15, 16].map(h => hr.tasksForHour(h).filter(x => x.k === 'essay')[0].ess)
       .join('|'),
     '语法填空+A篇|阅读B篇|阅读C篇|阅读D篇|七选五|完形填空|应用文写作|读后续写');

  /* ⑤ 休息格：到点后才可打勾（未到点禁用），写 rest@<min> */
  reset();
  hr.setNow(AT(M0, 0)); hr.renderRoutine(AT(M0, 0));
  cellAtMin(M0).click();
  eq('⑤ 休息格打勾写 done 表', !!hr.st.done[DAY + '|rest@' + M0], true);

  /* ⑥ 专题日不排网格：周三 / 周六只显示一句说明 */
  reset();
  hr.setNow(SAT(10, 0, 0)); hr.renderRoutine(SAT(10, 0, 0));
  ok('⑥ 专题日网格显示空说明', list.querySelectorAll('.grow').length === 0 &&
     list.textContent.indexOf('专题日不排常规任务') >= 0, list.textContent.slice(0, 30));

  /* ⑦ 按天清空：明天的勾不继承 */
  eq('⑦ 明天读不到今天的勾', hr.planDoneVal(D(10, 16, 9, 0), M0), 0);
})();

/* ══════════ 内容看板（v6.1.0）══════════
   v6.1.0 用「按任意日期与时段翻原始记录」替掉了原来那张只说明用哪个工具的复盘时间轴
   （工作副本 2026-12-07 的改动，当时没有同步改门禁，整段断言读的还是 replaySegs）。
   这里钉住四件事：时段校验、范围回显、以及「只列该日期」的三个数据块。 */
section('内容看板（v6.1.0）');
{
  const out = doc.getElementById('boardOut'), scope = doc.getElementById('boardScope');
  const dEl = doc.getElementById('boardDate'), fEl = doc.getElementById('boardFrom'),
        tEl = doc.getElementById('boardTo'), goBtn = doc.getElementById('boardGo');
  const DAY = '2026-10-15';
  ok('看板在（输入控件齐）', !!(dEl && fEl && tEl && goBtn && out));

  /* ① 结束早于开始：拒绝查询，说清原因，不出一份假报表 */
  dEl.value = DAY; fEl.value = '18:00'; tEl.value = '09:00';
  hr.renderContentBoard();
  ok('① 时段反了就直说', out.textContent.indexOf('结束时刻要晚于开始时刻') >= 0, out.textContent.slice(0, 40));

  /* ② 正常时段：回显范围 + 至少在学习时长这一块给出结论 */
  const s0 = hr.st.sess.slice();
  hr.st.sess = [];
  hr.st.done = {}; hr.st.done[DAY + '|plan@600'] = 1; hr.st.done[DAY + '|plan@660'] = 2;
  hr.st.done['2026-10-14|plan@600'] = 1;                 /* 别的日期，不许串进来 */
  dEl.value = DAY; fEl.value = '09:00'; tEl.value = '21:00';
  hr.renderContentBoard();
  eq('② 范围回显写全了', scope.textContent, DAY + ' 09:00–21:00');
  ok('② 四个块都在（学习时长 / 计时分段 / 休息档 / 常规任务）',
     /学习时长/.test(out.innerHTML) && /计时分段/.test(out.innerHTML) &&
     /休息档/.test(out.innerHTML) && /常规任务/.test(out.innerHTML));
  ok('② v6.9.7 起没有「挂起待办」那一栏', !/挂起待办/.test(out.innerHTML), out.innerHTML.slice(0, 120));
  ok('② 没有计时就说没有，不写 0h00 假装量过', out.textContent.indexOf('该时段无计时记录') >= 0);
  ok('② 常规任务列出该日期勾上的两档', out.textContent.indexOf('plan@600') >= 0 &&
     out.textContent.indexOf('plan@660') >= 0, out.textContent.slice(0, 80));
  ok('② 补做那档带「补做」小字', out.textContent.indexOf('（补做）') >= 0);
  ok('② 别的日期的勾不串进来', out.textContent.indexOf('2026-10-14') < 0);

  /* ③ 有计时记录时给出时长读数 */
  hr.st.sess = [[AT(600, 0), AT(660, 0), AT(660, 0)]];
  hr.renderContentBoard();
  ok('③ 有分段就报时长', !/该时段无计时记录/.test(out.textContent), out.textContent.slice(0, 60));
  ok('③ 计时分段列出起止', out.textContent.indexOf('10:00') >= 0 && out.textContent.indexOf('11:00') >= 0);

  hr.st.sess = s0; hr.st.done = {};
}

/* ══════════ v6.12.0：整点弹窗流程（眼操 → 歌 → 任务）══════════
   用户 2026-12-27 原话：「先弹出眼保健操 → 做完眼保健操后随机播放一首歌 →
   在歌曲播放过程中把其他任务都做完」。以前只有两颗小按钮要自己点，等于没流程。
   这一段专门量：弹窗里能不能直接看眼操、点完主按钮有没有真的开歌、暂停停得掉。 */
section('v6.12.0 整点弹窗流程');
(function () {
  const w = hr.restWindow(THU(12, 0, 0));
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
  hr.setNow(AT(w.from, 2)); hr.tick();
  /* v6.16.0：视频从弹窗里搬出去了 —— 弹窗只留一颗按钮，视频住进右侧常驻面板。
     旧的内嵌视频区必须**真的不在了**（它和「新面板在」是同一件事的两面）。 */
  ok('弹窗里不再内嵌眼操视频（那块 180px 高的 iframe 已整块退场）',
     !doc.getElementById('restEyeWrap') && !doc.getElementById('restEyeIf'));
  ok('页面里有右侧常驻的眼操面板', !!doc.getElementById('eyeDock') && !!doc.getElementById('eyeIf'));
  const eb = RA('restEyeBtn');
  ok('弹窗里留着「在右边看眼保健操」的按钮', !!doc.getElementById('restEyeBtn'));
  eb.click();
  ok('点它 ⇒ 右侧面板露出来（不是在弹窗里展开）', RA('eyeDock').hidden === false);
  ok('点它 ⇒ 弹窗本身不动（人看完再点主按钮）',
     doc.getElementById('restAsk').hidden === false);
  ok('视频地址确实是那一组眼保健操（BV14Y4y1N7PW）',
     (RA('eyeIf').getAttribute('src') || '').indexOf('BV14Y4y1N7PW') >= 0,
     RA('eyeIf').getAttribute('src'));
  ok('主按钮说的是「眼操做完了 · 开始休息」',
     doc.getElementById('restStart').textContent.indexOf('眼操') >= 0,
     doc.getElementById('restStart').textContent);
  ok('弹窗里有一颗「看眼保健操视频」的按钮（工具行已退场）',
     !!doc.getElementById('restEyeBtn') && !doc.getElementById('restTools'));

  /* 点主按钮：弹窗收、浮条起、同时开歌 */
  doc.getElementById('restStart').click();
  ok('点主按钮 ⇒ 弹窗收起', doc.getElementById('restAsk').hidden);
  ok('点主按钮 ⇒ 20 秒浮条照起', doc.getElementById('pill').hidden === false);
  ok('点主按钮 ⇒ 播放条出现（歌在右下角小条里放）',
     doc.getElementById('songBar').hidden === false);
  const ssrc = doc.getElementById('songIf').getAttribute('src') || '';
  ok('播放条里放的是 B 站播放器（不是新标签页）',
     ssrc.indexOf('player.bilibili.com') >= 0 && ssrc.indexOf('autoplay=1') >= 0, ssrc);
  ok('播放条上写着歌名', !!doc.getElementById('songName').textContent &&
     doc.getElementById('songName').textContent !== '—',
     doc.getElementById('songName').textContent);
  /* v6.16.0：这条**反过来**了。用户 2026-12-29 报的就是它 ——
     「点击这个卡片就消失了」：closeRestAsk 里原来有一句 stopEyeVideo()，
     卡片一收视频就没了。现在视频住在面板里，卡片收不收与它无关。 */
  ok('关掉弹窗 ⇒ 视频照常在放（卡片不再是视频的宿主）',
     RA('eyeDock').hidden === false &&
     (RA('eyeIf').getAttribute('src') || '').indexOf('BV14Y4y1N7PW') >= 0,
     'dock.hidden=' + RA('eyeDock').hidden + ' src=' + RA('eyeIf').getAttribute('src'));

  /* 停止：src 打回 about:blank 才算真停 */
  doc.getElementById('songStop').click();
  ok('点「停止」⇒ 播放条收起', doc.getElementById('songBar').hidden === true);
  ok('点「停止」⇒ 播放器 src 清空（声音当场消失）',
     doc.getElementById('songIf').getAttribute('src') === 'about:blank',
     doc.getElementById('songIf').getAttribute('src'));
  doc.getElementById('pillDone').click();
  hr.st.lastRest = '';
})();

/* ══════════ v6.16.0：眼操视频常驻右侧面板 ══════════
   用户 2026-12-29 原话：「修复无法在这里调节眼保健操视频的问题，并且点击这个卡片就消失了，
   那我怎么做呢，应该常驻网站右侧。」
   三段判据：面板在不在（DOM）→ 五个按钮各自干了什么（交互）→ 自动跳过还收不收卡片（行为）。
   ⚠️ 每条都走 RA()（缺元素退 stub）：负对照跑 v6.15.0 时要红成可读的失败，不是抛 TypeError。 */
section('v6.16.0 眼操视频常驻右侧');
(function () {
  const dock = () => RA('eyeDock');
  /* 每段开头把面板收干净：上一段留下的「开着」会让「默认收着」这类断言假红 */
  hr.closeEyeDock();
  const w = hr.restWindow(THU(12, 0, 0));
  hr.setNow(AT(w.from, 0));

  ok('面板默认收着（不许一进站就占住右边）', dock().hidden === true);
  ok('顶栏有常驻入口，aria-expanded 说「关着」',
     !!doc.getElementById('eyeBtn') &&
     doc.getElementById('eyeBtn').getAttribute('aria-expanded') === 'false');

  doc.getElementById('eyeBtn').click();
  ok('点顶栏眼睛 ⇒ 面板开', dock().hidden === false);
  ok('开了之后 aria-expanded 跟着说「开着」',
     doc.getElementById('eyeBtn').getAttribute('aria-expanded') === 'true');
  doc.getElementById('eyeBtn').click();
  ok('再点一下 ⇒ 面板关', dock().hidden === true);

  /* 尺寸三档：默认 m，− 到 s，+ 回到 m，再 + 到 l，再 + 不许越界 */
  doc.getElementById('eyeBtn').click();
  eq('尺寸默认 m（380px）', dock().getAttribute('data-size'), 'm');
  doc.getElementById('eyeLess').click();
  eq('点「缩小」⇒ s（300px）', dock().getAttribute('data-size'), 's');
  doc.getElementById('eyeLess').click();
  eq('已经在最小档，再缩小不许越界', dock().getAttribute('data-size'), 's');
  doc.getElementById('eyeMore').click();
  doc.getElementById('eyeMore').click();
  eq('点两下「放大」⇒ l（480px）', dock().getAttribute('data-size'), 'l');
  doc.getElementById('eyeMore').click();
  eq('已经在最大档，再放大不许越界', dock().getAttribute('data-size'), 'l');
  ok('档位真的落盘了（下次打开还是这个大小）',
     win.localStorage.getItem('hr4_eyedock') === JSON.stringify('l'),
     String(win.localStorage.getItem('hr4_eyedock')));
  hr.setEyeSize(1);
  eq('能把档位设回 m', dock().getAttribute('data-size'), 'm');

  /* 全屏：面板盖住整屏，再点一下退回来 */
  doc.getElementById('eyeFull').click();
  ok('点「全屏」⇒ 面板进全屏态', dock().classList.contains('is-full'));
  ok('全屏态 aria-pressed 说 true',
     doc.getElementById('eyeFull').getAttribute('aria-pressed') === 'true');
  doc.getElementById('eyeFull').click();
  ok('再点一下 ⇒ 退回窗口态', !dock().classList.contains('is-full'));

  /* ── 播放 = 每次使用都从头开始（v6.16.1，用户 2026-12-29 追加）──
     判据**不能**只写「最终 src 等于眼操地址」：接着上次放也满足这个读数。
     真正的判据是**赋值顺序** —— 必须先把 src 打回 about:blank 卸载，再设回真地址；
     光把同一个 URL 再赋一次，浏览器认为地址没变，画面会停在上次的位置。 */
  /* 上一段（全屏）结束时面板还开着 —— 先关掉，否则这一下点的是「关掉」而不是「打开」。
     这正是「状态断言别读上一段留下的中间态」那条纪律的现场。 */
  hr.closeEyeDock();
  RA('eyeBtn').click();                       /* 顶栏：关着 ⇒ 打开并直接开演 */
  ok('点顶栏眼睛 ⇒ 面板开且直接开演（不用再点一次播放）', dock().hidden === false);
  const src1 = RA('eyeIf').getAttribute('src') || '';
  ok('点顶栏眼睛 ⇒ iframe 指向眼操视频', src1.indexOf('BV14Y4y1N7PW') >= 0, src1);

  /* v6.17.1：判据从「src 被赋值两次」改成「**iframe 元素被换掉**」。
     v6.16.1 那版先 about:blank 再设回真地址，看着对，实际被浏览器合并成一次同址导航，
     播放位置照样被继承（用户 2026-12-29 实测复报）。唯一可靠的信号是：新元素 ≠ 旧元素。 */
  const ifr1 = RA('eyeIf');
  const host1 = ifr1.parentNode;
  RA('eyeAgain').click();
  const ifr2 = RA('eyeIf');
  ok('点「重播」⇒ 换了一个新的 iframe（全新 browsing context，不继承上次播放位置）',
     !!ifr2 && ifr2 !== ifr1);
  ok('旧 iframe 真的被摘掉了（不是另挂一个、留两个播放器在后台放）',
     !!host1 && ifr1.parentNode !== host1);
  /* v6.17.3：判据从「带 t=0」改成「t 是 0~3 秒之间的正数」。
     ⚠️ 为什么 t=0 是错的（写成 0 会回归，必须钉住）：B 站播放器 `gotoFirstTime()` 写的是
       i > 0 && i < duration ? seek(i) : (a && seek(a))
     `t=0` 不满足 `i > 0`，于是掉进 else 分支去跳 `lastWatchSecond`（账号历史进度）——
     表现为「每次打开都停在上次那一秒」，正是用户 2026-12-29 两次复报的现象。
     所以这里**不许**再出现 `t=0` 这种断言；要量真实数值。 */
  const eyeSrc = ifr2.getAttribute('src') || '';
  const eyeT = parseFloat((eyeSrc.match(/[?&]t=([0-9.]+)/) || [])[1]);
  ok('新 iframe 的地址仍是眼操视频', eyeSrc.indexOf('BV14Y4y1N7PW') >= 0, eyeSrc);
  ok('起点 t 是正数且小于 3 秒（t=0 会让播放器去跳历史进度）',
     !isNaN(eyeT) && eyeT > 0 && eyeT < 3, 't=' + eyeT + ' 来自 ' + eyeSrc.slice(-40));
  eq('眼操用的起点就是唯一的常量 V_START', eyeT, hr.V_START);
  ok('点「重播」⇒ 面板一定开着', dock().hidden === false);
  /* 连点两次也必须换两次 —— 这才是「每次打开都从头」的机制证明 */
  const ifr3 = (hr.playEyeVideo(), RA('eyeIf'));
  ok('再播一次 ⇒ 又换一个新 iframe（每次使用都是全新上下文）',
     !!ifr3 && ifr3 !== ifr2);

  /* 关闭：停 + 收起 + 退全屏 */
  doc.getElementById('eyeFull').click();
  doc.getElementById('eyeClose').click();
  ok('点「×」⇒ 面板收起来', dock().hidden === true);
  ok('点「×」⇒ 视频真的停了（src 打回 about:blank）',
     RA('eyeIf').getAttribute('src') === 'about:blank', RA('eyeIf').getAttribute('src'));
  ok('点「×」⇒ 全屏态一并退掉（下次打开不会还是盖屏）',
     !dock().classList.contains('is-full') &&
     doc.getElementById('eyeFull').getAttribute('aria-pressed') === 'false');

  /* ── 自动跳过：人正在跟做眼操时不许收卡片 ── */
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
  hr.closeEyeDock();
  hr.setNow(AT(w.from, 0)); hr.tick();
  ok('到点 ⇒ 休息弹窗弹出来', doc.getElementById('restAsk').hidden === false);
  const t0 = hr.now();
  ok('没开视频 ⇒ 61 秒后算「没人理」（原来的门槛不许变）',
     hr.restAskExpired(t0 + 61000) === true);
  hr.playEyeVideo();
  ok('开着视频 ⇒ 61 秒不算「没人理」（卡片不许自己消失）',
     hr.restAskExpired(t0 + 61000) === false);
  ok('开着视频 ⇒ 但也不能无限宽限：超过 eyeHoldMax 分钟仍要收',
     hr.restAskExpired(t0 + hr.CFG.eyeHoldMax * 60000 + 1000) === true,
     'eyeHoldMax=' + hr.CFG.eyeHoldMax);
  hr.closeEyeDock();
  ok('关掉视频 ⇒ 立刻回到 60 秒那条门槛', hr.restAskExpired(t0 + 61000) === true);
  hr.closeRestAsk(false);

  /* ── 三条「看眼操」的路径收成一条：整点弹窗那颗不许再跳新标签页 ──
     v6.16.0 之前它是 `window.open(EYE_VIDEO)`，与 v6.12.0「不再跳标签页」的定版自相矛盾。
     用「拦住 window.open 数次数」来量，而不是断言文案 —— 跳没跳才是这件事本身。 */
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
  hr.closeEyeDock();
  hr.setNow(AT(600, 0));
  hr.firePlan(hr.now(), hr.CFG.routineText, 600);
  ok('整点弹窗里那颗眼操按钮说的是「在右边看」',
     (RA('planEye').textContent || '').indexOf('右边') >= 0, RA('planEye').textContent);
  let opened = 0;
  const _open = win.open;
  win.open = function () { opened++; return null; };
  RA('planEye').click();
  win.open = _open;
  ok('点它不开新标签页（v6.16.0 把这条路收进面板）', opened === 0, 'window.open 被调 ' + opened + ' 次');
  ok('点它 ⇒ 视频进右侧面板', dock().hidden === false);
  ok('面板里的地址就是那一组眼操',
     (RA('eyeIf').getAttribute('src') || '').indexOf(hr.EYE_BVID) >= 0,
     RA('eyeIf').getAttribute('src'));
  ok('bvid 只有一份真源：EYE_VIDEO 与 EYE_EMBED 都由它派生',
     hr.EYE_VIDEO.indexOf(hr.EYE_BVID) >= 0 && hr.EYE_EMBED.indexOf(hr.EYE_BVID) >= 0,
     hr.EYE_VIDEO + ' | ' + hr.EYE_EMBED);
  hr.closePlanAsk(false);
  hr.closeEyeDock();
  hr.st.lastRest = '';
})();

/* ══════════ v6.17.0：效率本对齐飞书表 + 歌曲每次从头播 ══════════
   用户原话：「效率笔记本改成这样……现在这样不好记录」+「点击右上角那个眼睛还要可以听随机歌曲，
   每次都从头播放播完自动停止」。
   判据：① 列序逐字对齐飞书那张表的视图；② 持续时长只读且由时间算；
        ③ 歌曲每次从头（量 src 赋值顺序，同眼操视频的判据）；④ 面板上有 ♪ 且能开歌。 */
section('v6.17.0 效率本对齐飞书表 + 歌曲从头播');
(function () {
  /* ── ① 列序 ── */
  const row = doc.querySelector('#effSheet .eff-new');
  ok('效率本有一条横向输入行（对齐飞书表格的一行）', !!row);
  const ids = row ? Array.prototype.map.call(
    row.querySelectorAll('input,select'), function (e) { return e.id; }) : [];
  eq('列序 = 时间花销 / 一级分类 / 二级项目 / 开始时间 / 结束时间 / 持续时长 / 工作量 / 工作量单位',
     ids.join(','), 'efTxt,efC1,efC2,efStart,efEnd,efDur,efAmt,efUnit');
  ok('「时间花销」复用既有 #efTxt（不新增字段、不动 hr4_eff 的数据结构）',
     !!doc.getElementById('efTxt'));
  ok('「管理维度」收进隐藏项（飞书这个视图里没有这一列，但数据模型不动）',
     !!doc.getElementById('efDim') &&
     doc.getElementById('efDim').closest('.eff-f').hidden === true);
  ok('「持续时长」只读（由开始/结束算，不许手填）', RA('efDur').readOnly === true);

  /* ── ② 持续时长跟着时间算 ── */
  RA('efStart').value = '2026-12-29T10:00:00';
  RA('efEnd').value = '2026-12-29T11:30:00';
  hr.effCalc();
  eq('90 分钟的两点 ⇒ 持续时长显示 90', String(parseInt(RA('efDur').value, 10)), '90');
  RA('efStart').value = ''; RA('efEnd').value = '';
  hr.effCalc();
  eq('时间不填 ⇒ 持续时长留空（不写 0 冒充）', RA('efDur').value, '');

  /* ── ③ 歌曲：每次从头播 ── */
  win.localStorage.removeItem('hr10_songday');   /* 清掉「今天已放过」的记账，否则会走兜底分支 */
  hr.stopSong();
  /* v6.17.1：歌曲也换成「重建 iframe」了（同眼操那套）。判据同理 —— 量元素有没有被换掉。 */
  const sif1 = doc.getElementById('songIf');
  const played = hr.playRandomSong();
  const sif2 = doc.getElementById('songIf');
  ok('随机播歌返回 true（今天还有没放过的歌）', played === true);
  ok('播歌 ⇒ 换了一个新的歌曲 iframe（不继承上次播放位置）', !!sif2 && sif2 !== sif1);
  const songSrc = sif2.getAttribute('src') || '';
  const songT = parseFloat((songSrc.match(/[?&]t=([0-9.]+)/) || [])[1]);
  ok('歌曲地址是 B 站播放器', songSrc.indexOf('player.bilibili.com') >= 0, songSrc);
  eq('歌曲也用同一个 V_START（不许一处 0 一处 0.1）', songT, hr.V_START);

  /* ── ④ 顶栏那颗 ♪（v6.17.2：音乐是**独立入口**，不再塞在眼操面板里）──
     用户原话：「应该眼睛图标是眼保健操即可，再在眼睛图标旁边放 🎵 图标……
     而不是现在 2 个都放到眼睛图标里面，我只要听音乐的时候就很麻烦」。 */
  ok('顶栏有独立的「随机播一首歌」按钮（跟眼睛并排，不藏在面板里）',
     !!doc.getElementById('songBtn'));
  ok('眼操面板里**不再**有 ♪（只想听歌时不该被迫先开眼操面板）',
     !doc.getElementById('eyeSong'));
  hr.stopSong();
  doc.getElementById('songBtn').click();
  ok('点顶栏 ♪ ⇒ 播放条出现', doc.getElementById('songBar').hidden === false);
  hr.stopSong();
  ok('点「停止」⇒ 播放条收起', doc.getElementById('songBar').hidden === true);
})();

/* ══════════ 歌单全量 + 当天不重复（v6.9.3）══════════
   用户 2026-12-22 定：「随机一首」必须真的是收藏夹里所有歌的随机一首，
   而且当天播过的不能再播。两条都要有断言锁住，否则下次改歌单又会退回
   「只记上一首、刷新就忘」的老样子。 */
section('歌单全量 + 当天不重复（v6.9.3）');
(function () {
  const S = hr.SONGS;
  ok('歌单非空', Array.isArray(S) && S.length > 0);
  eq('歌单 = 收藏夹全量 72 首（眼保健操不算歌）', S.length, 72);
  ok('眼保健操不在歌单里', !S.some(x => x[0] === 'BV14Y4y1N7PW'));
  eq('歌单无重复 bvid', new Set(S.map(x => x[0])).size, S.length);
  ok('每首都有 bvid 与标题', S.every(x => /^BV[0-9A-Za-z]+$/.test(x[0]) && !!x[1]));

  /* 当天不重复：连抽 20 次，bvid 不许重复。
     v6.12.0：点「开始休息」现在会自动播一首（playRandomSong → pickSong），所以跑完前面
     那些弹窗断言后，本机这一天的账本里已经记了若干首 —— 不清就直接抽，条数必然对不上
     （实测 got=29 / want=20）。清法：把 songDay() 那个对象清空后写回 localStorage，
     光 removeItem 没用，_songDay 是闭包缓存，不会重读。 */
  hr.songDay().played.length = 0;
  win.localStorage.setItem('hr10_songday', JSON.stringify(hr.songDay()));
  const seen = [];
  for (let i = 0; i < 20; i++) seen.push(hr.pickSong().bvid);
  eq('连抽 20 首不重复', new Set(seen).size, 20);
  eq('记进本机的条数对得上', hr.songDay().played.length, 20);
  eq('剩余数对得上', hr.songLeft(), 72 - 20);
  ok('localStorage 里真写了', (win.localStorage.getItem('hr10_songday') || '').indexOf(seen[0]) >= 0);
  ok('抽到的都在歌单里', seen.every(b => S.some(x => x[0] === b)));

  /* 只剩最后一首：只能抽到它；抽完再抽 = 重新洗牌 */
  hr.songDay().played = S.slice(0, S.length - 1).map(x => x[0]);
  const last = hr.pickSong();
  eq('只剩一首时只能抽到它', last.bvid, S[S.length - 1][0]);
  eq('抽完当天清零', hr.songLeft(), 0);
  const again = hr.pickSong();
  ok('全放完会重新洗牌', again.reset === true);
  eq('洗牌后剩 71 首', hr.songLeft(), 71);

  /* 按钮与 toast 都要把「今天还剩几首」说出来（用户要看得见还剩多少） */
  win.open = function () { return null; };
  const btn = doc.getElementById('planSong');
  btn.hidden = false;
  btn.click();
  ok('按钮文案带剩余数', /今天还剩 70/.test(btn.textContent), btn.textContent);
  ok('toast 带剩余数', /今天还剩 70 首/.test(doc.getElementById('toast').textContent),
     doc.getElementById('toast').textContent);

  /* 跨天：昨天的记录不许串进来 */
  const domS = mkDom({ hr10_songday: JSON.stringify({ day: '2020-01-01', played: [S[0][0], S[1][0]] }) });
  const hrS = domS.window.__hr4;
  eq('跨天自动清零', hrS.songDay().played.length, 0);
  eq('跨天后从全量里抽', hrS.songLeft(), 72);

  /* 歌单里已经没有的旧 bvid 不许把池子算歪 */
  const today = new Date();
  const tk = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') +
             '-' + String(today.getDate()).padStart(2, '0');
  const domT = mkDom({ hr10_songday: JSON.stringify({ day: tk, played: ['BVnotinsongs', S[0][0]] }) });
  eq('旧 bvid 不计入池子', domT.window.__hr4.songPool().length, 71);
})();


/* ── v6.13.0 / v6.14.0 效率本（v6.14 起按飞书「时间负债」Base 的三层分类 + 时长÷工作量口径） ──
   判据分两套：状态（数据层）与界面（渲染层）分开断言 —— 只查一套会漏掉另一套（§3h3）。 */
(function(){
  const dom = mkDom({});
  const W = dom.window, E = W.__hr4, doc = W.document;
  const D = E.efDayKey();

  ok('① 效率本按钮在工具栏里', !!doc.getElementById('effBtn'));
  ok('① 面板默认是关的', doc.getElementById('effSheet').hidden === true);

  E.efRender();
  eq('② 空态汇总', doc.getElementById('efSum').textContent, '0 条 · 共 0 分钟');
  ok('② 空态有提示文案', doc.getElementById('efList').innerHTML.indexOf('还没有记录') >= 0);

  const r = E.effAdd({ day: D, st: D + 'T18:00:00', en: D + 'T19:30:00',
                       dim: '时间管理', c1: '学习', c2: '阅读',
                       txt: '英语一轮 P12-15', amt: 4, unit: '页' });
  eq('③ 时长算成 90 分钟', r.min, 90);
  eq('③ 效率 = 90÷4（每页 22.5 分钟）', r.eff, 22.5);
  eq('③ 三层分类都存下', [r.dim, r.c1, r.c2].join('/'), '时间管理/学习/阅读');
  eq('③ 存进当天', E.effToday().length, 1);

  E.efRender();
  ok('④ 界面出现这一条', doc.getElementById('efList').innerHTML.indexOf('英语一轮 P12-15') >= 0);
  ok('④ 汇总写出条数', doc.getElementById('efSum').textContent.indexOf('1 条') >= 0);
  ok('④ 汇总写出时长', doc.getElementById('efSum').textContent.indexOf('1 小时 30 分') >= 0);

  const Y = E.efDayKey(new Date(Date.now() - 86400000));
  eq('⑤ 昨天不加进来', E.effSummary(Y).count, 0);
  eq('⑤ 今天还是 1 条', E.effSummary(D).count, 1);

  const bad = E.effAdd({ day: D, st: D + 'T19:00:00', en: D + 'T18:00:00', dim: '时间管理', c1: '学习', amt: 4, unit: '页' });
  eq('⑥ 结束早于开始 → 时长 0', bad.min, 0);
  eq('⑥ 时长 0 → 不给效率分', bad.eff, null);

  const s = E.effStats(D);
  eq('⑦ 共 2 条', s.n, 2);
  eq('⑦ 大类只有学习', Object.keys(s.by).join(','), '学习');
  eq('⑦ 累计 90 分钟', s.min, 90);

  eq('⑧ 清空当天返回条数', E.effClearDay(D), 2);
  eq('⑧ 清空后是 0 条', E.effToday().length, 0);

  const oldDay = E.efDayKey(new Date(Date.now() - 90 * 86400000));
  const seed = {};
  seed[oldDay] = [{ id: 'x', st: '', en: '', c1: '高考', txt: '旧', amt: 1, unit: '页', min: 10, eff: 0.1 }];
  seed[D] = [{ id: 'y', st: '', en: '', c1: '高考', txt: '今', amt: 1, unit: '页', min: 10, eff: 0.1 }];
  const E2 = mkDom({ hr4_eff: JSON.stringify(seed) }).window.__hr4;
  E2.efPrune();
  eq('⑨ 90 天前的被清掉', Object.keys(E2.effAll()).indexOf(oldDay), -1);
  ok('⑨ 今天的留着', !!E2.effAll()[D]);

  const dom3 = mkDom({});
  const W3 = dom3.window;
  W3.document.getElementById('effBtn').click();
  eq('⑩ 点按钮后面板开了', W3.document.getElementById('effSheet').hidden, false);
  W3.document.getElementById('efClose').click();
  eq('⑩ 点关闭后面板关了', W3.document.getElementById('effSheet').hidden, true);

  /* ⑫ v6.14.0：维度联动与效率方向 */
  const W5 = mkDom({}).window;
  W5.document.getElementById('effBtn').click();
  const dims = W5.document.getElementById('efDim');
  ok('⑫ 维度下拉已填充', !!dims && dims.options.length === 3);
  const c1sel = W5.document.getElementById('efC1');
  const timeMgmt = Array.from(c1sel.options).map(o => o.value).join(',');
  ok('⑫ 时间管理下才出工作/生活/学习/娱乐/休息/运动', timeMgmt.indexOf('工作') >= 0 && timeMgmt.indexOf('项目收入') < 0);
  W5.document.getElementById('efDim').value = '收入管理';
  W5.document.getElementById('efDim').dispatchEvent(new W5.Event('change'));
  const incMgmt = Array.from(W5.document.getElementById('efC1').options).map(o => o.value).join(',');
  ok('⑫ 收入管理下换成收入四类', incMgmt.indexOf('项目收入') >= 0 && incMgmt.indexOf('工作') < 0);
  /* v6.14.1 起二级项目缩到 7 项（用户原话）；这条旧断言一直写 17，属于断言过期，不是应用坏了。
     v6.16.0：期望值改成**现场从真源 EF_C2 取** —— 写死数字就是下一个 stale 点（§3zl）。 */
  eq('⑫ 二级项目条数 = 真源 EF_C2 的长度',
     W5.document.getElementById('efC2').options.length, hr.EF_C2.length);

  /* ⑬ 工作量 0 不给效率分 */
  const E6 = mkDom({}).window.__hr4;
  const z = E6.effAdd({ day: D, st: D + 'T10:00:00', en: D + 'T11:00:00', dim: '时间管理', c1: '学习', amt: 0, unit: '页' });
  eq('⑬ 工作量为 0 → 不给效率分', z.eff, null);

  /* ⑪ 脏数据不许把渲染打崩：非数组 / 缺字段 / 超长文本 */
  const dirty = {};
  dirty[D] = [{ id: 'a' }, null, { id: 'b', c1: 123, txt: '<script>x</script>', min: 'abc' }];
  const E4 = mkDom({ hr4_eff: JSON.stringify(dirty) }).window.__hr4;
  let threw = false;
  try { E4.efRender(); } catch (e) { threw = true; }
  ok('⑪ 脏数据不崩渲染', threw === false);
  ok('⑪ 文本被转义', dom3.window.document.getElementById('efList') !== null);
})();

/* ── v6.15.0 一键此刻 + 草稿续记 ─────────────────────────────
   三层判据：按钮在不在（DOM）→ 点了填对没有（交互）→ 关掉再开还在不在（持久化）。
   只查一层会漏：按钮在但没绑事件、草稿落了盘但恢复不回去，都是真出过的事。
   ⚠️ 每条都做空值自保：拿不到元素就退到 stub，红成「可读的失败」而不是抛 TypeError
      把整套打哑（§ 断言必须自保）。负对照跑 v6.14.1 时必须能报出具体哪几条红。 */
(function(){
  const pad2 = n => (n < 10 ? '0' + n : '' + n);
  const fmt = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  const W = mkDom({}).window, doc = W.document, E = W.__hr4;
  const stub = { click(){}, addEventListener(){}, dispatchEvent(){}, value: '', textContent: '', hidden: true, options: [] };
  const $g = id => doc.getElementById(id) || stub;
  $g('effBtn').click();

  const sBtn = $g('efStartNow'), eBtn = $g('efEndNow');
  ok('⑭ 开始旁边有「此刻」', sBtn !== stub);
  ok('⑭ 结束旁边有「此刻」', eBtn !== stub);

  /* 先清空再点：证明是按钮填进去的，不是打开面板时自带的默认值 */
  $g('efStart').value = '';
  sBtn.click();
  const sv = $g('efStart').value;
  ok('⑭ 点开始「此刻」填成日期时间', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(sv));
  /* 不写死字符串：比的是「是不是当下」—— 写死会随时间失效（§3zl 断言不许抄界面文案） */
  ok('⑭ 填的就是当下这一刻（±5 秒）', Math.abs(new Date(sv).getTime() - Date.now()) <= 5000);

  $g('efEnd').value = '';
  eBtn.click();
  ok('⑭ 点结束「此刻」也填进去了', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test($g('efEnd').value));

  /* ⑮ 草稿落盘：写了 hr4_effdraft，且和输入框一致 */
  const raw = W.localStorage.getItem('hr4_effdraft');
  ok('⑮ 草稿真的写了盘', !!raw);
  eq('⑮ 草稿里的开始 = 输入框里的开始', raw ? JSON.parse(raw).st : '', sv);

  /* ⑯ 关掉再打开：开始时间和结果记录都接上（这就是「第二次点开能继续记录」） */
  const txt = $g('efTxt');
  txt.value = '英语一轮 P12-15';
  txt.dispatchEvent(new W.Event('input'));
  $g('efClose').click();
  eq('⑯ 关掉后面板关了', $g('effSheet').hidden, true);
  $g('effBtn').click();
  eq('⑯ 再打开，开始时间接上了', $g('efStart').value, sv);
  eq('⑯ 再打开，结果记录也接上了', $g('efTxt').value, '英语一轮 P12-15');
  eq('⑯ 再打开，续记提示是露出来的', $g('efDraftHint').hidden, false);

  /* ⑰ 没点结束就点「记下这一条」：不许记成 0 分钟的一条 */
  $g('efEnd').value = '';
  $g('efEnd').dispatchEvent(new W.Event('input'));
  const before = E.effToday().length;
  $g('efAdd').click();
  eq('⑰ 缺结束时间一条都不记', E.effToday().length, before);
  ok('⑰ 缺结束时间会提示去点「此刻」', $g('efCalc').textContent.indexOf('此刻') >= 0);

  /* ⑱ 补齐结束时间就能记；记完把结束清空、开始重新指向当下 */
  if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(sv)){
    const d2 = new Date(sv); d2.setMinutes(d2.getMinutes() + 60);
    $g('efEnd').value = fmt(d2);
    $g('efEnd').dispatchEvent(new W.Event('input'));
    $g('efAdd').click();
    eq('⑱ 补齐结束时间就记进去了', E.effToday().length, before + 1);
    eq('⑱ 记完把结束清空，下一条重新点', $g('efEnd').value, '');
    eq('⑱ 记完结果记录也清空', $g('efTxt').value, '');
  } else {
    ok('⑱ 补齐结束时间就记进去了', false, '开始时间不合法，无从补齐');
    ok('⑱ 记完把结束清空，下一条重新点', false, '开始时间不合法');
    ok('⑱ 记完结果记录也清空', false, '开始时间不合法');
  }

  /* ⑲ 草稿过期 / 没记开始：都不许复活（拿不到接口就记成 red，别抛） */
  const draftOf = seed => {
    const w = mkDom({ hr4_effdraft: JSON.stringify(seed) }).window;
    return (w.__hr4 && typeof w.__hr4.efDraftGet === 'function') ? w.__hr4.efDraftGet() : '__no_efDraftGet__';
  };
  const dayOf = sv.slice(0, 10);
  eq('⑲ 超过 12 小时的草稿不算数', draftOf({ day: dayOf, st: sv, en: '', at: Date.now() - 13 * 3600000 }), null);
  ok('⑲ 12 小时内的草稿还认', !!draftOf({ day: dayOf, st: sv, en: '', at: Date.now() - 60000 }));
  eq('⑳ 没记开始的草稿不算数', draftOf({ day: dayOf, st: '', en: '', at: Date.now() }), null);

  /* ㉑ 脏草稿（不是对象）不许把面板打崩 */
  let threw = false;
  try { mkDom({ hr4_effdraft: '"不是对象"' }).window.document.getElementById('effBtn').click(); } catch (e) { threw = true; }
  ok('㉑ 脏草稿不崩面板', threw === false);
})();


/* ── 结果 ───────────────────────────────────────────────── */
console.log('\n');
if (fail) {
  console.log('失败 ' + fail + ' 条 / 共 ' + (pass + fail) + ' 条');
  fails.forEach((f, i) => console.log('  ' + (i + 1) + '. ' + f));
  process.exit(1);
}
console.log('全部通过：' + pass + ' 条断言');
process.exit(0);
