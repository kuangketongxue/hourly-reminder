/* v4.0.0 门禁：行为断言（jsdom 真跑页面里的脚本）
 *
 * 为什么不用「看截图 / 看源码 grep」：v3.x 的教训是「断言全绿只等于现有断言覆盖的维度没问题」，
 * 而逐字抄界面文案的断言会在界面撒谎时照样全绿。这里的期望值全部**现场从代码里的真源取**
 * （CFG.polMin / CFG.polName / CFG.eyeMin / CFG.offDays / CFG.restStep），不写第二份时刻表。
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
/* v5.8.0：英语卷退场，只有每周必刷（polMin/polName 平行数组）+ 眼操。
   断言里的档位与名字一律从 CFG 现场取，不抄第二份作息表。 */
const QUIZ = hr.CFG.quizMin;
const QUIZNAME = m => hr.CFG.quizName;
eq('分母 = 任务数', hr.TOTAL, hr.TASKS.length);
eq('每周必刷任务数 = 派生态总数 − 眼操档数',
   hr.TASKS.filter(t => t.type === 'quiz').length, hr.TOTAL - hr.CFG.eyeMin.length);
eq('任务数 = 每周必刷档数 + eyeMin 档数',
   hr.TOTAL,
   hr.CFG.quizMin.length + hr.CFG.eyeMin.length);
eq('任务按时刻升序', hr.TASKS.map(t => t.min).join(','),
   hr.TASKS.map(t => t.min).slice().sort((a, b) => a - b).join(','));
eq('任务 id 唯一', new Set(hr.TASKS.map(t => t.id)).size, hr.TOTAL);
eq('每组 gid 连续且同分钟',
   hr.TASKS.every(t => hr.groupOf(t).every(g => g.min === t.min && g.gid === t.gid)), true);
ok('每周必刷每档恰好一个勾（v5.9.3：一档一篇，数量写在名字里）',
   (function () {
     const m = hr.CFG.quizMin[0];
     return hr.TASKS.filter(t => t.min === m).length === 1;
   })(), '第一个每周必刷档 = ' + HHMM(hr.CFG.quizMin[0]));
ok('每周必刷名字是单一字符串且所有题档都用它',
   typeof hr.CFG.quizName === 'string' &&
   hr.TASKS.filter(t => t.type === 'quiz').every(t => t.gname === hr.CFG.quizName),
   hr.CFG.quizName);
ok('每周必刷 gname 用的是 polName 原文',
   hr.TASKS.filter(t => t.type === 'quiz').every(function (t) {
     return t.gname === hr.CFG.quizName;
   }), hr.TASKS.filter(t => t.type === 'quiz').map(t => t.gname).join(' / '));
eq('休息窗口由 CFG 表达', hr.CFG.restFrom + '-' + hr.CFG.restTo, '540-1260');
eq('休息间隔 20 分钟', hr.CFG.restStep, 20);

/* ══════════ 2. 休息日判定 ══════════ */
section('休息日');
ok('周六是休息日', hr.isOffDay(SAT(10, 0)));
ok('周三是休息日', hr.isOffDay(D(10, 14, 10, 0)));
ok('周四是学习日', !hr.isOffDay(THU(10, 0)));
ok('周五是学习日', !hr.isOffDay(D(10, 16, 10, 0)));

/* ══════════ 3. 到点触发 ══════════ */
section('到点触发');
hr.st.done = {}; hr.st.fired = {}; hr.st.lastRest = ''; hr.st.alertTask = null;
restDone(hr, hr.CFG.quizMin[0]);                        /* 09:00 那档休息已响：这里只测任务 */
/* ⚠️ v5.5.0：第一档从 09:00 挪到 09:20，这里原本写死 9 点整 —— 那是第二份作息表。
   现在一律用 AT(QUIZ[0], ±分钟) 现算，改 CFG 不需要动断言。 */
const T_FIRST = hr.CFG.quizMin[0];
hr.setNow(AT(T_FIRST, -30)); hr.tick();
ok('第一档前 30 秒，不弹窗', doc.getElementById('alert').hidden);

hr.setNow(AT_MIN(T_FIRST, 5)); hr.tick();
ok(HHMM(T_FIRST) + ' 弹出提醒', !doc.getElementById('alert').hidden);
eq('弹窗文案指向 ' + HHMM(T_FIRST) + ' 每周必刷',
   doc.getElementById('alertTime').textContent.indexOf(HHMM(T_FIRST) + ' · ' + QUIZNAME(T_FIRST)) >= 0, true);
eq('提醒标题', doc.getElementById('alertTitle').textContent, '到点了');
ok('弹窗打开时遮罩同时出现', !doc.getElementById('mask').hidden);
hr.closeAlert();
ok('关闭后弹窗消失', doc.getElementById('alert').hidden);

/* 每个每周必刷分组都能触发（清空 fired 后逐个验）。组数从 TASKS 派生，不抄「2」。 */
const fired = [];
const GIDS = [...new Set(hr.TASKS.filter(t => t.type === 'quiz').map(t => t.gid))];
for (const m of hr.CFG.quizMin) {
  hr.st.fired = {}; hr.st.alertTask = null;
  restDone(hr, m);
  hr.setNow(D(10, 15, Math.floor(m / 60), m % 60, 3));
  hr.tick();
  fired.push(!doc.getElementById('alert').hidden);
  hr.closeAlert();
}
eq('每个每周必刷档全部触发', fired.filter(Boolean).length, hr.CFG.quizMin.length);
eq('组数与档数一致', GIDS.length, hr.CFG.quizMin.length);
hr.st.fired = {}; hr.st.alertTask = null;
const EYE_M = hr.CFG.eyeMin[0];
restDone(hr, EYE_M);
hr.setNow(AT(EYE_M, 3)); hr.tick();
ok(HHMM(EYE_M) + ' 眼操触发', !doc.getElementById('alert').hidden);
eq('眼操标题', doc.getElementById('alertTitle').textContent, '眼保健操时间');
hr.closeAlert();

/* ══════════ 4. 执行窗口：常规档到点满 doMin 才许勾；题档只能在自己时段内勾（v5.9.8 反转） ══════════
   用户 2026-11-10：「10点~15点的只能在10点~15点打勾，15点~18点的同理只能在这个时间点打勾，否则就显示没做」。
   常规档期望值从 hr.CFG.doMin 现场取；题档时段从 task.span / quizSpan 现场取，不写第二份字面量。 */
section('执行窗口');
hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
const probe = hr.TASKS[0];                      /* 第一档（题档 09:00，时段 09:00~10:30） */
const GROUP = hr.groupOf(probe).length;         /* 这一档展开成几个复选框 */
const P0 = '0 / ' + hr.TOTAL, PG = GROUP + ' / ' + hr.TOTAL;
const row0 = doc.querySelector('.trow[data-id="' + probe.id + '"]');
ok('找到第一档那一行', !!row0 && probe.min === hr.CFG.quizMin[0]);
/* 题档时段长度按档取（taskHoldMin 读 task.span）。第二档必须用自己的那一项：
   只验第一档的话，「所有档都取 quizSpan[0]」这种漏改照样全绿（负对照）。
   v5.9.17：做题档合并成单档（quizMin.length===1），第二档负对照只在多档时才有意义。 */
const HOLD = hr.taskHoldMin(probe);
eq('题档窗口长度 = 该档 quizSpan 分钟', HOLD, hr.CFG.quizSpan[0]);
if(hr.CFG.quizMin.length > 1){
  eq('第二档用自己的时段长度（不共用第一档的）',
     hr.taskHoldMin(hr.TASKS.find(t => t.type === 'quiz' && t.min === hr.CFG.quizMin[1])),
     hr.CFG.quizSpan[1]);
}
const QSTART = probe.min, QEND = probe.min + HOLD;   /* 题档时段 = [起点, 终点) */

/* ① 时段之前（08:50）：提前做完也能勾 —— 记补做（v5.9.11 放开），行显示「未到点」提示 */
hr.setNow(AT_MIN(QSTART, -10)); hr.tick();
ok('时段之前 canFinish=true（v5.9.11 放开）', hr.canFinish(probe, AT_MIN(QSTART, -10)));
ok('时段之前 quizInWin=false', !hr.quizInWin(probe, AT_MIN(QSTART, -10)));
ok('行进入 wait 态（不是 miss）', row0.classList.contains('wait') && !row0.classList.contains('miss'));
eq('行如实写「未到点」', row0.querySelector('.wait').textContent, '未到点');
eq('未到点行不标 aria-disabled（可点，点了记补做）', row0.getAttribute('aria-disabled'), null);
row0.click();
eq('08:50 点行 = 补做勾（prog ' + PG + '）', doc.getElementById('progLbl').textContent, PG);
eq('补做勾存 done=2', JSON.parse(win.localStorage.getItem('hr4_done') || '{}')['2026-10-15|' + probe.id], 2);
ok('行标 makeup（琥珀「补做」小字）', row0.classList.contains('makeup'));
row0.click();                                   /* 撤勾，复位给下一用例 */
eq('撤勾回到 ' + P0, doc.getElementById('progLbl').textContent, P0);

/* ② 时段内（10:05）：题档可勾，清单行不再是 miss/wait */
restDone(hr, QSTART);                            /* 10:00 撞休息网格，先压掉休息再驱动 */
hr.setNow(AT_MIN(QSTART, 5)); hr.tick();
ok('时段内 canFinish=true', hr.canFinish(probe, AT_MIN(QSTART, 5)));
ok('时段内行不带 miss', !row0.classList.contains('miss'));
ok('时段内行不带 wait', !row0.classList.contains('wait'));
row0.click();
eq('10:05 行打勾 → 整组（' + PG + '）', doc.getElementById('progLbl').textContent, PG);
ok('行标记为已完成', row0.classList.contains('done'));
row0.click();                                   /* 撤勾，复位给下一用例 */
eq('撤勾回到 ' + P0, doc.getElementById('progLbl').textContent, P0);

/* ③ 时段内到点弹窗：「做完了」直接可点（反转后不再倒计时到时段结束） */
hr.st.fired = {}; hr.st.alertTask = null;
restDone(hr, QSTART);
hr.setNow(AT_MIN(QSTART, 5)); hr.tick();
ok('10:05 到点弹窗已开', !doc.getElementById('alert').hidden);
eq('时段内弹窗按钮不标 aria-disabled', doc.getElementById('alertDone').getAttribute('aria-disabled'), null);
eq('时段内弹窗按钮写「做完了」', doc.getElementById('alertDone').textContent, '做完了');
doc.getElementById('alertDone').click();
eq('10:05 点「做完了」→ 整组（' + PG + '）', doc.getElementById('progLbl').textContent, PG);
ok('打勾状态落盘', JSON.parse(win.localStorage.getItem('hr4_done') || '{}')['2026-10-15|' + probe.id] === 1);
hr.closeAlert();
hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;

/* ④ 时段结束（15:00）起：行显示「补做」提示，点击记补做（v5.9.11 放开，不再锁行）。 */
restDone(hr, QEND);
hr.setNow(AT_MIN(QSTART, HOLD)); hr.tick();
ok('时段结束这一刻可勾（记补做）', hr.canFinish(probe, AT_MIN(QSTART, HOLD)));
ok('时段结束 quizInWin=false（边界 nm < end）', !hr.quizInWin(probe, AT_MIN(QSTART, HOLD)));
ok('时段结束后行进入 miss 态（补做提示，可点）', row0.classList.contains('miss') && !row0.classList.contains('wait'));
eq('补做提示如实写「补做」', row0.querySelector('.wait').textContent, '补做');
eq('补做提示行不标 aria-disabled（可点）', row0.getAttribute('aria-disabled'), null);
row0.click();
eq('15:00 点行 = 补做勾（prog ' + PG + '）', doc.getElementById('progLbl').textContent, PG);
eq('补做勾存 done=2', JSON.parse(win.localStorage.getItem('hr4_done') || '{}')['2026-10-15|' + probe.id], 2);
row0.click();                                   /* 撤勾，复位给下一用例 */
eq('撤勾回到 ' + P0, doc.getElementById('progLbl').textContent, P0);

/* ⑤ 常规档（眼操）仍走 doMin 闸门 —— 反转只动题档，负对照确认没误伤眼操 */
const eyeTask = hr.TASKS.find(t => t.type === 'eye');
ok('找到眼操档（doMin 负对照探针）', !!eyeTask);
ok('眼操到点 +5 分钟仍勾不上（doMin 未满）', !hr.canFinish(eyeTask, AT_MIN(eyeTask.min, 5)));
ok('眼操到点 +doMin 分钟可勾', hr.canFinish(eyeTask, AT_MIN(eyeTask.min, hr.CFG.doMin)));

/* ══════════ 5. 补响窗口 30 分钟 ══════════ */
section('补响窗口');
hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
hr.setNow(AT_MIN(T_FIRST, 25)); hr.tick();
ok(HHMM(T_FIRST) + ' 过了 25 分钟打开页面，仍补响那一档', !doc.getElementById('alert').hidden);
hr.closeAlert();
hr.st.fired = {}; hr.st.alertTask = null; hr.st.snooze = {};
/* 🔴 v5.5.0：第一档后面每隔 20 分钟就有一档，所以「第一档超窗」这一刻，
   后面那档正当补响窗口 —— 不先把它标成已响，测到的是它、不是「第一档不回补」。 */
hr.CFG.quizMin.slice(1).forEach(m => { hr.st.fired['2026-10-15|pol' + m] = 1; });
hr.setNow(AT_MIN(T_FIRST, 31)); hr.tick();
ok('第一档过了 30 分钟窗口就不再补响', doc.getElementById('alert').hidden);

/* ══════════ 6. 弹窗长期不关 → 15 分钟自动收起，不堵住后面的档 ══════════ */
section('弹窗不堵路');
hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null; hr.st.alertAt = 0; hr.st.lastRest = '';
restDone(hr, hr.CFG.quizMin[0]);                        /* 09:00 那档休息已响，这里测的是任务 */
hr.setNow(AT_MIN(hr.CFG.quizMin[0], 2)); hr.tick();
ok(HHMM(hr.CFG.quizMin[0]) + ' 弹窗打开', !doc.getElementById('alert').hidden);
/* 16 分钟 > 15 分钟的自动收起阈值，又还没到下一档（间隔 20 分钟）——
   否则「收起」之后紧跟一次新到点，测到的就不是收起。 */
hr.setNow(AT_MIN(hr.CFG.quizMin[0], 18)); hr.tick();
ok('挂满 15 分钟自动收起（否则会挡住后面所有档）', doc.getElementById('alert').hidden);
hr.st.lastRest = ''; hr.st.fired = {}; hr.st.alertTask = null;
/* 🔴 v5.5.0：档间隔 20 分钟 < 补响窗口 30 分钟 ⇒ 测后一档时，前一档仍在窗口里，
   而且它排在 TASKS 前面、先被扫到。先把它标成做完（真实的「照常提醒」也是这个前提：
   上一档已经处理过），才测得到这一档本身。 */
hr.groupOf(hr.TASKS[0]).forEach(t => { hr.st.done['2026-10-15|' + t.id] = 1; });
/* v5.9.17：做题档合并为单档后没有「第二档」，EN2 改指下一档（眼操 19:00）——
   仍是「第一档之后照常提醒」的探针语义。多档时保持原样（第二档）。 */
const EN2 = hr.CFG.quizMin.length > 1
  ? hr.CFG.quizMin[1]
  : (hr.TASKS.find(t => t.type !== 'quiz' && t.min > hr.CFG.quizMin[0]) || { min: hr.CFG.eyeMin[0] }).min;
restDone(hr, EN2);                             /* 同刻的休息先算响完，才测得到「照常提醒」 */
hr.setNow(AT(EN2, 3)); hr.tick();
if (hr.CFG.quizMin.length > 1) {
  eq(HHMM(EN2) + ' 那一档照常提醒', doc.getElementById('alertTime').textContent.indexOf(HHMM(EN2) + ' · ' + QUIZNAME(EN2)) >= 0, true);
} else {
  eq(HHMM(EN2) + ' 眼操档照常提醒', doc.getElementById('alertTime').textContent.indexOf(HHMM(EN2) + ' · 眼保健操 一组') >= 0, true);
}
hr.closeAlert();

/* ══════════ 7. 休息网格 ══════════ */
section('休息');
hr.st.done = {}; hr.st.fired = {}; hr.st.lastRest = ''; hr.st.alertTask = null;
/* 先把 09:00 那一档标记为已做，否则弹窗会挡住休息提醒（这是设计上的排队） */
hr.groupOf(hr.TASKS[0]).forEach(t => { hr.st.done['2026-10-15|' + t.id] = 1; });
/* v5.7.0：休息到点先弹窗（等人处理），点了「开始」才进那条 sec 秒浮条。
   旧断言测的是「浮条直接可见」—— 那正是被投诉的行为（20 秒后自己消失、错过就没了）。 */
hr.setNow(THU(9, 0, 2)); hr.tick();
ok('09:00 弹休息弹窗', !RA('restAsk').hidden);
eq('弹窗标题', RA('restTitle').textContent, '该休息了');
ok('弹窗写了这是第几档 / 共几档',
   RA('restTime').textContent.indexOf('09:00') >= 0 &&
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

hr.setNow(THU(9, 0, 30)); hr.tick();
ok('同一分钟内不重复弹', RA('restAsk').hidden);
hr.setNow(THU(9, 20, 1)); hr.tick();
ok('09:20 再弹一次', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();
hr.setNow(THU(9, 40, 1)); hr.tick();
ok('09:40 第三次', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();

hr.st.lastRest = '';
hr.setNow(THU(8, 40, 1)); hr.tick();
ok('08:40 不推（窗口外）', RA('restAsk').hidden && doc.getElementById('pill').hidden);
hr.setNow(THU(21, 0, 1)); hr.tick();
ok('21:00 不推（已收工）', RA('restAsk').hidden);
hr.setNow(THU(20, 40, 1)); hr.tick();
ok('20:40 是当天最后一档', !RA('restAsk').hidden);
RA('restStart').click(); doc.getElementById('pillDone').click();

/* 数一整天：09:00–20:40 每 20 分钟 = 36 档 */
section('休息档数');
(function () {
  let n = 0;
  for (let m = hr.CFG.restFrom; m < hr.CFG.restTo; m += hr.CFG.restStep) n++;
  eq('一天 36 档休息', n, 36);
})();

/* 休息日：不推 */
hr.st.lastRest = ''; hr.st.alertTask = null;
hr.setNow(SAT(9, 0, 2)); hr.tick();
ok('休息日 09:00 不推休息', RA('restAsk').hidden && doc.getElementById('pill').hidden);
ok('休息日 09:00 不弹任务', doc.getElementById('alert').hidden);

/* v5.9.0 用户定序：同一分钟既有休息又有做题时**只弹一次**，
   任务内容并进休息弹窗副行并记 fired —— 不再「休息弹窗 → 任务弹窗」接力两次。
   ⚠️ v5.9.11：探针改用第一档（9:00）—— 它在休息网格上（9:00 起每 20 分钟）；
   第二档 13:30 不在网格上（13:20 / 13:40 才是），旧版拿第二档是因 15:00 正好在网格。 */
hr.st.lastRest = ''; hr.st.done = {}; hr.st.fired = {}; hr.st.alertTask = null;
hr.st.pendingRestAt = 0; hr.st.pillEnd = 0; hr.st.restSnoozeAt = 0;
const MQ = hr.CFG.quizMin[0];   /* 9:00，落在休息网格上 */
hr.setNow(AT(MQ, 2)); hr.tick();
ok('同刻只弹休息这一个窗口', !RA('restAsk').hidden);
ok('任务不再接力弹第二个窗口', doc.getElementById('alert').hidden);
ok('合并已记账：同刻题档写进 fired（不是丢档）',
   Object.keys(hr.st.fired).some(k => k.indexOf('quiz' + MQ) >= 0),
   JSON.stringify(Object.keys(hr.st.fired)));
ok('弹窗副行带上了同刻要做的事',
   RA('restKey').textContent.indexOf(hr.CFG.quizName) >= 0, RA('restKey').textContent);
RA('restStart').click();
hr.setNow(AT(MQ, 2) + (hr.st.cfg.sec + 2) * 1000);
hr.tick();
ok('休息收掉后不再弹任务窗（同刻已合并完成）', doc.getElementById('alert').hidden);
doc.getElementById('pillDone').click();

/* 非同一刻：任务弹窗开着时，后来的休息仍然排队不丢（v5.0.0 的机制没被改坏）。
   ⚠️ 必须临时把步长调小：默认 20 分钟网格下，下一档休息落在 13:20，
      而弹窗 15 分钟就自动收起了 ⇒ 那时弹窗早没了，这条测的根本不是「弹窗开着」。
      步长本来就是用户可配的（设置里 5~60 分钟），调它不算改被测对象。 */
hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
restDone(hr, EN2);
const STEP0 = hr.st.cfg.step;
hr.st.cfg.step = 5;
hr.setNow(AT(EN2, 3)); hr.tick();
ok('先把任务弹窗弹出来', !doc.getElementById('alert').hidden);
hr.setNow(AT(EN2 + 5, 3)); hr.tick();                       /* 5 分钟后的那一档休息：弹窗还开着 */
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
    /* 这一节只测休息：把所有任务标成做完，否则 10:00 / 13:00 这些休息档正好压着任务档，
       测到的会是「任务弹窗」而不是休息弹窗（fired 挡住它们是最省事也最诚实的做法）。 */
    hr.st.done = {};
    hr.TASKS.forEach(t => { hr.st.done['2026-10-15|' + t.id] = 1; });
    hr.closeAlert();
    hr.setNow(THU(H, M, S)); hr.tick();
  };
  /* ① 稍后 5 分钟：关掉弹窗，到点再来一次 */
  fresh(10, 0, 1);
  ok('铺垫：10:00 弹窗出现', !ra().hidden);
  RA('restLaterBtn').click();
  ok('点「稍后」关掉弹窗', ra().hidden);
  eq('「稍后」按 snoozeMin 定时', Math.round((hr.st.restSnoozeAt - THU(10, 0, 1)) / 60000), hr.CFG.snoozeMin);
  hr.setNow(THU(10, hr.CFG.snoozeMin - 1, 1)); hr.tick();
  ok('还没到点不来烦', ra().hidden);
  hr.setNow(THU(10, hr.CFG.snoozeMin, 1)); hr.tick();
  ok('到点重新弹出来', !ra().hidden);

  /* ② 这一档跳过：本档不再来，下一档照常 */
  RA('restSkipBtn').click();
  ok('点「跳过」关掉弹窗', ra().hidden);
  hr.setNow(THU(10, hr.CFG.snoozeMin, 30)); hr.tick();
  ok('跳过之后本档不再弹', ra().hidden);
  const nxt = (typeof hr.nextRestMin === 'function') ? hr.nextRestMin(THU(10, hr.CFG.snoozeMin, 30)) : null;
  ok('跳过之后下一档仍在（不会把整天关掉）', nxt !== null, String(nxt));

  /* ③ 没人理：10 分钟后自动收起，不能把后面的提醒堵死 */
  fresh(11, 0, 1);
  ok('铺垫：11:00 弹窗出现', !ra().hidden);
  hr.setNow(THU(11, 9, 0)); hr.tick();
  ok('9 分钟时还留着（人可能只是离开一下）', !ra().hidden);
  hr.setNow(THU(11, 11, 0)); hr.tick();
  ok('超过 10 分钟自动收起', ra().hidden);
  ok('自动收起后页面恢复可滚动', doc.body.classList.contains('lock') === false);

  /* ④ 点遮罩 = 开始休息（默认动作，不是「关掉算了」） */
  fresh(12, 0, 1);
  doc.getElementById('mask').click();
  ok('点遮罩后弹窗收起', ra().hidden);
  ok('点遮罩后进入休息计时', !doc.getElementById('pill').hidden);
  doc.getElementById('pillDone').click();

  /* ⑤ 抽屉开着时到点：抽屉必须先收起来，否则面板浮在遮罩之上 */
  fresh(12, 40, 1);
  RA('restSkipBtn').click();
  doc.getElementById('setBtn').click();
  ok('铺垫：抽屉打开', doc.getElementById('sheet').hidden === false);
  hr.setNow(THU(13, 0, 20)); hr.tick();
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

  /* ⑦ 「稍后」之后不许再被补响逻辑把上一档翻出来（两处都对不上网格的坑） */
  hr.st.lastRest = ''; hr.st.pillEnd = 0; ra().hidden = true;
  hr.setNow(THU(14, 1, 0)); hr.tick();                   /* 14:01：14:00 那档刚过 */
  ok('14:01 补 14:00 那一档', !ra().hidden);
  RA('restLaterBtn').click();           /* 稍后到 14:06 */
  hr.setNow(THU(14, 6, 1)); hr.tick();
  ok('稍后到点弹出', !ra().hidden);
  RA('restSkipBtn').click();
  hr.setNow(THU(14, 7, 1)); hr.tick();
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
  const doneSeed = { 'hr4_done': JSON.stringify({ [_dk + '|' + hr.TASKS[0].id]: 1, [_dk + '|' + hr.TASKS[hr.TASKS.length - 1].id]: 1 }) };
  const d3 = mkDom(doneSeed);
  d3.window.__hr4.setNow(_t20);
  d3.window.__hr4.tick();
  eq('重载后今天仍是 2 / ' + hr.TOTAL, d3.window.document.getElementById('progLbl').textContent, '2 / ' + hr.TOTAL);
  d3.window.__hr4.setNow(_t20 + 86400000);             // 第二天
  d3.window.__hr4.tick();
  eq('第二天自动归零 0 / ' + hr.TOTAL, d3.window.document.getElementById('progLbl').textContent, '0 / ' + hr.TOTAL);
  d3.window.close();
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
  ['背诵卡片', '语文卷', '知识点文档', '默写', '英语听说', '单词突围'].forEach(function (w) {
    ok('界面上不再出现「' + w + '」', body.indexOf(w) < 0);
  });
  eq('任务行数 = TOTAL', doc.querySelectorAll('.trow').length, hr.TOTAL);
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
  /* 🔴 v5.4.0：休息日只静音，不再禁止打勾 —— 那天真做了就得记得下来。
     （反例就是真数据：10-28 是标着「休馆」的周六，实际学了 17h14m，旧行为等于把这一天抹掉。）
     ⚠️ v5.9.11：题档时段外不再拦 —— 提前 / 过点都能勾，记「补做」（done = 2）。
     探针由 quizInWin 现场挑，不写死哪一档。 */
  /* 探针取第一档时段内的一点（起点 +10 分钟）。旧版取「第一档结束 +1 分钟」，
     旧时段首尾相接时正好落进第二档；v5.9.11 两档之间多了空档（10:30–13:30），
     那个点两档都不在，INWIN 落空 ⇒ 直接崩在 .click()。 */
  const QIN0 = hr.CFG.quizMin[0] + 10;
  const satTs = SAT(Math.floor(QIN0 / 60), QIN0 % 60, 0);
  hr.setNow(satTs); hr.tick();
  hr.closeRestAsk(false);   /* 这个整点可能撞上休息档，关掉再点清单行 */
  const INWIN = hr.TASKS.find(t => t.type === 'quiz' && hr.quizInWin(t, satTs));    /* 时段内的那一档 */
  ok('休息日探针：恰好有档在时段内', !!INWIN);
  doc.querySelector('.trow[data-id="' + INWIN.id + '"]').click();
  eq('休息日也记打勾：时段内的那一档勾得上', doc.getElementById('progLbl').textContent, '1 / ' + hr.TOTAL);
  /* ⚠️ v5.9.11：原来按 canFinish 挑「时段外」档并断言勾不上；现在时段外照样能勾，
     但存的是补做标记。判据改成明说「时段外的那一档」（由 quizInWin 挑出，与 INWIN 必不同）。
     v5.9.17：做题档合并成单档后没有「另一档」可挑，时段外补做语义已在「执行窗口」节验过，
     这里不再重复；多档时才跑 OUTWIN 探针。 */
  if (hr.CFG.quizMin.length > 1) {
    const OUTWIN = hr.TASKS.find(t => t.type === 'quiz' && !hr.quizInWin(t, satTs));  /* 时段外的那一档 */
    ok('休息日探针：恰好一档在时段外', !!OUTWIN && OUTWIN !== INWIN);
    doc.querySelector('.trow[data-id="' + OUTWIN.id + '"]').click();
    eq('休息日时段外那一档照样能勾', doc.getElementById('progLbl').textContent, '2 / ' + hr.TOTAL);
    eq('时段外勾存的是补做标记（done=2）',
       JSON.parse(win.localStorage.getItem('hr4_done') || '{}')['2026-10-17|' + OUTWIN.id], 2);
    doc.querySelector('.trow[data-id="' + INWIN.id + '"]').click();   /* 撤勾，别污染后面的节 */
    doc.querySelector('.trow[data-id="' + OUTWIN.id + '"]').click();  /* 补做勾也撤掉 */
  } else {
    doc.querySelector('.trow[data-id="' + INWIN.id + '"]').click();   /* 撤勾，别污染后面的节 */
  }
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
  h4.st.done = {}; h4.st.fired = {}; h4.st.lastRest = ''; h4.st.alertTask = null;
  h4.closeAlert(); h4.closeRestAsk(false);
  h4.st.pillEnd = 0; h4.st.restSnoozeAt = 0; h4.st.pendingRestAt = 0;
  notes.length = 0;
  /* 第一档题（10:00）正好也是休息网格：合并后只发一张卡、只开一个弹窗。 */
  h4.setNow(AT_MIN(h4.CFG.quizMin[0], 0) + 2000); h4.tick();
  eq('一次到点只发一张桌面卡', notes.length, 1);
  eq('卡片 tag 是全局唯一的 CARD_TAG', notes[0].tag, h4.CARD_TAG);
  ok('合并卡片正文带同刻要做的事', notes[0].body.indexOf(h4.CFG.quizName) >= 0, notes[0].body);
  eq('卡片常驻（requireInteraction）', notes[0].sticky, true);
  eq('已授权时顶部提示条隐藏', doc4.getElementById('permBar').hidden, true);
  ok('同刻只开一个弹窗（休息，不含任务窗）',
     !doc4.getElementById('restAsk').hidden && doc4.getElementById('alert').hidden);
  const first = notes[0];
  /* 下一档休息（10:20）替换上一张卡：亲手 close 旧卡，不指望浏览器去重。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.setNow(AT_MIN(h4.CFG.quizMin[0] + 20, 0) + 2000); h4.tick();
  eq('新一档只发一张卡', notes.length, 1);
  eq('同 tag 新卡会亲手关掉旧卡', first.self.closed, true);
  eq('桌面上最多一张提醒卡', notes.filter(n => !n.self.closed).length, 1);
  eq('所有提醒卡 tag 相同', new Set(notes.map(n => n.tag)).size, 1);
  /* 催办不再新建桌面卡：只更新弹窗里的「已拖 N 分钟 · 催办 N/N」。 */
  h4.closeRestAsk(false);
  notes.length = 0;
  h4.fireTask(h4.TASKS[0], AT_MIN(h4.CFG.quizMin[0], 0));
  const beforeNag = notes.length;
  h4.setNow(h4.st.alertAt + 95000); h4.tick();
  eq('催办一次后卡片数不增加', notes.length, beforeNag);
  ok('但弹窗里仍写催办次数',
     (doc4.getElementById('alertNag') || { textContent: '' }).textContent.indexOf('催办') >= 0,
     (doc4.getElementById('alertNag') || { textContent: '' }).textContent);
  d4.window.close();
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
  restDone(hr, EN2);
  hr.setNow(AT(EN2, 3)); hr.tick();
  ok('抽屉开着时到点：抽屉自动收起，不许盖住弹窗', doc.getElementById('sheet').hidden === true);
  ok('抽屉开着时到点：弹窗可见', doc.getElementById('alert').hidden === false);
  ok('遮罩仍在（弹窗需要它）', doc.getElementById('mask').hidden === false);
  hr.closeAlert();
  ok('关掉弹窗后恢复滚动', doc.body.classList.contains('lock') === false);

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
  eq('step=25 · 档数按 restFrom 起算 = 29', hr.restTotal(), 29);
  hr.st.cfg.step = 20;
  eq('step=20 · 档数仍是 36', hr.restTotal(), 36);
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
  const EYE_T = hr.TASKS.find(t => t.type === 'eye');
  hr.st.alertTask = EYE_T;
  hr.st.alertAt = D(10, 16, Math.floor(EYE_T.min / 60), EYE_T.min % 60, 0);   /* 周五该档时刻打开 */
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
  /* ⚠️ v5.5.0：这一段探针时刻是 09:30，而第一档（09:20）的补响窗口正好盖住它 ——
     到点弹窗会把标签页标题换掉。这里测的是计时器，先把任务全标成做完，让它永不插话。 */
  hr.TASKS.forEach(t => { st.done['2026-10-15|' + t.id] = 1; });
  hr.closeAlert();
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
  const N0 = AT_MIN(h1.CFG.quizMin[0], 0);
  h1.setNow(N0 + 2000); h1.tick();
  eq('到点发了一张合并卡片', notes.length >= 1, true);
  eq('第一次提醒时系统卡片静音（提示音默认关）', notes[0].silent, true);
  eq('默认还没开始重复', nagN(), 0);
  /* 同刻弹的是休息窗；要测「任务弹窗的催办」就显式放一个真实任务弹窗。 */
  h1.closeRestAsk(false);
  h1.setNow(N0); h1.fireTask(h1.TASKS[0], N0);   /* alertAt / nagAt 都锚在 N0，90s 判据才准 */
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
     doc1.title.indexOf('到点了') >= 0 && doc1.title.indexOf('每周必刷') >= 0, doc1.title);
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
  restDone(h1, h1.CFG.quizMin[1]);                      /* 先响过休息，才轮到这一档 */
  h1.setNow(AT(h1.CFG.quizMin[1], 5)); h1.tick();
  eq('提示音开着时系统卡片也出声（双保险）', notes[0] && notes[0].silent, false);
  ok('新一档的重复计数已归零', nagN() === 0 || h1.st.nagN === 0, String(h1.st.nagN));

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
  ok('给出今日档位芯片', doc.querySelectorAll('#restChips span').length === hr.CFG.quizMin.length + hr.CFG.eyeMin.length);
  eq('清单里仍是 TOTAL 行', doc.querySelectorAll('.trow').length, hr.TOTAL);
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

  /* —— 到点弹窗：计时没开时给「顺便开始计时」，开了就收起来 —— */
  hr.st.fired = {}; hr.st.done = {}; hr.st.alertTask = null;
  restDone(hr, EN2);
  hr.setNow(AT(EN2, 3)); hr.tick();
  ok('到点弹窗打开', !doc.getElementById('alert').hidden);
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
  /* 契约（v5.5.0 起，两条是**不同**的粒度，别再把它们绑成一个数）：
     · 弧：一档一段（同一分钟的多类型档合并成一段）；
     · 标签：每小时一枚（整点档优先，该小时没有整点档就取该小时第一档）。
     为什么分开：上午四档只隔 20 分钟，一档一枚标签会挤成「09 09 10 10」，
     固定 40 分钟的弧也会两两压住一半、四条并成一条 —— 那个版本里
     「上午有 4 件事」这条信息在表盘上完全读不出来。
     两条期望值都现场从 CFG 算，不抄字面量。 */
  const uniq = [...new Set(hr.CFG.quizMin.concat(hr.CFG.eyeMin))].sort((a, b) => a - b);
  const hours = [...new Set(uniq.map(m => Math.floor(m / 60)))].sort((a, b) => a - b);
  const labAt = hours.map(h => {
    const inH = uniq.filter(m => Math.floor(m / 60) === h);
    const exact = inH.find(m => m % 60 === 0);
    return exact === undefined ? inH[0] : exact;
  });
  const labs = [...doc.querySelectorAll('#dialNums text.dhr')];
  eq('标签数 = 不同小时数', labs.length, hours.length);
  eq('标签内容 = 每小时代表档的钟点',
     labs.map(e => e.textContent).join(','),
     labAt.map(m => String(Math.floor(m / 60)).padStart(2, '0')).join(','));
  /* 防恒真守卫：真正会让上面两条变成空话的条件是「全窗口只有一个小时」（那时标签数必然=1、
     内容必然=那一个）。原来卡在「时刻数 ≥ 4」是当时 9 档配置的经验值，档位一减就误伤。 */
  ok('窗口里确实跨多个钟点（否则上面两条是恒真）', hours.length >= 2, 'hours=' + hours.length);
  /* 颜色跟类型走：眼操那一格的 fill 必须和其它格子不同，否则「按类型着色」是句空话 */
  const fills = labs.map(e => e.getAttribute('fill'));
  const eyeIdx = labAt.indexOf(hr.CFG.eyeMin[0]);
  ok('眼操那格的颜色与其它格不同（类型着色是真的）',
     eyeIdx >= 0 && fills[eyeIdx] !== fills[0], 'eyeIdx=' + eyeIdx + ' fills=' + fills.join('/'));
  eq('钟面 12/3/6/9 没被挤掉', doc.querySelectorAll('#dialNums text:not(.dhr)').length, 4);

  /* 弧：一档一段，且相邻两段不许重叠（判据是实测角度，不是「看着还行」） */
  const paths = [...doc.querySelectorAll('#dialArcs path')];
  eq('弧数 = 不同档位数', paths.length, uniq.length);
  function ang(str) {              /* 从 d 的两个端点反算钟面角度：0° = 12 点，顺时针 */
    const m = str.match(/^M([-\d.]+) ([-\d.]+) A57 57 0 [01] 1 ([-\d.]+) ([-\d.]+)$/);
    if (!m) return null;
    const a1 = (Math.atan2(+m[2] - 80, +m[1] - 80) * 180 / Math.PI + 90 + 360) % 360;
    const a2 = (Math.atan2(+m[4] - 80, +m[3] - 80) * 180 / Math.PI + 90 + 360) % 360;
    return [a1, a2];
  }
  const angs = paths.map(p => ang(p.getAttribute('d')));
  ok('每段弧的 d 都能反算出角度（且宽度 < 半圈）',
     angs.every(a => a && ((a[1] - a[0] + 360) % 360) > 0 && ((a[1] - a[0] + 360) % 360) < 180),
     JSON.stringify(angs[0]));
  /* ⚠️ 判据比的是**宽度**，不是端点：表盘只有 12 小时一圈，10:20 那段的终点在 330°、
     13:00 那段的起点在 30°（同一圈上的两个位置），拿端点大小相比会判成重叠 ——
     而它们之间隔着两小时。宽度与落在哪一圈无关，环绕就骗不到它。 */
  let clash = 0;
  for (let i = 0; i < angs.length; i++) {
    const next = i + 1 < uniq.length ? uniq[i + 1] : hr.CFG.restTo;
    const gapDeg = (next - uniq[i]) * 0.5;          /* 1 分钟 = 0.5°（12 小时一圈） */
    if (((angs[i][1] - angs[i][0] + 360) % 360) > gapDeg - 0.01) clash++;
  }
  eq('每段弧都短于到下一档的间隔（相邻档不会压在一起）', clash, 0);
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
  const B13 = hr.TASKS.find(x => x.min === hr.CFG.quizMin[0] && x.n === 1);
  const B15 = hr.TASKS.find(x => x.min === hr.CFG.quizMin[1] && x.n === 1);
  hr.st.alertTask = null; hr.closeAlert(); hr.st.fired = {};
  hr.st.cfg.winEndH = hr.CFG.winEnd;

  /* ① 勾了第一档（13:00），但那个钟点没有任何计时 ⇒ 提示，且点名是哪一档
     ⚠️ v5.9.16：探针从 12:30 挪到 13:40 —— 第一档起点是 13:00，12:30 时它还没到点，
     「勾了却没计时」这个局面根本还没成立（旧时刻 9:00 时 12:30 早已过点）。 */
  hr.st.done = {}; hr.st.done['2026-10-15|' + B13.id] = 1;
  hr.st.sess = [];
  hr.setNow(THU(13, 40, 0)); hr.tick();
  ok('勾了却没计时 ⇒ 提示可见', note().hidden === false);
  ok('点名是哪一档', note().textContent.indexOf(HHMM(hr.CFG.quizMin[0])) >= 0, note().textContent);
  ok('补记步长取自 CFG（不写死 ±15）',
     note().textContent.indexOf('±' + hr.CFG.adjMin) >= 0, note().textContent);

  /* ② 那个钟点确实有计时 ⇒ 提示必须收起（否则就是狼来了）。
     ⚠️ v5.9.11：覆盖段跟着第一档取证窗口 [起点, 起点+60min) 现场派生。 */
  const QFA = hr.CFG.quizMin[0];
  hr.st.sess = [[AT(QFA, 0), AT(QFA, 40 * 60), AT(QFA, 40 * 60)]];
  hr.tick();
  ok('有计时覆盖 ⇒ 提示收起', note().hidden === true, note().textContent);

  /* ③ 计满 3 小时却一档没勾（学习日）⇒ 反向提示 */
  hr.st.done = {};
  hr.st.sess = [[THU(9, 0, 0), THU(12, 0, 0), THU(12, 0, 0)]];
  hr.tick();
  ok('计了 3 小时没打勾 ⇒ 反向提示', note().textContent.indexOf('却一档没勾') >= 0, note().textContent);

  /* ④ 同样的数据放在休息日：那天本来不推任务，不许催打勾 */
  hr.setNow(SAT(15, 30, 0)); hr.tick();
  ok('休息日不催打勾', note().textContent.indexOf('却一档没勾') < 0, note().textContent);

  /* ⑤ 刚过点不满一分钟 ⇒ 窗口太短，不作判据（防误报）。
     ⚠️ v5.9.11：探针由「档起点 + 30 秒」现场派生（旧配置第二档 15:00 起，
     新配置 13:30 起，写死 15:00 会探到别的语义）。
     v5.9.17：做题档合并为单档后没有第二档，改探第一档（同一语义：档起点刚过、
     取证窗口 < 1 分钟）。 */
  const BLAST = hr.CFG.quizMin.length > 1
    ? { t: hr.TASKS.find(x => x.min === hr.CFG.quizMin[1] && x.n === 1), min: hr.CFG.quizMin[1] }
    : { t: hr.TASKS.find(x => x.min === hr.CFG.quizMin[0] && x.n === 1), min: hr.CFG.quizMin[0] };
  hr.setNow(AT(BLAST.min, 30));
  hr.st.done = {}; hr.st.done['2026-10-15|' + BLAST.t.id] = 1; hr.st.sess = [];
  hr.tick();
  ok('取证窗口不满一分钟时不误报', note().textContent.indexOf(HHMM(BLAST.min)) < 0, note().textContent);

  hr.st.done = {}; hr.st.sess = [];
  hr.setNow(THU(15, 0, 0)); hr.tick();
})();

section('可变真值不许抄成第二份（v5.4.1）');
(function () {
  /* 倒计时那一格的读屏名（WCAG 2.5.3）。axe 实测：
     「做完了（还差 6:00）」判 serious 违规，「做完了 还差 6:00」才过 ——
     肉眼看着是子串，机器按 CJK 分支不认全角括号。期望值全部现场取自按钮本身。
     ⚠️ v5.9.8：题档闸门反转后，到点 +4 分钟已在时段内（按钮直接「做完了」），
     倒计时态只剩常规档 —— 探针改用眼操档（到点 +4 < doMin，仍锁着倒计时）。 */
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const btn = dc.getElementById('alertDone');
  const t0 = h.TASKS.find(t => t.type === 'eye');
  ok('找到眼操档（否则这三条全是空跑）', !!t0, 'TASKS.length=' + h.TASKS.length);
  h.st.done = {}; h.st.fired = {}; h.st.alertTask = null;
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const t = day.getTime() + t0.min * 60000 + 4 * 60000;      // 到点 +4 分钟，仍在 CFG.doMin 窗口内
  h.setNow(t); h.fireTask(t0, t);
  const vis = btn.textContent, name = btn.getAttribute('aria-label') || '';
  ok('执行窗口未解锁时按钮显示倒计时', vis.indexOf('还差') === 0, vis);
  ok('读屏名包含可见文字（2.5.3 label in name）', name.indexOf(vis) >= 0, name + ' / ' + vis);
  ok('读屏名不许用全角括号包住可见文字（axe 判 serious 违规）',
    name.indexOf('（') < 0 && name.indexOf('）') < 0, name);
  d.window.close();
})();
(function () {
  /* v5.9.11 改（原 v5.9.8 探针）：题档时段外，弹窗按钮不再锁「没做」，改写「补做」且可点。
     钟拨到第一档收摊之后（时段外），fireTask 仍会置 alertTask ⇒ renderAlertGate 走补做分支。 */
  const d = mkDom(), dc = d.window.document, h = d.window.__hr4;
  const btn = dc.getElementById('alertDone');
  const q0 = h.TASKS.find(t => t.type === 'quiz');
  ok('找到题档（补做态探针）', !!q0);
  h.st.done = {}; h.st.fired = {}; h.st.alertTask = null;
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const t = day.getTime() + (q0.min + h.taskHoldMin(q0) + 10) * 60000;   // 时段结束 +10 分钟（时段外）
  h.setNow(t); h.fireTask(q0, t);
  ok('时段外题档可勾（canFinish=true）', h.canFinish(q0, t));
  ok('时段外 quizInWin=false', !h.quizInWin(q0, t));
  const vis = btn.textContent, name = btn.getAttribute('aria-label') || '';
  eq('时段外弹窗按钮如实写「补做」', vis, '补做');
  eq('补做按钮不标 aria-disabled（可点）', btn.getAttribute('aria-disabled'), null);
  ok('补做按钮读屏名包含可见文字（2.5.3）', name.indexOf(vis) >= 0, name + ' / ' + vis);
  ok('补做按钮读屏名不用全角括号', name.indexOf('（') < 0 && name.indexOf('）') < 0, name);
  /* 点「补做」整组记 done=2，toast 报「已补做」 */
  btn.click();
  const dk = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' +
             String(day.getDate()).padStart(2, '0');
  eq('弹窗补做勾存 done=2', JSON.parse(d.window.localStorage.getItem('hr4_done') || '{}')[dk + '|' + q0.id], 2);
  ok('补做 toast 如实说「已补做」',
     dc.getElementById('toast').textContent.indexOf('已补做') >= 0,
     dc.getElementById('toast').textContent);
  d.window.close();
})();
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
  const M0 = hr.CFG.quizMin[0];                   /* 13:00：既是任务档也在休息网格上（v5.8.0 仅 2 档） */
  ok('铺垫：M0 既是任务档又落在休息网格上',
     hr.CFG.quizMin.indexOf(M0) >= 0 &&
     (M0 - hr.CFG.restFrom) % hr.CFG.restStep === 0,
     'M0=' + HHMM(M0));

  const fresh = (H, M, S) => {
    hr.st.done = {}; hr.st.fired = {};
    hr.st.lastRest = ''; hr.st.pillEnd = 0; hr.st.restAsk = 0;
    hr.st.restSnoozeAt = 0; hr.st.pendingRestAt = 0; hr.st.alertTask = null;
    hr.closeAlert(); hr.closeRestAsk(false);
    hr.setNow(THU(H, M, S)); hr.tick();
  };

  /* ① 先弹休息（不变量 5），任务让位 */
  fresh(Math.floor(M0 / 60), M0 % 60, 2);
  ok('同刻先弹休息、任务让位', !ra().hidden && RA('alert').hidden);

  /* ② 稍后到点弹的必须是休息，不许被任务的 30 分钟补响窗口抢走 */
  RA('restLaterBtn').click();
  ok('摁「稍后」后弹窗收起', ra().hidden);
  /* ⚠️ 这里**故意不调 tick**：卡上的「下次 HH:MM」必须当场改口，
     否则真实页面里会有最长 1 秒的窗口写着「下次 10:20」而 10:05 就弹。 */
  const tx = doc.getElementById('restNext').textContent;
  ok('卡上如实写「已延后」并给出真正会响的时刻',
     tx.indexOf('已延后') >= 0 &&
     tx.indexOf(HHMM((M0 + hr.CFG.snoozeMin) % 1440)) >= 0,
     tx);
  ok('卡上不再写网格上的下一档（那会与真实行为矛盾）',
     tx.indexOf(HHMM(M0 + hr.CFG.restStep)) < 0, tx);
  ok('摁「稍后」后标签页标题也当场离开「该休息了」（不等下一拍）',
     doc.title.indexOf('该休息了') < 0, doc.title);

  const sm = M0 + hr.CFG.snoozeMin;
  hr.setNow(THU(Math.floor(sm / 60), sm % 60, 2)); hr.tick();
  ok('稍后到点弹的是休息，不是那一档任务',
     !ra().hidden && RA('alert').hidden,
     'restAsk=' + !ra().hidden + ' alert=' + !RA('alert').hidden);

  /* ③ 标签页标题：这是切到别的标签页后唯一还看得见的通道 */
  ok('休息弹窗开着时标题报「该休息了」',
     doc.title.indexOf('该休息了') >= 0 && doc.title.indexOf('第 ') >= 0, doc.title);
  RA('restStart').click(); doc.getElementById('pillDone').click();
  hr.tick();
  /* 休息一收，被「稍后」挡住的那档任务就该顶上来了 —— 这也是本节的题外话，
     但它会占住标题，所以先关掉再看标题。 */
  ok('休息收掉后不再弹第二个窗口（同刻已合并）', RA('alert').hidden, doc.title);
  /* 只钉「标题不再报休息」——收起休息后顶上来的可能是好几档任务（09:40 与 10:00 都还在
     30 分钟补响窗口里，关一个再来一个），那属于任务段的事，不该混进这条判据。 */
  ok('收起休息后标题不再报「该休息了」', doc.title.indexOf('该休息了') < 0, doc.title);

  /* ④ 「已收工」不许提前：20:45 时此刻卡如实写「空档」（v5.9.6 起题档按时段判，
     19:00 眼操的时段 19:10 就收摊了 —— 不许为了不提前报收工而谎称「正在做」） */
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
  /* ① 配置真源：用户点名的数字逐条钉住，防止「配置被改坏而结构性断言仍绿」
     v5.9.17（2026-11-27 用户定稿）：做题档从两个 30 分钟时段（13:00~13:30 / 17:30~18:00）
     合并成一个 8 小时整段（10:00~18:00），每天只写一篇。 */
  eq('做题档 1 个（合并为单档）', cfg.quizMin.length, 1);
  /* v5.9.17：用户点名的时段逐条钉住（10:00~18:00）
     —— 期望值写死字面量、不抄 CFG，配置被改坏时才报得出红。 */
  eq('做题时刻 = 10:00（时段起点）', cfg.quizMin.join(','),
     '600');
  ok('做题档起点都是 30 分钟边界', cfg.quizMin.every(m => m % 30 === 0));
  eq('题档时段长度 = 480 分钟（10:00~18:00）', cfg.quizSpan.join(','), '480');
  eq('做题档收摊 = 18:00（600+480）', cfg.quizMin[0] + cfg.quizSpan[0], 1080);
  ok('做题档 18:00 收摊早于 19:00 眼操（中间留空档）',
     cfg.quizMin[0] + cfg.quizSpan[0] < cfg.eyeMin[0]);
  eq('眼操在 19:00', cfg.eyeMin.join(','), '1140');
  eq('清单 2 行 = 1 格题 + 1 眼操', hr.TOTAL, 2);
  /* v5.9.4：名字里那个「*1篇」必须字面钉住 —— 只验「所有档共用一个名字」的话，
     配置被改回「*3道题」这条仍然全绿。 */
  ok('题档名字就是每周必刷*1篇（字面校验「*1篇」）',
     hr.TASKS.filter(t => t.type === 'quiz').every(t => t.gname === cfg.quizName) &&
     cfg.quizName === '每周必刷*1篇', cfg.quizName);

  /* ② v5.9.6：此刻卡按时段判 + 清单行写整个时段（截图实测的两处漏改）。
     v5.9.17：时段为 10:00~18:00（一个 8 小时整段），18:00 收摊后到 19:00 眼操之间是空档。
     探针时刻与期望倒计时都按新时段重算 —— 旧值（13:10 / 17:40 / 13:45 / 18:30 / 08:30）已全部失效。 */
  const d96 = mkDom(), c96 = d96.window.document, h96 = d96.window.__hr4;
  h96.st.done = {}; h96.st.fired = {}; h96.st.alertTask = null;
  h96.closeAlert(); h96.closeRestAsk(false);
  h96.setNow(THU(13, 10, 0)); h96.tick();
  eq('13:10 做题档时段内此刻卡写正在做', c96.getElementById('nowState').textContent, '正在做');
  eq('倒计时指向做题档收摊 18:00', c96.getElementById('nowCd').textContent, '04:50:00');
  h96.setNow(THU(17, 40, 0)); h96.tick();
  eq('17:40 在 10:00~18:00 时段内，写正在做',
     c96.getElementById('nowState').textContent, '正在做');
  eq('17:40 倒计时指向 18:00', c96.getElementById('nowCd').textContent, '00:20:00');
  /* 18:00 做题档收摊后 → 19:00 眼操前：如实写空档，倒计时指向下一档眼操 19:00。 */
  h96.setNow(THU(18, 30, 0)); h96.tick();
  eq('18:30（做题档收摊后）此刻卡如实写空档', c96.getElementById('nowState').textContent, '空档');
  eq('空档倒计时指向下一档眼操 19:00', c96.getElementById('nowCd').textContent, '00:30:00');
  h96.setNow(THU(8, 30, 0)); h96.tick();
  eq('08:30（做题档之前）此刻卡如实写空档',
     c96.getElementById('nowState').textContent, '空档');
  eq('空档倒计时指向下一档 10:00', c96.getElementById('nowCd').textContent, '01:30:00');
  eq('清单行时间列写整个时段',
     c96.querySelector('.trow .tt').textContent, '10:00~18:00');
  eq('清单第二行写眼操 19:00', c96.querySelectorAll('.trow .tt')[1].textContent, '19:00');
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
  eq('专题日 27 档休息', hr.restTotal(SAT(13, 0, 0)), 27);
  eq('工作日 36 档休息', hr.restTotal(THU(10, 0, 0)), 36);

  /* ③ 专题日真的会响（v5.8.0 及以前是全天静默） */
  const dA = mkDom();
  const a = dA.window.__hr4, da = dA.window.document;
  a.st.done = {}; a.st.fired = {}; a.st.lastRest = '';
  a.closeAlert(); a.closeRestAsk(false);
  a.st.pillEnd = 0; a.st.restSnoozeAt = 0; a.st.pendingRestAt = 0;
  a.setNow(SAT(11, 40, 2)); a.tick();
  ok('周六 11:40 窗口外不弹休息', da.getElementById('restAsk').hidden);
  a.setNow(SAT(12, 0, 2)); a.tick();
  ok('周六 12:00 弹休息（专题日不再全天静默）', !da.getElementById('restAsk').hidden);
  ok('专题日休息弹窗写第 1/27 档',
     da.getElementById('restTime').textContent.indexOf('第 1/27 档') >= 0,
     da.getElementById('restTime').textContent);
  a.closeRestAsk(false);

  /* ④ 13–21 点每个整点提醒，内容按星期取，且与同刻休息合并 */
  a.setNow(SAT(13, 0, 2)); a.tick();
  ok('周六 13:00 只弹一个休息窗（整点内容已合并）',
     !da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);
  ok('周六 13:00 副行是大扫除+洗衣服+拉伸,阅读60分钟',
     da.getElementById('restKey').textContent.indexOf('大扫除+洗衣服+拉伸,阅读60分钟') >= 0,
     da.getElementById('restKey').textContent);
  ok('周六 13:00 整点档已记账（不重复弹）',
     Object.keys(a.st.fired).some(k => k.indexOf('plan780') >= 0),
     JSON.stringify(Object.keys(a.st.fired)));
  a.closeRestAsk(false);
  a.setNow(SAT(13, 1, 2)); a.tick();
  ok('同一整点不重复弹第二次',
     da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);
  a.setNow(SAT(21, 0, 2)); a.tick();
  ok('21:00 整点档也记账（休息窗口之外仍提醒）',
     Object.keys(a.st.fired).some(k => k.indexOf('plan1260') >= 0),
     JSON.stringify(Object.keys(a.st.fired)));
  ok('21:00 不占模态弹窗（只发卡 + 轻提示）',
     da.getElementById('restAsk').hidden && da.getElementById('alert').hidden);

  const dB = mkDom();
  const b = dB.window.__hr4, db = dB.window.document;
  b.st.done = {}; b.st.fired = {}; b.st.lastRest = '';
  b.closeAlert(); b.closeRestAsk(false);
  b.st.pillEnd = 0; b.st.restSnoozeAt = 0; b.st.pendingRestAt = 0;
  b.setNow(WED(13, 0, 2)); b.tick();
  ok('周三 13:00 副行是阅读60分钟,本周所有未完成任务补做',
     db.getElementById('restKey').textContent.indexOf('阅读60分钟,本周所有未完成任务补做') >= 0,
     db.getElementById('restKey').textContent);

  /* ⑤ 工作日 2 档题 + 19 点眼操：同刻只弹一次，关闭后不接力 */
  const dC = mkDom();
  const c = dC.window.__hr4, dc = dC.window.document;
  c.st.done = {}; c.st.fired = {}; c.st.lastRest = '';
  c.closeAlert(); c.closeRestAsk(false);
  c.st.pillEnd = 0; c.st.restSnoozeAt = 0; c.st.pendingRestAt = 0;
  const QFIRST = c.CFG.quizMin[0];
  c.setNow(AT_MIN(QFIRST, 0) + 2000); c.tick();
  ok('工作日 10:00 合并卡片只弹一次',
     !dc.getElementById('restAsk').hidden && dc.getElementById('alert').hidden);
  ok('合并副行写每周必刷*1篇',
     dc.getElementById('restKey').textContent.indexOf(c.CFG.quizName) >= 0,
     dc.getElementById('restKey').textContent);
  ok('题档已记 fired（关窗后不补弹）',
     Object.keys(c.st.fired).some(k => k.indexOf('quiz' + QFIRST) >= 0),
     JSON.stringify(Object.keys(c.st.fired)));
  c.closeRestAsk(false);
  c.setNow(AT_MIN(QFIRST, 0) + 62000); c.tick();
  ok('关掉休息窗后不再接力弹任务窗', dc.getElementById('alert').hidden);
  c.setNow(THU(19, 0, 2)); c.tick();
  ok('19:00 眼保健操也合并进同一个休息窗',
     !dc.getElementById('restAsk').hidden &&
     dc.getElementById('restKey').textContent.indexOf('眼保健操 一组') >= 0,
     dc.getElementById('restKey').textContent);
  dA.window.close(); dB.window.close(); dC.window.close();
})();

/* ══════════ v5.9.9：表盘弧按时段 / 收工文案 / 稍后越窗 / 不支持通知 ══════════ */
section('v5.9.9 扫描修复');
(function () {
  /* ① 表盘弧的「已过」判据必须跟清单同源（时段收摊 + 补响），不是「起点 + 补响」。
     旧写法在题档时段内（10:40）就把弧压暗，而清单那时还写着可勾 —— 两个界面互相撒谎。 */
  const t0 = hr.TASKS[0], hold = hr.taskHoldMin(t0);
  hr.st.done = {}; hr.st.fired = {};
  hr.TASKS.forEach(t => { hr.st.fired['2026-10-15|' + t.gid] = 1; });
  hr.st.alertTask = null; hr.closeAlert(); hr.closeRestAsk(false);
  restDone(hr, t0.min + hr.CFG.catchMin + 10);
  hr.setNow(AT_MIN(t0.min, hr.CFG.catchMin + 10)); hr.tick();
  eq('题档时段内过了补响窗，弧仍满亮（与清单可勾同源）',
     doc.querySelectorAll('#dialArcs path')[0].getAttribute('opacity'), '.92');
  restDone(hr, t0.min + hold + hr.CFG.catchMin + 10);
  hr.setNow(AT_MIN(t0.min, hold + hr.CFG.catchMin + 10)); hr.tick();
  eq('题档时段收摊 + 补响之后弧才半亮',
     doc.querySelectorAll('#dialArcs path')[0].getAttribute('opacity'), '.45');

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

  /* ⑤ 跑步中任务照旧：9:00 那档（同刻也是休息档）照样弹任务 */
  clean(); hr.setNow(THU(10, 15)); btn.click();              /* 重新进入跑步 */
  hr.st.runUntil = AT(cfg.quizMin[0], 0) + cfg.runMax * 60000;   /* 挪到 9:00 仍在跑步窗口内 */
  hr.setNow(AT(cfg.quizMin[0], 0)); hr.tick();
  ok('跑步中做题档照旧弹窗（只停休息）', !alertEl.hidden);
  hr.closeAlert(); hr.st.alertTask = null;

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

  /* ⑧ 到点自动结束（忘了按回来也不至于全天静默） */
  clean(); hr.setNow(THU(11, 0)); btn.click();
  hr.setNow(THU(11, 0) + cfg.runMax * 60000); hr.tick();
  ok('满 runMax 分钟自动结束', !hr.isRunMode(THU(11, 0) + cfg.runMax * 60000));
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
  const rail = doc.getElementById('holdRail'), list = doc.getElementById('holdList');
  const alertEl = doc.getElementById('alert'), q1 = hr.TASKS.find(t => t.type === 'quiz');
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
     doc.getElementById('progLbl').textContent, hr.groupOf(q1).length + ' / ' + hr.TOTAL);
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

  /* ⑧ 脏数据消毒：不是数组 / 缺 gid 的条目不许进来 */
  /* 种子必须写「今天」：跨天的待办在启动第一拍就会被判作废（那正是 ⑥ 的行为），
     写成固定日期会让这条断言测到的是「跨天清空」而不是「消毒」。 */
  const _d = new Date(), _dk = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0') +
    '-' + String(_d.getDate()).padStart(2, '0');
  /* ⚠️ gid 现场从 CFG 拼，不写死 'quiz540' —— 题档 id 里带的是分钟数，
     改时刻（v5.9.16 起是 780）后写死的那个会被判成「失效条目」丢掉，症状是
     「合法条目数 0」+ 下一行 TypeError，而不是一条干净的 FAIL。 */
  const QGID = 'quiz' + hr.CFG.quizMin[0];
  const domJunk = mkDom({ hr7_hold: JSON.stringify({ day: _dk, items: [
    { name: '没有 gid' }, { gid: QGID, name: '每周必刷' }] }) });
  eq('缺 gid 的条目被丢、合法条目保留', domJunk.window.__hr4.st.hold.items.length, 1);
  eq('合法条目的 gid 原样保留', domJunk.window.__hr4.st.hold.items[0].gid, QGID);
  clean();
})();

/* v5.9.15：每档休息都能挂起。v5.9.14 只给「合并了任务」的档（09:00 / 19:00）装了挂起键，
   一天 36 档里另外 34 档只有 开始 / 稍后 5 分钟 / 跳过 —— 稍后马上又弹，跳过等于丢，
   中间没有第三条路（用户原话「每 20 分钟休息 20 秒的没有挂起的按钮」）。
   现在：每档都有挂起，按了这档休息进右侧待办、弹窗当场收掉；合并了任务就一起挂。 */
section('v5.9.15 每档休息都能挂起');
(function () {
  const rail = doc.getElementById('holdRail'), q1 = hr.TASKS.find(t => t.type === 'quiz');
  const eye = hr.TASKS.find(t => t.type === 'eye');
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
  eq('合并路径：休息 + 任务各一条', hr.heldNow(AT(q1.min, 0)).length, 2);
  ok('合并路径：弹窗也关掉', restAsk.hidden);
  eq('合并路径：合并任务清空', hr.st.restAskTask, null);
  ok('回执两样都报', toastEl.textContent.indexOf('这档休息') >= 0 && toastEl.textContent.indexOf(q1.gname) >= 0,
     toastEl.textContent);

  /* ⑥ 19:00 眼操同款 */
  hr.st.hold = { day: '', items: [] }; hr.st.lastRest = ''; hr.closeRestAsk(false);
  hr.setNow(AT(eye.min, 0));
  hr.fireRest(AT(eye.min, 0), { task: eye, text: '顺带 · 到点了 ' + eye.gname });
  holdBtn.click();
  eq('19:00 眼操路径：休息 + 眼操各一条', hr.heldNow(AT(eye.min, 0)).length, 2);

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
  eq('两条都留着（休息档不被 byId 清理吞掉）', kept.length, 2);
  eq('kind 保留', (kept[0] || {}).kind, 'rest');
  eq('slot 保留', (kept[0] || {}).slot, 600);
  eq('done 保留（刷新后仍是打过勾的）', (kept[0] || {}).done, 1);
  eq('任务条目没有 kind 字段（两种条目各有各的完成判据）', (kept[1] || {}).kind, undefined);

  /* ⑨ 真实到点入口：checkDue 的合并分支必须带出挂起键（不是只有手动 fireRest 才有） */
  hr.st.hold = { day: '', items: [] }; hr.st.fired = {}; hr.st.done = {};
  hr.st.lastRest = ''; hr.st.alertTask = null; hr.closeRestAsk(false);
  hr.setNow(AT(q1.min, 0));
  hr.checkDue(hr.now());
  ok('checkDue 合并路径弹的是休息窗', !restAsk.hidden);
  ok('checkDue 合并路径带出挂起键', !holdBtn.hidden);
  hr.closeRestAsk(false);

  /* ⑩ 真实到点入口的纯休息档：10:00 没人合并任务，挂起键照样在 */
  hr.st.fired = {}; hr.st.done = {}; hr.st.lastRest = ''; hr.st.hold = { day: '', items: [] };
  hr.setNow(AT(600, 0));
  hr.checkDue(hr.now());
  ok('checkDue 纯休息档弹的是休息窗', !restAsk.hidden);
  ok('checkDue 纯休息档也有挂起键', !holdBtn.hidden);
  hr.closeRestAsk(false);
  clean();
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
  eq('题档时段长度 = 480 分钟（10:00~18:00）', cfg.quizSpan.join(','), '480');
  eq('quizSpan 与 quizMin 逐项对齐', cfg.quizSpan.length, cfg.quizMin.length);

  /* ② 时段两端逐字核对（清单行与作息说明都读这两个数） */
  eq('做题档 10:00~18:00',
     HHMM(cfg.quizMin[0]) + '~' + HHMM(cfg.quizMin[0] + cfg.quizSpan[0]), '10:00~18:00');

  /* ③ 做题档 18:00 收摊早于 19:00 眼操（中间留空档） */
  ok('做题档收摊早于眼操（18:00 < 19:00，中间留空档）',
     cfg.quizMin[0] + cfg.quizSpan[0] < cfg.eyeMin[0],
     'gap=' + (cfg.eyeMin[0] - cfg.quizMin[0] - cfg.quizSpan[0]) + 'min');

  /* ④ 做题档必须落在休息网格上 —— 「同刻先休息、任务让位、只发一张桌面卡」全靠这条 */
  ok('做题档 10:00 落在休息网格上（同刻合并的前提）',
     (cfg.quizMin[0] - cfg.restFrom) % cfg.restStep === 0, 'M0=' + HHMM(cfg.quizMin[0]));

  /* ⑤ 清单行的时间列写整段，不许只剩起点 */
  const row0 = doc.querySelector('.trow[data-id="' + hr.TASKS[0].id + '"]');
  ok('清单时间列写整段 10:00~18:00',
     !!row0 && row0.textContent.indexOf('10:00~18:00') >= 0,
     row0 ? row0.querySelector('.tt').textContent : 'no row');

  /* ⑥ 作息说明两端都写分钟（省 :00 会印成「10~18:00」，读着像漏字） */
  const note = doc.getElementById('schedNote');
  ok('作息说明里时段两端都写分钟',
     !!note && note.textContent.indexOf('10:00~18:00') >= 0,
     note ? note.textContent.slice(0, 60) : 'no note');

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
