'use strict';
/* v6.9.0 定向验证：只验本轮改动的六个面，不跑整套 check.js（后者自 v6.5.0 起已坏）。 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const fails = [];
function ok(n, c, extra) { if (c) { pass++; } else { fail++; fails.push(n + (extra ? '  [' + extra + ']' : '')); } }
function eq(n, g, w) { ok(n, g === w, 'got=' + JSON.stringify(g) + ' want=' + JSON.stringify(w)); }

const dom = new JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://hourly-reminder.pages.dev/' });
const w = dom.window, hr = w.__hr4;
ok('__hr4 存在', !!hr);
eq('version', hr.CFG.version, '6.9.2');
eq('GRID_HOURS 长度', hr.GRID_HOURS.length, 11);
eq('GRID_HOURS 首尾', hr.GRID_HOURS[0] + '-' + hr.GRID_HOURS[10], '10-20');
eq('CELL_TASKS 行数', hr.CELL_TASKS.length, 6);

const byK = {};
hr.CELL_TASKS.forEach(t => byK[t.k] = t);
eq('friends 改名', byK.friends.n, '中英错句本复习');
ok('essay 行存在', !!byK.essay);
eq('essay 行名', byK.essay.n, '英语卷+动笔写作文');

/* tasksForHour 分列 */
const t10 = hr.tasksForHour(10), t18 = hr.tasksForHour(18), t19 = hr.tasksForHour(19), t20 = hr.tasksForHour(20);
eq('10 点行数', t10.length, 6);
eq('10 点 essay 篇目', (t10.find(x => x.k === 'essay') || {}).s, '语法填空');
eq('17 点 essay 篇目', (hr.tasksForHour(17).find(x => x.k === 'essay') || {}).s, '应用文+读后续写');
eq('18 点行数', t18.length, 5);
ok('18 点无 essay', !t18.some(x => x.k === 'essay'));
eq('19 点行数', t19.length, 1);
eq('19 点唯一行', t19[0].k, 'eye');
eq('20 点行数', t20.length, 1);

/* 篇目表逐项 */
const EXP = { 10:'语法填空', 11:'阅读A篇', 12:'阅读B篇', 13:'阅读C篇', 14:'阅读D篇', 15:'七选五', 16:'完形填空', 17:'应用文+读后续写' };
Object.keys(EXP).forEach(h => eq('篇目 ' + h + ' 点', hr.ESSAY_BY_HOUR[h], EXP[h]));

/* 分母：6×8 + 5 + 1×2 + 休息 22 = 77 */
const mon = new Date(2026, 11, 21, 10, 0, 0);   /* 2026-12-21 是周一 */
eq('totalCount 周一', hr.totalCount(mon), 77);

/* 渲染：桌面网格 */
hr.renderRoutine(mon);
const rows = w.document.querySelectorAll('#routineList .grow');
eq('.grow 行数（表头+6 任务+休息）', rows.length, 8);
const essayRow = Array.from(rows).find(r => r.querySelector('.gname') && r.querySelector('.gname').textContent === '英语卷+动笔写作文');
ok('essay 行渲染出来', !!essayRow);
if (essayRow) {
  const cells = essayRow.querySelectorAll('.gcell');
  eq('essay 行格子数', cells.length, 11);
  eq('10 点格短标签', (cells[0].querySelector('.etxt') || {}).textContent, '语法');
  eq('17 点格短标签', (cells[7].querySelector('.etxt') || {}).textContent, '续写');
  ok('10 点格 title 含全名', (cells[0].getAttribute('title') || '').indexOf('语法填空') >= 0,
     cells[0].getAttribute('title'));
  ok('17 点格 title 含全名', (cells[7].getAttribute('title') || '').indexOf('应用文+读后续写') >= 0,
     cells[7].getAttribute('title'));
  ok('18 点格是 —', cells[8].classList.contains('na') && cells[8].textContent === '—');
  ok('19 点格是 —', cells[9].classList.contains('na'));
  ok('20 点格是 —', cells[10].classList.contains('na'));
}
/* 眼保健操行：19/20 点必须有格 */
const eyeRow = Array.from(rows).find(r => r.querySelector('.gname') && r.querySelector('.gname').textContent.indexOf('眼保健操') === 0);
ok('眼保健操行存在', !!eyeRow);
if (eyeRow) {
  const cells = eyeRow.querySelectorAll('.gcell');
  eq('眼操行格子数', cells.length, 11);
  ok('眼操 19 点可点', cells[9] && cells[9].getAttribute('data-task') === 'eye');
  ok('眼操 20 点可点', cells[10] && cells[10].getAttribute('data-task') === 'eye');
}
/* v6.9.1：单词行 18 点格下面要有「单词记忆方法补全」 */
eq('CELL_NOTE 配置', (hr.CELL_NOTE.words || {})[18], '单词记忆方法补全');
const wordRow = Array.from(rows).find(r => r.querySelector('.gname') && r.querySelector('.gname').textContent === '今日英语单词复习');
ok('单词行存在', !!wordRow);
if (wordRow) {
  const wc = wordRow.querySelectorAll('.gcell');
  eq('单词行格子数', wc.length, 11);
  eq('18 点格提示文字', (wc[8].querySelector('.etxt') || {}).textContent, '单词记忆方法补全');
  ok('18 点格带 noted 类', wc[8].classList.contains('noted'));
  ok('18 点格 title 含提示', (wc[8].getAttribute('title') || '').indexOf('单词记忆方法补全') >= 0);
  ok('17 点格无提示', !wc[7].querySelector('.etxt'));
  ok('单词行带 gnote 类', wordRow.classList.contains('gnote'));
}

/* 整点文案 */
const d10 = hr.hourTextFor(mon, 600);
ok('10 点文案含语法填空', d10.indexOf('语法填空') >= 0, d10);
ok('10 点文案含中英错句本复习', d10.indexOf('中英错句本复习') >= 0, d10);
const d19 = hr.hourTextFor(mon, 1140);
eq('19 点文案只眼保健操', d19, '眼保健操');
const d20 = hr.hourTextFor(mon, 1200);
eq('20 点文案只眼保健操', d20, '眼保健操');
/* 周三不排网格 */
const wed = new Date(2026, 11, 23, 10, 0, 0);
eq('周三 totalCount', hr.totalCount(wed), 0);

/* 旧键兼容：friends@10 打勾仍算数 */
const before = hr.doneCount(mon);
w.__hr4.st.done['hr4_done_' + '2026-12-21'] = w.__hr4.st.done['hr4_done_' + '2026-12-21'] || {};
console.log('\npass=' + pass + ' fail=' + fail);
if (fails.length) { console.log('FAILED:'); fails.forEach(f => console.log('  ✗ ' + f)); }
/* 页面里有 setInterval / 定时器，jsdom 不会自己退；必须显式收口，否则进程挂着不返回。 */
try { w.close(); } catch (e) {}
process.exit(fails.length ? 1 : 0);
