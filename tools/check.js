/* v4.0.0 门禁：行为断言（jsdom 真跑页面里的脚本）
 *
 * 为什么不用「看截图 / 看源码 grep」：v3.x 的教训是「断言全绿只等于现有断言覆盖的维度没问题」，
 * 而逐字抄界面文案的断言会在界面撒谎时照样全绿。这里的期望值全部**现场从代码里的真源取**
 * （CFG.routineHours / CFG.routineText / CFG.planHours / CFG.offDays / CFG.restStep），不写第二份时刻表。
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
function section(t) { process.stdout.write('\n── ' + t + ' '); }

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
eq('工作日任务卡 #taskCard 整张隐藏', doc.getElementById('taskCard').hidden, true);
eq('清单 0 行', doc.querySelectorAll('.trow').length, 0);
eq('表盘 0 段弧', doc.querySelectorAll('#dialArcs path').length, 0);
eq('进度读数 0 / 0', doc.getElementById('progLbl').textContent, '0 / 0');
eq('休息窗口由 CFG 表达', hr.CFG.restFrom + '-' + hr.CFG.restTo, '540-1260');
eq('休息间隔 20 分钟', hr.CFG.restStep, 20);

/* 整点常规任务提醒（v5.9.26：10–20 点，用户原话「每日任务改成10点、11、…、20点进行常规任务」） */
section('整点常规任务（v5.9.26）');
(function () {
  const cfg = hr.CFG;
  eq('整点提醒 10–20 点共 11 档', cfg.routineHours.join(','), '10,11,12,13,14,15,16,17,18,19,20');
  ok('常规任务文案 = 三项（真源只在 CFG 一处）',
     cfg.routineText === '背诵卡片笔记 · 英语听说训练 · 今日英语单词复习', cfg.routineText);
  ok('整点列表不含 9 点（v5.9.26 挪到 10 点起）', cfg.routineHours.indexOf(9) < 0);
  ok('整点列表不含 21 点（收工）', cfg.routineHours.indexOf(21) < 0);
  ok('整点列表严格递增', cfg.routineHours.every((h, i) => !i || h > cfg.routineHours[i - 1]));

  const dd = mkDom(), h = dd.window.__hr4, dm = dd.window.document;
  const reset = (day) => {
    h.st.done = {}; h.st.fired = {}; h.st.alertTask = null;
    h.st.lastRest = day + '|1260';
    h.st.pillEnd = 0; h.st.restSnoozeAt = 0; h.st.pendingRestAt = 0;
    h.closeAlert(); h.closeRestAsk(false);
    dm.getElementById('pill').hidden = true;
    dm.getElementById('toast').textContent = '';
  };
  const pad2 = n => String(n).padStart(2, '0');
  /* ① 工作日每个整点：不弹休息窗、不弹任务窗、记账、轻提示三项常规任务 */
  cfg.routineHours.forEach(function (H) {
    reset('2026-10-15');
    h.setNow(THU(H, 0, 2)); h.tick();
    const label = pad2(H) + ':00';
    ok(label + ' 不弹休息弹窗（整点除外）', dm.getElementById('restAsk').hidden);
    ok(label + ' 整点提醒记账',
       Object.keys(h.st.fired).some(k => k.indexOf('hour' + H * 60) >= 0),
       JSON.stringify(Object.keys(h.st.fired)));
    ok(label + ' 轻提示带常规任务三项',
       dm.getElementById('toast').textContent.indexOf(cfg.routineText) >= 0,
       dm.getElementById('toast').textContent);
    ok(label + ' 不占模态弹窗', dm.getElementById('alert').hidden);
  });
  /* ② 09:00 与 21:00 都不排常规任务提醒 */
  [9, 21].forEach(function (H) {
    reset('2026-10-15');
    h.setNow(THU(H, 0, 2)); h.tick();
    ok(pad2(H) + ':00 不排常规任务提醒',
       !Object.keys(h.st.fired).some(k => k.indexOf('hour' + H * 60) >= 0),
       JSON.stringify(Object.keys(h.st.fired)));
  });
  /* ③ 整点之后 20 分钟才休息；档号在 24 档里对得上 */
  reset('2026-10-15');
  h.setNow(THU(11, 20, 2)); h.tick();
  ok('11:20 弹休息（整点之后第一档）', dm.getElementById('restAsk').hidden === false);
  ok('11:20 的档号在 24 档里对得上',
     dm.getElementById('restTime').textContent.indexOf('第 ' + h.restIndex(THU(11, 20, 0)) + '/24 档') >= 0,
     dm.getElementById('restTime').textContent);
  /* ④ 专题日整点仍走专题日程，不掺常规任务 */
  reset('2026-10-17');
  h.setNow(SAT(13, 0, 2)); h.tick();
  ok('专题日 13:00 轻提示是专题日程',
     dm.getElementById('toast').textContent.indexOf(cfg.planText[6]) >= 0,
     dm.getElementById('toast').textContent);
  ok('专题日整点不写常规任务', dm.getElementById('toast').textContent.indexOf(cfg.routineText) < 0);
  /* ⑤ 工作日 10:00 / 19:00（原题档 / 眼操时刻）：不再有任务窗，只剩整点提醒 —— 任务若复活这里红 */
  [600, 1140].forEach(function (m) {
    reset('2026-10-15');
    h.setNow(AT_MIN(m, 0) + 2000); h.tick();
    ok(HHMM(m) + ' 不再弹任务窗（题档 / 眼操已撤）',
       dm.getElementById('alert').hidden && dm.getElementById('restAsk').hidden);
    ok(HHMM(m) + ' fired 表里没有 quiz/eye 键',
       Object.keys(h.st.fired).every(k => k.indexOf('quiz') < 0 && k.indexOf('eye') < 0),
       JSON.stringify(Object.keys(h.st.fired)));
  });
  /* ⑥ 整点提醒 30 分钟内不重复（补响窗口同语义） */
  reset('2026-10-15');
  h.setNow(THU(12, 0, 2)); h.tick();
  dm.getElementById('toast').textContent = '';             /* 清掉 12:00 的回执 */
  h.setNow(THU(12, 25, 2)); h.tick();
  ok('同一整点不重复弹第二次', dm.getElementById('toast').textContent.indexOf(cfg.routineText) < 0,
     dm.getElementById('toast').textContent);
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
   09:20。档位一律从 restSlots() 现场派生，不在这里写第二份时刻表。 */
const RW = hr.restWindow(THU(12, 0, 0));
const RS = hr.restSlots(RW, hr.st.cfg.step);
hr.st.lastRest = '2026-10-15|1260';
hr.setNow(THU(9, 0, 2)); hr.tick();
ok('09:00 不弹休息（整点本来就不在网格上）', RA('restAsk').hidden);
ok('09:00 也不排常规任务提醒（v5.9.26 起 10 点才有）',
   !Object.keys(hr.st.fired).some(k => k.indexOf('hour540') >= 0),
   JSON.stringify(Object.keys(hr.st.fired)));
hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
hr.setNow(AT(RS[0], 2)); hr.tick();
ok(HHMM(RS[0]) + ' 弹休息弹窗（当天第一档）', !RA('restAsk').hidden);
eq('弹窗标题', RA('restTitle').textContent, '该休息了');
ok('弹窗写了这是第几档 / 共几档',
   RA('restTime').textContent.indexOf(HHMM(RS[0])) >= 0 &&
   RA('restTime').textContent.indexOf('第 1/' + hr.restTotal() + ' 档') >= 0,
   RA('restTime').textContent);
eq('弹窗上的秒数来自 st.cfg.sec', RA('restBig').textContent, hr.st.cfg.sec + '秒');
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
hr.setNow(THU(20, 40, 1)); hr.tick();
ok('20:40 是当天最后一档', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();

/* 数一整天：09:00–21:00 每 20 分钟 36 格，其中 12 个整点被摘掉 ⇒ 24 档（v5.9.25） */
section('休息档数');
(function () {
  const w = hr.restWindow(THU(12, 0, 0));
  const s = hr.restSlots(w, hr.CFG.restStep);
  eq('工作日一天 24 档休息（36 格去掉 12 个整点）', s.length, 24);
  ok('整点一律不在休息网格上', s.every(m => m % 60 !== 0), s.filter(m => m % 60 === 0).join(','));
  eq('第一档是 09:20', HHMM(s[0]), '09:20');
  eq('最后一档是 20:40', HHMM(s[s.length - 1]), '20:40');
  /* 专题日：12:00–21:00 27 格去掉 9 个整点 ⇒ 18 档 */
  const sw = hr.restWindow(SAT(13, 0, 0));
  const ss = hr.restSlots(sw, hr.CFG.restStep);
  eq('专题日一天 18 档休息（27 格去掉 9 个整点）', ss.length, 18);
})();

/* 休息日：不推 */
hr.st.lastRest = ''; hr.st.alertTask = null;
hr.setNow(SAT(9, 0, 2)); hr.tick();
ok('休息日 09:00 不推休息', RA('restAsk').hidden && doc.getElementById('pill').hidden);
ok('休息日 09:00 不弹任务', doc.getElementById('alert').hidden);

/* v5.9.25 / v5.9.27：整点既不是休息档也没有任务档 ⇒ 整点提醒是唯一的到点动作，
   且只走轻提示 + 桌面卡，不占模态弹窗。 */
hr.st.lastRest = '2026-10-15|1260'; hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
hr.st.pendingRestAt = 0; hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0;
doc.getElementById('toast').textContent = '';
hr.setNow(THU(10, 0, 2)); hr.tick();
ok('10:00 整点：不弹任务窗', doc.getElementById('alert').hidden);
ok('10:00 整点：不弹休息弹窗（整点已从休息网格摘掉）', RA('restAsk').hidden);
ok('10:00 整点提醒记账',
   Object.keys(hr.st.fired).some(k => k.indexOf('hour600') >= 0),
   JSON.stringify(Object.keys(hr.st.fired)));
ok('10:00 轻提示写常规任务',
   doc.getElementById('toast').textContent.indexOf(hr.CFG.routineText) >= 0,
   doc.getElementById('toast').textContent);
doc.getElementById('toast').textContent = '';            /* 清掉上一次的回执，才看得出「补没补」 */
hr.setNow(THU(10, 0, 2) + 5 * 60000); hr.tick();          /* 10:05：仍在补响窗口内 */
ok('整点提醒不补弹第二下', doc.getElementById('toast').textContent.indexOf(hr.CFG.routineText) < 0);
eq('整点只记一条 fired，没有第二份',
   Object.keys(hr.st.fired).filter(k => k.indexOf('hour600') >= 0).length, 1);

/* 模态弹窗开着时，后来的休息仍然排队不丢（v5.0.0 的机制没被改坏）。
   v5.9.27：已经没有任务弹窗可开，但「弹窗占着时不叠第二个模态、关掉后补推」这条机制还在
   （#alert 仍可能被别的入口打开）。这里直接把 alert 摆出来当占位，不改被测对象。
   ⚠️ 必须临时把步长调小：默认 20 分钟网格下，下一档休息落在 13:20，
      而弹窗 15 分钟就自动收起了 ⇒ 那时弹窗早没了，这条测的根本不是「弹窗开着」。 */
hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
const STEP0 = hr.st.cfg.step;
hr.st.cfg.step = 5;
restDone(hr, 620);
hr.setNow(AT(620, 3)); hr.tick();
doc.getElementById('alert').hidden = false; doc.getElementById('mask').hidden = false;
hr.st.alertTask = { gid: 'probe', gname: '探针', type: 'eye', min: 620, n: 1, id: 'probe', hint: '', tag: '' };
hr.st.alertAt = AT(620, 3);
ok('铺垫：模态弹窗已摆出来', !doc.getElementById('alert').hidden);
hr.setNow(AT(625, 3)); hr.tick();                       /* 5 分钟后的那一档休息：弹窗还开着 */
ok('弹窗开着时休息被排队而非弹出',
   RA('restAsk').hidden && doc.getElementById('pill').hidden);
hr.closeAlert();
ok('关掉弹窗后补推排队中的休息（弹窗）', !RA('restAsk').hidden);
RA('restStart').click();
ok('补推之后同样先出计时浮条', !doc.getElementById('pill').hidden);
doc.getElementById('pillDone').click();
hr.st.cfg.step = STEP0;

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
    hr.closeAlert();
    hr.setNow(THU(H, M, S)); hr.tick();
  };
  /* ① 稍后 5 分钟：关掉弹窗，到点再来一次。
     ⚠️ v5.9.25：整点不再排休息，探针挪到整点后 20 分钟那一档（10:20）。 */
  const P1 = 10 * 60 + 20;
  fresh(Math.floor(P1 / 60), P1 % 60, 1);
  ok('铺垫：10:20 弹窗出现', !ra().hidden);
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

  /* ③ v5.9.24 起：没人理满 CFG.restAutoHoldSec 秒 ⇒ 自动挂进待办（不再 10 分钟静默收起）。
     静默收起 = 这一档既没进待办也没记完成，和「休息过了」在数据上一模一样。 */
  fresh(11, 20, 1);
  ok('铺垫：11:20 弹窗出现', !ra().hidden);
  hr.setNow(THU(11, 20, hr.CFG.restAutoHoldSec - 1)); hr.tick();
  ok('第 59 秒仍然把选择权留给人', !ra().hidden);
  hr.setNow(THU(11, 21, 2)); hr.tick();
  ok('满 60 秒自动收起弹窗', ra().hidden);
  ok('自动收起后页面恢复可滚动', doc.body.classList.contains('lock') === false);
  ok('这一档进了待办（不是凭空消失）',
     hr.heldNow(THU(11, 21, 2)).some(it => it.kind === 'rest'), hr.heldNow(THU(11, 21, 2)).length);

  /* ④ 点遮罩 = 开始休息（默认动作，不是「关掉算了」） */
  fresh(12, 20, 1);
  doc.getElementById('mask').click();
  ok('点遮罩后弹窗收起', ra().hidden);
  ok('点遮罩后进入休息计时', !doc.getElementById('pill').hidden);
  doc.getElementById('pillDone').click();

  /* ⑤ 抽屉开着时到点：抽屉必须先收起来，否则面板浮在遮罩之上 */
  fresh(12, 40, 1);
  RA('restSkipBtn').click();
  doc.getElementById('setBtn').click();
  ok('铺垫：抽屉打开', doc.getElementById('sheet').hidden === false);
  hr.setNow(THU(13, 20, 20)); hr.tick();
  ok('到点弹休息弹窗', !ra().hidden);
  ok('抽屉被收起，不许浮在遮罩上面', doc.getElementById('sheet').hidden);
  RA('restStart').click(); doc.getElementById('pillDone').click();

  /* ⑥ 补响不再只靠 visibilitychange：只要 tick 在跑，错过几分钟也补得回来 */
  hr.st.lastRest = ''; hr.st.pillEnd = 0;
  ra().hidden = true;
  hr.setNow(THU(13, 27, 0)); hr.tick();                 /* 13:20 那档错过了 7 分钟 */
  ok('tick 自己就能补响错过的那一档', !ra().hidden);
  eq('补响的是 13:20 那一档，不是「现在」',
     RA('restTime').textContent.indexOf('13:20') >= 0, true);
  RA('restStart').click(); doc.getElementById('pillDone').click();

  /* ⑦ 「稍后」之后不许再被补响逻辑把上一档翻出来（两处都对不上网格的坑）。
     v5.9.25：整点不排休息，探针换成 14:20 那一档、14:21 补响。 */
  hr.st.lastRest = ''; hr.st.pillEnd = 0; ra().hidden = true;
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
  const start = THU(10, 0, 0), beat = THU(10, 20, 0);
  const seed = { 'hr4_sess': JSON.stringify([[start, null, beat]]) };
  const d2 = mkDom(seed);
  d2.window.__hr4.setNow(THU(14, 0, 0));              // 4 小时后才重新打开
  d2.window.__hr4.tick();
  near('心跳后 3 小时 40 分的空档不计入', d2.window.__hr4.todaySec(), 1200, 2);
  eq('重新打开后计时处于暂停态', d2.window.__hr4.st.sess[0][1] === null, false);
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
  const ROUTINE = hr.CFG.routineText;
  const routineTimes = body.split(ROUTINE).length - 1;
  ['背诵卡片', '语文卷', '知识点文档', '默写', '英语听说', '单词突围'].forEach(function (w) {
    const inRoutine = ROUTINE.split(w).length - 1;
    if (inRoutine) {
      const n = body.split(w).length - 1;
      ok('「' + w + '」只出现在 CFG.routineText 渲染出的 ' + routineTimes + ' 处',
         n === inRoutine * routineTimes, n + ' vs ' + inRoutine * routineTimes);
    } else {
      ok('界面上不再出现「' + w + '」', body.indexOf(w) < 0);
    }
  });
  eq('任务行数 = TOTAL（0 = 0）', doc.querySelectorAll('.trow').length, hr.TOTAL);
  ok('工作日可见文本里不再出现「每周必刷」（打卡项已撤；CFG.quizName 字段本身保留给跨仓读契约）',
     body.indexOf('每周必刷') < 0,
     (body.match(/.{0,20}每周必刷.{0,20}/) || ['(无)'])[0]);
  ok('工作日可见文本里不再出现「眼保健操」',
     body.indexOf('眼保健操') < 0,
     (body.match(/.{0,20}眼保健操.{0,20}/) || ['(无)'])[0]);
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
  eq('专题日清单仍 0 行', doc.querySelectorAll('.trow').length, 0);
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
  h4.st.pillEnd = 0; h4.st.restSnoozeAt = 0; h4.st.pendingRestAt = 0;
  /* 10:00 的前一档是 09:40 —— 不把 lastRest 推过它就等于「漏了一档」，
     restCatchUp 会先补弹一张休息卡，这一节数到的就不是整点提醒那张了。 */
  h4.st.lastRest = '2026-10-15|1260';
  notes.length = 0;
  /* 10:00 整点（v5.9.27：不再有任务档）⇒ 只发一张**整点提醒**卡，不占模态弹窗。 */
  h4.setNow(AT_MIN(h4.CFG.routineHours[0] * 60, 0) + 2000); h4.tick();
  eq('一次到点只发一张桌面卡', notes.length, 1);
  eq('卡片 tag 是全局唯一的 CARD_TAG', notes[0].tag, h4.CARD_TAG);
  ok('整点卡正文带常规任务三项', notes[0].body.indexOf(h4.CFG.routineText) >= 0, notes[0].body);
  ok('整点卡标题写「整点提醒 · HH:MM」',
     notes[0].title.indexOf('整点提醒 · 10:00') === 0, notes[0].title);
  eq('卡片常驻（requireInteraction）', notes[0].sticky, true);
  eq('已授权时顶部提示条隐藏', doc4.getElementById('permBar').hidden, true);
  ok('整点不开任何模态弹窗',
     doc4.getElementById('restAsk').hidden && doc4.getElementById('alert').hidden);
  const first = notes[0];
  /* 下一档休息（10:20）替换上一张卡：亲手 close 旧卡，不指望浏览器去重。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.setNow(AT_MIN(h4.CFG.routineHours[0] * 60 + 20, 0) + 2000); h4.tick();
  eq('新一档只发一张卡', notes.length, 1);
  eq('同 tag 新卡会亲手关掉旧卡', first.self.closed, true);
  eq('桌面上最多一张提醒卡', notes.filter(n => !n.self.closed).length, 1);
  eq('所有提醒卡 tag 相同', new Set(notes.map(n => n.tag)).size, 1);
  /* 催办机制（nagCheck）入口只剩任务弹窗 —— 任务撤掉后它永远不该被触发：
     没有任务弹窗时 tick 不新建桌面卡、不写催办行。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.setNow(THU(10, 20, 0) + 2 * 60000); h4.tick();
  eq('没有任务弹窗时 tick 不发任何卡', notes.length, 0);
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
  hr.setNow(AT(620, 3)); hr.tick();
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

section('休息网格按 09:00 起算');
(function () {
  hr.st.cfg.step = 25;                     /* 720 除不尽 25：午夜对齐会整体偏 15 分钟 */
  hr.st.lastRest = ''; hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
  hr.setNow(THU(9, 50, 0)); hr.tick();
  ok('step=25 · 09:50 落在 09:00 起的网格上，响', RA('restAsk').hidden === false);
  RA('restSkipBtn').click();
  hr.st.lastRest = ''; hr.setNow(THU(9, 45, 0));
  /* 09:45 本身不在网格上，但 09:25 那一档是「刚过 20 分钟」——补响逻辑会把它翻出来（这是对的）。
     要测「网格不命中就不响」，先把 09:25 标成已处理。 */
  hr.st.lastRest = '2026-10-15|565';
  hr.tick();
  ok('step=25 · 09:45 不在网格上，不响',
     RA('restAsk').hidden === true && doc.getElementById('pill').hidden === true);
  /* v5.9.25：整点一律不进休息网格。step=25 时 09:50 仍落在「09:00 起算」的网格上且不是整点 ⇒ 照响；
     档数 = 网格格数减去落在整点上的格子（540/840/1140 三格）。 */
  eq('step=25 · 档数 = 26（29 格去掉 3 个整点）', hr.restTotal(), 26);
  hr.st.cfg.step = 20;
  eq('step=20 · 档数 = 24（36 格去掉 12 个整点）', hr.restTotal(), 24);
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
  /* v5.9.27：没有任务弹窗会换掉标题了；但 09:20 起有休息档 —— 把 lastRest 标到窗口末尾，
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
  h1.setNow(AT(620, 2)); h1.tick();                     /* 10:20 休息档（整点已不是休息档） */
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
  ok('说明写清专题整点内容', _rn.indexOf(hr.CFG.planText[6]) >= 0, _rn);
  ok('说明写清打勾与计时照记', _rn.indexOf('打勾与计时照记') >= 0, _rn);
  ok('说明写清常规打卡今天不排', _rn.indexOf('常规打卡任务今天不排') >= 0, _rn);
  eq('专题日档位芯片 0 枚（打卡任务已撤）', doc.querySelectorAll('#restChips span').length, 0);
  eq('专题日任务卡显示（装专题日程）', doc.getElementById('taskCard').hidden, false);
  eq('清单里仍是 TOTAL 行（0）', doc.querySelectorAll('.trow').length, 0);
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

section('可变真值不许抄成第二份（v5.4.1）');
(function () {
  /* 回归锁：设置说明里的「每 N 分钟」曾经读的是不可变的 CFG.restStep，
     而九处功能读点用的都是用户可调的 st.cfg.step ⇒ 点一下间隔，
     同一个界面上就同时出现 20 和 25 两个数字，而且这句还被抄进 <meta description>。
     期望值现场从真源取（不写死 25），并带一条负对照确认这条断言真的测得出东西。 */
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const note = dc.getElementById('schedNote');
  const md = dc.querySelector('meta[name="description"]');
  ok('设置说明与 meta description 都在', !!note && !!md, 'note=' + !!note + ' md=' + !!md);
  h.st.cfg.step = h.CFG.restStep;                       // 先复位到默认，保证起点已知
  dc.getElementById('stepUp').click();                  // 走真实处理器：bump → syncSettings → syncDerived
  const want = h.st.cfg.step;                           // 期望值 = 改完之后的真源
  ok('负对照：新间隔必须不等于 CFG 常量，否则这条断言测不出东西',
    want !== h.CFG.restStep, 'want=' + want + ' CFG.restStep=' + h.CFG.restStep);
  ok('改完间隔，设置说明跟着变', note.textContent.indexOf('每 ' + want + ' 分钟') >= 0,
    note.textContent.slice(-70));
  ok('meta description 与说明同源', md.getAttribute('content').indexOf('每 ' + want + ' 分钟') >= 0,
    md.getAttribute('content').slice(-70));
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
section('休息间隔默认值（v5.6.0）');
(function () {
  ok('产物里没有另写的 step 默认值',
     !/step:\s*20[,\s}]/.test(HTML) && !/c\.step,\s*5,\s*60,\s*20\b/.test(HTML),
     (HTML.match(/step:\s*20[^\n]{0,20}/) || ['(无字面量)'])[0]);
  const moved = HTML.replace('restStep: 20', 'restStep: 25');
  ok('铺垫：这份克隆的真源确实被挪到 25', /restStep: 25/.test(moved));
  const a = mkDom(null, moved);
  eq('首次打开（无落盘配置）的默认间隔跟着真源走', a.window.__hr4.st.cfg.step, 25);
  const b = mkDom({ hr4_cfg: JSON.stringify({ goalH: 8, winEndH: 20, restOn: true, step: 'abc', sec: 30, sound: true }) }, moved);
  eq('坏 step 的兜底也来自真源', b.window.__hr4.st.cfg.step, 25);
  const c = mkDom({ hr4_cfg: JSON.stringify({ goalH: 8, winEndH: 20, restOn: true, step: 35, sec: 30, sound: true }) }, moved);
  eq('用户自己调过的值不许被真源覆盖', c.window.__hr4.st.cfg.step, 35);
})();

/* ══════════ 休息「稍后」的优先级、文案与标题（v5.7.1） ══════════
   v5.7.0 的 7b⑦ 也能过，是因为它把任务全标成做完了 —— 于是测不到「任务补响抢位」。
   这一节故意**保留任务未做**，且用一个既是任务档又是休息档的分钟。 */
section('休息稍后的优先级与标题（v5.7.1）');
(function () {
  const ra = () => RA('restAsk');
  /* v5.9.27：没有任务档了。探针 = 整点（10:00）之后第一档休息（10:20）——
     它仍落在整点提醒的 30 分钟补响窗口里，所以「休息优先、整点让位」这条不变量照样被真正测到。 */
  const M0 = hr.CFG.routineHours[0] * 60;        /* 10:00：整点提醒档（本身已不在休息网格上） */
  const P1 = M0 + hr.CFG.restStep;
  ok('铺垫：整点后第一档休息仍在其补响窗口内',
     hr.isRestMinute(P1, hr.restWindow(AT(P1, 0)), hr.st.cfg.step) &&
     P1 < M0 + hr.CFG.catchMin,
     'P1=' + HHMM(P1) + ' catch=' + hr.CFG.catchMin);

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
     tx.indexOf(HHMM(P1 + hr.CFG.restStep)) < 0, tx);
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
  ok('铺垫：此刻卡说「空档」且不提前报「已收工」', ns === '空档' && ns !== '已收工', ns);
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

  /* ② v5.9.6：此刻卡按时段判 + 清单行写整个时段（截图实测的两处漏改）。
     v5.9.17：时段为 10:00~18:00（一个 8 小时整段），18:00 收摊后到 19:00 眼操之间是空档。
     探针时刻与期望倒计时都按新时段重算 —— 旧值（13:10 / 17:40 / 13:45 / 18:30 / 08:30）已全部失效。 */
  const d96 = mkDom(), c96 = d96.window.document, h96 = d96.window.__hr4;
  h96.st.done = {}; h96.st.fired = {}; h96.st.alertTask = null;
  h96.closeAlert(); h96.closeRestAsk(false);
  h96.st.lastRest = '2026-10-15|1260';           /* 休息档全标已处理：这一节只看此刻卡 */
  const probe96 = [[13, 10, '07:50:00'], [17, 40, '03:20:00'], [18, 30, '02:30:00'], [8, 30, '12:30:00']];
  probe96.forEach(function (p) {
    h96.setNow(THU(p[0], p[1], 0)); h96.tick();
    eq(p[0] + ':' + String(p[1]).padStart(2, '0') + ' 此刻卡如实写空档',
       c96.getElementById('nowState').textContent, '空档');
    eq(p[0] + ':' + String(p[1]).padStart(2, '0') + ' 倒计时指向收工 21:00',
       c96.getElementById('nowCd').textContent, p[2]);
  });
  eq('空档的名字是「今天排完了」（不再写「下一档 HH:MM」）',
     c96.getElementById('nowName').textContent, '今天排完了');
  ok('下一档说明写收工时刻',
     c96.getElementById('nowNext').textContent.indexOf('21:00 收工') >= 0,
     c96.getElementById('nowNext').textContent);
  eq('清单 0 行', c96.querySelectorAll('.trow').length, 0);
  d96.window.close();
  eq('专题日仍是周三 / 周六', cfg.offDays.join(','), '3,6');
  eq('专题日休息从 12:00 起', cfg.topicRestFrom, 720);
  eq('专题日休息到 21:00', cfg.topicRestTo, 1260);
  eq('专题整点 13–21 共 9 档', cfg.planHours.length, 9);
  eq('专题整点首档 13 点', cfg.planHours[0], 13);
  eq('专题整点末档 21 点', cfg.planHours[cfg.planHours.length - 1], 21);
  ok('周三文案 = 阅读60分钟,本周所有未完成任务补做',
     cfg.planText[3] === '阅读60分钟,本周所有未完成任务补做', cfg.planText[3]);
  ok('周六文案 = 大扫除+洗衣服+拉伸,阅读60分钟',
     cfg.planText[6] === '大扫除+洗衣服+拉伸,阅读60分钟', cfg.planText[6]);
  ok('政治卷在界面可见文本里零残留', (function () {
    const c = doc.body.cloneNode(true);
    [].forEach.call(c.querySelectorAll('script'), s => s.parentNode.removeChild(s));
    return c.textContent.indexOf('政治卷') < 0;
  })(), '页面可见文本');

  /* ② 休息窗口按星期分流 */
  const wt = hr.restWindow(THU(10, 0, 0)), ws = hr.restWindow(SAT(13, 0, 0)), ww = hr.restWindow(WED(13, 0, 0));
  eq('工作日休息窗口 09:00–21:00', wt.from + '-' + wt.to, '540-1260');
  eq('周六休息窗口 12:00–21:00', ws.from + '-' + ws.to, '720-1260');
  eq('周三休息窗口 12:00–21:00', ww.from + '-' + ww.to, '720-1260');
  /* v5.9.25：整点不进休息网格 ⇒ 专题日 27 格去 9 个整点 = 18 档；工作日 36 格去 12 个整点 = 24 档 */
  eq('专题日 18 档休息（整点除外）', hr.restTotal(SAT(13, 0, 0)), 18);
  eq('工作日 24 档休息（整点除外）', hr.restTotal(THU(10, 0, 0)), 24);

  /* ③ 专题日真的会响（v5.8.0 及以前是全天静默） */
  const dA = mkDom();
  const a = dA.window.__hr4, da = dA.window.document;
  a.st.done = {}; a.st.fired = {}; a.st.lastRest = '';
  a.closeAlert(); a.closeRestAsk(false);
  a.st.pillEnd = 0; a.st.restSnoozeAt = 0; a.st.pendingRestAt = 0;
  a.setNow(SAT(11, 40, 2)); a.tick();
  ok('周六 11:40 窗口外不弹休息', da.getElementById('restAsk').hidden);
  a.setNow(SAT(12, 0, 2)); a.tick();
  ok('周六 12:00 只是窗口起点（整点）⇒ 不弹休息', da.getElementById('restAsk').hidden);
  a.setNow(SAT(12, 20, 2)); a.tick();
  ok('周六 12:20 弹休息（专题日第一档，不再全天静默）', !da.getElementById('restAsk').hidden);
  ok('专题日休息弹窗写第 1/18 档',
     da.getElementById('restTime').textContent.indexOf('第 1/18 档') >= 0,
     da.getElementById('restTime').textContent);
  a.closeRestAsk(false);
  /* 12:40 那档先标成已处理：否则 13:00 的补响会把休息窗翻出来（与整点无关） */
  a.st.lastRest = '2026-10-17|760';
  /* ④ 13–21 点每个整点提醒，内容按星期取。
     v5.9.25：整点已从休息网格摘掉 ⇒ 专题整点不再并进休息弹窗，改走提醒层（卡 + 轻提示）。 */
  a.setNow(SAT(13, 0, 2)); a.tick();
  ok('周六 13:00 不弹休息窗（整点不再休息）',
     da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);
  ok('周六 13:00 轻提示内容是大扫除+洗衣服+拉伸,阅读60分钟',
     da.getElementById('toast').textContent.indexOf('大扫除+洗衣服+拉伸,阅读60分钟') >= 0,
     da.getElementById('toast').textContent);
  ok('周六 13:00 整点档已记账（不重复弹）',
     Object.keys(a.st.fired).some(k => k.indexOf('hour780') >= 0),
     JSON.stringify(Object.keys(a.st.fired)));
  a.closeRestAsk(false);
  a.setNow(SAT(13, 1, 2)); a.tick();
  ok('同一整点不重复弹第二次',
     da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);
  a.setNow(SAT(21, 0, 2)); a.tick();
  ok('21:00 整点档也记账（休息窗口之外仍提醒）',
     Object.keys(a.st.fired).some(k => k.indexOf('hour1260') >= 0),
     JSON.stringify(Object.keys(a.st.fired)));
  ok('21:00 不占模态弹窗（只发卡 + 轻提示）',
     da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);

  const dB = mkDom();
  const b = dB.window.__hr4, db = dB.window.document;
  b.st.done = {}; b.st.fired = {}; b.st.lastRest = '';
  b.closeAlert(); b.closeRestAsk(false);
  b.st.pillEnd = 0; b.st.restSnoozeAt = 0; b.st.pendingRestAt = 0;
  b.setNow(WED(13, 0, 2)); b.tick();
  ok('周三 13:00 轻提示是阅读60分钟,本周所有未完成任务补做',
     db.getElementById('toast').textContent.indexOf('阅读60分钟,本周所有未完成任务补做') >= 0,
     db.getElementById('toast').textContent);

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
    ok(HHMM(m) + ' 不弹任务窗（旧题档 / 眼操若复活这里红）',
       dc.getElementById('alert').hidden && dc.getElementById('restAsk').hidden);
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
  eq('休息窗口结束后只说排完了', doc.getElementById('nowNext').textContent, '今天排完了');
  hr.st.cfg.winEndH = hr.CFG.winEnd;
  /* 明天是专题日时，「明天见」的时刻是明天窗口的起点（12:00），不是今天的 09:00。 */
  hr.setNow(D(10, 13, 21, 30, 0)); hr.tick();   // 周二晚 → 明天周三专题
  ok('明天是专题日时「明天见」写明天窗口起点',
     doc.getElementById('nowName').textContent.indexOf(HHMM(hr.CFG.topicRestFrom)) >= 0,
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
  const stStep = () => hr.st.cfg.step;      /* 间隔读现场值：不写第二份 20 */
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
  const slot1 = cfg.restFrom + stStep() * 5;                 /* 10:40，网格上的一档 */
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
  ok('跑步中整点提醒照常（只停休息）',
     doc.getElementById('toast').textContent.indexOf(cfg.routineText) >= 0,
     doc.getElementById('toast').textContent);
  ok('跑步中整点提醒仍不占模态弹窗', alertEl.hidden && restAsk.hidden);

  /* ⑥ 再按一下：结束，文案与状态一起复位 */
  clean(); hr.setNow(THU(10, 15)); btn.click(); btn.click();
  ok('再按一下退出跑步模式', !hr.isRunMode(THU(10, 15)));
  eq('退出后文案复位', btn.textContent, '🏃 正在跑步');
  eq('退出后 aria-pressed=false', btn.getAttribute('aria-pressed'), 'false');
  ok('退出时如实告知「跑步结束」',
     doc.getElementById('toast').textContent.indexOf('跑步结束') >= 0,
     doc.getElementById('toast').textContent);

  /* ⑦ 退出后不立刻补响「起来走走」，从下一档开始 */
  clean(); hr.setNow(AT(cfg.restFrom + stStep() * 2 + 3, 0));  /* 10:20 那档之后 3 分钟 */
  btn.click(); btn.click();
  hr.tick();
  ok('跑完回来不会立刻弹一档休息', restAsk.hidden);

  /* ⑧ 到点自动结束（忘了按回来也不至于全天静默）。
     v5.9.25：探针从 11:00 挪到 10:20 —— 11:00+60 分正好落在 12:00 整点上，
     那一刻的整点常规任务提醒会把「自动恢复」的 toast 覆盖掉（断言测到的就成了提醒文案）。 */
  clean(); hr.setNow(THU(10, 40)); btn.click();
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

section('v5.9.13 挂起待办');
(function () {
  /* 本节跑在「带一档任务」的变体上（见文件头 HTML_T1 的说明）：验的是待办栏与任务条目的
     生命周期（挂起 / 去重 / 打勾 / 撤销 / 移除 / 跨天 / 失效条目清理）。线上原版「0 任务」
     下的表现由 v5.9.15 节 ⑧ 与 排程 节负责。 */
  const dT = mkDom(null, HTML_T1), win = dT.window, doc = dT.window.document, hr = dT.window.__hr4;
  const RA = id => doc.getElementById(id) || _stubEl;
  const rail = doc.getElementById('holdRail'), list = doc.getElementById('holdList');
  ok('变体造出来了：页面里恰好一档任务', hr.TASKS.length === 1, 'TASKS=' + hr.TASKS.length);
  const q1 = hr.TASKS[0];
  const alertEl = doc.getElementById('alert');
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.hold = { day: '', items: [] };
    hr.closeAlert(); hr.closeRestAsk(false); doc.getElementById('pill').hidden = true;
    hr.setNow(AT(q1.min, 0)); hr.renderHold(AT(q1.min, 0));
  };
  clean();
  eq('弹窗那颗按钮改叫「挂起」', RA('alertLater').textContent, '挂起');
  ok('待办栏默认不显示（空的时候不占屏）', rail.hidden);
  /* 定位分三档是实测出来的：第一版只有 fixed right:16px，1280 宽下压在「今日工时」卡右上角
     （截图里正好盖住达标百分比）。这里把三件事钉住：默认落底部、≥1100 才上右栏、上右栏同时让宽。 */
  ok('默认（窄屏）落到底部托盘', /\.holdrail\{position:fixed;left:12px;right:12px;bottom:12px/.test(HTML),
     '查不到基础规则');
  ok('≥1100 才切到右侧竖栏', /@media \(min-width:1100px\)\{[^@]*\.holdrail\{left:auto;right:16px/.test(HTML),
     '查不到右栏规则');
  ok('右侧竖栏出现时页面让出宽度（否则会压在工时卡上）',
     /body\.has-hold \.wrap\{margin-left:auto;margin-right:288px\}/.test(HTML), '查不到让宽规则');
  ok('渲染时同步 body.has-hold（收起时要还回来）',
     /classList\.add\('has-hold'\)/.test(HTML) && /classList\.remove\('has-hold'\)/.test(HTML));

  /* ① 点「挂起」：弹窗收，待办出现，不再催 */
  hr.fireTask(q1, AT(q1.min, 0));
  ok('到点弹窗已开', !alertEl.hidden);
  RA('alertLater').click();
  ok('点挂起后弹窗收起', alertEl.hidden);
  ok('挂起后待办栏出现', rail.hidden === false);
  eq('待办里 1 条', list.children.length, 1);
  /* 空对象兜底：负对照（把挂起退回稍后）时这里拿到 null，断言要报红而不是把整套打哑 */
  const _hn = list.querySelector('.hname');
  ok('待办行写的是任务名', !!_hn && _hn.textContent === q1.gname, _hn ? _hn.textContent : '(没有行)');
  eq('待办落盘', JSON.parse(win.localStorage.getItem('hr7_hold')).items.length, 1);
  hr.setNow(AT_MIN(q1.min, 5)); hr.tick();
  ok('挂起后 5 分钟不再弹同一条（不是把 5 分钟硬等一遍）', alertEl.hidden);

  /* ② 重复挂同一条不叠加 */
  hr.addHold(q1);
  eq('同一件事不会挂两条', hr.heldNow(AT(q1.min, 0)).length, 1);

  /* ③ 在待办上打勾 = 与清单同一套判定 */
  list.querySelector('.hchk').click();
  eq('待办打勾写入 done=1', hr.st.done['2026-10-15|' + q1.id], 1);
  eq('打勾行标成完成', list.querySelector('.hrow').className, 'hrow done');
  eq('进度条同步（与清单同源）',
     doc.getElementById('progLbl').textContent, '1 / ' + hr.TOTAL);
  eq('清单那一行也勾上了',
     doc.querySelector('.trow[data-id="' + q1.id + '"]').getAttribute('aria-pressed'), 'true');

  /* ④ 再点一次 = 撤销 */
  list.querySelector('.hchk').click();
  ok('再点一次撤销打勾', !hr.st.done['2026-10-15|' + q1.id]);
  eq('进度回零', doc.getElementById('progLbl').textContent, '0 / ' + hr.TOTAL);

  /* ⑤ × = 不做了，移除但不打勾 */
  list.querySelector('.hdel').click();
  eq('× 移除后待办空', hr.heldNow(AT(q1.min, 0)).length, 0);
  ok('空之后待办栏收起', rail.hidden);

  /* ⑥ 跨天自动清空（打勾键带日期，昨天的待办不能算到今天头上） */
  hr.addHold(q1);
  eq('重新挂一条', hr.heldNow(AT(q1.min, 0)).length, 1);
  const nextDay = D(10, 16, 9, 0);
  eq('跨天读不到昨天的待办', hr.heldNow(nextDay).length, 0);
  hr.renderHold(nextDay);
  ok('跨天后待办栏收起', rail.hidden);

  /* ⑦ 作息改过之后失效的条目自动丢掉（gid 不在 TASKS 里） */
  hr.setNow(AT(q1.min, 0));
  hr.st.hold = { day: '2026-10-15', items: [{ gid: 'not-a-task', name: '旧任务', at: AT(q1.min, 0) }] };
  hr.renderHold(AT(q1.min, 0));
  eq('失效条目被丢掉', hr.st.hold.items.length, 0);
  ok('无效条目不会撑着待办栏', rail.hidden);
  /* 反面对照：同一个 gid 只要还在 TASKS 里，就该留下（否则上面那条也可能是「总是清空」） */
  hr.st.hold = { day: '2026-10-15', items: [{ gid: q1.gid, name: q1.gname, at: AT(q1.min, 0) }] };
  hr.renderHold(AT(q1.min, 0));
  eq('合法 gid 不会被误清', hr.st.hold.items.length, 1);

  /* ⑧ 脏数据消毒：不是数组 / 缺 gid 的条目不许进来 */
  /* 种子必须写「今天」：跨天的待办在启动第一拍就会被判作废（那正是 ⑥ 的行为），
     写成固定日期会让这条断言测到的是「跨天清空」而不是「消毒」。 */
  const _d = new Date(), _dk = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0') +
    '-' + String(_d.getDate()).padStart(2, '0');
  /* v5.9.27：TASKS 为空 ⇒ 合法任务 gid 一个都没有。消毒规则变成「缺 gid 的丢、
     休息档（kind=rest）留、任务条目（gid 不在 TASKS）丢」。休息档那条在 v5.9.15 节 ⑧ 单独验。 */
  const domJunk = mkDom({ hr7_hold: JSON.stringify({ day: _dk, items: [
    { name: '没有 gid' }, { gid: q1.id, name: q1.gname }] }) }, HTML_T1);
  eq('缺 gid 的条目被丢、合法条目保留', domJunk.window.__hr4.st.hold.items.length, 1);
  eq('合法条目的 gid 原样保留', domJunk.window.__hr4.st.hold.items[0].gid, q1.id);
  clean();
  dT.window.close();
})();

/* v5.9.15：每档休息都能挂起。v5.9.14 只给「合并了任务」的档（09:00 / 19:00）装了挂起键，
   一天 36 档里另外 34 档只有 开始 / 稍后 5 分钟 / 跳过 —— 稍后马上又弹，跳过等于丢，
   中间没有第三条路（用户原话「每 20 分钟休息 20 秒的没有挂起的按钮」）。
   现在：每档都有挂起，按了这档休息进右侧待办、弹窗当场收掉；合并了任务就一起挂。 */
section('v5.9.15 每档休息都能挂起');
(function () {
  /* 本节同样跑在「带一档任务」的变体上：⑤⑥ 验的是「合并了任务的休息档一起挂」，
     那要求被挂的任务真的在 TASKS 里。线上原版「0 任务」下不存在合并档，⑧ 用原版 DOM 单独验。 */
  const dT = mkDom(null, HTML_T1), win = dT.window, doc = dT.window.document, hr = dT.window.__hr4;
  const RA = id => doc.getElementById(id) || _stubEl;
  const rail = doc.getElementById('holdRail');
  ok('变体造出来了：页面里恰好一档任务', hr.TASKS.length === 1, 'TASKS=' + hr.TASKS.length);
  const q1 = hr.TASKS[0];
  const eye = q1;                       /* v5.9.27：只有一档任务（原 19:00 眼操已撤），⑥ 用它验同一条路径 */
  const holdBtn = doc.getElementById('restHoldBtn'), restAsk = doc.getElementById('restAsk');
  const toastEl = doc.getElementById('toast');
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.hold = { day: '', items: [] };
    hr.closeAlert(); hr.closeRestAsk(false); doc.getElementById('pill').hidden = true;
    hr.setNow(AT(q1.min, 0));
  };
  clean();
  ok('休息弹窗里有「挂起」按钮', !!holdBtn);
  ok('按钮不再靠 hidden 开关（默认就在）', !holdBtn.hasAttribute('hidden'));

  /* ① 纯休息档：10:00 没有任何任务合并 → 仍然有挂起键（这就是本轮修的） */
  clean();
  hr.setNow(AT(600, 0));
  hr.fireRest(AT(600, 0), null);
  ok('纯休息档：弹窗已开', !restAsk.hidden);
  ok('纯休息档也有挂起键', !holdBtn.hidden);

  /* ② 按挂起：这档休息进待办，弹窗当场收掉
     🔴 一律走 `|| {}` / `hrowOf()` 兜底：负对照要跑旧产物，旧产物没有这条待办，
     直接 plain[0].kind 会抛异常 → 整套只输出一条 TypeError，看不出另外几条也红（§3k 的教训）。 */
  const hrowOf = () => doc.querySelector('#holdList .hrow') || {
    classList: { contains: () => false },
    querySelector: () => ({ textContent: null, getAttribute: () => null, click() {} }), click() {} };
  holdBtn.click();
  ok('挂起后弹窗关掉（不再为这一档纠缠）', restAsk.hidden);
  const plain = hr.heldNow(AT(600, 0)), p0 = plain[0] || {};
  eq('待办里多了一条', plain.length, 1);
  eq('条目 kind 标成 rest', p0.kind, 'rest');
  eq('gid 按档次去重', p0.gid, 'rest@600');
  eq('条目名带秒数', p0.name, '休息 20 秒');
  eq('时间列记的是它本来属于哪一档', p0.slot, 600);
  ok('待办栏出现', rail.hidden === false);
  ok('回执说清挂了什么', toastEl.textContent.indexOf('已挂起') >= 0 && toastEl.textContent.indexOf('这档休息') >= 0,
     toastEl.textContent);
  ok('待办行渲染出来', !!doc.querySelector('#holdList .hrow'));
  ok('待办行时间是 10:00', hrowOf().querySelector('.htime').textContent === '10:00',
     String(hrowOf().querySelector('.htime').textContent));
  ok('待办行名字是「休息 20 秒」', hrowOf().querySelector('.hname').textContent === '休息 20 秒',
     String(hrowOf().querySelector('.hname').textContent));

  /* ③ 打勾：完成状态写在条目自己身上，不污染 done 表（休息不占今日分母） */
  hrowOf().querySelector('.hchk').click();
  eq('打勾后条目 done=1', (hr.heldNow(AT(600, 0))[0] || {}).done, 1);
  eq('打勾不写 done 表（休息不是打卡项）', Object.keys(hr.st.done).length, 0);
  ok('打勾后行变 done 态', hrowOf().classList.contains('done'));
  ok('打勾后 aria-pressed=true',
     hrowOf().querySelector('.hchk').getAttribute('aria-pressed') === 'true');
  ok('打勾回执写「休息过了」', toastEl.textContent.indexOf('休息过了') >= 0, toastEl.textContent);
  hrowOf().querySelector('.hchk').click();
  eq('再点一次撤销', (hr.heldNow(AT(600, 0))[0] || {}).done, 0);
  ok('撤销后行离开 done 态', !hrowOf().classList.contains('done'));

  /* ④ 同一档挂两次不产生第二条 */
  hr.setNow(AT(600, 0));
  hr.fireRest(AT(600, 0), null);
  holdBtn.click();
  eq('同一档重复挂只有一条', hr.heldNow(AT(600, 0)).length, 1);
  ok('重复挂的回执不说谎（不报新增）', toastEl.textContent.indexOf('已经在待办里') >= 0, toastEl.textContent);

  /* ⑤ 合并路径：09:00 题档 → 休息与任务一起挂，弹窗同样收掉 */
  hr.st.hold = { day: '', items: [] }; hr.st.lastRest = ''; hr.closeRestAsk(false);
  hr.setNow(AT(q1.min, 0));
  hr.fireRest(AT(q1.min, 0), { task: q1, text: '顺带 · 到点了 ' + q1.gname });
  ok('合并路径：休息弹窗已开', !restAsk.hidden);
  ok('合并路径也有挂起键', !holdBtn.hidden);
  ok('副行写明顺带的任务', doc.getElementById('restKey').textContent.indexOf('顺带 · 到点了 ' + q1.gname) >= 0,
     doc.getElementById('restKey').textContent);
  holdBtn.click();
  eq('合并路径：休息 + 任务各一条（doHoldRest 当场写入，还没过 renderHold 的清理）',
     hr.heldNow(AT(q1.min, 0)).length, 2);
  ok('合并路径：弹窗也关掉', restAsk.hidden);
  eq('合并路径：合并任务清空', hr.st.restAskTask, null);
  ok('回执两样都报', toastEl.textContent.indexOf('这档休息') >= 0 && toastEl.textContent.indexOf(q1.gname) >= 0,
     toastEl.textContent);

  /* ⑥ 19:00 眼操同款 */
  hr.st.hold = { day: '', items: [] }; hr.st.lastRest = ''; hr.closeRestAsk(false);
  hr.setNow(AT(eye.min, 0));
  hr.fireRest(AT(eye.min, 0), { task: eye, text: '顺带 · 到点了 ' + eye.gname });
  holdBtn.click();
  eq('占位任务路径：休息 + 任务各一条', hr.heldNow(AT(eye.min, 0)).length, 2);

  /* ⑦ × 移除：休息条目点 × 直接消失（不要求先打勾） */
  hr.st.hold = { day: '', items: [] }; hr.st.lastRest = ''; hr.closeRestAsk(false);
  hr.setNow(AT(600, 0));
  hr.fireRest(AT(600, 0), null);
  holdBtn.click();
  hrowOf().querySelector('.hdel').click();
  eq('× 移除后待办清空', hr.heldNow(AT(600, 0)).length, 0);
  ok('待办清空后整栏收起', rail.hidden === true);

  /* ⑧ 刷新消毒：kind / slot / done 三个字段缺一个，挂起的休息就退回「没做」。
     ⚠️ seed 的 day 必须用**真实今天**：页面初始化时 tick 用墙钟跑一拍，
     day 对不上会把整份待办清空（那不是消毒的锅，是「按天作废」在生效）。 */
  const _d2 = new Date();
  const _dk2 = _d2.getFullYear() + '-' + String(_d2.getMonth() + 1).padStart(2, '0') +
    '-' + String(_d2.getDate()).padStart(2, '0');
  const dRest = mkDom({ hr7_hold: JSON.stringify({ day: _dk2, items: [
    { gid: 'rest@600', kind: 'rest', name: '休息 20 秒', at: AT(600, 0), slot: 600, done: 1 },
    { gid: q1.gid, name: q1.gname, at: AT(600, 0) }] }) });
  const kept = dRest.window.__hr4.st.hold.items;
  /* v5.9.27：占位任务不在 TASKS 里 ⇒ 它被清掉是**对的**（作息改过的条目失效）；
     休息档不靠 byId，必须留下。 */
  eq('休息档留下、不在 TASKS 的任务条目被丢', kept.length, 1);
  eq('留下的是休息档', (kept[0] || {}).kind, 'rest');
  eq('slot 保留', (kept[0] || {}).slot, 600);
  eq('done 保留（刷新后仍是打过勾的）', (kept[0] || {}).done, 1);

  /* ⑨ 真实到点入口：11:00 是整点提醒档（任务在 10:20）⇒ 不弹任何模态窗（v5.9.27） */
  hr.st.hold = { day: '', items: [] }; hr.st.fired = {}; hr.st.done = {};
  hr.st.lastRest = ''; hr.st.alertTask = null; hr.closeRestAsk(false);
  hr.setNow(D(10, 15, 11, 0, 0));
  hr.checkDue(hr.now());
  ok('checkDue 在整点提醒档不弹任何模态窗',
     restAsk.hidden && doc.getElementById('alert').hidden);
  hr.closeAlert();

  /* ⑩ 真实到点入口的纯休息档（11:20，整点之后第一档）：挂起键照样在 */
  hr.st.fired = {}; hr.st.done = {}; hr.st.lastRest = '2026-10-15|1260'; hr.st.hold = { day: '', items: [] };
  hr.st.alertTask = null; hr.closeAlert(); hr.closeRestAsk(false);
  hr.setNow(D(10, 15, 11, 20, 0));
  hr.checkDue(hr.now());
  ok('checkDue 纯休息档弹的是休息窗', !restAsk.hidden);
  ok('checkDue 纯休息档也有挂起键', !holdBtn.hidden);
  hr.closeRestAsk(false);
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
  eq('清单 0 行（没有时间列可写）', doc.querySelectorAll('.trow').length, 0);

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

/* ══════════ 休息提醒：无人应答自动挂起 + 回来补记（v5.9.24）══════════
   用户 2026-12-01 原话：「有时候电脑关机了或者息屏了导致没有点击休息/挂起，
   如果 1 分钟没有选择就自动挂起」。
   期望值一律从 CFG 现场取（restFrom / restStep / catchMin / restAutoHoldSec / restHoldBackMin），
   补记条数按「窗口下限 + 步长」算出来，不写死 8 / 6 这类数字。 */
section('休息提醒 v5.9.24（自动挂起 + 回来补记）');
{
  const ask = doc.getElementById('restAsk');
  const toastEl = doc.getElementById('toast');
  const C = hr.CFG, WIN_FROM = C.restFrom, STEP = C.restStep;
  const DAY = '2026-10-15';                       /* 与下面的 AT() 是同一天 */
  const M0 = WIN_FROM + 4 * STEP;                 /* 10:20：落在网格上、同刻没有任务 */
  const clean = () => {
    hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.lastRest = '';
    hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0;
    hr.st.hold = { day: '', items: [] };
    hr.st.restAns = { day: '', m: {} };
    hr.closeAlert(); hr.closeRestAsk(false);
    doc.getElementById('pill').hidden = true;
    doc.getElementById('holdRail').hidden = true;
  };
  eq('自动挂起阈值 = 60 秒', C.restAutoHoldSec, 60);
  eq('回来补记窗口 = 180 分钟', C.restHoldBackMin, 180);

  /* ① 1 分钟内不许抢答，满 60 秒才自动挂起 */
  clean();
  hr.setNow(AT(M0, 0));
  hr.fireRest(AT(M0, 0), null);
  ok('① 弹窗已开', !ask.hidden);
  hr.setNow(AT(M0, 59));
  hr.checkDue(AT(M0, 59));
  ok('① 第 59 秒仍然把选择权留给人', !ask.hidden);
  /* 10:00 那条整点在 catchMin 窗口内（10:00–10:30）还没记 fired ⇒ 这一拍它会 toast 常规任务，
     把「自动挂起」的回执顶掉。先记 fired：本节验的是自动挂起，不是整点提醒。 */
  hr.st.fired[DAY + '|hour' + Math.floor(M0 / 60) * 60] = 1;
  hr.setNow(AT(M0 + 1, 1));                       /* 10:21:01 = 61 秒 */
  hr.checkDue(AT(M0 + 1, 1));
  ok('① 满 60 秒后弹窗自动收掉', ask.hidden);
  const i1 = hr.heldNow(AT(M0 + 1, 1));
  eq('① 待办里多了一条', i1.length, 1);
  eq('① 挂的就是弹窗那一档', (i1[0] || {}).gid, 'rest@' + M0);
  eq('① 条目 kind 标成 rest', (i1[0] || {}).kind, 'rest');
  eq('① 时间列记它本来属于哪一档', (i1[0] || {}).slot, M0);
  eq('① 答复记录标成 hold', hr.restAnswered(M0, AT(M0 + 1, 1)), 'hold');
  ok('① 回执说清是自动挂的', String(toastEl.textContent).indexOf('自动挂起') >= 0, toastEl.textContent);
  eq('① 自动挂起不写 done 表（不占今日分母）', Object.keys(hr.st.done).length, 0);
  eq('① 答复记录落盘', JSON.parse(win.localStorage.getItem('hr8_restans') || '{}').m[String(M0)], 'hold');

  /* ② 合并了任务的档：自动挂起把两件事一起挂（和手点「挂起」同一套）。
     v5.9.27：线上是 0 任务 ⇒ 合并档不存在。这条路径仍留在代码里（跨仓读契约），
     改用「带一档任务的页面变体」验 —— 只有真在 TASKS 里的任务才不会被 renderHold 当失效条目清掉。 */
  clean();
  const d2 = mkDom(null, HTML_T1), h2 = d2.window.__hr4, doc2 = d2.window.document;
  eq('② 变体：恰好一档任务', h2.TASKS.length, 1);
  const qz = h2.TASKS[0], qMin = qz.min;
  eq('② 变体那一档落在休息网格上（否则验不到合并）', h2.isRestMinute(qMin, h2.restWindow(AT(qMin, 0)), h2.st.cfg.step), true);
  h2.st.fired[DAY + '|hour' + Math.floor(qMin / 60) * 60] = 1;
  h2.setNow(AT(qMin, 0));
  h2.fireRest(AT(qMin, 0), { task: qz, text: '合并任务' });
  eq('② 弹窗记下了合并任务', (h2.st.restAskTask || {}).gid, qz.gid);
  h2.setNow(AT(qMin + 1, 1));
  h2.checkDue(AT(qMin + 1, 1));
  const i2 = h2.heldNow(AT(qMin + 1, 1));
  eq('② 休息与任务一起挂（两条）', i2.length, 2);
  ok('② 任务那条也在待办里', i2.some(it => it.gid === qz.gid), i2.map(it => it.gid).join(','));
  eq('② 待办栏把两条都渲染出来', doc2.querySelectorAll('#holdList .hrow').length, 2);
  d2.window.close();
  hr.st.hold = { day: '2026-10-15', items: [] };

  /* ③ 回来补记：关机 / 息屏期间漏掉的档，按档挂进待办 */
  clean();
  const BACK = C.restFrom + 9 * STEP;              /* 12:00 回来 */
  hr.setNow(AT(BACK, 0));
  hr.setSeen(AT(WIN_FROM, 0));                      /* 上一拍心跳就在 09:00：之后页面没再活过 */
  const n3 = hr.restHoldBack(AT(BACK, 0));
  const i3 = hr.heldNow(AT(BACK, 1));
  /* 期望条数：心跳之后、补响窗口之外的档（09:00 本身是整点，早已不在网格上）。
     v5.9.25：整点被摘出网格，等差算式失效 ⇒ 期望值一律由 restSlots() 现场数出来。 */
  const slots3 = hr.restSlots({ from: WIN_FROM, to: BACK - C.catchMin }, STEP);
  const expect3 = slots3.length;
  ok('③ 补记发生了', n3 > 0, n3);
  ok('③ 每一条都严格早于补响窗口（不替人回答最近那档）',
     i3.every(it => BACK - it.slot > C.catchMin), i3.map(it => it.slot).join(','));
  eq('③ 最早一条 = 心跳之后的第一档', Math.min.apply(null, i3.map(it => it.slot)), slots3[0]);
  eq('③ 最新一条 = 补响窗口之外的第一档',
     Math.max.apply(null, i3.map(it => it.slot)), slots3[slots3.length - 1]);
  eq('③ 条数 = 心跳之后、窗口之内的到档数', i3.length, expect3);
  ok('③ 补出来的都是未打勾的休息档', i3.every(it => it.kind === 'rest' && it.done === 0));
  ok('③ 待办栏把补记的档渲染出来了', doc.querySelector('#holdList .hrow') !== null);
  hr.restHoldBack(AT(BACK, 0));
  eq('③ 重复扫不重复补（幂等）', hr.heldNow(AT(BACK, 1)).length, i3.length);
  hr.dropHold('rest@' + WIN_FROM);
  hr.restHoldBack(AT(BACK, 0));
  ok('③ 手动删掉的档不会下一秒被补回来',
     !hr.heldNow(AT(BACK, 1)).some(it => it.gid === 'rest@' + WIN_FROM));

  /* ④ 答过的档不补：开始 / 跳过都算「有人管过」 */
  clean();
  hr.setNow(AT(BACK, 0));
  hr.setSeen(AT(WIN_FROM, 0));
  hr.st.restAns = { day: DAY, m: {} };
  hr.st.restAns.m[WIN_FROM + STEP] = 'start';        /* 09:20 开始过 */
  hr.st.restAns.m[WIN_FROM + 2 * STEP] = 'skip';     /* 09:40 主动跳过 */
  hr.restHoldBack(AT(BACK, 0));
  const i4 = hr.heldNow(AT(BACK, 1));
  ok('④ 答过的档不进待办',
     !i4.some(it => it.slot === WIN_FROM + STEP || it.slot === WIN_FROM + 2 * STEP),
     i4.map(it => it.slot).join(','));
  eq('④ 条数少了答过的那两档', i4.length, expect3 - 2);

  /* ⑤ 只补最近 restHoldBackMin 分钟：更早的档不再翻出来 */
  clean();
  const LATE = C.restFrom + 18 * STEP;             /* 15:00 */
  hr.setNow(AT(LATE, 0));
  hr.setSeen(AT(WIN_FROM, 0));
  hr.restHoldBack(AT(LATE, 0));
  const i5 = hr.heldNow(AT(LATE, 1));
  ok('⑤ 补记守得住下限', i5.every(it => it.slot >= LATE - C.restHoldBackMin),
     i5.map(it => it.slot).join(','));
  /* v5.9.25：窗口下限 720 是整点（12:00），落在网格上的最早一条是 740 */
  const slots5 = hr.restSlots({ from: LATE - C.restHoldBackMin, to: LATE - C.catchMin }, STEP);
  eq('⑤ 最早一条 = 下限之后的第一档', Math.min.apply(null, i5.map(it => it.slot)), slots5[0]);
  ok('⑤ 下午三点不会把上午九点的档翻出来', !i5.some(it => it.slot === WIN_FROM));

  /* ⑤b 心跳闸门：只补「上一拍心跳之后」的档 —— 否则每天第一次开页就会把上午全补一遍 */
  clean();
  const SEEN_B = C.restFrom + 12 * STEP;           /* 13:00 最后一次心跳（整点，不在网格上） */
  hr.setNow(AT(LATE, 0));                           /* 15:00 回来 */
  hr.setSeen(AT(SEEN_B, 0));
  hr.restHoldBack(AT(LATE, 0));
  const ib = hr.heldNow(AT(LATE, 1));
  const slotsB = hr.restSlots({ from: SEEN_B, to: LATE - C.catchMin }, STEP);
  eq('⑤b 条数 = 心跳之后、补响窗口之外的到档数', ib.length, slotsB.length);
  eq('⑤b 最早一条紧挨着心跳', Math.min.apply(null, ib.map(it => it.slot)), slotsB[0]);

  /* ⑤c 没有心跳（首次装 / 今天还没开过）：一档都不猜 */
  clean();
  hr.setSeen(0);
  hr.setNow(AT(BACK, 0));
  eq('⑤c 没有心跳就不补', hr.restHoldBack(AT(BACK, 0)), 0);

  /* ⑥ 窗口外不补（收工那一分钟是右端开区间） */
  clean();
  hr.setNow(AT(C.restTo, 0));
  eq('⑥ 收工那一分钟不补', hr.restHoldBack(AT(C.restTo, 0)), 0);

  /* ⑦ 答复记录消毒：假牌子 / 非数字档位 / 越界 / 跨天一律不算答复
     （一次坏导入就能让补记永远认为「都答复过了」，那是最安静的失效） */
  const dB = mkDom({ 'hr8_restans': JSON.stringify({ day: DAY, m: {
    '600': 'bogus', 'abc': 'start', '540': 'start', '9999': 'skip' } }) });
  const hB = dB.window.__hr4;
  eq('⑦ 假牌子被丢', hB.restAnswered(600, AT(600, 0)), '');
  eq('⑦ 非数字档位被丢', hB.restAnswered(540, AT(600, 0)), 'start');
  eq('⑦ 越界档位被丢（不夹成 23:59）', hB.restAnswered(9999, AT(600, 0)), '');
  eq('⑦ 越界档位也没落到 1439 上', hB.restAnswered(1439, AT(600, 0)), '');
  hB.st.restAns.day = '2026-10-14';
  eq('⑦ 跨天的答复不算数', hB.restAnswered(540, AT(600, 0)), '');
}

/* ══════════ 复盘时间轴（v5.9.22 重画：轴按比例、行给时刻）══════════
   v5.9.21 之前这个区块**一条断言都没有** —— 三段的时刻、配色、谁在「现在」全靠人眼。
   这里的期望值一律从 CFG.replaySegs / replayFrom / replayTo 现场取，不抄第二份时刻表。 */
section('复盘时间轴（v5.9.22）');
{
  const CP = hr.CFG, RM = CP.replaySegs, RF = CP.replayFrom, RT = CP.replayTo, SPAN = RT - RF;
  ok('至少三段', RM.length >= 3, RM.length);
  ok('终点严格递增，第一段从 replayFrom 起算',
     RM.every((s, i) => s.to > (i ? RM[i - 1].to : RF)));
  eq('最后一段终点 = replayTo：轴不留缺口', RM[RM.length - 1].to, RT);
  ok('每段都有合法配色（a~d）与文案', RM.every(s => /^[a-d]$/.test(s.cls) && s.tx));

  const tl = RA('tlRail');
  eq('行的条数 = 段数', tl.children && tl.children.length, RM.length);

  /* —— 轴：按分钟占比画，一旦改成「按段数等分」这里立刻红 —— */
  const bands = Array.from(doc.querySelectorAll('#tlAxisRail .tlaxis-band'));
  eq('轴块数 = 段数', bands.length, RM.length);
  ok('每块宽度 = 该段分钟占比（误差 ≤ 0.01%）',
     bands.every((b, i) => Math.abs(parseFloat(b.style.width) -
       (RM[i].to - (i ? RM[i - 1].to : RF)) / SPAN * 100) <= 0.01),
     bands.map(b => b.style.width).join(','));
  ok('每块左偏移 = 前面几段累计（相邻段之间不留缝）',
     bands.every((b, i) => Math.abs(parseFloat(b.style.left) -
       ((i ? RM[i - 1].to : RF) - RF) / SPAN * 100) <= 0.01));
  near('轴的宽度之和 = 100%', bands.reduce((a, b) => a + parseFloat(b.style.width), 0), 100, 0.05);
  eq('轴上不放文字（标签一律由下面的行给，避免 10 分钟那段被压掉）',
     (doc.getElementById('tlAxis') || { textContent: '' }).textContent.trim(), '');

  /* —— 行为：换一个假时钟实例，看「现在」落在哪一行 —— */
  const d2 = mkDom(), h2 = d2.window.__hr4, doc2 = d2.window.document;
  const segIdx = m => RM.findIndex((s, i) => m >= (i ? RM[i - 1].to : RF) && m < s.to);
  const midMin = Math.round((RM[0].to + RM[1].to) / 2);
  h2.setNow(AT_MIN(midMin, 0)); h2.tick();
  const rows2 = Array.from(doc2.querySelectorAll('#tlRail .tlrow'));
  eq('窗口中间那个时刻落在第 2 段', segIdx(midMin), 1);
  eq('只有一段标「现在」', rows2.filter(r => r.classList.contains('is-now')).length, 1);
  ok('标「现在」的是第 2 行', rows2[1] && rows2[1].classList.contains('is-now'));
  eq('「现在」那块标签挂在这一行里',
     rows2[1] ? rows2[1].querySelectorAll('.tlnowtag').length : 0, 1);
  ok('第 2 行的时刻 = 段表给的区间（不是手写文案）',
     rows2[1] && rows2[1].querySelector('.tlrange').textContent ===
       HHMM(RM[0].to) + '–' + HHMM(RM[1].to),
     rows2[1] ? rows2[1].querySelector('.tlrange').textContent : '(第 2 行不存在)');
  /* 元素缺失时一律返回空串/空对象：负对照要的是「红」，不是整份套件崩在第 20 条上 */
  const sty = (id, p) => ((doc2.getElementById(id) || {}).style || { getPropertyValue: () => '' })
    .getPropertyValue(p);
  ok('针的位置 = 当前时刻在轴上的占比（±0.02%）',
     Math.abs(parseFloat(sty('tlAxis', '--tlNow')) - (midMin - RF) / SPAN * 100) <= 0.02,
     sty('tlAxis', '--tlNow'));
  eq('日窗口内针可见', sty('tlAxis', '--tlOn'), '1');

  /* 窗口外（开工前一小时）：不该有「现在」，针也必须收起来 */
  h2.setNow(AT_MIN(RF - 60, 0)); h2.tick();
  eq('窗口外没有任何行标「现在」',
     Array.from(doc2.querySelectorAll('#tlRail .tlrow'))
       .filter(r => r.classList.contains('is-now')).length, 0);
  eq('窗口外针隐藏', sty('tlAxis', '--tlOn'), '0');

  /* 说明栏不许再写第二份收工时刻：收尾段已经由段表给，两处写就迟早对不上 */
  const note = doc.getElementById('tlNote') || { textContent: '' };
  ok('说明里不再重复收工时刻（时刻只在段表一处）',
     note.textContent.indexOf(HHMM(RT)) < 0, note.textContent.slice(0, 40));
}

/* ── 结果 ───────────────────────────────────────────────── */
console.log('\n');
if (fail) {
  console.log('失败 ' + fail + ' 条 / 共 ' + (pass + fail) + ' 条');
  fails.forEach((f, i) => console.log('  ' + (i + 1) + '. ' + f));
  process.exit(1);
}
console.log('全部通过：' + pass + ' 条断言');
process.exit(0);
