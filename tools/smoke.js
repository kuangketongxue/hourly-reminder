/* v3.12.2 门禁：在 Node 里真跑一遍启动代码，抓 ReferenceError。
   `node --check` 只查语法 —— 查不出「改了 var 名、忘改引用」这类错误
   （v3.12.2 实踩：var b5 改成 b4，引用处漏改 → buildSettingsPane() 抛
   ReferenceError → 启动代码后半段全停，读数/指针/NEXT 冻在占位符）。
   这里用最小 DOM 桩把整段 IIFE 跑完，任何未声明引用都会当场抛出来。 */
const fs = require('fs');
const DEBUG = process.env.SMOKE_DEBUG === '1';
const path = require('path');

const SRC = process.argv[2] || 'C:/Users/kuang/_hr_tmp/public/index.html';
const html = fs.readFileSync(SRC, 'utf8');

// ── 抽 script 段 ──
const m = html.match(/<script>([\s\S]*?)<\/script>/g);
if (!m) { console.error('!! 找不到 script 段'); process.exit(2); }
const js = m[m.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');

// ── 最小 DOM 桩：只提供脚本真正用到的东西 ──
const listeners = {};
function mkEl(tag, id) {
  const el = {
    tagName: (tag || 'div').toUpperCase(), id: id || '',
    style: { setProperty() {}, removeProperty() {} },
    dataset: {}, children: [], attrs: {}, classes: new Set(),
    _html: '', _text: '',
    classList: {
      add(...c) { c.forEach(x => el.classes.add(x)); },
      remove(...c) { c.forEach(x => el.classes.delete(x)); },
      contains(c) { return el.classes.has(c); },
      toggle(c, f) { const on = f === undefined ? !el.classes.has(c) : !!f;
                     on ? el.classes.add(c) : el.classes.delete(c); return on; }
    },
    get innerHTML() { return el._html; },
    set innerHTML(v) { el._html = String(v); },
    get textContent() { return el._text; },
    set textContent(v) { el._text = String(v); },
    setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'class') String(v).split(/\s+/).forEach(c => el.classes.add(c)); },
    getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
    removeAttribute(k) { delete el.attrs[k]; },
    hasAttribute(k) { return k in el.attrs; },
    appendChild(c) { el.children.push(c); return c; },
    removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); return c; },
    insertBefore(c) { el.children.push(c); return c; },
    addEventListener(t, f) {
      if (DEBUG && !el._logged) { el._logged = 1; }
      (listeners[t] = listeners[t] || []).push(f);
    },
    removeEventListener() {},
    dispatchEvent() { return true; },
    querySelector(s) { return bySel(s); },
    querySelectorAll() { return []; },
    closest(s) { return DEBUG ? (console.error('   [closest ' + s + ']'), null) : null; },
    parentNode: null, parentElement: null, firstChild: null, lastChild: null,
    nextSibling: null, previousSibling: null,
    contains() { return false; },
    focus() {}, blur() {}, click() {},
    getBoundingClientRect() { return { width: 360, height: 640, top: 0, left: 0, right: 360, bottom: 640 }; },
    getContext() { return null; },
    cloneNode() { return mkEl(tag); }
  };
  return el;
}

// 从 HTML 里收集真实 id 与 class，让 getElementById / querySelector 能返回桩
const ids = new Set();
for (const mm of html.matchAll(/\bid="([^"]+)"/g)) ids.add(mm[1]);
// 脚本动态创建的 id（chip 里的 #lc-* / #nx-*）也算上
for (const mm of js.matchAll(/id="(lc-[a-z]+|nx-[a-z]+)"/g)) ids.add(mm[1]);
// 收集 class 名，供 querySelector('.x') 用
const classNames = new Set();
for (const mm of html.matchAll(/\bclass="([^"]+)"/g)) mm[1].split(/\s+/).forEach(c => c && classNames.add(c));
for (const mm of js.matchAll(/class="([^"]+)"/g)) mm[1].split(/\s+/).forEach(c => c && classNames.add(c));
for (const mm of js.matchAll(/classList\.add\('([^']+)'/g)) classNames.add(mm[1]);
for (const mm of js.matchAll(/className\s*=\s*'([^']+)'/g)) mm[1].split(/\s+/).forEach(c => c && classNames.add(c));
for (const mm of js.matchAll(/\$\('\.([A-Za-z][\w-]*)'\)/g)) classNames.add(mm[1]);

const cache = new Map();
function byId(id) {
  if (!cache.has(id)) cache.set(id, ids.has(id) ? mkEl('div', id) : null);
  return cache.get(id);
}
// 按选择器返回桩。**永不返回 null** —— 宁可多给元素，也不要在
// `xxx.querySelector('.y').addEventListener(...)` 这类链式调用上炸掉：
// 桩不是用来验 DOM 结构的（那由 headless 套件负责），只负责让代码跑完、
// 把「未声明引用」这类真错误暴露出来。
function bySel(sel) {
  if (typeof sel !== 'string') return mkEl('div');
  sel = sel.trim();
  if (!sel) return mkEl('div');
  if (sel.startsWith('#')) {
    const e = byId(sel.slice(1));
    return e || mkEl('div', sel.slice(1));
  }
  const key = 'sel:' + sel;
  if (!cache.has(key)) {
    const el = mkEl('div');
    if (sel.startsWith('.')) {
      const c = sel.slice(1);
      if (classNames.has(c)) el.classes.add(c);
    } else if (/^[A-Za-z][\w-]*$/.test(sel)) {
      el.tagName = sel.toUpperCase();
    }
    cache.set(key, el);
  }
  return cache.get(key);
}

const doc = {
  getElementById: byId,
  createElement: t => mkEl(t),
  createElementNS: (ns, t) => mkEl(t),
  createDocumentFragment: () => mkEl('fragment'),
  createTextNode: t => ({ text: t }),
  querySelector: bySel,
  querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  body: mkEl('body'), documentElement: mkEl('html'),
  head: mkEl('head'), hidden: false, visibilityState: 'visible',
  activeElement: null
};

const LS = (() => { const m2 = new Map();
  return { getItem: k => (m2.has(k) ? m2.get(k) : null), setItem: (k, v) => m2.set(k, String(v)),
           removeItem: k => m2.delete(k), clear: () => m2.clear(), key: i => [...m2.keys()][i] ?? null,
           get length() { return m2.size; } }; })();

const g = globalThis;
g.window = g;
// window/globalThis 上的事件与计时器 API（脚本会直接 addEventListener）
g.addEventListener = (t, f) => { (listeners['w:' + t] = listeners['w:' + t] || []).push(f); };
g.removeEventListener = () => {};
g.dispatchEvent = () => true;
g.innerWidth = 1280; g.innerHeight = 900; g.devicePixelRatio = 1;
g.getComputedStyle = () => ({ getPropertyValue: () => '', fontSize: '12px', color: 'rgb(0,0,0)' });
g.document = doc;
g.localStorage = LS;
g.sessionStorage = LS;
g.navigator = { userAgent: 'node', vibrate() {}, serviceWorker: null, mediaDevices: null };
g.location = { href: 'file:///x', protocol: 'file:', host: '', pathname: '/x', search: '', hash: '' };
g.history = { replaceState() {}, pushState() {} };
g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
g.requestAnimationFrame = () => 1;      // 不排队，避免永不返回
g.cancelAnimationFrame = () => {};
g.setInterval = () => 1;                  // 关键：不真的起定时器
g.clearInterval = () => {};
g.setTimeout = (f) => { if (typeof f === 'function') { try { f(); } catch (e) { /* 吞掉异步回调里的错 */ } } return 1; };
g.clearTimeout = () => {};
// Web Audio 桩：把 AudioParam / AudioNode 的方法补全。
// v3.12.2 实踩：桩缺 setValueAtTime 就抛，掩盖了真正要抓的错误 ——
// 桩的原则是「宁可给全套方法」，不要在无关的缺件上炸掉。
const param = v => ({ value: v, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; },
  exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; }, cancelScheduledValues() { return this; } });
const node = extra => Object.assign({
  connect(d) { return d; }, disconnect() {},
  start() {}, stop() {}
}, extra || {});
g.AudioContext = function () {
  return {
    state: 'running', currentTime: 0, sampleRate: 44100, destination: node(),
    resume() { return Promise.resolve(); }, close() { return Promise.resolve(); },
    createOscillator: () => node({ frequency: param(0), detune: param(0), type: 'sine' }),
    createGain: () => node({ gain: param(1) }),
    createStereoPanner: () => node({ pan: param(0) }),
    createDynamicsCompressor: () => node({ threshold: param(-24), knee: param(30), ratio: param(12),
      attack: param(0.003), release: param(0.25), reduction: 0 }),
    createBiquadFilter: () => node({ frequency: param(350), Q: param(1), gain: param(0),
      type: 'lowpass' }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(1024) }),
    createBufferSource: () => node({ buffer: null, playbackRate: param(1), detune: param(0),
      loop: false, start() {}, stop() {} })
  };
};
g.webkitAudioContext = g.AudioContext;
g.Notification = function () { return {}; };
g.Notification.permission = 'denied';
g.Blob = function () {}; g.FileReader = function () { return {}; };
g.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
/* v3.16.2：Worker 桩。提醒时钟改用 Worker 心跳驱动后，启动代码会 `new Worker(...)`——
   没有这个桩，smoke.js 会在启动段抛 `Worker is not defined`，
   而那正是 CLAUDE.md §㊷ 记录的「整页瘫痪且看上去一切正常」的形态。
   ⚠️ 桩里**不模拟心跳**：心跳由 §BEAT 那段手动推，模拟会让 smoke 测不到真实时序。 */
let __beatSink = null;
g.__onMsgCount = 0;
g.Worker = function (url) {
  const self = this;
  this.onmessage = null; this.onerror = null;
  this.postMessage = function () {};
  this.terminate = function () {};
  /* ⚠️ v3.16.2 二跑：这里原来直接 `this.onmessage({data:ts})`，
     结果**测的是桩自己**——把应用的 workerClock.onmessage 置成 null，
     计数照样 +1、门禁照样绿，等于什么都没测（第二次踩「恒真断言」）。
     现在改成记录「被调用的是谁」，且桩自己不再主动调用 onmessage：
     真实驱动路径必须由外部显式触发（见 __dispatchBeat），
     这样「应用有没有把 onmessage 接上」才会真正暴露成红灯。 */
  this.__registered = null;
  this.__beat = function (ts) {
    g.__onMsgCount++;
    g.__lastHandler = self.__registered;
    if (typeof self.__registered === 'function') self.__registered({ data: ts });
  };
  /* 用 defineProperty 拦截 onmessage 的赋值，
     这样「应用把 onmessage 设成函数」与「应用没设」是可区分的两件事。 */
  let _handler = null;
  Object.defineProperty(this, 'onmessage', {
    get: function () { return _handler; },
    set: function (fn) { _handler = fn; self.__registered = fn; },
    configurable: true
  });
  g.__workerInstance = this;
};
/* 由「桩记录的已注册回调」派发心跳 —— 与真实 Worker 一样，桩自己不主动调 onmessage。 */
g.__dispatchBeat = function () {
  if (!g.__workerInstance) return 'no-instance';
  g.__workerInstance.__beat(Date.now());
  return typeof g.__workerInstance.__registered === 'function' ? 'ok' : 'no-handler';
};
g.__fireBeat = g.__dispatchBeat;
g.fetch = () => Promise.reject(new Error('offline'));
g.performance = { now: () => Date.now() };
g.requestIdleCallback = f => setTimeout(f, 0);
g.Intl = Intl;

// SVG 元素需要 setAttribute 之外的 namespace 支持，这里已经够用
//
// ── --dump 模式：把内部表 dump 出来，用于「断言与代码哪个对」这类判断 ──
// v3.12.2 用它定位过一条 verify2 的 FAIL：断言期望 13:30 有 3 个 T133000，
// 实际 4 个 —— 光看断言读不出多出来的是谁，dump 出来一眼看到。
const DUMP = process.argv.includes('--dump');
const DUMP_EXPR = (() => {
  const i = process.argv.indexOf('--dump-expr');
  return i >= 0 ? process.argv[i + 1] : null;
})();

// 需要 dump 时在 IIFE 结束前挂钩子
let runJs = js;
if (DUMP || DUMP_EXPR) {
  const hook = `
  /* ⚠️ 这里只列**源码里现存的符号**。v3.15.0 删掉 LSNS / WDS 后旧 hook 仍引用它们，
     ReferenceError 被下面的 catch 吞掉 ⇒ --dump / --dump-expr 静默输出空。
     纪律：hook 里加符号前先 grep 源码确认它还在；删层时记得回来删这一行。 */
  try { globalThis.__D = { buildICS: buildICS, FIRE_ALL: FIRE_ALL, ALL: ALL,
    EJUANS: EJUANS, DAY_TOTAL: DAY_TOTAL, APP: APP, state: state, EYE_TIPS: EYE_TIPS,
    RECS: RECS, ROWS: ROWS, tlSeq: tlSeq, TL_FROM: TL_FROM, TL_TO: TL_TO,
    todayStats: todayStats, dayDueToday: dayDueToday, slotStartTs: slotStartTs,
    dayStartTs: dayStartTs, TL_FOLD_MIN: TL_FOLD_MIN, TL_FOLD_MAX: TL_FOLD_MAX,
    TL_FOLD_ON: TL_FOLD_ON }; } catch(e){ globalThis.__DUMP_ERR = String((e && e.stack) || e); }
`;
  runJs = js.replace(/\n\}\)\(\);\s*$/, '\n' + hook + '\n})();\n');
}

/* v3.22.0：CHANGELOG 裸单引号守卫（skill §3z — 同日踩三次，可机械检查）
   🔴 **必须放在 `new Function` 之前**：CHANGELOG 文案里的裸单引号会让整个 script
   抛 SyntaxError，try 块里的检查根本走不到 —— 而那条报错只说「Unexpected token」，
   不告诉你是 CHANGELOG 里的哪一行。这个守卫先把位置指出来。
   CHANGELOG 的 t: 值用单引号包裹，文案里任何 ASCII ' 都会提前闭合字符串。 */
(function(){
  const i = html.indexOf('var CHANGELOG=[');
  if(i<0){ console.log('  （未找到 CHANGELOG，跳过单引号守卫）'); return; }
  const j = html.indexOf('];', i);
  const blk = html.slice(i, j<0? html.length : j);
  const bad = [];
  blk.split('\n').forEach((line, n)=>{
    const k = line.indexOf("t:'");
    if(k<0) return;
    const tail = line.slice(k+3);
    const c = (tail.match(/'/g)||[]).length;
    if(c > 1) bad.push('第'+(n+1)+'行有'+c+'个');
  });
  /* 🔴 v3.22.1 补盲区（本守卫第一版漏掉的两种）：
     ① 批次头 `{v:'3.22.1',d:..,b:[` 也含裸单引号 —— 第一版只查 t: 行，漏了它；
     ② **重复的 var CHANGELOG=[ 声明** —— 本轮第三次栽在这上面
        （插入新批次时把旧的声明行留下了 ⇒ Unexpected token 'var'）。
        两者症状都是「SyntaxError 指向一个看起来合法的位置」。*/
  const decl = (html.match(/var CHANGELOG=\[/g) || []).length;
  if(decl !== 1) bad.push('var CHANGELOG 声明出现 ' + decl + ' 次（应为 1）');
  /* 批次头裸单引号：{v:'x',d:'y',b:[ ⇒ t: 之后不应再有单引号 */
  blk.split('\n').forEach((line, n)=>{
    if(line.indexOf("{v:'") !== 0 && line.indexOf(" {v:'") < 0) return;
    const parts = line.split("'");
    /*合法形态：v / d / b 各一对 + 闭合 = 6 个单引号；超过说明文案里混进了裸单引号 */
    if((line.match(/'/g)||[]).length > 6) bad.push('批次头第'+(n+1)+'行单引号过多');
  });
  if(bad.length){
    console.error('!! CHANGELOG 文案含裸 ASCII 单引号（会整页 SyntaxError）：' + bad.join(' / '));
    console.error('   修法：把文案里的 ASCII 引号改成中文表述，如「值的类型为数字」');
    process.exit(1);   /* 🔴 退出码必须非 0 —— 否则 CI 不会拦（本条实测发现过）*/
  }
  console.log('  CHANGELOG 单引号守卫 OK（无裸单引号）');
})();

try {
  new Function(runJs)();
  if (DUMP_EXPR) {
    // eslint-disable-next-line no-eval
    const val = eval(DUMP_EXPR);
    console.log(typeof val === 'string' ? val : JSON.stringify(val, null, 2));
    process.exit(0);
  }
  /* 🔴 v3.24.0：判据从 `globalThis.__D` 改成 `DUMP` 本身。
     旧写法把「hook 注入层抛了ReferenceError」与「压根没进 dump 分支」当成同一件事 ——
     症状是 **--dump 静默输出空、退出码 0**（skill §3b-1：工具自己假绿）。
     v3.24.0 删DICTS 后真的踩了一次：hook 仍引用已删符号 ⇒ __D 为 undefined ⇒ 整段跳过、
     __DUMP_ERR 明明写好了却永远没人打印。⇒ 先报 __DUMP_ERR，再判 __D 存不存在。 */
  if (DUMP) {
    if (globalThis.__DUMP_ERR) {
      console.log('!! DUMP hook 抛异常（多半是引用了源码里已删除的符号）：');
      console.log('   ' + String(globalThis.__DUMP_ERR).split('\n').slice(0, 6).join('\n   '));
      process.exit(2);
    }
    if (!globalThis.__D) {
      console.log('!! DUMP hook 根本没有建立 __D（注入锚点可能没命中）');
      process.exit(2);
    }
    const D = globalThis.__D;
    console.log('── DUMP ──');
    console.log('APP.ver            =', D.APP.ver);
    console.log('DAY_TOTAL          =', D.DAY_TOTAL);
    console.log('ALL.length         =', D.ALL.length, ' FIRE_ALL.length =', D.FIRE_ALL.length);
    const bt = {}, at = {};
    D.FIRE_ALL.forEach(s => { bt[s.type] = (bt[s.type] || 0) + 1; });
    D.ALL.forEach(s => { at[s.type] = (at[s.type] || 0) + 1; });
    console.log('FIRE_ALL 按 type   =', JSON.stringify(bt));
    console.log('ALL 按 type        =', JSON.stringify(at));
    const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    console.log('\nALL 明细（dayMin 排序）：');
    D.ALL.slice().sort((a, b) => a.dayMin - b.dayMin)
      .forEach(s => console.log('   ' + hhmm(s.dayMin) + '  ' + s.type.padEnd(5) + ' ' + s.a1));
    console.log('\nEYE_TIPS：');
    D.EYE_TIPS.forEach(s => console.log('   ' + hhmm(s.dayMin) + '  ' + s.type + '  ' + s.a1));
    const t1330 = D.FIRE_ALL.filter(s => s.dayMin === 810);
    console.log('\ndayMin===810 的槽 =', t1330.length, '→', t1330.map(s => s.type).join(','));
    const r2 = D.buildICS(2, new Date(2026, 8, 19, 12, 0, 0, 0));
    const un = r2.text.replace(/\r\n/g, '\n');
    console.log('\nics scope=2：事件数', r2.n,
      '| T133000 x' + (r2.text.match(/T133000/g) || []).length,
      '| 「默写」x' + (r2.text.match(/默写/g) || []).length);
    un.split('BEGIN:VEVENT').slice(1).forEach(b => {
      const s = (b.match(/SUMMARY:(.*)/) || [])[1] || '';
      const d = (b.match(/DTSTART:(\S+)/) || [])[1] || '';
      if (d.includes('T133000')) console.log('   ★', d, '|', s.trim());
    });
    process.exit(0);
  }
  /* v3.22.0：CHANGELOG 裸单引号守卫（skill §3z — 同日踩三次，可机械检查）
     CHANGELOG 的 t: 值用单引号包裹，文案里任何 ASCII ' 都会提前闭合字符串 ⇒ 整页 SyntaxError，
     而报错行号指向那个 t:（看起来完全合法）。此守卫在 1 秒内抓到它。 */
  (function(){
    const i = html.indexOf('var CHANGELOG=[');
    if(i<0){ console.log('  （未找到 CHANGELOG，跳过单引号守卫）'); return; }
    const j = html.indexOf('];', i);
    const blk = html.slice(i, j<0? html.length : j);
    const bad = [];
    blk.split('\n').forEach((line, n)=>{
      const k = line.indexOf("t:'");
      if(k<0) return;
      const tail = line.slice(k+3);
      const c = (tail.match(/'/g)||[]).length;
      if(c > 1) bad.push('第'+(n+1)+'行有'+c+' 个');
    });
    if(bad.length){
      console.log('!! CHANGELOG 文案含裸 ASCII 单引号（会整页 SyntaxError）：' + bad.join(' / '));
    } else {
      console.log('  CHANGELOG 单引号守卫 OK（无裸单引号）');
    }
  })();
  console.log('通过：启动代码在最小 DOM 桩下完整执行，无 ReferenceError');
  // 额外检查：读数区是否被真正写过（不是占位符）
  const clk = byId('clock');
  console.log('  #clock          =', JSON.stringify(clk ? clk.textContent : '(元素不存在)'));
  console.log('  #clockDay       =', JSON.stringify(byId('clockDay') ? byId('clockDay').textContent : '-'));
  console.log('  #stat           =', JSON.stringify(byId('stat') ? byId('stat').innerHTML : '-'));
  /* v3.16.2：心跳驱动链必须真的通。
     ⚠️ v3.16.2 首跑时这条断言写的是「推心跳后 #clock 读数会变」—— **那是恒真的**：
        时钟读数由 rAF 驱动，而 smoke 的最小 DOM 桩里 rAF 回调从不循环，
        读数必然不变 ⇒ 这条断言无论心跳通没通都「绿」，等于没有断言。
        （恒真断言比没有断言更糟：它给人虚假保障。）
        现在改成验**可观测的因果**：桩里记下 onmessage 被调用次数，
        推一次心跳 ⇒ 回调次数 +1。这证明「Worker 的消息真的接到了、onHeartbeat 真的被调了」。 */
  const beatRes = g.__fireBeat();
  if (beatRes !== 'ok') {
    console.log('  !! 心跳驱动链未建立（__fireBeat=%s）—— Worker 心跳方案在这套环境里不成立', beatRes);
    process.exit(1);
  }
  if (!(g.__onMsgCount >= 1)) {
    console.log('  !! 推了心跳但 onmessage 没被调到（count=%s）—— Worker 消息没接上', g.__onMsgCount);
    process.exit(1);
  }
  console.log('  心跳链：__fireBeat=ok  onmessage 被调 %s 次 ✓', g.__onMsgCount);
  process.exit(0);
} catch (e) {
  console.error('!! 启动代码抛异常：');
  console.error('   ' + (e && e.name) + ': ' + (e && e.message));
  const st = (e && e.stack || '').split('\n').slice(1, 4).join('\n   ');
  console.error('   ' + st);
  process.exit(1);
}
