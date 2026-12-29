/* tools/axe_audit.js —— axe-core 可访问性门禁（v3.25.0 新增，入仓）
   🔴 为什么必须入仓（§3h3 的同族）：v3.25.0 那轮 axe 抓到 2 类真违规
      （label-content-name-mismatch / target-size），而当时的两套套件**全绿**。
      ⇒ 「现有套件全绿」不等于「没问题」，只等于「现有断言覆盖的那些维度没问题」。
   ⚠️ 三条纪律：
      ① **六状态分别扫**：抽屉 / 弹窗 / 战报 / 休息盖屏初始不可见，axe 跳过它们；
      ② **状态没真打开 ⇒ SKIP 而不是 0 违规**（v3.25.0 第一版踩过：三个状态报同一批元素）；
      ③ **incomplete 必须人工定性**，不许静默忽略（axe 官方明确要求）——
         本脚本把每条 incomplete 连同「已知假阳性清单」一起打出来，由人确认。
   用法：
     node tools/axe_audit.js public/index.html          # 人看（默认）
     node tools/axe_audit.js public/index.html --gate    # 门禁模式：违规>0 退出码 1
*/
const fs = require('fs'), path = require('path'), http = require('http');
const { spawn } = require('child_process');

function findAxe() {
  const cands = [
    'axe-core',
    'C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules/axe-core',
  ];
  for (const c of cands) { try { return require.resolve(c + '/axe.min.js'); } catch (e) { /* next */ } }
  return null;
}

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || (9000 + Math.floor(Math.random() * 900)));
const TMP = process.env.TEMP || 'C:/Users/kuang/AppData/Local/Temp';
const FILE = process.argv[2] || 'public/index.html';
/* 🔴 v5.9.1：支持直接扫线上 URL。原来无论传什么，navigate 都拼成 'file:///' + 绝对路径，
   传线上地址时它去打开一个叫 file:///…/https:/hourly-reminder.pages.dev/ 的本地文件（不存在）
   ⇒ 停在错误页上，20 个状态里 16 个 SKIP，剩下报的 4 条 meta-viewport 是**错误页自己的**。
   那 4 条一度被当成线上真违规（实为探针共有的假警报）。 */
const IS_URL = /^https?:\/\//.test(FILE);
const GATE = process.argv.includes('--gate');

function httpJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* 关入场动画 + 关掉所有自动弹出的遮罩（§3zg） */
const RESET = `(function(){
  var s=document.createElement('style');
  s.textContent='*{transition:none!important}.card>*{animation:none!important;opacity:1!important}';
  document.head.appendChild(s);
  /* 🔴 v5.4.1 重写：原来这条只 remove('show')，那是 v3 的显隐方式 —— v4 起 overlay 用
     hidden 属性控制，于是它谁也没关掉，而且加载那一拍按**真实时钟**弹出来的提醒
     会一路漏进后面每个状态（实测：20:0x 跑套件时「主页面」「设置抽屉」两个状态
     各自继承到 #alertDone 的倒计时标签，报出 2 条 serious 违规；换成别的分钟就 0 条
     ⇒ 门禁结论取决于跑批时刻，等于没有门禁）。
     现在按 v5 的真实机制清：假时钟归零、逐层 hidden、清掉加载期写进去的占用位、解锁滚动。 */
  var h = window.__hr4;
  if (h) {
    if (h.clearNow) h.clearNow();
    h.st.alertTask = null; h.st.alertAt = 0; h.st.nagAt = 0; h.st.nagN = 0;
    h.st.pillEnd = 0; h.st.pendingRestAt = 0; h.st.restSnoozeAt = 0;
    /* v5.7.0：休息改弹窗之后多了一个模态层，不清它，后面每个状态都继承着「休息弹窗开着」。
       v5.9.28：整点弹窗同理 —— 它占着的时候 checkDue 会把休息排队，扫出来的状态就不真。 */
    if (h.closeRestAsk) h.closeRestAsk(false);
    if (h.closePlanAsk) h.closePlanAsk(false);
  }
  ['alert','mask','pill','sheet','segSheet','toast','restAsk','planAsk','holdRail'].forEach(function(i){
    var e = document.getElementById(i); if (e) e.hidden = true;
  });
  /* v5.9.13：挂起栏是常驻浮层，光 hidden 不够 —— 不清空列表，下一个状态一渲染就又冒出来。 */
  if (window.__hr4 && window.__hr4.st) { window.__hr4.st.hold = { day:'', items: [] }; }
  document.body.classList.remove('lock');
  document.body.classList.remove('is-rest','is-off');
  return 1;
})()`;

/* ⚠️ 每个 open 必须返回一个**纯 JSON 可序列化**对象（{ok, why}）——
   returnByValue 遇到 DOM 对象会回 undefined（v3.25.0 第一版踩过，5 个状态全 SKIP）。 */
/* v4.0.0：状态表按新 DOM 重写。旧版的 #drawer / #report / #restcov / #restPill / #celebrate
   已随「只保留核心功能」整体删除 —— 留着旧状态等于让审计对着不存在的元素 SKIP，
   那会把「扫了 8 个状态」这句话变成假话。现在只扫页面上真实存在的 5 个层。
   ⚠️ v4 用 hidden 属性控制显隐（旧版用 .show 类 + visibility 过渡），所以 open 必须真的
      走应用自己的触发路径（click / fireTask / fireRest），手改样式会造出真实交互里不存在的组合。 */
const STATES = [
  ['主页面', 'null', true],
  ['设置抽屉', `(function(){
      var b=document.getElementById('setBtn'); if(!b) return {ok:false,why:'no #setBtn'};
      b.click();
      var d=document.getElementById('sheet'), m=document.getElementById('mask');
      if(!d || d.hidden) return {ok:false,why:'sheet 没打开'};
      if(!m || m.hidden) return {ok:false,why:'mask 没同步'};
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>200 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  /* v6.16.0：眼操面板（常驻右侧）。只开面板不开播 —— 跨域 iframe 里的东西 axe 扫不到，
     这里要量的是面板自己的标题 / 五颗按钮 / 底部兜底链接。 */
  ['眼操视频面板（v6.16.0）', `(function(){
      var h=window.__hr4, d=document.getElementById('eyeDock');
      if(!h) return {ok:false,why:'no __hr4'};
      if(!d) return {ok:false,why:'no #eyeDock'};
      h.showEyeDock();
      var r=d.getBoundingClientRect();
      return {ok: !d.hidden && r.width>200 && r.height>150 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:(d.hidden?'hidden':'visible')+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['全部收起来（五层浮层都不在）', `(function(){
      var ids = ['sheet','segSheet','alert','pill','mask','restAsk'];
      ids.forEach(function(i){
        var e=document.getElementById(i); if(e) e.hidden = true;
      });
      /* 🔴 原来这条只 remove('show')（v3 的显隐方式），既关不掉东西也永远返回 ok:true，
         于是「扫了 8 个状态」里有一条其实什么都没测。现在真的回查一遍。 */
      var left = ids.filter(function(i){ var e=document.getElementById(i); return e && !e.hidden; });
      return {ok: left.length === 0, why: left.length ? ('收不起来: ' + left.join(',')) : '全部 hidden 全绿'};
    })()`, false],
  ['到点弹窗', `(function(){
      var a=document.getElementById('alert');
      if(!a) return {ok:false,why:'no #alert'};
      var h=window.__hr4;
      if(!h) return {ok:false,why:'no __hr4'};
      h.st.done={}; h.st.fired={}; h.st.alertTask=null;
      /* v5.9.27：TASKS 为空（打卡任务撤了）⇒ 用一枚合成任务打开这个弹窗。
         扫的仍是页面里真实存在的 #alert 与它的样式；生产上这个状态不再出现。 */
      var t0=h.TASKS[0] || {gid:'axe-probe', gname:h.CFG.quizName, type:'quiz', min:600, n:1,
                            id:'axe-probe', hint:'', tag:''};
      h.fireTask(t0, h.now());
      var cs=getComputedStyle(a), r=a.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['到点弹窗 · 执行窗口未解锁', `(function(){
      /* 倒计时那一格的按钮文案与 aria-label 都换了，是另一个真实状态。
         v5.4.1 之前的覆盖全靠运气：只有真实时钟正好落在某个档 +doMin 分钟之内，
         这一格才会被扫到；其余时刻跑 16 个状态都看不见它。现在假时钟钉死。 */
      var a=document.getElementById('alert'), b=document.getElementById('alertDone'), h=window.__hr4;
      if(!a || !b || !h) return {ok:false,why:'no #alert / #alertDone / __hr4'};
      var t0=h.TASKS[0] || {gid:'axe-probe', gname:h.CFG.quizName, type:'quiz', min:600, n:1,
                            id:'axe-probe', hint:'', tag:''};   /* v5.9.27：合成任务，仅扫这一格 DOM */
      var day=new Date(); day.setHours(0,0,0,0);
      var t=day.getTime() + t0.min*60000 + 4*60000;      // 到点 +4 分钟 < CFG.doMin
      h.setNow(t); h.st.done={}; h.st.fired={}; h.st.alertTask=null;
      h.fireTask(t0, t);
      var cs=getComputedStyle(a), r=b.getBoundingClientRect();
      var locked = b.textContent.indexOf('还差') === 0;
      return {ok: cs.visibility==='visible' && locked && r.width>200,
              why:'label=' + JSON.stringify(b.getAttribute('aria-label')) + ' vis=' + JSON.stringify(b.textContent)};
    })()`, false],
  ['休息弹窗', `(function(){
      var q=document.getElementById('restAsk'), h=window.__hr4;
      if(!q || !h) return {ok:false,why:'no #restAsk / __hr4'};
      h.closeAlert(); h.st.pillEnd = 0; h.st.lastRest = '';
      h.fireRest(h.now());
      if(q.hidden) return {ok:false,why:'restAsk 没打开'};
      var cs=getComputedStyle(q), r=q.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>150 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['整点弹窗（v5.9.28）', `(function(){
      var q=document.getElementById('planAsk'), h=window.__hr4;
      if(!q || !h) return {ok:false,why:'no #planAsk / __hr4'};
      h.closeAlert(); h.closeRestAsk(false); h.st.pillEnd = 0;
      h.firePlan(h.now(), h.CFG.routineText, h.CFG.routineHours[0] * 60);
      if(q.hidden) return {ok:false,why:'planAsk 没打开'};
      var cs=getComputedStyle(q), r=q.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['休息计时浮条', `(function(){
      var p=document.getElementById('pill'), h=window.__hr4;
      if(!p || !h) return {ok:false,why:'no #pill / __hr4'};
      h.closeAlert();
      h.st.lastRest = ''; h.st.pillEnd = 0;
      h.fireRest(h.now());
      var st=document.getElementById('restStart');
      if(st) st.click();                       /* v5.7.0：浮条只由「开始休息」开出 */
      if(p.hidden) return {ok:false,why:'pill 没打开'};
      var cs=getComputedStyle(p), r=p.getBoundingClientRect();
      /* 几何必须回传：fixed 定位的元素「存在」不等于「落在视口内」 */
      return {ok: cs.visibility==='visible' && r.width>0 && r.height>0 &&
                    r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' rect='+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['挂起待办（v5.9.13）', `(function(){
      var h=window.__hr4, rail=document.getElementById('holdRail'), list=document.getElementById('holdList');
      if(!h || !rail || !list) return {ok:false,why:'no #holdRail / __hr4'};
      /* v5.9.27：TASKS 为空，addHold 只收 TASKS 里的任务 ⇒ 用**休息档**把待办栏打开
         —— 这是线上真实会进待办的东西（工作日 09:20 起每 20 分钟一档）。
         一条打勾、一条未做：两种行样式（划线灰字 / 正常）都要被扫到。 */
      var d=new Date(), pad=function(n){ return String(n).padStart(2,'0'); };
      var key=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
      var t0=h.now();
      h.st.done={}; h.st.fired={}; h.st.alertTask=null;
      h.st.hold={day:key, items:[
        {gid:'rest@600', kind:'rest', name:'休息 '+h.st.cfg.sec+' 秒', at:t0, slot:600, done:1},
        {gid:'rest@620', kind:'rest', name:'休息 '+h.st.cfg.sec+' 秒', at:t0, slot:620, done:0}]};
      h.renderHold(t0);
      if(rail.hidden) return {ok:false,why:'rail 没显示'};
      var cs=getComputedStyle(rail), r=rail.getBoundingClientRect();
      var doneN=list.querySelectorAll('.hrow.done').length;
      /* r.height<300：基础规则的 bottom:12px 会跟 top:78px 一起把竖栏拉成整屏高
         （实测撞过：252x1270），这里用「两条待办的内容高度」把它钉住。 */
      return {ok: cs.visibility==='visible' && r.width>150 && doneN===1 && r.height<300 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)+
                  ' rows='+list.children.length+' done='+doneN};
    })()`, false],
  ['本周明细展开', `(function(){
      var b=document.getElementById('weekRow'), d=document.getElementById('weekDetail');
      if(!b || !d) return {ok:false,why:'no #weekRow'};
      b.click();
      if(d.hidden) return {ok:false,why:'明细没展开'};
      var r=d.getBoundingClientRect();
      return {ok: r.width>100 && r.height>40, why:'rect='+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['分段明细（v5.0.0）', `(function(){
      var h=window.__hr4, b=document.getElementById('dayStrip');
      if(!h || !b) return {ok:false,why:'no __hr4 / #dayStrip'};
      h.openSegSheet(b);
      var d=document.getElementById('segSheet');
      if(!d || d.hidden) return {ok:false,why:'segSheet 没打开'};
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['效率本面板（v6.14.0）', `(function(){
      var b=document.getElementById('effBtn');
      if(!b) return {ok:false,why:'no #effBtn'};
      b.click();
      var d=document.getElementById('effSheet');
      if(!d || d.hidden) return {ok:false,why:'effSheet 没打开'};
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 && r.top>=0,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['更新记录展开', `(function(){
      var s=document.getElementById('sheet'), l=document.getElementById('logList');
      if(!s || !l) return {ok:false,why:'no #sheet / #logList'};
      var v=document.getElementById('verBtn');
      if(v) v.click();
      if(s.hidden) return {ok:false,why:'sheet 没打开'};
      if(l.hidden) return {ok:false,why:'更新记录没展开'};
      var r=l.getBoundingClientRect();
      return {ok: r.height>20 && l.querySelectorAll('.logrow').length>0,
              why:'rect='+Math.round(r.width)+'x'+Math.round(r.height)+' rows='+l.querySelectorAll('.logrow').length};
    })()`, false],
];


/* 已知假阳性：axe 判 incomplete 但已人工定性的。
   🔴 这不是「白名单」而是「已定性记录」—— 新增元素进这里必须写理由。
   🔴 理由里点名的类名/元素必须当场还在，否则这条记录就变成了「替一个已经不存在的东西背书」：
      v5.4.1 全量扫描时两条理由全部失效（`.sbtn` 与 `h1 background-clip:text` 在产物里 0 次出现），
      而界面照样 0 违规 —— 定性结论要重新核，不能继承。 */
const KNOWN_FALSE_POSITIVE = {
  'color-contrast': '卡片底是 backdrop-filter:blur(20px) 压在 JPEG 背景上（index.html .card / .mask），'
    + 'axe 读不出合成后的底色 ⇒ 只能判 incomplete。真值由像素采样给：'
    + 'tools/audit_v4.js 在 430 与 1280 各测一轮，14 组前景/背景对比度 4.73–16.5:1（门槛 4.5）',
  'label-content-name-mismatch': '只有纯符号按钮：#permClose「×」#stepDown/#secDown「−」#stepUp「+」。'
    + '可见内容是标点符号而不是文字标签，aria-label 是唯一可访问名，2.5.3 判不了 ⇒ incomplete 合理；'
    + '带文字的按钮另有规则（#alertDone 的 aria-label 必须以可见倒计时为子串，见该处注释）',
};

async function main() {
  const axePath = findAxe();
  if (!axePath) {
    console.error('!! 找不到 axe-core。安装：\n   cd %s && npm install axe-core', process.env.TEMP);
    process.exit(2);
  }
  const axeSource = fs.readFileSync(axePath, 'utf8');
  if (!fs.existsSync(CHROME)) { console.error('!! 找不到 Chrome：' + CHROME); process.exit(2); }

  const prof = path.join(TMP, 'axe_gate_' + Date.now());
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1280,1000', 'about:blank'], { stdio: 'ignore' });
  const bye = (code) => { try { proc.kill(); } catch (e) {} process.exit(code); };
  for (let i = 0; i < 40; i++) { try { await httpJSON('/json/version'); break; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }

  const list = await httpJSON('/json/list');
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map();
  ws.addEventListener('message', m => { const o = JSON.parse(m.data); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  const send = (me, pa) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa || {} })); });
  const ev = async (expr, awaitP) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: !!awaitP });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result.result.value;
  };

  await send('Page.enable'); await send('Runtime.enable');

  /* 🔴 两档视口，缺一档就会漏（v4.1.1 实测）：同一份 DOM（`.trow.off` 的 op.55 + 琥珀 .tt）
     在 1280 宽下 axe 报「0 违规 / 87 incomplete（背景是渐变，读不出合成色）」，
     在 430 宽下同一个元素被判定 `color-contrast 2.7:1` 的真违规。
     ⇒ 只扫桌面 = 把「读不出」当成「没问题」。移动端那一档才是能定色的一档；
        桌面那一档负责桌面布局（≥860 才是双栏），两档都要跑，结论也要分开说。 */
  const VIEWPORTS = [
    { tag: '1280', width: 1280, height: 1400, mobile: false },
    { tag: '430',  width: 430,  height: 932,  mobile: true }
  ];

  const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  const out = { file: FILE, url: IS_URL, at: new Date().toISOString(), states: {} };
  let viol = 0, skipped = 0;

  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await send('Page.navigate', { url: IS_URL ? FILE : ('file:///' + path.resolve(FILE).replace(/\\/g, '/')) });
    await new Promise(r => setTimeout(r, 2600));
    /* 线上模式多等一拍：Worker / 字体 / 背景图都可能晚到，太早扫会把「还没加载完」当成结果 */
    if (IS_URL) await new Promise(r => setTimeout(r, 1500));
    await ev(RESET);
    await ev(axeSource);
    console.log('\n【视口 ' + vp.tag + '】');

    for (const [name, open, isDefault] of STATES) {
      const key = name + ' @' + vp.tag;
      await ev(RESET);
      let opened = { ok: true, why: 'default' };
      if (!isDefault) {
        const raw = await ev('(function(){ return JSON.stringify(' + open + '); })()');
        try { opened = JSON.parse(raw); } catch (e) { opened = { ok: false, why: 'parse fail: ' + String(raw).slice(0, 80) }; }
      }
      if (!opened || opened.ok !== true) {
        skipped++;
        out.states[key] = { skipped: true, why: (opened && opened.why) || 'unknown' };
        console.log('── ' + vp.tag + ' ' + name + '：⚠️ SKIP（' + ((opened && opened.why) || '?') + '）');
        continue;
      }
      await new Promise(r => setTimeout(r, 450));
      if ((await ev('typeof axe')) !== 'object') await ev(axeSource);
      const res = await ev('axe.run(document, { runOnly: { type: "tag", values: ' + JSON.stringify(TAGS) + ' } })', true);
      const V = res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, tags: v.tags.filter(t => /^wcag/.test(t)), nodes: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
      const I = res.incomplete.map(v => ({ id: v.id, n: v.nodes.length, known: !!KNOWN_FALSE_POSITIVE[v.id] }));
      viol += V.length;
      out.states[key] = { opened: opened.why, violations: V, incomplete: I };
      console.log('── ' + vp.tag + ' ' + name + '（' + opened.why + '）违规 ' + V.length + ' / incomplete ' + I.length);
      V.forEach(v => {
        console.log('   [' + v.impact + '] ' + v.id + ' ×' + v.n + '  ' + v.tags.join(','));
        v.nodes.forEach(t => console.log('       ' + t));
      });
      I.filter(x => !x.known).forEach(x => console.log('   ⚠️ incomplete 未定性：' + x.id + ' ×' + x.n));
    }
  }

  const rules = {};
  Object.values(out.states).forEach(s => (s.violations || []).forEach(v => { rules[v.id] = (rules[v.id] || 0) + v.n; }));
  out.summary = { states: Object.keys(out.states).length, skipped, violations: viol, rules };
  fs.writeFileSync(path.join(TMP, 'hr_axe_gate.json'), JSON.stringify(out, null, 1), 'utf8');
  console.log('\n扫了 ' + Object.keys(out.states).length + ' 个状态（跳过 ' + skipped + '）/ 违规 ' + viol + ' 条');
  console.log('违规规则汇总：' + (Object.keys(rules).length ? JSON.stringify(rules) : '无'));
  console.log('报告：' + path.join(TMP, 'hr_axe_gate.json'));
  try { ws.close(); } catch (e) {}
  bye(GATE && viol ? 1 : 0);
}
main().catch(e => { console.error('ERR', e.message); process.exit(2); });